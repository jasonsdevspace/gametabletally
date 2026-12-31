import type { Locator } from '@playwright/test';

import { hrefOf } from '../src/routes.js';
import type { SavedGame } from '../src/store/format.js';
import { buildGame, openSaved, playersNamed, savedGame } from './games.js';
import {
    audit,
    expect,
    messages,
    type Page,
    sidewaysScroll,
    smallTargets,
    tabTo,
    test,
} from './support.js';

/*
 * The game in play, as deployed: a round of Flip 7 entered player by player on a phone by tapping
 * cards, with Bust taken back, the bonus named and the round saved after the last player, a hand
 * kept through a reload, a hand the rules refuse said in words beside the keys, every key at the
 * target, the score header's digits on the narrowest phone for totals of every length, and the
 * summary after each entry and each save, with its Undo, clear of the keys at twice the text size.
 */

const PLAYERS = playersNamed(['Ann', 'Ben', 'Cat']);

/** A game of Flip 7 or Skyjo with the rounds given saved, at the first seat of the next round. */
const game = (kind: 'flip-7' | 'skyjo', rounds: readonly unknown[] = []): SavedGame =>
    savedGame({
        game: kind,
        players: ['ann', 'ben', 'cat'],
        rounds,
        draft: {
            index: rounds.length,
            round: { entries: {}, out: [] },
            step: { part: 'entry', player: 'ann' },
        },
    });

const open = (page: Page, saved: SavedGame = game('flip-7')) =>
    openSaved(page, hrefOf('game', saved.id), { games: [saved], players: PLAYERS });

const key = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

const total = (page: Page) => page.locator('.gtt-digits');
const next = (page: Page) => page.getByRole('region', { name: 'Actions' }).getByRole('button');

test('enters a round of Flip 7 by tapping cards, player by player, and saves it after the last', async ({
    page,
}, info) => {
    test.skip(info.project.name !== 'phone', 'A round is entered on a phone.');
    await open(page);
    await expect(page.locator('.gtt-score-name')).toHaveText('Ann');
    for (const card of ['3', '7', '+4']) await key(page, card).click();
    await expect(total(page)).toHaveAccessibleName('14');
    await expect(page.locator('.gtt-score > .dk-muted')).toHaveText('14 this round.');
    await expect(key(page, '7')).toHaveAttribute('aria-pressed', 'true');
    await audit(page);
    await expect(next(page)).toHaveText('Next: Ben');
    await next(page).click();

    await expect(page.locator('.gtt-score-name')).toHaveText('Ben');
    await key(page, '5').click();
    await key(page, 'Bust').click();
    await expect(key(page, 'Bust')).toHaveAttribute('aria-pressed', 'true');
    await expect(key(page, 'Bust')).toHaveAccessibleDescription(
        'Ben bust, so nothing counts this round. Press Bust again to take it back.'
    );
    await expect(key(page, '5')).toHaveAttribute('aria-pressed', 'false');
    await expect(total(page)).toHaveAccessibleName('0');
    await audit(page);
    await key(page, 'Bust').click();
    await expect(key(page, 'Bust')).toHaveAttribute('aria-pressed', 'false');
    await key(page, 'Bust').click();
    await next(page).click();

    await expect(page.locator('.gtt-score-name')).toHaveText('Cat');
    for (const card of ['0', '1', '2', '3', '4', '5', '6']) await key(page, card).click();
    await expect(page.locator('.gtt-score > .dk-muted')).toHaveText(
        '36 this round, with 15 for 7 numbers.'
    );
    await expect(total(page)).toHaveAccessibleName('36');
    await expect(next(page)).toHaveText('Save the round');
    await next(page).click();

    // The next round opens at the first seat, with the saved round in the totals.
    await expect(page.locator('.gtt-score-name')).toHaveText('Ann');
    await expect(total(page)).toHaveAccessibleName('14');
    await expect(page.locator('.gtt-score > .dk-muted')).toHaveText(
        '14 before this round, and 0 this round.'
    );
});

test('comes back to the same player with the same cards after a reload', async ({ page }) => {
    await open(page);
    await next(page).click();
    await key(page, '9').click();
    await key(page, 'Times 2').click();
    // The header's total is worked out from what was kept, so it shows the hand is saved.
    await expect(total(page)).toHaveAccessibleName('18');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-ready', 'true');
    await expect(page.locator('.gtt-score-name')).toHaveText('Ben');
    await expect(key(page, '9')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('button', { name: 'Times 2' })).toHaveAttribute(
        'aria-pressed',
        'true'
    );
});

test('says in words beside the keys why a hand of eight numbers is refused, and holds the next player', async ({
    page,
}) => {
    await open(page);
    for (const card of ['0', '1', '2', '3', '4', '5', '6', '7']) await key(page, card).click();
    const why = 'A round ends at 7 numbers, so a hand holds no more. Take one off.';
    // The words beside the keys, apart from the status line, which says them too.
    const shown = page.getByRole('main').getByText(why);
    await expect(shown).toBeVisible();
    await expect(messages(page)).toHaveText(["Ann's total is 36.", why]);
    // The header keeps the last score the rules took, so a refusal never reads as nothing.
    await expect(total(page)).toHaveAccessibleName('36');
    await audit(page);
    await expect(page.getByRole('toolbar', { name: 'Number cards' })).toHaveAccessibleDescription(
        why
    );
    await expect(next(page)).toHaveAttribute('aria-disabled', 'true');
    await key(page, '7').click();
    await expect(shown).toHaveCount(0);
    await expect(next(page)).not.toHaveAttribute('aria-disabled', 'true');
});

test('draws every key at the target both ways on the narrowest phone, and the next player larger', async ({
    page,
}) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await open(page);
    // The round's keys are drawn once the game's entry has loaded, so every one is waited for.
    for (const [name, cards] of [
        ['Number cards', 13],
        ['Modifier cards', 6],
    ] as const)
        await expect(page.getByRole('toolbar', { name }).getByRole('button')).toHaveCount(cards);
    expect(await smallTargets(page)).toEqual([]);
    const main = await next(page).boundingBox();
    const card = await key(page, '0').boundingBox();
    expect(main?.height ?? 0).toBeGreaterThan(card?.height ?? 0);
});

for (const [kind, rounds, shown] of [
    ['flip-7', [], '0'],
    [
        'flip-7',
        [
            {
                entries: {
                    ann: { numbers: [12, 11], modifiers: ['x2'], bust: false },
                    ben: { numbers: [], modifiers: [], bust: true },
                    cat: { numbers: [], modifiers: [], bust: true },
                },
            },
        ],
        '46',
    ],
    [
        'flip-7',
        [
            {
                entries: {
                    ann: {
                        numbers: [12, 11, 10, 9, 8, 7, 6],
                        modifiers: ['x2', '+10'],
                        bust: false,
                    },
                    ben: { numbers: [], modifiers: [], bust: true },
                    cat: { numbers: [], modifiers: [], bust: true },
                },
            },
        ],
        '151',
    ],
    [
        'skyjo',
        [
            {
                entries: { ann: { total: -12 }, ben: { total: 40 }, cat: { total: 30 } },
                ender: 'ann',
            },
        ],
        'minus 12',
    ],
] as const)
    test(`fits a total of ${shown} in the score header on the narrowest phone`, async ({
        page,
    }) => {
        await page.setViewportSize({ width: 320, height: 640 });
        await open(page, game(kind, rounds));
        await expect(total(page)).toHaveAccessibleName(shown);
        const digits = await total(page).boundingBox();
        expect((digits?.x ?? 0) + (digits?.width ?? 0)).toBeLessThanOrEqual(320);
        expect(await sidewaysScroll(page)).toBe(0);
    });

test('keeps focus on the button for the next player as the turn moves on, and says who is next and the saved round', async ({
    page,
}) => {
    await open(page);
    await tabTo(page, next(page));
    await page.keyboard.press('Enter');
    await expect(page.locator('.gtt-score-name')).toHaveText('Ben');
    await expect(page.getByRole('button', { name: 'Next: Cat' })).toBeFocused();
    await expect(messages(page)).toHaveText(['Ben is next.']);
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: 'Save the round' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('.gtt-score-name')).toHaveText('Ann');
    await expect(page.locator('.dk-app-toast').getByRole('log')).toContainText('Round 1 saved.');
    await expect(page.getByRole('button', { name: 'Next: Ben' })).toBeFocused();
});

for (const kind of ['flip-7', 'skyjo'] as const)
    test(`keeps the keys of ${kind} still and in view as a message shows on a tall phone, in reach of a thumb`, async ({
        page,
    }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await open(page, game(kind));
        const main = page.getByRole('main');
        const over = () => main.evaluate((body) => body.scrollHeight - body.clientHeight);
        const keys = main.locator('.gtt-keys').first();
        const place = async () => {
            const box = await keys.boundingBox();
            return { ...box, end: (box?.y ?? 0) + (box?.height ?? 0) };
        };
        await expect(key(page, '5')).toBeVisible();
        const before = await place();
        expect(await over()).toBe(0);
        await key(page, '5').click();
        await next(page).click();
        // The mark gives the message its room, and sizes take a moment to land even under reduced
        // motion.
        await expect(page.locator('.dk-app')).toHaveAttribute('data-toast-rows', '1');
        await page.evaluate(() =>
            Promise.all(document.getAnimations().map(({ finished }) => finished))
        );
        // Nothing to scroll to, and the keys where the last player had them.
        expect(await over()).toBe(0);
        expect(await place()).toEqual(before);
        // The keys end a step or two above the message, and not behind it.
        const message = await page.locator('.dk-app-toast').boundingBox();
        const dock = await page.getByRole('region', { name: 'Actions' }).boundingBox();
        const gap = (message?.y ?? 0) - before.end;
        expect(gap).toBeGreaterThanOrEqual(0);
        expect(gap).toBeLessThan(48);
        // The room between the keys and the dock is at most a message of one row and a step or two.
        const row = await page.locator('.dk-toast').boundingBox();
        expect((dock?.y ?? 0) - before.end).toBeLessThan(48 + (row?.height ?? 0));
    });

for (const { width, text } of [
    { width: 390, text: 1 },
    { width: 320, text: 1 },
    { width: 320, text: 2 },
])
    test(`keeps the Skyjo keys still as a sum is typed and deleted, ${String(width)} pixels wide at ${String(text)} times the text size`, async ({
        page,
    }) => {
        // Tall enough at each size for the keys to stand at the foot of the round.
        await page.setViewportSize({ width, height: 1200 * text });
        await open(page, game('skyjo'));
        await page.addStyleTag({
            content: `html { font-size: ${String(text * 100)}% !important; }`,
        });
        const hint = page.locator('#entry-hint');
        await expect(hint).toHaveText("Type what Ann's cards add up to.");
        await expect(hint).toBeVisible();
        // Sizes take a moment to land even under reduced motion, and one can set off another.
        const place = async () => {
            await page.waitForFunction(() =>
                document.getAnimations().every(({ playState }) => playState === 'finished')
            );
            return key(page, '4').boundingBox();
        };
        const before = await place();

        await key(page, '4').click();
        await expect(hint).toHaveCount(0);
        await expect(next(page)).toHaveAccessibleDescription('');
        expect(await place()).toEqual(before);

        await key(page, 'Delete').click();
        await expect(hint).toBeVisible();
        await expect(next(page)).toHaveAccessibleDescription("Type what Ann's cards add up to.");
        expect(await place()).toEqual(before);
    });

test('keeps the Skyjo keys still as a sum is refused, where the reason fits in one line', async ({
    page,
}) => {
    await page.setViewportSize({ width: 600, height: 844 });
    await open(page, game('skyjo'));
    await expect(page.locator('#entry-hint')).toBeVisible();
    const before = await key(page, '9').boundingBox();
    for (const digit of ['9', '9', '9']) await key(page, digit).click();
    await expect(page.locator('#hand-why')).toHaveText(/^No hand comes to 999\./);
    await expect(page.locator('#hand-why')).toBeVisible();
    await expect(page.locator('#entry-hint')).toHaveCount(0);
    expect(await key(page, '9').boundingBox()).toEqual(before);
    await expect(next(page)).toHaveAccessibleDescription(/^No hand comes to 999\./);
});

test('leaves the Skyjo card values under the finger as the cards tapped in take a second row', async ({
    page,
}) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, game('skyjo'));
    await page.getByRole('tab', { name: 'Add it up for me' }).click();
    const pad = page.getByRole('toolbar', { name: 'Cards', exact: true });
    const value = (name: string) => pad.getByRole('button', { name, exact: true });
    for (const card of ['1', '2', '3', '4', '5', '6']) await value(card).click();
    const strip = page.locator('.gtt-strip');
    const rowBefore = await strip.boundingBox();
    const before = await value('7').boundingBox();
    await value('7').click();
    // The strip has taken its second row, and a second tap in the same place is still on the key.
    await expect
        .poll(async () => (await strip.boundingBox())?.height ?? 0)
        .toBeGreaterThan((rowBefore?.height ?? 0) * 1.5);
    const after = await value('7').boundingBox();
    expect(Math.abs((after?.y ?? 0) - (before?.y ?? 0))).toBeLessThan((before?.height ?? 0) / 2);
});

test('draws the six modifier cards in two even rows of three on the narrowest phone', async ({
    page,
}) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await open(page);
    const cards = page.getByRole('toolbar', { name: 'Modifier cards' }).getByRole('button');
    // The round's keys are drawn once the game's entry has loaded.
    await expect(cards).toHaveCount(6);
    const tops = await cards.evaluateAll((all) =>
        all.map((card) => Math.round(card.getBoundingClientRect().top))
    );
    expect(tops).toHaveLength(6);
    expect(tops.filter((top) => top === tops[0])).toHaveLength(3);
    expect(tops.filter((top) => top === tops[5])).toHaveLength(3);
});

test('opens the recap, with focus on it, when the last round of the game is saved', async ({
    page,
}) => {
    const bust = { numbers: [], modifiers: [], bust: true };
    await open(
        page,
        game('flip-7', [
            {
                entries: {
                    ann: {
                        numbers: [12, 11, 10, 9, 8, 7, 6],
                        modifiers: ['x2', '+10'],
                        bust: false,
                    },
                    ben: bust,
                    cat: bust,
                },
            },
        ])
    );
    for (const card of ['12', '11', '10', 'Times 2']) await key(page, card).click();
    await expect(total(page)).toHaveAccessibleName('217');
    await next(page).click();
    await key(page, 'Bust').click();
    await next(page).click();
    await key(page, 'Bust').click();
    await tabTo(page, next(page));
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(new RegExp(`\\${hrefOf('recap', 'g-1').replace('?', '\\?')}$`));
    await expect(page.locator('#main')).toBeFocused();
    await expect(page.locator('#main')).toHaveAccessibleName('Recap');
    await expect(page.getByText('This game of Flip 7 is over.')).toBeVisible();
    await expect(page.locator('.dk-app-toast').getByRole('log')).toContainText('Round 2 saved.');
});

const toast = (page: Page) => page.locator('.dk-app-toast');
const undo = (page: Page) => toast(page).getByRole('button', { name: 'Undo' });
/** The toast itself, which carries `data-shown` while it shows. */
const shownToast = (page: Page) => toast(page).locator('.dk-toast');

/** Enters a round of Flip 7 for Ann, Ben and Cat, with a doubled hand, a bust and the bonus. */
const enterRound = async (page: Page) => {
    for (const card of ['3', '7', 'Times 2']) await key(page, card).click();
    await next(page).click();
    await key(page, 'Bust').click();
    await next(page).click();
    for (const card of ['1', '2', '3', '4', '5', '6', '7']) await key(page, card).click();
    await expect(next(page)).toHaveText('Save the round');
};

test('says what each player scored as a round is saved, and Undo puts it back at the last player', async ({
    page,
}) => {
    await open(page);
    await enterRound(page);
    await next(page).click();
    await expect(page.locator('.gtt-score-name')).toHaveText('Ann');
    await expect(toast(page).getByRole('log')).toContainText(
        'Round 1 saved. Ann 20, x2 doubled the numbers. Ben 0, bust. Cat 43, 15 for 7 numbers.'
    );
    await audit(page);
    await undo(page).click();
    // The round is back as it was being entered, at Cat, with her hand as it stood.
    await expect(page.locator('.gtt-score-name')).toHaveText('Cat');
    await expect(total(page)).toHaveAccessibleName('43');
    await expect(key(page, '7')).toHaveAttribute('aria-pressed', 'true');
    await expect(next(page)).toHaveText('Save the round');
    await expect(shownToast(page)).not.toHaveAttribute('data-shown');
});

test("takes back a player's entry within a round with the same toast, at their hand as it stood", async ({
    page,
}) => {
    await open(page);
    for (const card of ['5', '+4']) await key(page, card).click();
    await next(page).click();
    await expect(page.locator('.gtt-score-name')).toHaveText('Ben');
    await expect(toast(page).getByRole('log')).toContainText("Ann's entry is in: 9.");
    // Undo is reached by the keyboard, back from the button just pressed, as any button is.
    await tabTo(page, undo(page), 'Shift+Tab');
    await page.keyboard.press('Enter');
    await expect(page.locator('.gtt-score-name')).toHaveText('Ann');
    await expect(key(page, '5')).toHaveAttribute('aria-pressed', 'true');
    await expect(key(page, '+4')).toHaveAttribute('aria-pressed', 'true');
});

test('keeps the summary until the next entry begins', async ({ page }) => {
    await open(page);
    await key(page, '5').click();
    await next(page).click();
    await expect(shownToast(page)).toHaveAttribute('data-shown');
    await key(page, '8').click();
    await expect(shownToast(page)).not.toHaveAttribute('data-shown');
    await expect(key(page, '8')).toHaveAttribute('aria-pressed', 'true');
});

test('draws the summary clear of the keys, the dock and the tab bar on the narrowest phone at twice the text size', async ({
    page,
}) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await open(page);
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    await enterRound(page);
    await next(page).click();
    await expect(shownToast(page)).toHaveAttribute('data-shown');
    // Each key, the dock and the tab bar, once scrolled to, is what a tap at its middle reaches,
    // with no part of the summary over it.
    const clear = async (name: string, others: Locator) => {
        for (const other of await others.all()) {
            await other.scrollIntoViewIfNeeded();
            const reached = await other.evaluate((element) => {
                const { x, y, width, height } = element.getBoundingClientRect();
                const top = document.elementFromPoint(x + width / 2, y + height / 2);
                return top !== null && (element === top || element.contains(top));
            });
            expect(reached, name).toBe(true);
        }
    };
    await clear('a key', page.locator('.gtt-game .dk-button-grid button'));
    await clear('the dock', page.getByRole('region', { name: 'Actions' }).getByRole('button'));
    await clear(
        'the tab bar',
        page.getByRole('navigation', { name: 'Sections' }).getByRole('link')
    );
    await undo(page).scrollIntoViewIfNeeded();
    await expect(undo(page)).toBeInViewport({ ratio: 1 });
});

test('takes the summary away as the next player moves on with no tap, so Undo takes back their entry', async ({
    page,
}) => {
    await open(page);
    for (const card of ['5', '+4']) await key(page, card).click();
    await next(page).click();
    await expect(toast(page).getByRole('log')).toContainText("Ann's entry is in: 9.");
    // Ben moves on without a card, which is his entry, so the summary now speaks of his.
    await next(page).click();
    await expect(page.locator('.gtt-score-name')).toHaveText('Cat');
    await expect(toast(page).getByRole('log')).toContainText("Ben's entry is in: 0.");
    await undo(page).click();
    await expect(page.locator('.gtt-score-name')).toHaveText('Ben');
    await expect(shownToast(page)).not.toHaveAttribute('data-shown');
});

/** Moves to the players' screen by the tab bar, as a visitor might between two hands. */
const toPlayers = async (page: Page) => {
    await page
        .getByRole('navigation', { name: 'Sections' })
        .getByRole('link', { name: 'Players' })
        .click();
    await expect(page).toHaveURL(new RegExp(hrefOf('players')));
};

test('keeps the summary and its Undo working on another screen of the app', async ({ page }) => {
    await open(page);
    await key(page, '5').click();
    await next(page).click();
    await expect(shownToast(page)).toHaveAttribute('data-shown');
    await toPlayers(page);
    await expect(shownToast(page)).toHaveAttribute('data-shown');
    await undo(page).click();
    await page.goBack();
    await expect(page.locator('.gtt-score-name')).toHaveText('Ann');
    await expect(key(page, '5')).toHaveAttribute('aria-pressed', 'true');
});

test("takes a summary offered on an earlier visit away as the round's next entry begins", async ({
    page,
}) => {
    await open(page);
    await key(page, '5').click();
    await next(page).click();
    await toPlayers(page);
    await page.goBack();
    await expect(page.locator('.gtt-score-name')).toHaveText('Ben');
    await expect(shownToast(page)).toHaveAttribute('data-shown');
    await key(page, '8').click();
    await expect(shownToast(page)).not.toHaveAttribute('data-shown');
});

test('makes the numbers and the modifiers one stop each, with the arrow keys moving between their cards', async ({
    page,
}) => {
    await open(page);
    const card = (name: string) => page.getByRole('button', { name, exact: true });
    await tabTo(page, card('Bust'));
    await page.keyboard.press('Tab');
    await expect(card('0')).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(card('1')).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(card('6')).toBeFocused();
    await page.keyboard.press('End');
    await expect(card('12')).toBeFocused();
    await page.keyboard.press('Home');
    await expect(card('0')).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');
    await expect(card('1')).toHaveAttribute('aria-pressed', 'true');
    // One Tab leaves the numbers for the modifiers, and one more leaves those for the dock.
    await page.keyboard.press('Tab');
    await expect(card('+2')).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(card('+4')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Scores' })).toBeFocused();
    // Back through the modifiers and into the numbers, focus lands on the card last reached in each.
    await page.keyboard.press('Shift+Tab');
    await expect(card('+4')).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(card('1')).toBeFocused();
    await audit(page);
});

test('keeps the cards that Bust turns off in the grid, one stop as before, and pressing one does nothing', async ({
    page,
}) => {
    await open(page);
    const card = (name: string) => page.getByRole('button', { name, exact: true });
    await tabTo(page, card('Bust'));
    await page.keyboard.press('Enter');
    await expect(card('Bust')).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Tab');
    await expect(card('0')).toBeFocused();
    await expect(card('0')).toHaveAttribute('aria-disabled', 'true');
    await page.keyboard.press('ArrowRight');
    await expect(card('1')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(card('1')).toHaveAttribute('aria-pressed', 'false');
    await page.keyboard.press('Tab');
    await expect(card('+2')).toBeFocused();
});

for (const last of ['entered', 'skipped'] as const)
    test(`says why a round past the most a game holds is not saved, with its last player ${last}`, async ({
        page,
    }) => {
        const bust = { numbers: [], modifiers: [], bust: true };
        const game = await buildGame({ game: 'flip-7', players: ['ann', 'ben', 'cat'] });
        const rounds = Array.from({ length: 200 }, () => ({
            entries: { ann: bust, ben: bust, cat: bust },
        }));
        await openSaved(page, hrefOf('game', 'g-1'), {
            games: [
                {
                    ...game,
                    rounds,
                    draft: {
                        index: 200,
                        round: { entries: {} },
                        step: { part: 'entry', player: 'ann' },
                    },
                },
            ],
            players: playersNamed(['Ann', 'Ben', 'Cat']),
        });
        const dock = page.getByRole('region', { name: 'Actions' });
        for (const next of ['Next: Ben', 'Next: Cat']) {
            await page.getByRole('button', { name: 'Bust', exact: true }).click();
            await dock.getByRole('button', { name: next }).click();
        }
        if (last === 'skipped')
            await page.getByRole('button', { name: 'Skip Cat this round' }).click();
        else {
            await page.getByRole('button', { name: 'Bust', exact: true }).click();
            await dock.getByRole('button', { name: 'Save the round' }).click();
        }
        const toast = page.locator('.dk-app-toast').getByRole('log');
        await expect(toast).toHaveText(
            'This game has 200 rounds, the most one can hold, so this round was not saved.'
        );
        await expect(toast).toBeInViewport({ ratio: 1 });

        // The round is let go, so an earlier one can still be corrected.
        await expect(page.locator('.gtt-score-name')).toHaveText('Ann');
        await dock.getByRole('link', { name: 'Scores' }).click();
        await expect(page.getByRole('button', { name: 'Change Round 201' })).toHaveCount(0);
        await page.getByRole('button', { name: 'Change Round 200' }).click();
        await expect(dock.getByRole('button', { name: /^Cancel/ })).toBeVisible();
    });
