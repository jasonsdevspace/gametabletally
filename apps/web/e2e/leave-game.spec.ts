import { hrefOf } from '../src/routes.js';
import type { SavedGame } from '../src/store/format.js';
import { DATABASE, PLAYERS as KEPT_PLAYERS } from '../src/store/store.js';
import { buildGame, hand, openSaved, playersNamed, ready } from './games.js';
import { audit, expect, type Page, test } from './support.js';

/*
 * Leaving and discarding a game in play, as deployed: a game left from its screen is offered on the
 * start screen and continues where it was, a game discarded goes at once with a toast whose Undo
 * puts it back, and two games in play are each offered by name and whose turn it is.
 */

const PLAYERS = playersNamed(['Ann', 'Ben', 'Cat']);

/** A game of Flip 7 in its second round, with Ann's hand entered and Ben's 7 tapped in. */
const flip7 = (): Promise<SavedGame> =>
    buildGame({ game: 'flip-7', players: ['ann', 'ben', 'cat'] }, async (model) => {
        for (const one of [hand([3]), hand([4]), hand([5])]) await model.enter('g-1', one);
        await model.saveRound('g-1');
        await model.enter('g-1', hand([9]));
        await model.hold('g-1', hand([7]));
    });

/** A game of Skyjo just started. */
const skyjo = (): Promise<SavedGame> =>
    buildGame({ id: 'g-2', game: 'skyjo', players: ['ann', 'ben', 'cat'] });

/** A page of the app at an address, over the games given. */
const open = (page: Page, address: string, games: readonly SavedGame[]) =>
    openSaved(page, address, { games, players: PLAYERS });

const inPlay = (page: Page) => page.locator('.gtt-in-play');
const toast = (page: Page) => page.locator('.dk-app-toast');

test('leaves a game, continues it where it was, discards it and puts it back with Undo', async ({
    page,
}) => {
    await open(page, hrefOf('game', 'g-1'), [await flip7()]);
    await expect(page.locator('.gtt-score-name')).toHaveText('Ben');
    await audit(page);

    // Leaving keeps the game as it is, and the start screen offers it.
    await page.getByRole('link', { name: 'Leave for now' }).click();
    await expect(page).toHaveURL(new RegExp(`${hrefOf('play')}$`));
    await expect(inPlay(page)).toContainText('Flip 7');
    await expect(inPlay(page)).toContainText('Round 2');
    await expect(inPlay(page)).toContainText("Ben's score is next.");
    await audit(page);

    // Continuing opens it at the round, the player and the hand it was left at.
    await page.getByRole('link', { name: 'Continue the game of Flip 7, round 2' }).click();
    await expect(page.locator('.gtt-score-name')).toHaveText('Ben');
    await expect(page.getByRole('button', { name: '7', exact: true })).toHaveAttribute(
        'aria-pressed',
        'true'
    );

    // Discarding goes at once, to the start screen, with a toast whose Undo puts it back.
    await page.getByRole('button', { name: 'Discard the game' }).click();
    await expect(page).toHaveURL(new RegExp(`${hrefOf('play')}$`));
    await expect(inPlay(page)).toHaveCount(0);
    await expect(toast(page).getByRole('log')).toContainText('The game of Flip 7 is discarded.');
    await audit(page);
    await toast(page).getByRole('button', { name: 'Undo' }).click();
    await expect(inPlay(page)).toContainText("Ben's score is next.");
    await page.getByRole('link', { name: 'Continue the game of Flip 7, round 2' }).click();
    await expect(page.getByRole('button', { name: '7', exact: true })).toHaveAttribute(
        'aria-pressed',
        'true'
    );
});

/** The ids of the players the phone holds, the removed ones among them. */
const playersKept = (page: Page): Promise<string[]> =>
    page.evaluate(
        ({ name, players }) =>
            new Promise<string[]>((resolve, reject) => {
                const opening = indexedDB.open(name);
                opening.onerror = () => {
                    reject(opening.error ?? new Error('not opened'));
                };
                opening.onsuccess = () => {
                    const request = opening.result
                        .transaction(players)
                        .objectStore(players)
                        .getAllKeys();
                    request.onsuccess = () => {
                        opening.result.close();
                        resolve(request.result.map(String));
                    };
                };
            }),
        { name: DATABASE, players: KEPT_PLAYERS }
    );

test("keeps a removed player's name through Undo of their last game, and lets it go once the app opens again", async ({
    page,
}) => {
    await openSaved(page, hrefOf('play'), {
        games: [await flip7()],
        players: PLAYERS.map((one) => (one.id === 'ben' ? { ...one, removed: true } : one)),
    });
    const discard = inPlay(page).getByRole('button', { name: /^Discard/ });
    await discard.click();
    await toast(page).getByRole('button', { name: 'Undo' }).click();
    await expect(inPlay(page)).toContainText("Ben's score is next.");

    // Opening the app again keeps the name while the game is there.
    await page.reload();
    await ready(page);
    await expect(inPlay(page)).toContainText("Ben's score is next.");
    await discard.click();
    await expect(inPlay(page)).toHaveCount(0);
    expect(await playersKept(page)).toEqual(['ann', 'ben', 'cat']);

    await page.reload();
    await ready(page);
    await expect.poll(() => playersKept(page)).toEqual(['ann', 'cat']);
});

test('lists two games in play by name and whose turn it is, each to continue or discard', async ({
    page,
}) => {
    await open(page, hrefOf('play'), [await flip7(), await skyjo()]);
    const section = page.getByRole('region', { name: 'Games in play' });
    await expect(section.getByRole('listitem')).toHaveCount(2);
    await expect(section).toContainText("Ben's score is next.");
    await expect(section).toContainText("Ann's score is next.");
    await section.getByRole('button', { name: 'Discard the game of Skyjo, round 1' }).click();
    await expect(
        page.getByRole('region', { name: 'Game in play' }).getByRole('listitem')
    ).toHaveCount(1);
    await expect(
        page.getByRole('link', { name: 'Continue the game of Flip 7, round 2' })
    ).toBeVisible();
    await audit(page);
});

/** A finished game of Flip 7, with its first round opened to change. */
const finishedChanging = (id: string): Promise<SavedGame> =>
    buildGame({ id, game: 'flip-7', players: ['ann', 'ben', 'cat'] }, async (model) => {
        const high = { numbers: [12, 11, 10, 9, 8, 7], modifiers: ['x2', '+10'], bust: false };
        for (let round = 0; round < 2; round += 1) {
            for (const one of [high, hand([3]), hand([4])]) await model.enter(id, one);
            await model.saveRound(id);
        }
        await model.reopen(id, 0);
    });

const discards = (page: Page) => inPlay(page).getByRole('button', { name: /^Discard/ });

for (const [what, first, control] of [
    ['a game is discarded', () => skyjo(), /^Discard the game of Skyjo/],
    [
        'a change to a finished game is let go',
        () => finishedChanging('g-2'),
        /^Cancel the change to round 1/,
    ],
] as const)
    test(`moves focus to the next game to continue once ${what} by keyboard`, async ({ page }) => {
        await open(page, hrefOf('play'), [
            { ...(await first()), changed: '2026-11-15T10:00:00.000Z' },
            await flip7(),
        ]);
        await page.getByRole('button', { name: control }).focus();
        await page.keyboard.press('Enter');
        await expect(inPlay(page).getByRole('listitem')).toHaveCount(1);
        await expect(
            inPlay(page).getByRole('link', { name: 'Continue the game of Flip 7, round 2' })
        ).toBeFocused();
    });

test('moves focus to the main region once the last game in play is discarded by keyboard', async ({
    page,
}) => {
    await open(page, hrefOf('play'), [await flip7()]);
    await discards(page).focus();
    await page.keyboard.press('Enter');
    await expect(inPlay(page)).toHaveCount(0);
    await expect(page.getByRole('main')).toBeFocused();
});

/** The game of Skyjo, listed first as the last changed. */
const skyjoFirst = async () => ({ ...(await skyjo()), changed: '2026-11-15T10:00:00.000Z' });

test('keeps focus on the button once a change is let go by keyboard, as its game moves to the top', async ({
    page,
}) => {
    const changing = await buildGame(
        { game: 'flip-7', players: ['ann', 'ben', 'cat'] },
        async (model) => {
            for (const one of [hand([3]), hand([4]), hand([5])]) await model.enter('g-1', one);
            await model.saveRound('g-1');
            await model.reopen('g-1', 0);
        }
    );
    await open(page, hrefOf('play'), [await skyjoFirst(), changing]);
    await page.getByRole('button', { name: /^Cancel the change/ }).focus();
    await page.keyboard.press('Enter');
    await expect(inPlay(page).getByRole('listitem').first()).toContainText('Flip 7');
    await expect(
        inPlay(page).getByRole('button', { name: 'Discard the game of Flip 7, round 2' })
    ).toBeFocused();
});

for (const [what, rules, role, name] of [
    ['the way to continue the game before it', 1, 'link', /^Continue the game of Skyjo/],
    [
        'the Discard of a game that can only be discarded',
        99,
        'button',
        /^Discard the game of Skyjo/,
    ],
] as const)
    test(`moves focus to ${what} once the last in the list is discarded by keyboard`, async ({
        page,
    }) => {
        await open(page, hrefOf('play'), [{ ...(await skyjoFirst()), rules }, await flip7()]);
        await inPlay(page)
            .getByRole('button', { name: /^Discard the game of Flip 7/ })
            .focus();
        await page.keyboard.press('Enter');
        await expect(inPlay(page).getByRole('listitem')).toHaveCount(1);
        await expect(inPlay(page).getByRole(role, { name })).toBeFocused();
    });

/** The panel's link across its width, and its text button on a row of its own under it. */
const expectLaidOut = async (page: Page, link: string, button: string) => {
    const panel = inPlay(page).locator('.dk-panel');
    const content = await panel.evaluate((element) => {
        const box = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        return {
            left: box.left + parseFloat(style.paddingLeft) + parseFloat(style.borderLeftWidth),
            right: box.right - parseFloat(style.paddingRight) - parseFloat(style.borderRightWidth),
        };
    });
    const across = await panel.getByRole('link', { name: link }).boundingBox();
    const under = await panel.getByRole('button', { name: button }).boundingBox();
    expect(Math.round(across?.x ?? 0)).toBe(Math.round(content.left));
    expect(Math.round((across?.x ?? 0) + (across?.width ?? 0))).toBe(Math.round(content.right));
    expect(under?.y ?? 0).toBeGreaterThan((across?.y ?? 0) + (across?.height ?? 0));
    expect(Math.round(under?.x ?? 0)).toBe(Math.round(content.left));
};

test('spans the panel with the link to continue a game, or a change to its round, with its text button under it', async ({
    page,
}) => {
    await open(page, hrefOf('play'), [await flip7()]);
    await expectLaidOut(
        page,
        'Continue the game of Flip 7, round 2',
        'Discard the game of Flip 7, round 2'
    );

    const changing = await buildGame(
        { game: 'flip-7', players: ['ann', 'ben', 'cat'] },
        async (model) => {
            for (const one of [hand([3]), hand([4]), hand([5])]) await model.enter('g-1', one);
            await model.saveRound('g-1');
            await model.reopen('g-1', 0);
        }
    );
    await open(page, hrefOf('play'), [changing]);
    await expect(inPlay(page).getByText('Round 1 is being changed.')).toBeVisible();
    await expectLaidOut(
        page,
        'Continue changing round 1 of Flip 7',
        'Cancel the change to round 1 of Flip 7'
    );
});
