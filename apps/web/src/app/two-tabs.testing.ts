import { vi } from 'vitest';

import type { SavedGame } from '../store/format.js';
import type { Store } from '../store/store.js';
import { appLine } from './render.testing.js';

/*
 * What the tests of a game open in two tabs share: the other tab, which is a store of its own over
 * the page's database, what the page shows and says, and the moment in which a press is ignored.
 */

/** Saves the game with a change to it, as another tab does over the copy stored. */
export const changeElsewhere = async (
    open: () => Promise<Store>,
    change: (now: SavedGame) => Partial<SavedGame>
): Promise<SavedGame> => {
    const store = await open();
    const now = await store.game('g-1');
    if (now === null) throw new Error('The game is not stored.');
    const changed = new Date(Date.parse(now.changed) + 60_000).toISOString();
    const next = { ...now, ...change(now), changed };
    if ((await store.saveGame(next, now.changed)) !== null) throw new Error('It was not saved.');
    store.close();
    return next;
};

/** Discards the game, as another tab does. */
export const discardElsewhere = async (open: () => Promise<Store>): Promise<void> => {
    const store = await open();
    const now = await store.game('g-1');
    await store.removeGame('g-1', now?.changed ?? null);
    store.close();
};

/** The game as it is stored. */
export const storedNow = async (open: () => Promise<Store>): Promise<SavedGame | null> => {
    const store = await open();
    const game = await store.game('g-1');
    store.close();
    return game;
};

/** What the frame's toast shows, or an empty string where none does. */
export const toastNow = (): string =>
    document.querySelector('.dk-app-toast [data-shown] .dk-toast-message')?.textContent ?? '';

/** Every message the frame's toast shows from now on, in the order shown, each once in a row. */
export const toldFromNow = (): string[] => {
    const told: string[] = [];
    new MutationObserver(() => {
        const words = toastNow();
        if (words !== '' && words !== told.at(-1)) told.push(words);
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
    return told;
};

/** Every message the screen's status line adds from now on, in the order added. */
export const heardFromNow = (): string[] => {
    const added: string[] = [];
    new MutationObserver((changes) => {
        for (const change of changes)
            for (const node of change.addedNodes) added.push(node.textContent ?? '');
    }).observe(appLine(), { childList: true });
    return added;
};

/**
 * Gives a way to let the moment go by in which a press is ignored after another tab's copy lands,
 * by moving on the clock it is told by.
 */
export const heldClock = (): ((by?: number) => void) => {
    const real = performance.now.bind(performance);
    let on = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => real() + on);
    return (by = 1000) => {
        on += by;
    };
};
