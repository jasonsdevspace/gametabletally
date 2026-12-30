import { hrefOf, newGameOf } from '../src/routes.js';
import type { SavedGame } from '../src/store/format.js';
import { buildGame, hand, openSaved, player } from './games.js';
import { doubleTheText, expect, type Page, sidewaysScroll, test } from './support.js';

/*
 * The longest names the app takes, each one word, on the narrowest phone with twice the text: every
 * screen that shows a player's name fits its width.
 */

const PLAYERS = [
    player('ann', 'Wolfeschlegelsteinhausenberger'),
    player('ben', 'Hubertblainewolfeschlegelstein'),
    player('cat', 'Cat'),
];
const IDS = PLAYERS.map(({ id }) => id);

const flip7 = () => buildGame({ game: 'flip-7', players: IDS });
const finished = () =>
    buildGame({ game: 'flip-7', players: IDS }, async (model) => {
        for (let round = 0; round < 2; round += 1) {
            await model.enter('g-1', hand([12, 11, 10, 9, 8, 7], ['x2']));
            for (const low of [3, 4]) await model.enter('g-1', hand([low]));
            await model.saveRound('g-1');
        }
    });
const skipped = () =>
    buildGame({ game: 'flip-7', players: IDS }, (model) => model.setOut('g-1', ['ben']));
const skyjo = () => buildGame({ game: 'skyjo', players: IDS });
const ender = () =>
    buildGame({ game: 'skyjo', players: IDS }, async (model) => {
        for (const total of [5, 7, 9]) await model.enter('g-1', { total });
    });
const wizard = () => buildGame({ game: 'wizard', players: IDS });
const played = () =>
    buildGame({ game: 'wizard', players: IDS }, (model) =>
        model.enterAll(
            'g-1',
            IDS.map((one) => ({ step: { part: 'bid', player: one }, value: 0 }))
        )
    );
const tricks = async (page: Page) => {
    await page.getByRole('button', { name: 'Enter the tricks' }).click();
    await expect(page.getByRole('region', { name: 'Tricks taken' })).toBeVisible();
};
const seated = async (page: Page) => {
    for (const { name } of PLAYERS) await page.getByRole('button', { name: `Add ${name}` }).click();
};
const notAdded = async (page: Page) => {
    await seated(page);
    await page
        .getByRole('textbox', { name: "A new player's name" })
        .fill('Oberschlegelsteinhausenbergers');
    await page.getByRole('button', { name: 'Start the game' }).click();
};

for (const [what, address, game, shown, before] of [
    ['a round of Flip 7', hrefOf('game', 'g-1'), flip7, '.gtt-score-name'],
    ['a round with a player skipped', hrefOf('game', 'g-1'), skipped, '.gtt-game'],
    ['a round of Skyjo', hrefOf('game', 'g-1'), skyjo, '.gtt-score-name'],
    ['who ended a round of Skyjo', hrefOf('game', 'g-1'), ender, '[role="radiogroup"]'],
    ['the bids of a round of Wizard', hrefOf('game', 'g-1'), wizard, '.gtt-wizard'],
    ['the bids as a round of Wizard is played', hrefOf('game', 'g-1'), played, '.gtt-bids'],
    ['the tricks of a round of Wizard', hrefOf('game', 'g-1'), played, '.gtt-keys', tricks],
    ['the scores', hrefOf('scores', 'g-1'), flip7, 'table'],
    ['the recap', hrefOf('recap', 'g-1'), finished, 'table'],
    ['the history', hrefOf('history'), finished, '.dk-rows'],
    ['the start screen', hrefOf('play'), flip7, '.gtt-in-play'],
    ['a new game', newGameOf('skyjo'), null, '[data-saved]'],
    ['a new game with its players seated', newGameOf('skyjo'), null, 'ol', seated],
    ['a name typed and not added', newGameOf('skyjo'), null, '[role="alert"]', notAdded],
    ['the players', hrefOf('players'), null, '.dk-rows'],
    ["a player's page", hrefOf('player', 'ann'), null, '.dk-empty'],
] as const satisfies readonly (readonly [
    string,
    string,
    (() => Promise<SavedGame>) | null,
    string,
    ((page: Page) => Promise<void>)?,
])[])
    test(`fits the longest names on ${what}, on the narrowest phone with twice the text`, async ({
        page,
    }) => {
        await page.setViewportSize({ width: 320, height: 640 });
        await openSaved(page, address, {
            games: game === null ? [] : [await game()],
            players: PLAYERS,
        });
        await before?.(page);
        const names = page.locator('main, [aria-label="Actions"]').locator(shown).first();
        await expect(names).toContainText('schlegel');
        await doubleTheText(page, names, 'height');
        expect(await sidewaysScroll(page)).toBe(0);
    });
