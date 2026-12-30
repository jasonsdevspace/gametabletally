import { ENTRY_FILES, NOT_FOUND_SCREEN_FILE, SCREEN_FILES } from '../src/own-files.js';
import { hrefOf } from '../src/routes.js';
import type { SavedGame } from '../src/store/format.js';
import { scriptOf } from './built.js';
import { openAt, openSaved, playersNamed, savedGame, saveOnPhone } from './games.js';
import { audit, expect, messages, type Page, test } from './support.js';

/*
 * Each screen's code loads when the screen is first opened: a game loads its own round entry and
 * fetches the scores ahead, a screen whose file is still on its way holds its place, and one whose
 * file has gone from the server offers the reload that brings the newer version.
 */

const PLAYERS = playersNamed(['Ann', 'Ben', 'Cat']);

/** A game of the kind given, at the first seat of its first round. */
const game = (kind: 'flip-7' | 'skyjo' | 'wizard'): SavedGame =>
    savedGame({
        game: kind,
        players: ['ann', 'ben', 'cat'],
        draft: {
            index: 0,
            round: { entries: {}, out: [] },
            step: { part: kind === 'wizard' ? 'bid' : 'entry', player: 'ann' },
        },
    });

/** Every script the page asks for from now on, by its address. */
const scriptsAskedFor = (page: Page): string[] => {
    const asked: string[] = [];
    page.on('request', (request) => {
        if (request.resourceType() === 'script') asked.push(new URL(request.url()).pathname);
    });
    return asked;
};

const tab = (page: Page, name: string) =>
    page.getByRole('navigation', { name: 'Sections' }).getByRole('link', { name, exact: true });

/** The start screen of the app, taken over, with the players saved. */
const openPlay = (page: Page) => openSaved(page, hrefOf('play'), { players: PLAYERS });

for (const kind of ['flip-7', 'skyjo', 'wizard'] as const)
    test(`loads only the round entry of a game of ${kind}, and fetches the scores as it opens`, async ({
        page,
    }) => {
        // What is asked for is heard from the page this is about, not the one before it.
        await saveOnPhone(page, { games: [game(kind)], players: PLAYERS });
        const asked = scriptsAskedFor(page);
        await openAt(page, hrefOf('game', 'g-1'));
        await expect.poll(() => asked).toContain(scriptOf(ENTRY_FILES[kind]));
        await expect.poll(() => asked).toContain(scriptOf(SCREEN_FILES.scores));
        for (const other of Object.values(ENTRY_FILES).filter((file) => file !== ENTRY_FILES[kind]))
            expect(asked).not.toContain(scriptOf(other));
    });

test('fetches the game in play and its round entry as the start screen offers it', async ({
    page,
}) => {
    await saveOnPhone(page, { games: [game('skyjo')], players: PLAYERS });
    const asked = scriptsAskedFor(page);
    await openAt(page, hrefOf('play'));
    await expect(page.getByRole('link', { name: /^Continue the game/ })).toBeVisible();
    await expect.poll(() => asked).toContain(scriptOf(SCREEN_FILES.game));
    await expect.poll(() => asked).toContain(scriptOf(ENTRY_FILES.skyjo));
});

test('holds a screen whose code is on its way with its title and a loading line, then moves focus to it', async ({
    page,
}) => {
    let release = (): void => undefined;
    const held = new Promise<void>((resolve) => {
        release = resolve;
    });
    await page.route(`**${scriptOf(SCREEN_FILES.history)}`, async (route) => {
        await held;
        await route.continue();
    });
    // The route is in place before the page loads, since a page with no worker loads
    // every screen's code once it has loaded.
    await openPlay(page);
    await tab(page, 'History').click();
    const loading = page.locator('main [aria-busy="true"] .dk-loading');
    await expect(loading).toHaveText('Loading the screen.');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('History');
    await expect(loading).toBeVisible();
    await audit(page);
    release();
    await expect(page.locator('main [aria-busy="true"]')).toHaveCount(0);
    await expect(page.locator('#main')).toBeFocused();
});

test('holds the page for an unknown address with its title and a loading line until its code is in', async ({
    page,
}) => {
    let release = (): void => undefined;
    const held = new Promise<void>((resolve) => {
        release = resolve;
    });
    await page.route(`**${scriptOf(NOT_FOUND_SCREEN_FILE)}`, async (route) => {
        await held;
        await route.continue();
    });
    await openAt(page, hrefOf('start'));
    // No link in the app leads to such an address, so the move is made as Back would make it.
    await page.evaluate(() => {
        history.pushState(null, '', '/no-such-page/');
        dispatchEvent(new PopStateEvent('popstate'));
    });
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Page not found');
    await expect(page.locator('main [aria-busy="true"] .dk-loading')).toHaveText(
        'Loading the page.'
    );
    release();
    await expect(page.getByRole('main').getByRole('img', { name: /4, 0, 4/ })).toBeVisible();
    await expect(page.locator('main [aria-busy="true"]')).toHaveCount(0);
});

test('says a round is loading where its file is slow, then draws it', async ({ page }) => {
    let release = (): void => undefined;
    const held = new Promise<void>((resolve) => {
        release = resolve;
    });
    await saveOnPhone(page, { games: [game('skyjo')], players: PLAYERS });
    await page.route(`**${scriptOf(ENTRY_FILES.skyjo)}`, async (route) => {
        await held;
        await route.continue();
    });
    await openAt(page, hrefOf('game', 'g-1'));
    await expect(page.getByRole('main').getByText('Loading the round.')).toBeVisible();
    release();
    await expect(page.locator('main .gtt-game')).toBeVisible();
});

test("says so where a round's file did not load, and draws the round on the next try", async ({
    page,
}) => {
    let refusing = true;
    await saveOnPhone(page, { games: [game('skyjo')], players: PLAYERS });
    await page.route(`**${scriptOf(ENTRY_FILES.skyjo)}`, async (route) => {
        if (refusing) await route.fulfill({ status: 404, body: 'Not found' });
        else await route.continue();
    });
    await openAt(page, hrefOf('game', 'g-1'));
    await expect(page.getByText('This screen could not be shown.')).toBeVisible();
    refusing = false;
    await page.locator('.dk-toast').getByRole('button', { name: 'Reload' }).click();
    await expect(page.locator('main .gtt-game')).toBeVisible();
});

test('offers a reload where a screen asks for a file the newer version took off the server', async ({
    page,
}) => {
    await page.route(`**${scriptOf(SCREEN_FILES.history)}`, (route) =>
        route.fulfill({ status: 404, body: 'Not found' })
    );
    // The route is in place before the page loads, since a page with no worker loads
    // every screen's code once it has loaded.
    await openPlay(page);
    await tab(page, 'History').click();
    await expect(page.getByText('This screen could not be shown.')).toBeVisible();
    const toast = page.locator('.dk-toast');
    await expect(toast).toContainText(
        'This screen could not load. Reload this page to keep scoring.'
    );
    // The page is titled as failed, by the screen's own boundary.
    await expect(page).toHaveTitle('Something went wrong, Game Table Tally');
    await expect(toast.getByRole('button', { name: 'Reload' })).toBeVisible();
});

test("loads a screen's file afresh on the next move once one load failed, and takes the reload away", async ({
    page,
}) => {
    let refusing = true;
    await page.route(`**${scriptOf(SCREEN_FILES.history)}`, async (route) => {
        if (refusing) await route.fulfill({ status: 404, body: 'Not found' });
        else await route.continue();
    });
    await openPlay(page);
    await tab(page, 'History').click();
    await expect(page.getByText('This screen could not be shown.')).toBeVisible();
    refusing = false;
    await tab(page, 'Play').click();
    await tab(page, 'History').click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('History');
    await expect(page.getByText('This screen could not be shown.')).toHaveCount(0);
    await expect(page.locator('main [aria-busy="true"]')).toHaveCount(0);
    await expect(page.locator('.dk-toast[data-shown]')).toHaveCount(0);
    await expect(page).toHaveTitle('History, Game Table Tally');
});

test("shows the error page with focus on it where the app's frame did not load from the website", async ({
    page,
}) => {
    await page.route(`**${scriptOf('src/app/AppFrame.tsx')}`, (route) =>
        route.fulfill({ status: 404, body: 'Not found' })
    );
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-ready', 'true');
    await page.getByRole('link', { name: 'Open the app' }).first().click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Something went wrong');
    await expect(page).toHaveTitle('Something went wrong, Game Table Tally');
    await expect(page.locator('#main')).toBeFocused();
});

test('keeps focus on the main region while a screen opened from a link in the body loads, and says so once the wait is long', async ({
    page,
}) => {
    let release = (): void => undefined;
    const held = new Promise<void>((resolve) => {
        release = resolve;
    });
    await page.route(`**${scriptOf(SCREEN_FILES.new)}`, async (route) => {
        await held;
        await route.continue();
    });
    // The route is in place before the page loads, since a page with no worker loads
    // every screen's code once it has loaded.
    await openPlay(page);
    await page.locator('a[data-game="flip-7"]').click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('New game');
    await expect(page.locator('#main')).toBeFocused();
    await expect(messages(page)).toHaveText(['Loading the screen.']);
    release();
    await expect(page.locator('main [aria-busy="true"]')).toHaveCount(0);
    await expect(page.locator('#main')).toBeFocused();
});
