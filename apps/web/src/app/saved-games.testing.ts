import { IDBFactory } from 'fake-indexeddb';

import type { SavedGame, SavedPlayer } from '../store/format.js';
import { openStore, type Store } from '../store/store.js';

/*
 * What the tests over saved games start from: the players, the hands, a saved game with the fields
 * every one has filled in, and a database in memory that holds them. The browser tests take the
 * first three from here too. The game a test plays is built in the test's own file.
 */

/** A saved player, added on the first of the month and not removed unless the test says so. */
export const player = (
    id: string,
    name: string,
    given: Partial<Pick<SavedPlayer, 'added' | 'removed'>> = {}
): SavedPlayer => ({ id, name, added: '2026-11-01T10:00:00Z', removed: false, ...given });

/** A saved player for each name, in order, whose id is the name in small letters. */
export const playersNamed = (names: readonly string[]): SavedPlayer[] =>
    names.map((name) => player(name.toLowerCase(), name));

/** A hand of Flip 7 that did not bust. */
export const hand = (numbers: readonly number[], modifiers: readonly string[] = []) => ({
    numbers,
    modifiers,
    bust: false,
});

/** A game as the store keeps it, with no round saved and none being entered unless they are given. */
export const savedGame = (
    given: Pick<SavedGame, 'game' | 'players'> & Partial<SavedGame>
): SavedGame => ({
    id: 'g-1',
    rules: 1,
    options: {},
    rounds: [],
    draft: null,
    started: '2026-11-14T10:00:00Z',
    changed: '2026-11-14T10:00:00Z',
    ...given,
});

/** What a database in memory holds, Ann, Ben and Cat unless other players are given. */
interface Holding {
    readonly players?: readonly SavedPlayer[];
    readonly games?: readonly SavedGame[];
    /** Anything more to put in the store before it is let go, such as a game the model starts. */
    readonly fill?: (store: Store) => Promise<void>;
}

/** A database in memory of its own, filled and closed, and a way to open it as a screen does. */
export const filledDatabase = async ({
    players = playersNamed(['Ann', 'Ben', 'Cat']),
    games = [],
    fill,
}: Holding = {}) => {
    const factory = new IDBFactory();
    const store = await openStore(factory);
    for (const one of players) await store.savePlayer(one);
    for (const game of games) await store.saveGame(game, null);
    await fill?.(store);
    store.close();
    return { factory, open: () => openStore(factory) };
};
