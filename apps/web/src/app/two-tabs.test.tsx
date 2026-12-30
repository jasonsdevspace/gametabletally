import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { SavedDraft, SavedGame } from '../store/format.js';
import type { Store } from '../store/store.js';
import { AppFrame } from './AppFrame.js';
import { noWakeLock, setShown } from './awake.testing.js';
import { NOT_KEPT } from './games-provider.js';
import { GameScreen } from './GameScreen.js';
import { GONE } from './opened-game.js';
import { PlayStart } from './PlayStart.js';
import { RecapScreen } from './RecapScreen.js';
import { act, fireEvent, render, screen, waitFor } from './render.testing.js';
import { filledDatabase, hand, savedGame } from './saved-games.testing.js';
import { ScoresScreen } from './ScoresScreen.js';
import {
    changeElsewhere,
    discardElsewhere,
    heardFromNow,
    heldClock,
    storedNow,
    toastNow,
    toldFromNow,
} from './two-tabs.testing.js';

/*
 * A game changed in another tab, as the screens around the round meet it: the start screen, the
 * scores and the recap, and a round whose last save the phone refused.
 */

afterEach(() => {
    vi.restoreAllMocks();
    noWakeLock();
    window.history.replaceState(null, '', '/');
});

const FLIP = hand([12, 11, 10, 9, 8, 7, 6]);
const ROUND = { entries: { ann: FLIP, ben: hand([3]), cat: hand([4]) }, out: [] };
const at = (index: number, round: SavedDraft['round'] = { entries: {}, out: [] }): SavedDraft => ({
    index,
    round,
    step: { part: 'entry', player: 'ann' },
});
const game = (change: Partial<SavedGame>): SavedGame =>
    savedGame({ game: 'flip-7', players: ['ann', 'ben', 'cat'], ...change });

const draw = async (
    saved: SavedGame,
    name: 'game' | 'play' | 'recap' | 'scores',
    Screen: (props: { open: () => Promise<Store> }) => ReactNode
) => {
    window.history.replaceState(null, '', `/${name}/?id=g-1`);
    const { open } = await filledDatabase({ games: [saved] });
    const phone = { full: false };
    const refusing = async (): Promise<Store> => {
        const store = await open();
        return {
            ...store,
            saveGame: async (one, over) => {
                if (phone.full) throw new Error('full');
                return store.saveGame(one, over);
            },
        };
    };
    render(
        <AppFrame screen={name} title="The screen">
            <Screen open={refusing} />
        </AppFrame>
    );
    return { open, phone };
};

// Focus asked for as one wait ends has moved by the end of the second.
const rest = async (time = 60) => {
    for (const wait of [time, 60])
        await act(() => new Promise((resolve) => setTimeout(resolve, wait)));
};
const pressOn = async (name: string | RegExp) => {
    const button = await screen.findByRole('button', { name });
    button.focus();
    fireEvent.click(button);
    return button;
};

describe('the start screen', () => {
    it('keeps a game changed elsewhere from a discard, and from a second press straight after', async () => {
        const later = heldClock();
        const { open } = await draw(game({ draft: at(0) }), 'play', PlayStart);
        await screen.findByRole('button', { name: /^Discard/ });
        const newer = await changeElsewhere(open, () => ({ rounds: [ROUND], draft: at(1) }));
        const discard = await pressOn(/^Discard/);
        await waitFor(() => {
            expect(toastNow()).toBe(NOT_KEPT);
        });
        await rest();
        expect(discard).toHaveFocus();
        await pressOn(/^Discard/);
        await rest();
        expect(await storedNow(open)).toEqual(newer);
        later();
        await pressOn(/^Discard/);
        await screen.findByText('The game of Flip 7 is discarded.');
        expect(await storedNow(open)).toBeNull();
    });

    it('keeps a game from the press after a change let go elsewhere, whose place Discard takes', async () => {
        const { open } = await draw(
            game({ rounds: [ROUND], draft: at(0, ROUND) }),
            'play',
            PlayStart
        );
        await screen.findByRole('button', { name: /^Cancel the change/ });
        const newer = await changeElsewhere(open, () => ({ draft: at(1) }));
        const told = toldFromNow();
        await pressOn(/^Cancel the change/);
        await screen.findByRole('button', { name: /^Discard/ });
        await rest();
        expect(told).toEqual([NOT_KEPT]);
        expect(toastNow()).toBe(NOT_KEPT);
        await pressOn(/^Discard/);
        await rest();
        expect(await storedNow(open)).toEqual(newer);
    });

    it('says a game it was to discard is gone, and moves focus as its row goes', async () => {
        const { open } = await draw(game({ draft: at(0) }), 'play', PlayStart);
        await screen.findByRole('button', { name: /^Discard/ });
        await discardElsewhere(open);
        const said = heardFromNow();
        await pressOn(/^Discard/);
        await waitFor(() => {
            expect(screen.getByRole('main')).toHaveFocus();
        });
        await rest(800);
        expect(said).toEqual([GONE]);
        expect(toastNow()).toBe('');
        expect(screen.queryByRole('button', { name: /^Discard/ })).toBeNull();
    });
});

it('lets another game be discarded as soon as the one on the screen is found to be gone', async () => {
    window.history.replaceState(null, '', '/game/?id=g-1');
    const other = game({ id: 'g-2', draft: at(0) });
    const { open } = await filledDatabase({ games: [game({ draft: at(0) }), other] });
    const { rerender } = render(
        <AppFrame screen="game" title="The screen">
            <GameScreen open={open} />
        </AppFrame>
    );
    await screen.findByRole('button', { name: 'Bust' });
    await discardElsewhere(open);
    fireEvent.click(screen.getByRole('button', { name: '7' }));
    await screen.findByText(GONE, { selector: 'p' });
    rerender(
        <AppFrame screen="play" title="The screen">
            <PlayStart open={open} />
        </AppFrame>
    );
    await pressOn(/^Discard/);
    await waitFor(() => {
        expect(toastNow()).toBe('The game of Flip 7 is discarded.');
    });
});

it('says once that a game is over as it is found ended in the other tab', async () => {
    const { open } = await draw(game({ rounds: [ROUND, ROUND], draft: at(2) }), 'game', GameScreen);
    await screen.findByRole('button', { name: 'Bust' });
    await changeElsewhere(open, () => ({ rounds: [ROUND, ROUND, ROUND], draft: null }));
    const said = heardFromNow();
    setShown(false);
    setShown(true);
    await screen.findByText('This game of Flip 7 is over.', { selector: 'p' });
    await rest(800);
    expect(said).toEqual(['This game of Flip 7 is over.']);
});

it('offers Undo again where the phone could not store a discarded game', async () => {
    const { open, phone } = await draw(game({ draft: at(0) }), 'play', PlayStart);
    await pressOn(/^Discard/);
    phone.full = true;
    await pressOn('Undo');
    await waitFor(() => {
        expect(toastNow()).toBe('This could not be put back.');
    });
    expect(screen.queryByRole('button', { name: /^Discard/ })).toBeNull();
    phone.full = false;
    await pressOn('Undo');
    expect(await screen.findByRole('button', { name: /^Discard/ })).toBeVisible();
    expect(await storedNow(open)).not.toBeNull();
});

describe('the scores and the recap', () => {
    it.each([
        ['scores', ScoresScreen, at(1)],
        ['recap', RecapScreen, null],
    ] as const)(
        'draw the newer %s in place of the round they were to open',
        async (name, Screen, draft) => {
            const rounds = draft === null ? [ROUND, ROUND, ROUND] : [ROUND];
            const { open } = await draw(game({ rounds, draft }), name, Screen);
            await screen.findByRole('button', { name: 'Change Round 1' });
            const newer = await changeElsewhere(open, (now) => ({
                rounds: [...now.rounds.slice(0, -1), { ...ROUND, out: ['cat'] }, ROUND],
                draft: draft === null ? null : at(2),
            }));
            const told = toldFromNow();
            const change = await pressOn('Change Round 1');
            await waitFor(() => {
                expect(toastNow()).toBe(NOT_KEPT);
            });
            const added = `Change Round ${String(rounds.length + 1)}`;
            expect(screen.getByRole('button', { name: added })).toBeInTheDocument();
            await rest();
            expect(told).toEqual([NOT_KEPT]);
            expect(change).toHaveFocus();
            expect(window.location.pathname).toBe(`/${name}/`);
            expect(await storedNow(open)).toEqual(newer);
            // The second tap of a double tap, on a heading the newer copy may have moved.
            await pressOn('Change Round 1');
            await rest();
            expect(told).toEqual([NOT_KEPT]);
            expect(window.location.pathname).toBe(`/${name}/`);
            expect(await storedNow(open)).toEqual(newer);
        }
    );

    it('keep a finished game changed elsewhere from a delete, and from a second press', async () => {
        const rounds = [ROUND, ROUND, ROUND];
        const { open } = await draw(game({ rounds }), 'recap', RecapScreen);
        await screen.findByRole('button', { name: 'Delete this game' });
        const newer = await changeElsewhere(open, () => ({ rounds: [ROUND, ...rounds] }));
        await pressOn('Delete this game');
        await waitFor(() => {
            expect(toastNow()).toBe(NOT_KEPT);
        });
        await pressOn('Delete this game');
        await rest();
        expect(await storedNow(open)).toEqual(newer);
    });

    it('draw the newer scores as the app is shown again, and say nothing', async () => {
        const { open } = await draw(
            game({ rounds: [ROUND], draft: at(1) }),
            'scores',
            ScoresScreen
        );
        await screen.findByRole('button', { name: 'Change Round 1' });
        await changeElsewhere(open, () => ({ rounds: [ROUND, ROUND], draft: at(2) }));
        setShown(false);
        setShown(true);
        expect(await screen.findByRole('button', { name: 'Change Round 2' })).toBeVisible();
        expect(toastNow()).toBe('');
    });
});

describe('a change the phone refused, with the game changed elsewhere since', () => {
    const refused = async () => {
        const drawn = await draw(game({ draft: at(0) }), 'game', GameScreen);
        await screen.findByRole('button', { name: 'Bust' });
        drawn.phone.full = true;
        await pressOn('7');
        await screen.findByRole('button', { name: 'Try again' });
        drawn.phone.full = false;
        const newer = await changeElsewhere(drawn.open, () => ({
            draft: at(0, { entries: { ann: hand([3]) }, out: [] }),
        }));
        return { ...drawn, newer };
    };

    it('gives way from Try again, with no word that it was saved', async () => {
        const { open, newer } = await refused();
        const said = heardFromNow();
        await pressOn('Try again');
        await waitFor(() => {
            expect(toastNow()).toBe(NOT_KEPT);
        });
        await waitFor(() => {
            expect(screen.getByRole('main')).toHaveFocus();
        });
        await rest(800);
        expect(said).not.toContain('The game is saved.');
        expect(screen.queryByRole('alert')).toBeNull();
        expect(await storedNow(open)).toEqual(newer);
    });

    it('is said to be lost as the app is shown again', async () => {
        const { open, newer } = await refused();
        setShown(false);
        setShown(true);
        await waitFor(() => {
            expect(toastNow()).toBe(NOT_KEPT);
        });
        expect(screen.getByRole('button', { name: '3' })).toHaveAttribute('aria-pressed', 'true');
        expect(screen.queryByRole('alert')).toBeNull();
        expect(await storedNow(open)).toEqual(newer);
    });
});
