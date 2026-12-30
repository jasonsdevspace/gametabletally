import { THEME_KEY } from '@jasonsdevspace/design-kit/theme';

import { hrefOf } from '../src/routes.js';
import { buildGame, hand, openSaved, playersNamed } from './games.js';
import { audit, expect, test } from './support.js';

/*
 * The dark theme on the screens a table looks at through a game: a round of Flip 7 being entered, a
 * round of Wizard as its bids are set and as its hand is played, and a recap, each audited with
 * nothing open over it.
 */

const IDS = ['ann', 'ben', 'cat'];

const FLIP = [12, 11, 10, 9, 8, 7, 6];

const SCREENS = [
    {
        what: 'a round of Flip 7',
        address: hrefOf('game', 'g-1'),
        shown: 'Ann',
        // Ann's second hand, so the keys she holds and what she had before are drawn.
        game: () =>
            buildGame({ game: 'flip-7', players: IDS }, async (model) => {
                for (const one of [hand([3]), hand([4]), hand([5])]) await model.enter('g-1', one);
                await model.saveRound('g-1');
                await model.hold('g-1', hand([9], ['+4']));
            }),
    },
    {
        what: 'the bids of a round of Wizard',
        address: hrefOf('game', 'g-1'),
        shown: 'Round 1 of 20',
        game: () => buildGame({ game: 'wizard', players: IDS }),
    },
    {
        what: 'the hand of a round of Wizard',
        address: hrefOf('game', 'g-1'),
        shown: 'The bids, while the hand is played',
        game: () =>
            buildGame({ game: 'wizard', players: IDS }, (model) =>
                model.enterAll(
                    'g-1',
                    IDS.map((player) => ({ step: { part: 'bid', player }, value: 0 }))
                )
            ),
    },
    {
        what: 'a recap',
        address: hrefOf('recap', 'g-1'),
        shown: 'Ann wins with 229.',
        game: () =>
            buildGame({ game: 'flip-7', players: IDS }, async (model) => {
                for (const round of [
                    [hand(FLIP, ['x2', '+10']), hand([3]), hand([1])],
                    [hand(FLIP), hand([4]), hand([1])],
                ]) {
                    for (const one of round) await model.enter('g-1', one);
                    await model.saveRound('g-1');
                }
            }),
    },
];

for (const { what, address, shown, game } of SCREENS)
    test(`passes the axe audit on ${what} in the dark theme`, async ({ page }) => {
        await page.addInitScript((key) => {
            localStorage.setItem(key, 'dark');
        }, THEME_KEY);
        await openSaved(page, address, {
            games: [await game()],
            players: playersNamed(['Ann', 'Ben', 'Cat']),
        });
        await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
        await expect(page.getByRole('main').getByText(shown, { exact: true })).toBeVisible();
        await audit(page);
    });
