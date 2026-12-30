import type { Locator } from '@playwright/test';

import { changingRoundOf, hrefOf, inApp, ROUTES } from '../src/routes.js';
import { buildGame, hand, openSaved, player, playersNamed } from './games.js';
import { doubleTheText, expect, type Page, sidewaysScroll, splitWords, test } from './support.js';

/*
 * The bar at the top of the app's screens on a narrow phone at twice the text size, where the
 * mark, the title and the screen's action come to more than one row holds, and the player being
 * scored, whom the bar names in place of the title.
 */

const IDS = ['ann', 'ben', 'cat'];

const PLAYERS = playersNamed(['Ann', 'Ben', 'Cat']);

/** Saves the first round, Ann taking its one trick on no bid, and opens it again to change it. */
const changeRoundOne: NonNullable<Parameters<typeof buildGame>[1]> = async (model) => {
    await model.enterAll(
        'g-1',
        IDS.map((player) => ({ step: { part: 'bid', player }, value: 0 }))
    );
    await model.saveRound(
        'g-1',
        undefined,
        IDS.map((player, at) => ({ step: { part: 'tricks', player }, value: at === 0 ? 1 : 0 }))
    );
    await model.reopen('g-1', 0);
};

const CHANGING = 'Changing round 1';

/** The action each screen draws in its bar, by the screen's title, where it has one. */
const ACTIONS: Readonly<Record<string, string>> = {
    Play: 'Settings',
    History: 'Settings',
    Players: 'Settings',
    'Game in play': 'Rules',
    [CHANGING]: 'Rules',
    Player: 'All players',
};

/** How many parts of the bar lie past its edges, and how many lie over another. */
const strays = (bar: Locator) =>
    bar.evaluate((element) => {
        const edge = element.getBoundingClientRect();
        const parts = [...element.children].map((part) => part.getBoundingClientRect());
        return {
            outside: parts.filter(
                ({ left, right, top, bottom }) =>
                    left < edge.left || right > edge.right || top < edge.top || bottom > edge.bottom
            ).length,
            over: parts.filter((one, at) =>
                parts
                    .slice(at + 1)
                    .some(
                        (other) =>
                            one.left < other.right &&
                            other.left < one.right &&
                            one.top < other.bottom &&
                            other.top < one.bottom
                    )
            ).length,
        };
    });

const SCREENS = [
    ...ROUTES.filter(inApp).map(({ name, title, byId }) => ({
        title,
        address: byId ? hrefOf(name, name === 'player' ? 'ann' : 'g-1') : hrefOf(name),
    })),
    { title: CHANGING, address: changingRoundOf('g-1', 0) },
];

for (const width of [320, 360])
    for (const { title, address } of SCREENS)
        test(`keeps the mark and every word of "${title}" whole in the bar at ${String(width)} wide with twice the text`, async ({
            page,
        }) => {
            await page.setViewportSize({ width, height: 740 });
            const game = await buildGame(
                { game: 'wizard', players: IDS },
                title === CHANGING ? changeRoundOne : undefined
            );
            await openSaved(page, address, { games: [game], players: PLAYERS });
            const bar = page.getByRole('banner');
            const heading = bar.getByRole('heading', { level: 1 });
            await expect(heading).toHaveText(title);
            const action = bar.locator('a, button');
            await expect(action).toHaveText(ACTIONS[title] ?? []);
            await doubleTheText(page, heading, 'height');

            expect(await splitWords(heading)).toEqual([]);
            const mark = bar.locator('svg').first();
            await expect(mark).toBeVisible();
            // Nothing in the bar lies over anything else in it, or past its edges.
            expect(await strays(bar)).toEqual({ outside: 0, over: 0 });
            expect(await sidewaysScroll(page)).toBe(0);
        });

/** What each player of the first round has, in the games scored one player at a time. */
const FIRST_ROUND = {
    'flip-7': [hand([3]), hand([5]), hand([7])],
    skyjo: [{ total: 3 }, { total: 5 }, { total: 7 }],
} as const;

type OneAtATime = keyof typeof FIRST_ROUND;

/** Opens a game at the first player of its second round, or of its first opened again to change. */
const openRound = async (page: Page, kind: OneAtATime, name: string, changing = false) => {
    const game = await buildGame({ game: kind, players: IDS }, async (model) => {
        for (const entry of FIRST_ROUND[kind]) await model.enter('g-1', entry);
        if (kind === 'skyjo') await model.enter('g-1', 'ann');
        await model.saveRound('g-1');
        if (changing) await model.reopen('g-1', 0);
    });
    await openSaved(page, changing ? changingRoundOf('g-1', 0) : hrefOf('game', 'g-1'), {
        games: [game],
        players: [player('ann', name), ...PLAYERS.slice(1)],
    });
};

for (const kind of ['flip-7', 'skyjo'] as const) {
    for (const [width, height] of [
        [320, 568],
        [844, 390],
        [640, 400],
    ] as const)
        test(`keeps the player's name and the round in view with the last keys of ${kind} at ${String(width)} by ${String(height)}`, async ({
            page,
        }) => {
            await page.setViewportSize({ width, height });
            await openRound(page, kind, 'Ann');
            const last = page
                .getByRole('main')
                .locator('.gtt-keys')
                .last()
                .getByRole('button')
                .last();
            await last.scrollIntoViewIfNeeded();
            await expect(last).toBeInViewport({ ratio: 1 });
            const bar = page.getByRole('banner');
            await expect(bar.getByText('Ann', { exact: true })).toBeInViewport({ ratio: 1 });
            await expect(bar.getByText('Round 2', { exact: true })).toBeInViewport({ ratio: 1 });
            // The title gives its place to them, and a screen reader hears it there, as it did.
            await expect(bar.getByText('Game in play')).toHaveCSS('position', 'absolute');
            await expect(bar.getByText('Game in play')).toHaveCSS('clip-path', 'inset(50%)');
            await expect(bar.getByRole('heading', { level: 1 })).toHaveAccessibleName(
                'Game in play'
            );
        });

    for (const twice of [false, true])
        test(`wraps the longest name beside Rules in ${kind} at 320 wide${twice ? ' with twice the text' : ''}`, async ({
            page,
        }) => {
            const longest = 'Wolfeschlegelsteinhausenberger';
            await page.setViewportSize({ width: 320, height: 568 });
            await openRound(page, kind, longest);
            const bar = page.getByRole('banner');
            const name = bar.getByText(longest, { exact: true });
            const rules = bar.getByRole('button', { name: 'Rules' });
            await expect(rules).toBeVisible();
            await expect(name).toBeVisible();
            if (twice) await doubleTheText(page, rules, 'width');
            const [one, other] = [await name.boundingBox(), await rules.boundingBox()];
            if (!one || !other) throw new Error('The bar draws no name or no Rules.');
            expect(one.x + one.width).toBeLessThanOrEqual(other.x);
            expect(one.y).toBeLessThan(other.y + other.height);
            expect(other.y).toBeLessThan(one.y + one.height);
            expect(await name.evaluate((each) => each.scrollWidth - each.clientWidth)).toBe(0);
            expect(await splitWords(bar.getByText('Round 2', { exact: true }))).toEqual([]);
            expect(await strays(bar)).toEqual({ outside: 0, over: 0 });
            expect(await sidewaysScroll(page)).toBe(0);
        });
}

test('names the player over the title of a round being changed', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await openRound(page, 'flip-7', 'Ann', true);
    const heading = page.getByRole('heading', { level: 1, name: CHANGING });
    // The title is there twice, once for a screen reader and once under the name.
    await expect(heading.getByText('Ann', { exact: true })).toBeInViewport({ ratio: 1 });
    await expect(heading.getByText(CHANGING).last()).toBeInViewport({ ratio: 1 });
    // The title names the round there, so the header does not name it again.
    await expect(page.getByText('Now scoring', { exact: true })).toHaveCount(1);
});
