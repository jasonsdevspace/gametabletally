import type { ReactNode } from 'react';
import { afterEach, describe, expect, it } from 'vitest';

import { NOT_SAVED, NOT_STARTED } from '../play/play.js';
import { FORMAT_VERSION, type SavedDraft, type SavedGame } from '../store/format.js';
import { REPLACED, type Store } from '../store/store.js';
import { AppFrame } from './AppFrame.js';
import { GameScreen } from './GameScreen.js';
import { PlayStart } from './PlayStart.js';
import { RecapScreen } from './RecapScreen.js';
import { act, appLine, fireEvent, render, screen, waitFor } from './render.testing.js';
import { filledDatabase, hand, savedGame } from './saved-games.testing.js';
import { ScoresScreen } from './ScoresScreen.js';
import { heard } from './status.testing.js';

/*
 * A phone whose storage refuses a save, as each change to a round meets it. The browser's own
 * reason is technical or empty, so none of it is shown, and nothing entered is lost.
 */

afterEach(() => {
    window.history.replaceState(null, '', '/');
});

const FLIP = hand([12, 11, 10, 9, 8, 7, 6]);
const ROUND = { entries: { ann: FLIP, ben: hand([3]), cat: hand([4]) }, out: [] };
const LAST: SavedDraft = {
    index: 2,
    round: { entries: { ann: FLIP, ben: hand([3]) }, out: [] },
    step: { part: 'entry', player: 'cat' },
};
const CHANGED: SavedDraft = { ...LAST, index: 0, round: ROUND };

const game = (change: Partial<SavedGame>): SavedGame =>
    savedGame({
        game: 'flip-7',
        players: ['ann', 'ben', 'cat'],
        draft: {
            index: 0,
            round: { entries: {}, out: [] },
            step: { part: 'entry', player: 'ann' },
        },
        ...change,
    });

/** A screen over a database that refuses saves and removals while `refusing` holds an error. */
const draw = async (
    saved: SavedGame,
    Screen: (props: { open: () => Promise<Store> }) => ReactNode = GameScreen,
    name: 'game' | 'play' | 'recap' | 'scores' = 'game',
    search = '?id=g-1'
) => {
    window.history.replaceState(null, '', `/${name}/${search}`);
    const database = await filledDatabase({ games: [saved] });
    // Kept open beside the page's own, as another tab's is.
    const store = await database.open();
    const phone: {
        refusing: Error | null;
        read: () => Promise<SavedGame | null>;
        /** Closes the page's database, as a newer build in another tab does. */
        close: () => Promise<void>;
    } = {
        refusing: null,
        read: () => store.game('g-1'),
        close: () =>
            new Promise((resolve, reject) => {
                const opening = database.factory.open('gametabletally', FORMAT_VERSION + 1);
                opening.onsuccess = () => {
                    opening.result.close();
                    resolve();
                };
                opening.onerror = () => {
                    reject(opening.error ?? new Error('The database did not open.'));
                };
            }),
    };
    const open = async (): Promise<Store> => {
        const real = await database.open();
        return {
            ...real,
            saveGame: async (one, over) => {
                if (phone.refusing) throw phone.refusing;
                return real.saveGame(one, over);
            },
            removeGame: async (id, over) => {
                if (phone.refusing) throw phone.refusing;
                return real.removeGame(id, over);
            },
        };
    };
    render(
        <AppFrame screen={name} title="The screen">
            <Screen open={open} />
        </AppFrame>
    );
    return phone;
};

const QUOTA = new DOMException(
    'Encountered full disk while opening backing store.',
    'QuotaExceededError'
);
const EMPTY = new DOMException('', 'AbortError');

/** Presses a button as a keyboard does, with focus on it. */
const press = async (name: string | RegExp) => {
    const button = await screen.findByRole('button', { name });
    await waitFor(() => {
        expect(button).not.toHaveAttribute('aria-disabled', 'true');
    });
    button.focus();
    fireEvent.click(button);
};

const refusal = async () => {
    // The alert takes its words a moment after it is on the page.
    await waitFor(() => {
        expect(screen.getByRole('alert')).toHaveTextContent(NOT_SAVED);
    });
    expect(document.body).not.toHaveTextContent(/full disk/);
};

/** Waits for the frame's toast to show the words, for someone who hears nothing. */
const shownInToast = (words: string) =>
    waitFor(() => {
        const toast = document.querySelector('.dk-app-toast [data-shown]');
        expect(toast).toBeVisible();
        expect(toast).toHaveTextContent(words);
    });

describe('an entry the phone could not save', () => {
    it.each([
        ['a technical reason', QUOTA],
        ['no reason', EMPTY],
    ])('says so plainly for %s, and saves it from Try again', async (_, error) => {
        const phone = await draw(game({}));
        await screen.findByRole('button', { name: 'Bust' });
        phone.refusing = error;
        await press('Next: Ben');
        await refusal();
        phone.refusing = null;
        await press('Try again');
        await heard(appLine(), 'The game is saved.');
        expect(screen.queryByRole('alert')).toBeNull();
        await waitFor(() => {
            expect(screen.getByRole('main')).toHaveFocus();
        });
        expect((await phone.read())?.draft?.step).toEqual({ part: 'entry', player: 'ben' });
    });

    it('says a second failure again, with focus kept on Try again', async () => {
        const phone = await draw(game({}));
        await screen.findByRole('button', { name: 'Bust' });
        phone.refusing = QUOTA;
        await press('Next: Ben');
        await refusal();
        await press('Try again');
        await heard(appLine(), NOT_SAVED);
        expect(screen.getByRole('button', { name: 'Try again' })).toHaveFocus();
    });
});

describe('a phone whose database a newer build has closed', () => {
    it('says to reload, with no Try again', async () => {
        const phone = await draw(game({}));
        await screen.findByRole('button', { name: 'Bust' });
        await phone.close();
        await press('Next: Ben');
        await waitFor(() => {
            expect(screen.getByRole('alert')).toHaveTextContent(REPLACED);
        });
        expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    });

    it('moves focus to the main region where Try again finds the database closed', async () => {
        const phone = await draw(game({}));
        await screen.findByRole('button', { name: 'Bust' });
        phone.refusing = QUOTA;
        await press('Next: Ben');
        await refusal();
        phone.refusing = null;
        await phone.close();
        await press('Try again');
        await waitFor(() => {
            expect(screen.getByRole('alert')).toHaveTextContent(REPLACED);
        });
        await waitFor(() => {
            expect(screen.getByRole('main')).toHaveFocus();
        });
    });

    it('says to reload where a change to a saved round cannot be let go', async () => {
        const phone = await draw(
            game({ rounds: [ROUND], draft: CHANGED }),
            GameScreen,
            'game',
            '?id=g-1&round=1'
        );
        await screen.findByRole('button', { name: 'Bust' });
        await phone.close();
        await press('Cancel the change to round 1');
        await shownInToast(REPLACED);
    });
});

describe('a skip the phone could not save', () => {
    it('leaves focus on the way to put the player back', async () => {
        const phone = await draw(game({}));
        phone.refusing = QUOTA;
        await press('Skip Ann this round');
        await refusal();
        await waitFor(() => {
            expect(screen.getByRole('button', { name: 'Put Ann back' })).toHaveFocus();
        });
    });
});

describe('a round the phone could not save', () => {
    it('keeps the refusal and Try again on the screen of a game it ended', async () => {
        const phone = await draw(game({ rounds: [ROUND, ROUND], draft: LAST }));
        await screen.findByRole('button', { name: 'Bust' });
        fireEvent.click(screen.getByRole('button', { name: /^4\b/ }));
        phone.refusing = QUOTA;
        await press('Save the round');
        expect(await screen.findByText('This game of Flip 7 is over.')).toBeVisible();
        await refusal();
        await waitFor(() => {
            expect(screen.getByRole('main')).toHaveFocus();
        });
        phone.refusing = null;
        await press('Try again');
        await heard(appLine(), 'The game is saved.');
        expect((await phone.read())?.rounds).toHaveLength(3);
    });
});

describe('a changed round the phone could not save', () => {
    it('says so again as the round closes, where the alert was up already', async () => {
        const phone = await draw(
            game({ rounds: [ROUND], draft: CHANGED }),
            GameScreen,
            'game',
            '?id=g-1&round=1'
        );
        phone.refusing = QUOTA;
        fireEvent.click(await screen.findByRole('button', { name: /^5\b/ }));
        await refusal();
        const before = screen.getByRole('alert');
        // A quick second press of Try again would land on Cancel, so the two never swap places.
        expect(screen.getByRole('button', { name: 'Cancel the change to round 1' })).toBeVisible();
        expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
        await press('Save round 1');
        await waitFor(() => {
            expect(screen.getByRole('main')).toHaveFocus();
        });
        // The alert stays with the same words, which are not read again, so the line says them.
        expect(screen.getByRole('alert')).toBe(before);
        await heard(appLine(), NOT_SAVED);
    });
});

describe('a changed round the phone could not let go', () => {
    const LET_GO_FAILED = 'The change could not be let go. Try again.';
    const FINISHED = [ROUND, ROUND, ROUND];

    it('stays open on its own screen, with focus on Cancel, until a press lets it go', async () => {
        const phone = await draw(
            game({ rounds: [ROUND], draft: CHANGED }),
            GameScreen,
            'game',
            '?id=g-1&round=1'
        );
        const cancel = 'Cancel the change to round 1';
        phone.refusing = QUOTA;
        for (const _ of ['once', 'twice']) {
            await press(cancel);
            await shownInToast(LET_GO_FAILED);
            expect(screen.getByRole('button', { name: cancel })).toHaveFocus();
        }
        phone.refusing = null;
        await press(cancel);
        await waitFor(async () => {
            expect((await phone.read())?.draft?.index).toBe(1);
        });
    });

    it('says nothing failed where a second press comes while the first is saved', async () => {
        await draw(game({ rounds: FINISHED, draft: CHANGED }), PlayStart, 'play', '');
        const button = await screen.findByRole('button', {
            name: 'Cancel the change to round 1 of Flip 7',
        });
        fireEvent.click(button);
        fireEvent.click(button);
        await heard(appLine(), 'The change to round 1 of Flip 7 is let go.');
        expect(document.querySelector('.dk-app-toast')).not.toHaveTextContent(LET_GO_FAILED);
    });

    it.each([
        ['in play', [ROUND], 1],
        ['that is over', FINISHED, undefined],
    ])(
        'stays on the start screen, for a game %s, until a press lets it go',
        async (_, rounds, next) => {
            const phone = await draw(game({ rounds, draft: CHANGED }), PlayStart, 'play', '');
            const cancel = 'Cancel the change to round 1 of Flip 7';
            const button = await screen.findByRole('button', { name: cancel });
            phone.refusing = QUOTA;
            for (const __ of ['once', 'twice']) {
                await press(cancel);
                await shownInToast(LET_GO_FAILED);
                // The same button, never one drawn again, so focus is not lost on the way.
                expect(button).toHaveFocus();
            }
            phone.refusing = null;
            await press(cancel);
            await heard(appLine(), 'The change to round 1 of Flip 7 is let go.');
            expect((await phone.read())?.draft?.index).toBe(next);
        }
    );
});

describe('a change of the bids the phone could not save', () => {
    it('moves focus to the bids it goes back to', async () => {
        const phone = await draw(
            game({
                game: 'wizard',
                draft: {
                    index: 0,
                    round: {
                        entries: { ann: { bid: 1 }, ben: { bid: 0 }, cat: { bid: 1 } },
                        out: [],
                    },
                    step: { part: 'tricks', player: 'ann' },
                },
            })
        );
        phone.refusing = QUOTA;
        await press('Change the bids');
        await refusal();
        await waitFor(() => {
            expect(document.getElementById('counts-line')).toHaveFocus();
        });
    });
});

describe('a saved round that cannot be opened from the scores', () => {
    /** A change to round 2 that differs from the round as it was saved. */
    const CHANGING: SavedDraft = {
        index: 1,
        round: { entries: { ...ROUND.entries, ann: hand([5]) }, out: [] },
        step: { part: 'entry', player: 'ann' },
    };

    it.each([
        ['a new round', { ...LAST, index: 2 }, 'Round 1 can be changed once round 3 is saved.'],
        ['a change to another round', CHANGING, 'Save or cancel the change to round 2 first.'],
    ])('shows what comes first where %s holds something', async (_, draft, words) => {
        await draw(game({ rounds: [ROUND, ROUND], draft }), ScoresScreen, 'scores');
        await press('Change Round 1');
        await shownInToast(words);
        // The toast says its own words, so the screen's line adds none.
        expect(appLine()).toHaveTextContent(/^$/);
        expect(window.location.pathname).toBe('/scores/');
    });

    it('goes back to the round from its own heading while it is being changed', async () => {
        const phone = await draw(
            game({ rounds: [ROUND, ROUND], draft: CHANGING }),
            ScoresScreen,
            'scores'
        );
        await press('Change Round 2');
        await waitFor(() => {
            expect(window.location.pathname).toBe('/game/');
        });
        expect(window.location.search).toBe('?id=g-1&round=2');
        expect((await phone.read())?.draft).toEqual(CHANGING);
    });
});

describe('an Undo on offer as a game is discarded', () => {
    it('does nothing while the discard runs, and takes back its own change once it is refused', async () => {
        const phone = await draw(game({}));
        await press(/^4\b/);
        await press('Next: Ben');
        await shownInToast('Undo');
        const next = await screen.findByText('Ben', { selector: '.gtt-score-name' });
        phone.refusing = QUOTA;
        await press('Discard the game');
        fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
        await shownInToast('The game could not be discarded. Try again.');
        expect(next).toHaveTextContent('Ben');
        phone.refusing = null;
        await press('Undo');
        await waitFor(() => {
            expect(document.querySelector('.gtt-score-name')).toHaveTextContent('Ann');
        });
    });

    it('leaves the game discarded where it is pressed as the discard runs', async () => {
        const phone = await draw(game({}));
        await press(/^4\b/);
        await press('Next: Ben');
        await shownInToast('Undo');
        await press('Discard the game');
        fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
        await shownInToast('The game of Flip 7 is discarded.');
        expect(await phone.read()).toBeNull();
    });
});

describe('a game the phone could not take away or start again', () => {
    const OVER = game({ rounds: [ROUND, ROUND, ROUND], draft: null });

    it.each([
        [
            'a discard on the start screen',
            game({}),
            PlayStart,
            'play',
            /^Discard the game of Flip 7/,
            'The game could not be discarded. Try again.',
        ],
        [
            'a discard on its own screen',
            game({}),
            GameScreen,
            'game',
            /^Discard the game$/,
            'The game could not be discarded. Try again.',
        ],
        [
            'a delete',
            OVER,
            RecapScreen,
            'recap',
            /^Delete this game$/,
            'The game could not be deleted. Try again.',
        ],
        [
            'Play again',
            OVER,
            RecapScreen,
            'recap',
            /^Play again with the same players$/,
            NOT_STARTED,
        ],
    ] as const)(
        'shows why for %s, each time it is pressed',
        async (_, one, Screen, name, button, words) => {
            const phone = await draw(one, Screen, name);
            phone.refusing = QUOTA;
            for (const __ of ['once', 'twice']) {
                await press(button);
                await shownInToast(words);
                expect(window.location.pathname).toBe(`/${name}/`);
            }
            expect(appLine()).toHaveTextContent(/^$/);
            expect(await phone.read()).not.toBeNull();
        }
    );
});

describe('a round of Wizard the rules refuse after a save the phone refused', () => {
    it("says the rules' reason, and not the phone's again", async () => {
        const phone = await draw(
            game({
                game: 'wizard',
                options: { 'plus-minus-one': true },
                draft: {
                    index: 0,
                    // Bids that add up to the one card dealt, which this option does not allow.
                    round: {
                        entries: { ann: { bid: 1 }, ben: { bid: 0 }, cat: { bid: 0 } },
                        out: [],
                    },
                    step: { part: 'tricks', player: 'ann' },
                },
            })
        );
        await press('Enter the tricks');
        const field = await waitFor(() => {
            const found = document.getElementById('tricks-ann');
            if (!(found instanceof HTMLInputElement)) throw new Error('No field for the tricks.');
            return found;
        });
        phone.refusing = QUOTA;
        // The count starts at the bid, so it is changed and then put right.
        fireEvent.change(field, { target: { value: '0' } });
        await refusal();
        fireEvent.change(field, { target: { value: '1' } });
        await press('Save the round');
        await waitFor(() => {
            expect(appLine()).toHaveTextContent(/^The bids come to 1, /);
        });
        await act(() => new Promise((resolve) => setTimeout(resolve, 300)));
        expect(appLine()).not.toHaveTextContent(NOT_SAVED);
    });
});
