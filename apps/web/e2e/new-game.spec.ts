import { GAMES } from '@gametabletally/scoring';
import { THEME_KEY } from '@jasonsdevspace/design-kit/theme';

import { hrefOf, newGameOf } from '../src/routes.js';
import { openAt, openSaved, playersNamed, savedGame } from './games.js';
import {
    audit,
    doubleTheText,
    expect,
    messages,
    type Page,
    sidewaysScroll,
    smallTargets,
    tabTo,
    test,
} from './support.js';

/*
 * The new game screen, as deployed: a game of each kind started from the start screen's link, the
 * seats reordered by keyboard and by touch, a seat's name on one line with its buttons beside it,
 * or under it at twice the text size on a phone, a refused name taking focus to its field, a
 * removed seat put back from the toast, the start button off until the game takes the players
 * seated, and the screen audited on a desktop and a phone profile in each theme.
 */

const NAMES = ['Ann', 'Ben', 'Cat', 'Dan'];

const nameField = (page: Page) => page.getByRole('textbox', { name: "A new player's name" });

/** Types a name and adds it, by the keyboard's Enter, as a phone's Done key does. */
const addByName = async (page: Page, name: string) => {
    await nameField(page).fill(name);
    await nameField(page).press('Enter');
    await expect(nameField(page)).toHaveValue('');
};

const seated = (page: Page) =>
    page.getByRole('list', { name: 'Players, in seat order' }).locator('.dk-row-title');

/** The new game screen with saved players, from the start screen's link for a game. */
const fromTheLink = async (page: Page, game: string) => {
    await openSaved(page, hrefOf('play'), { players: playersNamed(NAMES) });
    await page.locator(`a[data-game="${game}"]`).click();
    await expect(page).toHaveURL(newGameOf(game));
    await expect(page.getByRole('group', { name: 'Saved players' })).toBeVisible();
};

for (const game of GAMES)
    test(`starts a game of ${game.name} from the start screen, with the players typed`, async ({
        page,
    }) => {
        await page.goto(newGameOf(game.id));
        await expect(page.locator('html')).toHaveAttribute('data-ready', 'true');
        await expect(page.getByRole('radio', { name: new RegExp(`^${game.name}`) })).toBeChecked();
        const start = page.getByRole('region', { name: 'Actions' }).getByRole('button', {
            name: 'Start the game',
        });
        for (const name of NAMES.slice(0, game.minPlayers)) {
            await expect(start).toHaveAttribute('aria-disabled', 'true');
            await addByName(page, name);
        }
        await expect(seated(page)).toHaveText(NAMES.slice(0, game.minPlayers));
        await expect(start).not.toHaveAttribute('aria-disabled');
        await audit(page);
        await start.click();
        await expect(page).toHaveURL(/\/game\/\?id=[\w-]+$/);
        // The start screen now offers the new game to continue, at the first seat's turn, or at
        // the bids of a game whose round takes every player's bid on one screen.
        await openAt(page, hrefOf('play'));
        await expect(page.getByRole('heading', { name: 'Game in play' })).toBeVisible();
        await expect(page.getByText(game.name, { exact: true }).first()).toBeVisible();
        await expect(page.getByText(/^(Ann's score|The bids) (is|are) next\.$/)).toBeVisible();
    });

test('says how many the game takes beside the start button, tied to it', async ({ page }) => {
    await fromTheLink(page, 'wizard');
    const start = page.getByRole('button', { name: 'Start the game' });
    await expect(start).toHaveAccessibleDescription('Wizard takes 3 players or more. Add 3 more.');
    await page.getByRole('button', { name: 'Add Ann' }).click();
    await expect(start).toHaveAccessibleDescription('Wizard takes 3 players or more. Add 2 more.');
    // Forced, since Playwright waits for an off button to come on, and a press must do nothing.
    await start.click({ force: true });
    await expect(page).toHaveURL(newGameOf('wizard'));
});

test('adds players and reorders their seats by keyboard, keeping focus on the button and saying each new place', async ({
    page,
}) => {
    await fromTheLink(page, 'skyjo');
    for (const [at, name] of ['Ann', 'Ben', 'Cat'].entries()) {
        await tabTo(page, page.getByRole('button', { name: `Add ${name}` }));
        await page.keyboard.press('Enter');
        await expect(seated(page)).toHaveCount(at + 1);
    }
    const down = page.getByRole('button', { name: 'Move Ann down' });
    await tabTo(page, down, 'Shift+Tab');
    await page.keyboard.press('Enter');
    await expect(seated(page)).toHaveText(['Ben', 'Ann', 'Cat']);
    await expect(down).toBeFocused();
    await page.keyboard.press('Space');
    await expect(seated(page)).toHaveText(['Ben', 'Cat', 'Ann']);
    // Ann is last, so Move Ann down is off, and focus goes to the way back up rather than leave
    // the seat.
    await expect(down).toHaveAttribute('aria-disabled', 'true');
    await expect(page.getByRole('button', { name: 'Move Ann up' })).toBeFocused();
    await expect(messages(page)).toHaveText(['Ann moves to seat 3.']);
});

test('offers the last table first, and everyone past the first 12 from a button by keyboard', async ({
    page,
}) => {
    const names = Array.from({ length: 16 }, (_, at) => `Player ${String(at + 10)}`);
    const players = playersNamed(names);
    const table = [players[14], players[3], players[9]].flatMap((one) => one?.id ?? []);
    await openSaved(page, newGameOf('skyjo'), {
        players,
        games: [savedGame({ game: 'skyjo', players: table })],
    });
    const saved = page.getByRole('group', { name: 'Saved players' }).getByRole('button');
    await expect(saved).toHaveCount(12);
    for (const [at, name] of ['Add Player 24', 'Add Player 13', 'Add Player 19'].entries())
        await expect(saved.nth(at)).toHaveAccessibleName(name);

    const more = page.getByRole('button', { name: 'Everyone else, A to Z' });
    await tabTo(page, more);
    await expect(more).toHaveAttribute('aria-expanded', 'false');
    await page.keyboard.press('Enter');
    await expect(more).toHaveAttribute('aria-expanded', 'true');
    await expect(more).toBeFocused();
    await audit(page);
    const others = page.getByRole('group', { name: 'Everyone else, A to Z' }).getByRole('button');
    await expect(others).toHaveCount(4);
    await page.keyboard.press('Tab');
    await expect(others.first()).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(seated(page)).toHaveCount(1);
    await expect(others).toHaveCount(3);
    await expect(others.first()).toBeFocused();
    await expect(saved).toHaveCount(12);
});

test("draws a seat button's icon at the kit's icon-only size, growing with the text", async ({
    page,
}) => {
    await fromTheLink(page, 'skyjo');
    await page.getByRole('button', { name: 'Add Ann' }).click();
    const icon = page.getByRole('button', { name: 'Remove Ann' }).locator('svg');
    const before = (await icon.boundingBox())?.width ?? 0;
    // An icon-only button draws its icon at 1.25rem, 20px at the default text size.
    expect(before).toBeCloseTo(20, 0);
    await doubleTheText(page, icon, 'width');
    expect(((await icon.boundingBox())?.width ?? 0) / before).toBeLessThan(2.1);
});

/** Where a seat's name, its place and its first button are drawn, by the lines the text takes. */
const seatDrawn = (page: Page) =>
    page
        .getByRole('list', { name: 'Players, in seat order' })
        .locator('.dk-row')
        .first()
        .evaluate((row) => {
            const lines = (selector: string) => {
                const part = row.querySelector(selector);
                if (part === null) throw new Error(`The seat has no ${selector}.`);
                const range = document.createRange();
                range.selectNodeContents(part);
                const rects = [...range.getClientRects()].filter((rect) => rect.width > 0);
                if (rects.length === 0) throw new Error(`The seat's ${selector} draws no text.`);
                return {
                    lines: new Set(rects.map((rect) => Math.round(rect.top))).size,
                    bottom: Math.max(...rects.map((rect) => rect.bottom)),
                };
            };
            const button = row.querySelector('button');
            if (button === null) throw new Error('The seat has no buttons.');
            return {
                name: lines('.dk-row-title'),
                seat: lines('.dk-row-detail'),
                firstButton: button.getBoundingClientRect().top,
            };
        });

test("keeps a seat's name on one line on a phone, its buttons beside it and under it at twice the text size", async ({
    page,
}) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await fromTheLink(page, 'skyjo');
    await page.getByRole('button', { name: 'Add Ann' }).click();
    // At the default size the buttons sit beside the name, so a seat takes one row's height.
    const usual = await seatDrawn(page);
    expect(usual.name.lines).toBe(1);
    expect(usual.firstButton).toBeLessThan(usual.name.bottom);
    await doubleTheText(page, seated(page).first(), 'height');
    // The name and its seat each read across on one line, rather than down the screen a letter at
    // a time, and the seat's buttons start below them both.
    const doubled = await seatDrawn(page);
    expect(doubled.name.lines).toBe(1);
    expect(doubled.seat.lines).toBe(1);
    expect(doubled.firstButton).toBeGreaterThanOrEqual(doubled.seat.bottom - 1);
    // At twice the text size the seats sit below the fold, so the check scrolls down to them.
    const remove = page.getByRole('button', { name: 'Remove Ann' });
    await remove.scrollIntoViewIfNeeded();
    await expect(remove).toBeInViewport({ ratio: 1 });
    expect(await sidewaysScroll(page)).toBe(0);
});

test('moves focus to the name field when the Add button is refused, the field described by why', async ({
    page,
}) => {
    await fromTheLink(page, 'skyjo');
    await page.getByRole('button', { name: 'Add Ann' }).click();
    await nameField(page).fill('ann');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(nameField(page)).toBeFocused();
    await expect(nameField(page)).toHaveAttribute('aria-invalid', 'true');
    await expect(nameField(page)).toHaveAccessibleDescription(/Ann has a seat already\./);
    // The kit says the field's name and its error, since a screen reader may read the error late.
    await expect(messages(page)).toHaveText([
        'Ann takes seat 1.',
        "A new player's name: Error: Ann has a seat already.",
    ]);
    await audit(page);
});

test('puts a removed seat back in the seat it left, from the toast', async ({ page }) => {
    await fromTheLink(page, 'skyjo');
    for (const name of ['Ann', 'Ben', 'Cat'])
        await page.getByRole('button', { name: `Add ${name}` }).click();
    await page.getByRole('button', { name: 'Remove Ben' }).click();
    await expect(seated(page)).toHaveText(['Ann', 'Cat']);
    await expect(page.locator('.dk-app-toast').getByRole('log')).toContainText(
        'Ben is off the seats.'
    );
    await audit(page);
    await page.locator('.dk-app-toast').getByRole('button', { name: 'Undo' }).click();
    await expect(seated(page)).toHaveText(['Ann', 'Ben', 'Cat']);
    await expect(messages(page)).toHaveText(['Ben takes seat 2 again.']);
});

test('reorders the seats by touch', async ({ page }, info) => {
    test.skip(info.project.name !== 'phone', 'A tap needs a touch screen.');
    await fromTheLink(page, 'skyjo');
    for (const name of ['Ann', 'Ben'])
        await page.getByRole('button', { name: `Add ${name}` }).tap();
    await page.getByRole('button', { name: 'Move Ben up' }).tap();
    await expect(seated(page)).toHaveText(['Ben', 'Ann']);
    await page.getByRole('button', { name: 'Remove Ben' }).tap();
    await expect(seated(page)).toHaveText(['Ann']);
});

for (const theme of ['light', 'dark'] as const)
    test(`passes the axe audit and the target size check with seats, in the ${theme} theme`, async ({
        page,
    }) => {
        await page.addInitScript(
            ([key, value]) => {
                localStorage.setItem(key, value);
            },
            [THEME_KEY, theme] as const
        );
        await fromTheLink(page, 'flip-7');
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
        await page.getByRole('button', { name: 'Add Ann' }).click();
        await page.getByRole('button', { name: 'Add Ben' }).click();
        await addByName(page, '');
        await expect(page.getByText("Enter the player's name.")).toBeVisible();
        await audit(page);
        expect(await smallTargets(page)).toEqual([]);
        // Move and remove are at least the kit's target, 2.75rem, in the frame.
        for (const name of ['Move Ann down', 'Remove Ann']) {
            const box = await page.getByRole('button', { name }).boundingBox();
            expect(Math.min(box?.width ?? 0, box?.height ?? 0), name).toBeGreaterThanOrEqual(44);
        }
    });
