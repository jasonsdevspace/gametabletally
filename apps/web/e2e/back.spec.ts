import { hrefOf } from '../src/routes.js';
import type { SavedGame } from '../src/store/format.js';
import { buildGame, hand, openSaved, playersNamed } from './games.js';
import { expect, type Page, test } from './support.js';

/*
 * Back and Forward between the app's screens, as deployed: each returns to the place it was left
 * at, once its list is read, in the frame's body and in a window so short that the page scrolls in
 * its place, and a link opens a screen at its top.
 */

const NAMES = Array.from({ length: 30 }, (_, at) => `Player ${String(at + 10)}`);
const PLAYERS = playersNamed(['Ann', 'Ben', 'Cat', ...NAMES]);

/** Finished games of Flip 7, one a day, enough to fill a few screens. */
const finished = async (): Promise<SavedGame[]> => {
    const strong = hand([12, 11, 10, 9, 8, 7, 6], ['x2', '+10']);
    const game = await buildGame(
        { id: 'g-1', game: 'flip-7', players: ['ann', 'ben', 'cat'] },
        async (model) => {
            for (let round = 0; round < 2; round += 1) {
                for (const one of [strong, hand([1]), hand([2])]) await model.enter('g-1', one);
                await model.saveRound('g-1');
            }
        }
    );
    return Array.from({ length: 25 }, (_, at) => {
        const day = `2026-11-${String(at + 1).padStart(2, '0')}`;
        const [started, changed] = [`${day}T19:00:00Z`, `${day}T19:30:00Z`];
        return { ...game, id: `g-${String(at + 1)}`, started, changed };
    });
};

/** How far down the screen is, whichever of the frame's body and the page scrolls. */
const down = (page: Page): Promise<number> =>
    page.evaluate(() =>
        Math.round((document.getElementById('main')?.scrollTop ?? 0) + window.scrollY)
    );

const list = (page: Page, name: string) => page.getByRole('list', { name }).getByRole('link');
const main = (page: Page) => page.locator('#main');

/** Scrolls to a row, away from the top and the foot of its list, and gives how far down it is. */
const scrollTo = async (page: Page, name: string, row: number): Promise<number> => {
    await list(page, name)
        .nth(row)
        .evaluate((link) => {
            link.scrollIntoView({ block: 'center' });
        });
    await expect.poll(() => down(page)).toBeGreaterThan(200);
    return down(page);
};

for (const [screen, name, row] of [
    ['history', 'Finished games', 14],
    ['players', 'Players', 18],
] as const)
    for (const short of [false, true])
        test(`returns to the same place in ${screen} on Back${short ? ' in a very short window' : ''}`, async ({
            page,
        }) => {
            if (short) await page.setViewportSize({ width: 740, height: 340 });
            await openSaved(page, hrefOf(screen), { games: await finished(), players: PLAYERS });
            const left = await scrollTo(page, name, row);
            await list(page, name).nth(row).click();
            await expect(list(page, name)).toHaveCount(0);
            await expect(main(page)).toBeFocused();
            await expect.poll(() => down(page)).toBe(0);

            await page.goBack();
            await expect(list(page, name).nth(row)).toBeInViewport();
            await expect.poll(() => down(page)).toBe(left);
            await expect(main(page)).toBeFocused();

            // Away and back again before the list can be read, which leaves its place alone.
            await page.goForward();
            await expect(list(page, name)).toHaveCount(0);
            await page.evaluate(() => {
                window.addEventListener(
                    'popstate',
                    () => {
                        window.history.forward();
                    },
                    { once: true }
                );
                window.history.back();
            });
            await expect(list(page, name)).toHaveCount(0);
            await page.goBack();
            await expect.poll(() => down(page)).toBe(left);
        });

test('opens a screen at its top from a link, whatever the one before was scrolled to', async ({
    page,
}) => {
    await openSaved(page, hrefOf('history'), { games: await finished(), players: PLAYERS });
    // Settings and the players are opened once first, so their code is there and they draw at once.
    for (const name of ['Settings', 'Players', 'History'])
        await page.getByRole('link', { name, exact: true }).click();
    const left = await scrollTo(page, 'Finished games', 14);
    await page.getByRole('link', { name: 'Settings', exact: true }).click();
    await expect(page.getByRole('link', { name: /^About the app/ })).toBeAttached();
    expect(await down(page)).toBe(0);

    await page.goBack();
    await expect.poll(() => down(page)).toBe(left);
    await page.getByRole('link', { name: 'Players', exact: true }).click();
    await expect(list(page, 'Players').first()).toBeInViewport();
    expect(await down(page)).toBe(0);
    await page.getByRole('link', { name: 'History', exact: true }).click();
    await expect(list(page, 'Finished games').first()).toBeInViewport();
    expect(await down(page)).toBe(0);
});

test('returns to the top of a list opened by link since it was left further down', async ({
    page,
}) => {
    await openSaved(page, hrefOf('history'), { games: await finished(), players: PLAYERS });
    await scrollTo(page, 'Finished games', 14);
    await page.getByRole('link', { name: 'Settings', exact: true }).click();
    await page.getByRole('link', { name: 'History', exact: true }).click();
    await list(page, 'Finished games').first().click();
    await expect(list(page, 'Finished games')).toHaveCount(0);
    await page.goBack();
    await expect(list(page, 'Finished games').first()).toBeInViewport();
    expect(await down(page)).toBe(0);
});

for (const [screen, address, last, away] of [
    ['the settings', hrefOf('settings'), /^About the app/, /^About the app/],
    ['a recap over its dock', hrefOf('recap', 'g-1'), /^Delete/, 'Players'],
] as const)
    test(`returns to the foot of ${screen} on Back`, async ({ page }) => {
        await page.setViewportSize({ width: 320, height: 568 });
        await openSaved(page, address, { games: await finished(), players: PLAYERS });
        const foot = main(page)
            .getByRole('link', { name: last })
            .or(main(page).getByRole('button', { name: last }));
        await expect(foot).toBeVisible();
        await main(page).evaluate((body) => {
            body.scrollTop = body.scrollHeight;
        });
        await expect.poll(() => down(page)).toBeGreaterThan(0);
        const left = await down(page);
        await page.getByRole('link', { name: away }).click();
        await expect(foot).toHaveCount(0);

        await page.goBack();
        await expect(foot).toBeInViewport({ ratio: 1 });
        await expect.poll(() => down(page)).toBe(left);
    });

test('returns to the same place each time where the frame and the page both scroll', async ({
    page,
}) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await openSaved(page, hrefOf('recap', 'g-1'), { games: await finished(), players: PLAYERS });
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight))
        .toBeGreaterThan(0);
    await page.evaluate(() => {
        window.scrollTo(0, document.documentElement.scrollHeight);
        document.getElementById('main')?.scrollTo(0, 150);
    });
    // Each by itself, since the browser may put the page back after the app has put back both.
    const both = () =>
        page.evaluate(() => [
            Math.round(document.getElementById('main')?.scrollTop ?? 0),
            Math.round(window.scrollY),
        ]);
    const left = await both();
    expect(Math.min(...left)).toBeGreaterThan(0);
    for (let trip = 0; trip < 2; trip += 1) {
        await page.getByRole('link', { name: 'Players', exact: true }).click();
        await expect(list(page, 'Players').first()).toBeVisible();
        await page.goBack();
        await expect(page.getByRole('button', { name: /^Delete/ })).toBeAttached();
        await expect.poll(both).toEqual(left);
    }
});

test('returns to the same place in a window made very short since', async ({ page }) => {
    await openSaved(page, hrefOf('history'), { games: await finished(), players: PLAYERS });
    const left = await scrollTo(page, 'Finished games', 14);
    await list(page, 'Finished games').nth(14).click();
    await expect(list(page, 'Finished games')).toHaveCount(0);
    await page.setViewportSize({ width: page.viewportSize()?.width ?? 390, height: 340 });
    await page.goBack();
    await expect(list(page, 'Finished games').first()).toBeAttached();
    await expect.poll(() => down(page)).toBe(left);
});
