import { expect, it } from 'vitest';

import type { Play } from '../play/play.js';
import type { Store } from '../store/store.js';
import { GamesProvider } from './games-provider.js';
import { WithGames, WithOpenedGame } from './opened-game.js';
import { act, render, screen, waitFor } from './render.testing.js';
import { filledDatabase, savedGame } from './saved-games.testing.js';

/* How a screen about one game reads it, and lets its database go once the screen is left. */

const GAME = savedGame({
    game: 'flip-7',
    players: ['ann', 'ben'],
    draft: { index: 0, round: { entries: {}, out: [] }, step: { part: 'entry', player: 'ann' } },
});

it('lets the database go only once a tap still being written when the screen is left is saved', async () => {
    window.history.replaceState(null, '', '/game/?id=g-1');
    const database = await filledDatabase({ games: [GAME] });
    // A store whose saves wait to be let through, and which says when it is closed.
    const seen: { release?: () => void; play?: Play } = {};
    const gate = new Promise<void>((resolve) => {
        seen.release = resolve;
    });
    const events: string[] = [];
    const open = async (): Promise<Store> => {
        const store = await database.open();
        return {
            ...store,
            saveGame: async (game, over) => {
                await gate;
                const standing = await store.saveGame(game, over);
                events.push('saved');
                return standing;
            },
            close: () => {
                events.push('closed');
                store.close();
            },
        };
    };
    const { unmount } = render(
        <WithOpenedGame open={open}>
            {(game) => {
                seen.play = game.play;
                return <p>Read</p>;
            }}
        </WithOpenedGame>
    );
    await screen.findByText('Read');
    const held = seen.play?.hold('g-1', { numbers: [8], modifiers: [], bust: false });
    unmount();
    await Promise.resolve();
    expect(events).toEqual([]);
    seen.release?.();
    await held;
    await seen.play?.settled();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(events).toEqual(['saved', 'closed']);
});

it('opens the database afresh for the frame once another tab has closed the one it shares', async () => {
    window.history.replaceState(null, '', '/game/?id=g-1');
    const database = await filledDatabase({ games: [GAME] });
    const opened: Store[] = [];
    const open = async () => {
        const store = await database.open();
        opened.push(store);
        return store;
    };
    const screenOnce = () => <WithOpenedGame open={open}>{() => <p>Read</p>}</WithOpenedGame>;
    const { rerender } = render(<GamesProvider key="frame">{screenOnce()}</GamesProvider>);
    await screen.findByText('Read');
    // A second screen in the same frame borrows the same database.
    rerender(
        <GamesProvider key="frame">
            <div key="next">{screenOnce()}</div>
        </GamesProvider>
    );
    await screen.findByText('Read');
    expect(opened).toHaveLength(1);
    // A newer build in another tab closes it, and the next screen opens it again.
    opened[0]?.close();
    rerender(
        <GamesProvider key="frame">
            <section key="third">{screenOnce()}</section>
        </GamesProvider>
    );
    await screen.findByText('Read');
    expect(opened).toHaveLength(2);
});

it("reads the saved games once as a screen opens, though the page's load ends after it, and again as Back restores the page", async () => {
    const database = await filledDatabase({ games: [GAME] });
    let reads = 0;
    const open = async (): Promise<Store> => {
        const store = await database.open();
        return {
            ...store,
            games: () => {
                reads += 1;
                return store.games();
            },
        };
    };
    render(<WithGames open={open}>{() => <p>Read</p>}</WithGames>);
    await screen.findByText('Read');
    expect(reads).toBe(1);
    const shown = async (persisted: boolean) => {
        act(() => {
            window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted }));
        });
        await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    };
    await shown(false);
    expect(reads).toBe(1);
    await shown(true);
    await waitFor(() => {
        expect(reads).toBe(2);
    });
});
