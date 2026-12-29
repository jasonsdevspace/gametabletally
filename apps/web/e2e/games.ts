import { IDBFactory } from 'fake-indexeddb';

import { hand, player, playersNamed, savedGame } from '../src/app/saved-games.testing.js';
import { openPlay } from '../src/play/play.js';
import type { SavedGame, SavedPlayer } from '../src/store/format.js';
import { openStore } from '../src/store/store.js';
import { expect, type Page, seed } from './support.js';

/*
 * What the browser tests over saved games start from: the players, the hands and a saved game with
 * the fields every one has filled in, which the screen tests share, a game the app's own model
 * builds, and the way a page is opened over them, which waits until the app runs it. The game a
 * test plays is built in the test's own file.
 */

export { hand, player, playersNamed, savedGame };

type Model = ReturnType<typeof openPlay>;
type NewGame = Parameters<Model['start']>[0];

/**
 * A clock that moves on a second at each reading from a fixed start, so a built game's dates are
 * fixed.
 */
const fixedClock = () => {
    let at = Date.parse('2026-11-14T10:00:00Z');
    return () => {
        at += 1000;
        return new Date(at).toISOString();
    };
};

/**
 * A game built by the app's own model, as the steps given leave it: a new game is started and
 * handed to `play`, which drives it, and what the model saved is returned. `savedGame` is for a test
 * that sets the rounds and the draft itself.
 */
export const buildGame = async (
    given: Pick<NewGame, 'game' | 'players'> & Partial<NewGame>,
    play: (model: Model) => Promise<void> = () => Promise.resolve()
): Promise<SavedGame> => {
    const game: NewGame = { id: 'g-1', rules: 1, options: {}, ...given };
    const store = await openStore(new IDBFactory(), 'seed');
    // Built outside the browser, where nothing is counted.
    const model = openPlay(store, fixedClock(), undefined, () => undefined);
    await model.start(game);
    await play(model);
    const built = await store.game(game.id);
    store.close();
    if (!built) throw new Error(`The model saved no game ${game.id}.`);
    return built;
};

/** What the phone holds before a page is opened. */
interface OnThePhone {
    readonly games?: readonly SavedGame[];
    readonly players?: readonly SavedPlayer[];
}

/** Waits until the app runs the page, so a press or a key is heard. */
export const ready = (page: Page): Promise<void> =>
    expect(page.locator('html')).toHaveAttribute('data-ready', 'true');

/** Opens a page at an address and waits until the app runs it. */
export const openAt = async (page: Page, address: string): Promise<void> => {
    await page.goto(address);
    await ready(page);
};

/**
 * Saves games and players on the phone, and leaves the page on the website's front page. For a test
 * with something to do before the page it is about opens. Every other test uses `openSaved`.
 */
export const saveOnPhone = async (
    page: Page,
    { games = [], players = [] }: OnThePhone
): Promise<void> => {
    await page.goto('/');
    await seed(page, games, players);
};

/** Opens a page at an address over saved games and players, and waits until the app runs it. */
export const openSaved = async (page: Page, address: string, saved: OnThePhone): Promise<void> => {
    await saveOnPhone(page, saved);
    await openAt(page, address);
};
