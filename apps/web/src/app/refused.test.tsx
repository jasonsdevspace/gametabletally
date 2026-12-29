import { IDBFactory } from 'fake-indexeddb';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';

import type { SavedDraft, SavedGame } from '../store/format.js';
import { openStore, type Store } from '../store/store.js';
import { AppFrame } from './AppFrame.js';
import { GameScreen } from './GameScreen.js';
import { HistoryScreen } from './HistoryScreen.js';
import { PlayStart } from './PlayStart.js';
import { RecapScreen } from './RecapScreen.js';
import { hasGameInPlay } from './record.js';
import { fireEvent, render, screen, waitFor, within } from './render.testing.js';
import { ScoresScreen } from './ScoresScreen.js';

/*
 * A saved game the rules refuse as a whole, as one restored from a phone with a newer build is, on
 * every screen that shows a game. It is never given a total, a winner or a round to enter.
 */

const hand = (numbers: number[]) => ({ numbers, modifiers: [], bust: false });
const ROUND = {
    entries: { ann: hand([12, 11, 10, 9, 8, 7, 6]), ben: hand([3]), cat: hand([4]) },
    out: [],
};
const EMPTY: SavedDraft = {
    index: 3,
    round: { entries: {}, out: [] },
    step: { part: 'entry', player: 'ann' },
};

const NEWER_RULES = /^This game of Flip 7 uses rules this version of the app does not have\./;

const game = (change: Partial<SavedGame>): SavedGame => ({
    id: 'g-1',
    game: 'flip-7',
    rules: 1,
    options: {},
    players: ['ann', 'ben', 'cat'],
    rounds: [ROUND, ROUND, ROUND],
    draft: null,
    started: '2026-11-14T10:00:00Z',
    changed: '2026-11-14T10:00:00Z',
    ...change,
});

const FINISHED = [
    ['newer rules', game({ rules: 99 })],
    ['a value the rules lack', game({ options: { 'target-score': 1 } })],
] as const;
const OPEN = [
    ['a round being entered', game({ rules: 99, draft: EMPTY })],
    [
        'a saved round opened to change',
        game({ rules: 99, draft: { ...EMPTY, index: 1, ...{ round: ROUND } } }),
    ],
] as const;

const SCREENS = {
    play: PlayStart,
    game: GameScreen,
    scores: ScoresScreen,
    recap: RecapScreen,
    history: HistoryScreen,
} satisfies Record<string, (props: { open: () => Promise<Store> }) => ReactNode>;

/** A screen in the app's frame at its address, over a database holding the game and its players. */
const draw = async (
    name: keyof typeof SCREENS,
    saved: SavedGame,
    search = '?id=g-1',
    others: readonly SavedGame[] = []
) => {
    window.history.replaceState(null, '', `/${name}/${search}`);
    const factory = new IDBFactory();
    const store = await openStore(factory);
    for (const [id, called] of [
        ['ann', 'Ann'],
        ['ben', 'Ben'],
        ['cat', 'Cat'],
    ] as const)
        await store.savePlayer({ id, name: called, added: '2026-11-01T10:00:00Z', removed: false });
    for (const one of [saved, ...others]) await store.saveGame(one);
    store.close();
    const Screen = SCREENS[name];
    render(
        <AppFrame screen={name} title="The screen">
            <Screen open={() => openStore(factory)} />
        </AppFrame>
    );
    return async () => {
        const again = await openStore(factory);
        const games = await again.games();
        again.close();
        return games;
    };
};

/** Holds the page to no total, no winner and no round to enter or change. */
const expectNoScore = () => {
    expect(screen.queryByText(/is over|in play, so|wins? with|points|Standings/)).toBeNull();
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByRole('button', { name: /Rules|Change|Next|round/i })).toBeNull();
    expect(screen.queryByRole('link', { name: /Continue|round/i })).toBeNull();
};

describe.each([...FINISHED, ...OPEN])('a game the rules refuse, with %s', (_, saved) => {
    it.each(['game', 'scores', 'recap'] as const)(
        'says on the %s screen why it has no scores, and changes nothing',
        async (name) => {
            const games = await draw(name, saved);
            expect(await screen.findByText(NEWER_RULES)).toBeVisible();
            expectNoScore();
            expect(await games()).toEqual([saved]);
        }
    );
});

describe('a finished game the rules refuse', () => {
    it('is in the history, with why in place of who won', async () => {
        await draw('history', FINISHED[0][1]);
        const row = await screen.findByRole('link', { name: /^Cannot be scored in this version/ });
        expect(row).toHaveTextContent('Flip 7');
        expect(row).toHaveTextContent('Ann, Ben and Cat');
        expect(row).toHaveAttribute('href', expect.stringMatching(/^\/recap\/\?.*g-1/));
    });

    it('is not on the start screen, beside a game that is', async () => {
        await draw('play', FINISHED[0][1], '', [{ ...OPEN[0][1], id: 'g-2', game: 'skyjo' }]);
        const list = within(await screen.findByRole('region', { name: 'Game in play' }));
        expect(list.getAllByRole('heading', { level: 3 })).toHaveLength(1);
        expect(list.getByRole('heading', { name: 'Skyjo' })).toBeVisible();
    });

    it('leads from its own screen to its recap', async () => {
        await draw('game', FINISHED[0][1]);
        expect(await screen.findByRole('link', { name: 'See the recap' })).toBeVisible();
    });

    it('names its players on the recap, where it can be deleted and not played again', async () => {
        const games = await draw('recap', FINISHED[0][1]);
        expect(await screen.findByText(/^Started .*2026, with Ann, Ben and Cat\.$/)).toBeVisible();
        expect(screen.queryByRole('button', { name: /Play again/ })).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: 'Delete this game' }));
        await waitFor(async () => {
            expect(await games()).toEqual([]);
        });
    });
});

describe.each(OPEN)('a game the rules refuse, saved with %s', (_, saved) => {
    const round = `round ${String((saved.draft?.index ?? 0) + 1)}`;

    it('is on the start screen by its players and its round, to discard and never to continue', async () => {
        const games = await draw('play', saved, '');
        const panel = within(await screen.findByRole('region', { name: 'Game in play' }));
        expect(panel.getByText('Ann, Ben and Cat')).toBeVisible();
        expect(panel.getByText(new RegExp(`^${round}$`, 'i'))).toBeVisible();
        expect(panel.getByText(NEWER_RULES)).toBeVisible();
        expect(panel.queryByRole('link')).toBeNull();
        fireEvent.click(
            panel.getByRole('button', {
                name: `Discard the game of Flip 7 with Ann, Ben and Cat, ${round}`,
            })
        );
        await waitFor(async () => {
            expect(await games()).toEqual([]);
        });
        // Undo puts it back as it was, its time included, so it never wins over a later copy.
        fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
        await waitFor(async () => {
            expect(await games()).toEqual([saved]);
        });
    });

    it('can be left or discarded from its own screen', async () => {
        await draw('game', saved);
        expect(await screen.findByRole('link', { name: 'Leave for now' })).toBeVisible();
        expect(screen.getByRole('button', { name: 'Discard the game' })).toBeVisible();
    });

    it('has a recap that leads back to it', async () => {
        await draw('recap', saved);
        expect(await screen.findByRole('link', { name: 'Go back to the game' })).toBeVisible();
        expect(screen.queryByRole('button', { name: 'Delete this game' })).toBeNull();
    });

    it('is not in the history, beside a game that is', async () => {
        await draw('history', saved, '', [{ ...FINISHED[0][1], id: 'g-2' }]);
        const rows = await screen.findAllByRole('link', { name: /^Cannot be scored/ });
        expect(rows).toHaveLength(1);
        expect(rows[0]).toHaveAttribute('href', expect.stringMatching(/g-2/));
    });

    it("is not taken for one that will count in a player's record", () => {
        expect(hasGameInPlay([saved], 'ann')).toBe(false);
    });
});
