import type { SavedGame } from '../src/store/format.js';
import { buildGame, hand, openAt, openSaved, playersNamed, savedGame } from './games.js';
import { appLine, expect, type Page, recordLine, seed, test } from './support.js';

/*
 * One game open in two tabs of a browser, as deployed. The tab that holds the older copy never
 * writes it over the newer one: it draws the newer, says that the press came to nothing, and
 * leaves focus and the page's scrolling as they were unless the control pressed has gone.
 */

const PLAYERS = playersNamed(['Ann', 'Ben', 'Cat']);
const SEATS = PLAYERS.map(({ id }) => id);
const ADDRESS = '/game/?id=g-1';
const NOT_KEPT =
    'That did not go through. Check the game, which changed in another tab or the installed app.';

const card = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const dock = (page: Page) => page.getByRole('region', { name: 'Actions' });
const scoring = (page: Page) => page.locator('.gtt-score-name');
const toast = (page: Page) => page.locator('.dk-app-toast [data-shown] .dk-toast-message');
const main = (page: Page) => page.getByRole('main');
/** Every message the toast says from now on. */
const recordToast = (page: Page) => recordLine(page, page.locator('.dk-app-toast [role="log"]'));
/** Whether the toast shows anything from now on, however briefly. */
const recordShown = async (page: Page) => {
    const shown = await page.locator('.dk-app-toast').evaluateHandle((element) => {
        const seen = { any: false };
        new MutationObserver(() => {
            seen.any ||= element.matches('[data-shown]') || !!element.querySelector('[data-shown]');
        }).observe(element, { subtree: true, attributes: true, childList: true });
        return seen;
    });
    return async () => (await shown.jsonValue()).any;
};
/** The saved rounds, by the headings that open them on the scores. */
const rounds = (page: Page) => page.getByRole('button', { name: /^Change Round/ });

/** A game of Flip 7 at Ann's hand in the first round. */
const newGame = (): Promise<SavedGame> => buildGame({ game: 'flip-7', players: SEATS });

/** Enters a round of Flip 7 through the keys, a card each. */
const enterRound = async (page: Page) => {
    for (const [name, next] of [
        ['Ann', 'Next: Ben'],
        ['Ben', 'Next: Cat'],
        ['Cat', 'Save the round'],
    ] as const) {
        await expect(scoring(page)).toHaveText(name);
        await card(page, '7').click();
        await dock(page).getByRole('button', { name: next }).click();
    }
    await expect(scoring(page)).toHaveText('Ann');
};

/** Puts a newer copy of the game in the store, as another tab saves one. */
const changeElsewhere = (page: Page, game: SavedGame, change: Partial<SavedGame>) =>
    seed(page, [{ ...game, ...change, changed: '2026-11-15T10:00:00Z' }]);

test('keeps the rounds saved in one tab from a tap in the other, which shows them and says so', async ({
    page,
    context,
}) => {
    await openSaved(page, ADDRESS, { games: [await newGame()], players: PLAYERS });
    const older = await context.newPage();
    await openAt(older, ADDRESS);
    await expect(scoring(older)).toHaveText('Ann');
    for (let round = 0; round < 3; round += 1) await enterRound(page);
    await card(page, '5').click();
    await dock(page).getByRole('button', { name: 'Next: Ben' }).click();
    await expect(scoring(page)).toHaveText('Ben');

    const said = await recordToast(older);
    // Three cards tapped for Ann in a row, with Ben's turn under the finger after the first.
    const names = ['12', '11', '10'];
    const keys = await Promise.all(names.map((name) => card(older, name).elementHandle()));
    // In one go, since clicks one by one can take longer than the moment on a slow machine.
    await older.evaluate(async (buttons) => {
        for (const button of buttons) {
            if (button instanceof HTMLElement) button.click();
            await new Promise((resolve) => setTimeout(resolve, 100));
        }
    }, keys);
    await expect(toast(older)).toHaveText(NOT_KEPT);
    await expect(scoring(older)).toHaveText('Ben');
    for (const name of names)
        await expect(card(older, name)).toHaveAttribute('aria-pressed', 'false');
    await expect(older.getByRole('alert')).toHaveCount(0);
    await expect.poll(said).toEqual([NOT_KEPT]);

    // Both tabs show the rounds saved, read afresh from what is stored, and no card of the three.
    for (const tab of [older, page]) {
        await tab.reload();
        await expect(scoring(tab)).toHaveText('Ben');
        await expect(tab.locator('button[aria-pressed="true"]')).toHaveCount(0);
        await dock(tab).getByRole('link', { name: 'Scores' }).click();
        await expect(rounds(tab)).toHaveText([/Round 3$/, /Round 2$/, /Round 1$/]);
    }
});

test('moves focus to the main region, and scrolls nothing, as the button pressed goes', async ({
    page,
}) => {
    await page.setViewportSize({ width: 320, height: 480 });
    const game = savedGame({
        game: 'flip-7',
        players: SEATS,
        draft: {
            index: 0,
            round: { entries: {}, out: ['cat'] },
            step: { part: 'entry', player: 'ann' },
        },
    });
    await openSaved(page, ADDRESS, { games: [game], players: PLAYERS });
    const back = page.getByRole('button', { name: 'Put Cat back' });
    await back.focus();
    const scrolled = () => main(page).evaluate((element) => element.scrollTop);
    await main(page).evaluate((element) => {
        element.scrollTop = 40;
    });
    await expect.poll(scrolled).toBe(40);
    await changeElsewhere(page, game, {
        draft: {
            index: 0,
            round: { entries: { ann: hand([5]) }, out: [] },
            step: { part: 'entry', player: 'ben' },
        },
    });
    await page.keyboard.press('Enter');
    await expect(back).toHaveCount(0);
    await expect(main(page)).toBeFocused();
    // The toast scrolls what it covers clear of itself as it shows.
    await expect(toast(page)).toHaveText(NOT_KEPT);
    expect(await scrolled()).toBe(40);
});

test('closes the rules over a round that ended in the other tab, with focus on the screen', async ({
    page,
}) => {
    const game = await newGame();
    await openSaved(page, ADDRESS, { games: [game], players: PLAYERS });
    await page.getByRole('button', { name: 'Rules' }).click();
    const panel = page.getByRole('dialog');
    await expect(panel.getByRole('heading', { level: 2 })).toBeFocused();
    const big = {
        entries: {
            ann: hand([12, 11, 10, 9, 8, 7, 6]),
            ben: hand([3]),
            cat: hand([4]),
        },
        out: [],
    };
    await changeElsewhere(page, game, { rounds: [big, big, big], draft: null });
    const shown = await recordShown(page);
    await page.evaluate(() => {
        document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect(main(page)).toContainText('This game of Flip 7 is over.');
    await expect(panel).toHaveCount(0);
    await expect(main(page)).toBeFocused();
    // The page behind the panel takes a press again.
    await dock(page).getByRole('link', { name: 'See the recap' }).click();
    await expect(page).toHaveURL(/\/recap\//);
    expect(await shown()).toBe(false);
});

test('moves to the question of who ended a round of Skyjo as the other tab reached it, and back', async ({
    page,
}) => {
    const total = (value: number) => ({ total: value });
    const game = savedGame({
        game: 'skyjo',
        players: SEATS,
        draft: {
            index: 0,
            round: { entries: { ann: total(5), ben: total(6) }, out: [] },
            step: { part: 'entry', player: 'cat' },
        },
    });
    await openSaved(page, ADDRESS, { games: [game], players: PLAYERS });
    const entries = { ann: total(5), ben: total(6), cat: total(7) };
    await changeElsewhere(page, game, {
        draft: {
            index: 0,
            round: { entries, out: [], ender: 'ben' },
            step: { part: 'ender', player: null },
        },
    });
    const pad = page.getByRole('toolbar', { name: 'Number pad' });
    const nine = pad.getByRole('button', { name: '9', exact: true });
    await nine.focus();
    await page.keyboard.press('Enter');
    await expect(toast(page)).toHaveText(NOT_KEPT);
    const ben = page.getByRole('radio', { name: /^Ben/ });
    await expect(ben).toBeChecked();
    await expect(ben).toBeFocused();

    await seed(page, [
        {
            ...game,
            changed: '2026-11-15T11:00:00Z',
            draft: {
                index: 0,
                round: { entries, out: [] },
                step: { part: 'entry', player: 'cat' },
            },
        },
    ]);
    const line = await recordLine(page);
    await page.evaluate(() => {
        document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect(pad).toBeVisible();
    await expect(pad.locator('[tabindex="0"]')).toBeFocused();
    await expect.poll(line).toContain("Change Cat's cards. They add up to 7.");
});

test('draws the game as it is now on a page the browser kept and shows again', async ({ page }) => {
    const game = await newGame();
    await openSaved(page, ADDRESS, { games: [game], players: PLAYERS });
    await expect(scoring(page)).toHaveText('Ann');
    await changeElsewhere(page, game, {
        draft: {
            index: 0,
            round: { entries: { ann: hand([5]) }, out: [] },
            step: { part: 'entry', player: 'ben' },
        },
    });
    // Chromium keeps no page under Playwright, so the page is told as Back tells a kept one.
    const shown = await recordShown(page);
    await page.evaluate(() => {
        dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    });
    await expect(scoring(page)).toHaveText('Ben');
    // Said a moment after the turn is drawn, by when a toast would have shown.
    await expect(appLine(page)).toContainText('Ben is next.');
    expect(await shown()).toBe(false);
});
