import { changingRoundOf, hrefOf, inApp, ROUTES } from '../src/routes.js';
import { buildGame, openSaved, playersNamed } from './games.js';
import { doubleTheText, expect, splitWords, test } from './support.js';

/*
 * The bar at the top of the app's screens on a narrow phone at twice the text size, where the
 * mark, the title and the screen's action come to more than one row holds.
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
    Play: 'About',
    'Game in play': 'Rules',
    [CHANGING]: 'Rules',
    Player: 'All players',
};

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
            const boxes = await bar.evaluate((element) => {
                const edge = element.getBoundingClientRect();
                const parts = [...element.children].map((part) => part.getBoundingClientRect());
                return {
                    outside: parts.filter(
                        ({ left, right, top, bottom }) =>
                            left < edge.left ||
                            right > edge.right ||
                            top < edge.top ||
                            bottom > edge.bottom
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
            expect(boxes).toEqual({ outside: 0, over: 0 });
            expect(
                await page.locator('html').evaluate((root) => root.scrollWidth - root.clientWidth)
            ).toBe(0);
        });
