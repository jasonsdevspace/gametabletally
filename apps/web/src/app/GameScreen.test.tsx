import type { Problem } from '@gametabletally/scoring';
import { IDBFactory } from 'fake-indexeddb';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { SavedGame } from '../store/format.js';
import { openStore } from '../store/store.js';
import { AppFrame } from './AppFrame.js';
import { answered, noWakeLock, setShown, wakeLockBrowser } from './awake.testing.js';
import { Flip7Keys, handOf, lineOf, refusalWords } from './flip7-round.js';
import { NOT_KEPT } from './games-provider.js';
import { GameScreen } from './GameScreen.js';
import { GONE } from './opened-game.js';
import { act, appLine, fireEvent, render, screen, waitFor } from './render.testing.js';
import { busyWordsOf, canSkip, comesAfter, floorWords, outWords } from './round.js';
import { filledDatabase, hand, playersNamed, savedGame } from './saved-games.testing.js';
import { heard } from './status.testing.js';
import {
    changeElsewhere,
    discardElsewhere,
    heardFromNow,
    heldClock,
    storedNow,
    toastNow,
    toldFromNow,
} from './two-tabs.testing.js';

/* The game in play in the app's frame, over a database in memory, and the words it draws. */

const flip7 = (draft: SavedGame['draft'] = null): SavedGame =>
    savedGame({ game: 'flip-7', players: ['ann', 'ben', 'cat'], draft });

const AT_ANN: SavedGame['draft'] = {
    index: 0,
    round: { entries: {}, out: [] },
    step: { part: 'entry', player: 'ann' },
};

/** The screen at a game's address, over a database holding the game and its players. */
const draw = async (saved: SavedGame | null = flip7(AT_ANN), id = 'g-1') => {
    window.history.replaceState(null, '', `/game/?id=${id}`);
    const { open } = await filledDatabase({ games: saved === null ? [] : [saved] });
    render(
        <AppFrame screen="game" title="Game in play">
            <GameScreen open={open} now={() => new Date('2026-11-15T09:00:00Z')} />
        </AppFrame>
    );
    // The screen reads the database once it is running, so the keys come once it has.
    if (saved?.draft) await screen.findByRole('button', { name: 'Bust' });
    return { open };
};

const press = (name: string) => {
    fireEvent.click(screen.getByRole('button', { name }));
};

const digits = () => document.querySelector('.gtt-digits');

describe('the words a round says while it moves on', () => {
    it('names the save it makes, the entry it keeps, and nothing where it saves nothing', () => {
        expect(busyWordsOf('Save the round')).toBe('Saving the round.');
        expect(busyWordsOf('Save round 2')).toBe('Saving round 2.');
        expect(busyWordsOf('Save the bids')).toBe('Saving the bids.');
        expect(busyWordsOf('Next: Ben')).toBe('Keeping the entry.');
        expect(busyWordsOf('Next: who ended the round')).toBe('Keeping the entry.');
        expect(busyWordsOf('Enter the tricks')).toBe('');
    });

    it('leaves the button that moves on unmarked while a skip is saved, which is not its press', async () => {
        window.history.replaceState(null, '', '/game/?id=g-1');
        const database = await filledDatabase({ games: [flip7(AT_ANN)] });
        // Saves wait once the screen is open, so the skip stays under way.
        let hold = false;
        const gate: { open?: () => void } = {};
        const held = new Promise<void>((resolve) => {
            gate.open = resolve;
        });
        const open = async () => {
            const opened = await database.open();
            return {
                ...opened,
                saveGame: async (game: SavedGame, over: string | null) => {
                    if (hold) await held;
                    return opened.saveGame(game, over);
                },
            };
        };
        render(
            <AppFrame screen="game" title="Game in play">
                <GameScreen open={open} now={() => new Date('2026-11-15T09:00:00Z')} />
            </AppFrame>
        );
        const next = await screen.findByRole('button', { name: 'Next: Ben' });
        hold = true;
        press('Skip Ann this round');
        await waitFor(() => {
            expect(next).toHaveAttribute('aria-disabled', 'true');
        });
        expect(next).not.toHaveAttribute('data-busy');
        gate.open?.();
        await heard(appLine(), 'Ann is out and cannot win.');
    });

    it('marks the button that moves on busy with the words for its press', async () => {
        await draw();
        const next = screen.getByRole('button', { name: 'Next: Ben' });
        fireEvent.click(next);
        expect(next).toHaveAttribute('data-busy', 'Keeping the entry.');
    });
});

describe('a game that could not be read', () => {
    it('reads it afresh from Try again, with focus on the screen once the callout goes', async () => {
        window.history.replaceState(null, '', '/game/?id=g-1');
        const database = await filledDatabase({ games: [flip7(AT_ANN)] });
        let failing = true;
        render(
            <AppFrame screen="game" title="Game in play">
                <GameScreen
                    open={() =>
                        failing ? Promise.reject(new Error('No database here.')) : database.open()
                    }
                    now={() => new Date('2026-11-15T09:00:00Z')}
                />
            </AppFrame>
        );
        const again = await screen.findByRole('button', { name: 'Try again' });
        again.focus();
        failing = false;
        fireEvent.click(again);
        await screen.findByRole('button', { name: 'Bust' });
        await waitFor(() => {
            expect(screen.getByRole('main')).toHaveFocus();
        });
    });
});

describe('the words the game screen draws', () => {
    it('words a hand of too many numbers from its code and data', () => {
        const problem: Problem = {
            code: 'too-many-numbers',
            message: 'The round ends at 7 different numbers.',
            data: { max: 7, given: 8 },
            round: 0,
            player: 'ann',
        };
        expect(refusalWords(problem)).toBe(
            'A round ends at 7 numbers, so a hand holds no more. Take one off.'
        );
    });

    it("words a code the keys cannot meet by the package's own sentence", () => {
        const problem: Problem = {
            code: 'unknown-player',
            message: 'The round names a player who is not in the game.',
            data: {},
            round: 0,
            player: null,
        };
        expect(refusalWords(problem)).toBe(problem.message);
    });

    it('says how a total adds up, in the first round and after it, with a bust and the bonus', () => {
        const hand = { numbers: [3, 7], modifiers: [], bust: false } as const;
        expect(lineOf({ before: 0, round: 10, first: true, hand })).toBe('10 this round.');
        expect(lineOf({ before: 42, round: 10, first: false, hand })).toBe(
            '42 before this round, and 10 this round.'
        );
        expect(lineOf({ before: 42, round: 0, first: false, hand: { ...hand, bust: true } })).toBe(
            '42 before this round, and bust this round, so nothing.'
        );
        expect(
            lineOf({
                before: 0,
                round: 36,
                first: true,
                hand: { ...hand, numbers: [0, 1, 2, 3, 4, 5, 6] },
            })
        ).toBe('36 this round, with 15 for 7 numbers.');
    });

    it('reads a hand as the round holds it, and an empty one from anything else', () => {
        expect(handOf({ numbers: [3, 'x'], modifiers: ['+4', '+3'], bust: false })).toEqual({
            numbers: [3],
            modifiers: ['+4'],
            bust: false,
        });
        expect(handOf(undefined)).toEqual({ numbers: [], modifiers: [], bust: false });
    });
});

describe('the game screen', () => {
    it('keeps each tap and shows the round as it stands in the header', async () => {
        const { open } = await draw();
        press('3');
        press('7');
        press('+4');
        await waitFor(() => {
            expect(digits()).toHaveAccessibleName('14');
        });
        await heard(appLine(), "Ann's total is 14.");
        expect(screen.getByRole('button', { name: '7' })).toHaveAttribute('aria-pressed', 'true');
        const store = await open();
        expect((await store.game('g-1'))?.draft?.round['entries']).toEqual({
            ann: { numbers: [3, 7], modifiers: ['+4'], bust: false },
        });
        store.close();
    });

    it('clears the hand on a bust, says so beside it, and takes it back', async () => {
        await draw();
        press('5');
        press('Bust');
        const bust = screen.getByRole('button', { name: 'Bust' });
        expect(bust).toHaveAttribute('aria-pressed', 'true');
        expect(bust).toHaveAccessibleDescription(
            'Ann bust, so nothing counts this round. Press Bust again to take it back.'
        );
        expect(screen.getByRole('button', { name: '5' })).toHaveAttribute('aria-pressed', 'false');
        expect(screen.getByRole('button', { name: '5' })).toHaveAttribute('aria-disabled', 'true');
        await heard(appLine(), "Ann's total is 0.");
        press('Bust');
        expect(bust).toHaveAttribute('aria-pressed', 'false');
    });

    it('says in words beside the keys why a hand is refused, and holds the next player', async () => {
        await draw();
        for (const card of ['0', '1', '2', '3', '4', '5', '6', '7']) press(card);
        const why = 'A round ends at 7 numbers, so a hand holds no more. Take one off.';
        expect(await screen.findByText(why)).toBeVisible();
        await heard(appLine(), why);
        expect(screen.getByRole('toolbar', { name: 'Number cards' })).toHaveAccessibleDescription(
            why
        );
        expect(screen.getByRole('button', { name: 'Next: Ben' })).toHaveAttribute(
            'aria-disabled',
            'true'
        );
    });

    it('names the next player, and moves to them', async () => {
        await draw();
        press('Next: Ben');
        await heard(appLine(), 'Ben is next.');
        expect(document.querySelector('.gtt-score-name')).toHaveTextContent('Ben');
        expect(screen.getByRole('button', { name: 'Next: Cat' })).toBeVisible();
    });

    it('names whose turn it is in the bar as the turn moves on, and the title once the game ends', async () => {
        const bar = () => screen.getByRole('heading', { level: 1, name: 'Game in play' });
        const inView = () => bar().querySelector('[aria-hidden="true"]');
        const big = hand([12, 11, 10, 9, 8, 7], ['x2']);
        const entries = { ann: big, ben: hand([5]) };
        await draw({
            ...flip7({
                index: 1,
                round: { entries, out: [] },
                step: { part: 'entry', player: 'ben' },
            }),
            rounds: [{ entries: { ...entries, cat: hand([6]) }, out: [] }],
        });
        expect(inView()).toHaveTextContent('BenRound 2');
        expect(screen.getByText('Now scoring, round 2')).toHaveClass('dk-visually-hidden');
        expect(screen.getByRole('main', { name: 'Game in play' })).toBeInTheDocument();
        press('Next: Cat');
        await waitFor(() => {
            expect(inView()).toHaveTextContent('CatRound 2');
        });
        // The bar moves on a moment before the button takes a press again.
        await waitFor(() => {
            expect(screen.getByRole('button', { name: 'Save the round' })).not.toHaveAttribute(
                'aria-disabled',
                'true'
            );
        });
        press('Save the round');
        await waitFor(() => {
            expect(inView()).toBeNull();
        });
        expect(bar()).toHaveTextContent(/^Game in play$/);
    });

    it('says a game it does not hold', async () => {
        await draw(null);
        expect(
            await screen.findByText('This game is not on this phone. It may have been deleted.')
        ).toBeVisible();
        expect(screen.getByRole('link', { name: 'Go to the history' })).toHaveAttribute(
            'href',
            '/history/'
        );
    });

    it('says a game that is over', async () => {
        await draw(flip7(null));
        await act(() => Promise.resolve());
        expect(await screen.findByText('This game of Flip 7 is over.')).toBeVisible();
        expect(screen.getByRole('link', { name: 'See the recap' }).getAttribute('href')).toBe(
            '/recap/?id=g-1'
        );
    });
});

describe('keeping the screen awake through a game', () => {
    afterEach(noWakeLock);

    it('asks to keep the screen awake while the game is in play', async () => {
        const { request } = wakeLockBrowser();
        await draw();
        await answered();
        expect(request).toHaveBeenCalledWith('screen');
    });

    it('asks for nothing once the game is over', async () => {
        const { request } = wakeLockBrowser();
        await draw(flip7(null));
        expect(await screen.findByText('This game of Flip 7 is over.')).toBeVisible();
        await answered();
        expect(request).not.toHaveBeenCalled();
    });
});

describe('the game screen as the turn moves on', () => {
    it('ignores a tap made while the hand is entered, so it never lands in the next seat', async () => {
        const { open } = await draw();
        press('3');
        await heard(appLine(), "Ann's total is 3.");
        press('Next: Ben');
        press('9');
        await heard(appLine(), 'Ben is next.');
        const store = await open();
        expect((await store.game('g-1'))?.draft?.round['entries']).toEqual({
            ann: { numbers: [3], modifiers: [], bust: false },
        });
        store.close();
    });

    it('ignores a tap made while Undo puts a hand back, so it never lands in the player it restores', async () => {
        const { open } = await draw();
        press('3');
        await heard(appLine(), "Ann's total is 3.");
        press('Next: Ben');
        await heard(appLine(), 'Ben is next.');
        const undo = await screen.findByRole('button', { name: 'Undo' });
        fireEvent.click(undo);
        press('9');
        await heard(appLine(), 'Ann is next.');
        const store = await open();
        expect((await store.game('g-1'))?.draft?.round['entries']).toEqual({
            ann: { numbers: [3], modifiers: [], bust: false },
        });
        store.close();
    });

    it('counts a reopened round once in the header, as it stands', async () => {
        const saved: SavedGame = {
            ...flip7({
                index: 0,
                round: {
                    entries: {
                        ann: { numbers: [12, 8], modifiers: [], bust: false },
                        ben: { numbers: [], modifiers: [], bust: true },
                        cat: { numbers: [], modifiers: [], bust: true },
                    },
                    out: [],
                },
                step: { part: 'entry', player: 'ann' },
            }),
            rounds: [
                {
                    entries: {
                        ann: { numbers: [12, 8], modifiers: [], bust: false },
                        ben: { numbers: [], modifiers: [], bust: true },
                        cat: { numbers: [], modifiers: [], bust: true },
                    },
                },
            ],
        };
        await draw(saved);
        await waitFor(() => {
            expect(digits()).toHaveAccessibleName('20');
        });
        expect(document.querySelector('.gtt-score > .dk-muted')).toHaveTextContent(
            '20 this round.'
        );
    });

    it('says the games could not be read when reading them fails', async () => {
        window.history.replaceState(null, '', '/game/?id=g-1');
        const factory = new IDBFactory();
        render(
            <AppFrame screen="game" title="Game in play">
                <GameScreen
                    open={async () => {
                        const store = await openStore(factory);
                        return {
                            ...store,
                            games: () => Promise.reject(new Error('The record is not readable.')),
                        };
                    }}
                />
            </AppFrame>
        );
        await waitFor(() => {
            expect(screen.getByRole('alert')).toHaveTextContent(
                'Your saved games could not be read.'
            );
        });
    });
});

describe('the words for skipping a player', () => {
    const round = (out: string[], entries: Record<string, unknown> = {}) => ({ entries, out });

    it('lets a round spare a player only while it keeps two', () => {
        expect(canSkip(['ann', 'ben', 'cat'], round([]))).toBe(true);
        expect(canSkip(['ann', 'ben', 'cat'], round(['ann']))).toBe(false);
        expect(canSkip(['ann', 'ben'], round([]))).toBe(false);
    });

    it('says who is out of a round, one or several, and why no one else can be', () => {
        expect(outWords(['Ann'], false)).toBe('Ann is out of this round.');
        expect(outWords(['Ann', 'Ben'], false)).toBe('Ann and Ben are out of this round.');
        for (const noWin of [true, false])
            expect(floorWords([], noWin)).toBe(
                'A round needs two players, so no one else can sit this one out.'
            );
        expect(floorWords(['Ann'], false)).toBe('Ann is out, and a round needs two players.');
    });

    it('says that who is out cannot win, where it costs them that', () => {
        expect(outWords(['Ann'], true)).toBe('Ann is out and cannot win.');
        expect(outWords(['Ann', 'Ben'], true)).toBe('Ann and Ben are out and cannot win.');
        expect(floorWords(['Ann'], true)).toBe('Ann is out and cannot win. Two must play.');
        expect(floorWords(['Ann', 'Ben'], true)).toBe(
            'Ann and Ben are out and cannot win. A round needs two players.'
        );
    });

    it('says who a player put back comes after, from the player whose turn it is', () => {
        const players = ['ann', 'ben', 'cat', 'dan'];
        const atCat = { game: 'flip-7', players, round: round([], { ben: {} }) };
        expect(comesAfter(atCat, 'cat', 'ann')).toEqual({ player: 'dan', now: false });
        expect(comesAfter(atCat, 'cat', 'dan')).toEqual({ player: 'cat', now: true });
        expect(comesAfter(atCat, 'cat', 'cat')).toBeNull();
    });
});

describe('skipping a player for a round', () => {
    const skipButton = () => document.getElementById('skip-player');

    it('skips the player whose turn it is, says so, and keeps focus on the skip for the next', async () => {
        const four = { ...flip7(AT_ANN), players: ['ann', 'ben', 'cat', 'dan'] };
        window.history.replaceState(null, '', '/game/?id=g-1');
        const { open } = await filledDatabase({
            players: playersNamed(['Ann', 'Ben', 'Cat', 'Dan']),
            games: [four],
        });
        render(
            <AppFrame screen="game" title="Game in play">
                <GameScreen open={open} />
            </AppFrame>
        );
        const skip = await screen.findByRole('button', { name: 'Skip Ann this round' });
        skip.focus();
        fireEvent.click(skip);
        // Said with who is next, since the header's own words are said a moment before.
        await heard(appLine(), 'Ann is out and cannot win. Ben is next.');
        expect(document.querySelector('.gtt-score-name')).toHaveTextContent('Ben');
        expect(screen.getByText('Ann is out and cannot win.')).toBeVisible();
        expect(skipButton()).toHaveTextContent('Skip Ben this round');
        expect(skipButton()).toHaveFocus();
        // Put back while Ben enters, Ann is asked after the others still to enter.
        fireEvent.click(screen.getByRole('button', { name: 'Put Ann back' }));
        await heard(appLine(), 'Ann is back in round 1, and is asked after Dan.');
        expect(screen.queryByText(/^Ann is out/)).toBeNull();
        await waitFor(() => {
            expect(skipButton()).toHaveFocus();
        });
    });

    it('offers no skip that would leave one player, says why, and still puts a player back', async () => {
        await draw();
        press('Skip Ann this round');
        await heard(appLine(), 'Ann is out and cannot win.');
        expect(skipButton()).toBeNull();
        expect(screen.getByText('Ann is out and cannot win. Two must play.')).toBeVisible();
        await waitFor(() => {
            expect(screen.getByRole('button', { name: 'Put Ann back' })).toHaveFocus();
        });
        press('Put Ann back');
        await heard(appLine(), 'Ann is back in round 1, and is asked after Cat.');
        expect(skipButton()).toHaveTextContent('Skip Ben this round');
        await waitFor(() => {
            expect(skipButton()).toHaveFocus();
        });
    });

    it('takes the last summary away as a player is skipped, so its Undo cannot take back the skip', async () => {
        await draw();
        press('Next: Ben');
        expect(await screen.findByRole('button', { name: 'Undo' })).toBeVisible();
        // The toast draws Undo as the entry is kept, a moment before the screen takes a tap again,
        // so the skip is pressed once it is live.
        await waitFor(() => {
            expect(screen.getByRole('button', { name: 'Skip Ben this round' })).not.toHaveAttribute(
                'aria-disabled',
                'true'
            );
        });
        expect(screen.getByRole('button', { name: 'Undo' })).toBeVisible();
        press('Skip Ben this round');
        await heard(appLine(), 'Ben is out and cannot win.');
        expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
    });

    it('skips the last player still to enter and saves the round at once', async () => {
        const { open } = await draw(
            flip7({
                index: 0,
                round: {
                    entries: { ann: handOf({ numbers: [3] }), ben: handOf({ numbers: [4] }) },
                    out: [],
                },
                step: { part: 'entry', player: 'cat' },
            })
        );
        press('Skip Cat and finish the round');
        await waitFor(async () => {
            const store = await open();
            const saved = await store.game('g-1');
            store.close();
            expect(saved?.rounds).toEqual([
                {
                    entries: { ann: handOf({ numbers: [3] }), ben: handOf({ numbers: [4] }) },
                    out: ['cat'],
                },
            ]);
        });
        expect(
            await screen.findByText('Round 1 saved. Ann 3. Ben 4. Cat out, cannot win.')
        ).toBeVisible();
    });

    it('says what missing it costs everyone out of a round a skip finishes', async () => {
        window.history.replaceState(null, '', '/game/?id=g-1');
        const { open } = await filledDatabase({
            players: playersNamed(['Ann', 'Ben', 'Cat', 'Dan']),
            games: [
                {
                    ...flip7(AT_ANN),
                    players: ['ann', 'ben', 'cat', 'dan'],
                    draft: {
                        index: 0,
                        round: {
                            entries: {
                                ben: handOf({ numbers: [3] }),
                                cat: handOf({ numbers: [4] }),
                            },
                            out: ['ann'],
                        },
                        step: { part: 'entry', player: 'dan' },
                    },
                },
            ],
        });
        render(
            <AppFrame screen="game" title="Game in play">
                <GameScreen open={open} />
            </AppFrame>
        );
        fireEvent.click(
            await screen.findByRole('button', { name: 'Skip Dan and finish the round' })
        );
        expect(
            await screen.findByText('Round 1 saved. Ben 3. Cat 4. Ann and Dan out, cannot win.')
        ).toBeVisible();
    });

    /** Three rounds saved, or as many of them as given, each with one player out of it. */
    const missedBy = (...out: string[]) =>
        out.map((one) => ({
            entries: Object.fromEntries(
                ['ann', 'ben', 'cat']
                    .filter((player) => player !== one)
                    .map((player) => [player, handOf({ numbers: [3] })])
            ),
            out: [one],
        }));

    it('says nothing of the win where a skip leaves no one who missed no round', async () => {
        await draw({
            ...flip7({
                index: 2,
                round: { entries: {}, out: [] },
                step: { part: 'entry', player: 'ann' },
            }),
            rounds: missedBy('ben', 'cat'),
        });
        press('Skip Ann this round');
        await heard(appLine(), 'Ann is out of this round.');
        expect(screen.getByText('Ann is out, and a round needs two players.')).toBeVisible();
        for (const label of ['Next: Cat', 'Save the round']) {
            await waitFor(() => {
                expect(screen.getByRole('button', { name: label })).not.toHaveAttribute(
                    'aria-disabled',
                    'true'
                );
            });
            press(label);
        }
        expect(await screen.findByText(/Ann out of the round\. Ben 0\. Cat 0\./)).toBeVisible();
    });

    it('counts who is out of a saved round opened again by who is out of it now', async () => {
        const everyone = Object.fromEntries(
            ['ann', 'ben', 'cat'].map((player) => [player, handOf({ numbers: [3] })])
        );
        await draw({
            ...flip7({
                index: 0,
                round: { entries: everyone, out: [] },
                step: { part: 'entry', player: 'ben' },
            }),
            rounds: missedBy('ann', 'ben', 'cat'),
        });
        // Ann missed only the round opened again, and is back in it, so the win is out of reach
        // for whoever sits it out.
        press('Skip Ben this round');
        expect(await screen.findByText('Ben is out and cannot win. Two must play.')).toBeVisible();
    });
});

describe('the card grids, one stop each', () => {
    const grid = (name: string) => screen.getByRole('toolbar', { name });
    const stops = (name: string) => grid(name).querySelectorAll('[tabindex="0"]').length;

    it('writes each grid as a group, which the kit names a toolbar once it is attached', () => {
        const markup = renderToStaticMarkup(
            <Flip7Keys
                name="Ann"
                hand={{ numbers: [], modifiers: [], bust: false }}
                why=""
                onChange={() => undefined}
            />
        );
        for (const name of ['Number cards', 'Modifier cards'])
            expect(markup).toMatch(
                new RegExp(
                    `role="group" aria-label="${name}"|aria-label="${name}"[^>]*role="group"`
                )
            );
    });

    it('gives each grid one stop, and leaves an arrow held with a modifier key to the browser', async () => {
        await draw();
        expect(stops('Number cards')).toBe(1);
        expect(stops('Modifier cards')).toBe(1);
        const zero = screen.getByRole('button', { name: '0' });
        zero.focus();
        // fireEvent says whether the event went on unprevented.
        expect(fireEvent.keyDown(zero, { key: 'ArrowLeft', altKey: true })).toBe(true);
        expect(fireEvent.keyDown(zero, { key: 'ArrowRight', metaKey: true })).toBe(true);
        expect(fireEvent.keyDown(zero, { key: 'ArrowRight' })).toBe(false);
        expect(screen.getByRole('button', { name: '1' })).toHaveFocus();
    });

    it("moves a grid's stop to a card that is tapped, as browsers that do not focus a tapped button need", async () => {
        await draw();
        fireEvent.click(screen.getByRole('button', { name: '5' }));
        expect(screen.getByRole('button', { name: '5' })).toHaveAttribute('tabindex', '0');
        expect(screen.getByRole('button', { name: '0' })).toHaveAttribute('tabindex', '-1');
    });

    it("starts each player's grids at their first card", async () => {
        await draw();
        fireEvent.click(screen.getByRole('button', { name: '9' }));
        expect(screen.getByRole('button', { name: '9' })).toHaveAttribute('tabindex', '0');
        press('Next: Ben');
        await heard(appLine(), 'Ben is next.');
        expect(screen.getByRole('button', { name: '0' })).toHaveAttribute('tabindex', '0');
        expect(stops('Number cards')).toBe(1);
    });
});

describe('a game changed in another tab', () => {
    afterEach(() => {
        vi.restoreAllMocks();
        noWakeLock();
    });

    const at = (player: string, entries: Record<string, unknown> = {}, index = 0) => ({
        index,
        round: { entries, out: [] },
        step: { part: 'entry', player } as const,
    });
    const card = (name: string) => screen.getByRole('button', { name });
    /** Presses a button with focus on it, as a keyboard does. */
    const pressOn = (name: string | RegExp) => {
        const button = screen.getByRole('button', { name });
        button.focus();
        fireEvent.click(button);
        return button;
    };
    /** Lets every save, read, draw and move of focus under way land. */
    // Focus asked for as one wait ends has moved by the end of the second.
    const rest = async (time = 60) => {
        for (const wait of [time, 60])
            await act(() => new Promise((resolve) => setTimeout(resolve, wait)));
    };
    const unlock = async () => {
        setShown(false);
        setShown(true);
        await rest();
    };

    it('changes nothing on the page as a phone with one tab is unlocked, and takes the next tap', async () => {
        await draw();
        const key = pressOn('7');
        // The words said so far leave the status line first.
        await rest(3500);
        const changes: MutationRecord[] = [];
        const watch = new MutationObserver((seen) => changes.push(...seen));
        watch.observe(document.body, {
            subtree: true,
            childList: true,
            attributes: true,
            characterData: true,
        });
        await unlock();
        expect(changes).toEqual([]);
        watch.disconnect();
        expect(key).toHaveFocus();
        expect(key).toHaveAttribute('aria-pressed', 'true');
        // Nor is the next tap ignored.
        press('9');
        await rest();
        expect(card('9')).toHaveAttribute('aria-pressed', 'true');
    });

    it('says a refused tap in the toast, lets the old hand go and keeps focus on the key', async () => {
        const { open } = await draw();
        const newer = await changeElsewhere(open, () => ({
            draft: at('ann', { ann: hand([3]) }),
        }));
        const key = pressOn('7');
        await waitFor(() => {
            expect(toastNow()).toBe(NOT_KEPT);
        });
        await rest();
        expect(key).toHaveAttribute('aria-pressed', 'false');
        expect(card('3')).toHaveAttribute('aria-pressed', 'true');
        expect(key).toHaveFocus();
        expect(screen.queryByRole('alert')).toBeNull();
        expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
        expect(await storedNow(open)).toEqual(newer);
    });

    it('keeps more cards tapped straight after a refused one in no hand', async () => {
        const later = heldClock();
        const { open } = await draw();
        const told = toldFromNow();
        const newer = await changeElsewhere(open, () => ({ draft: at('ben', { ann: hand([3]) }) }));
        for (const name of ['7', '9', '11']) {
            fireEvent.click(card(name));
            await rest();
        }
        expect(screen.getByRole('button', { name: 'Next: Cat' })).toBeInTheDocument();
        for (const name of ['7', '9', '11'])
            expect(card(name)).toHaveAttribute('aria-pressed', 'false');
        for (const name of ['Next: Cat', 'Skip Ben this round', 'Discard the game']) {
            press(name);
            await rest();
        }
        expect(await storedNow(open)).toEqual(newer);
        expect(toastNow()).toBe(NOT_KEPT);
        later();
        fireEvent.click(card('9'));
        await rest();
        expect((await storedNow(open))?.draft?.round).toMatchObject({
            entries: { ann: hand([3]), ben: hand([9]) },
        });
        expect(told).toEqual([NOT_KEPT]);
        // The words outlast the next card, and no key moves as they go.
        expect(toastNow()).toBe(NOT_KEPT);
    });

    it("shows the same player's hand as the other tab left it once shown again, and says nothing", async () => {
        const later = heldClock();
        const { open } = await draw();
        press('7');
        await rest();
        const newer = await changeElsewhere(open, () => ({
            draft: at('ann', { ann: hand([11]) }),
        }));
        await unlock();
        expect(card('11')).toHaveAttribute('aria-pressed', 'true');
        expect(card('7')).toHaveAttribute('aria-pressed', 'false');
        expect(toastNow()).toBe('');
        // A tap on its way as the hand changed was meant for the one before.
        press('9');
        await rest();
        expect(await storedNow(open)).toEqual(newer);
        later();
        press('9');
        await rest();
        expect((await storedNow(open))?.draft?.round).toMatchObject({
            entries: { ann: hand([9, 11]) },
        });
    });

    it('saves no round where its last entry was pressed over a newer copy', async () => {
        const entries = { ann: hand([1]), ben: hand([2]) };
        const { open } = await draw(flip7(at('cat', entries)));
        const newer = await changeElsewhere(open, () => ({
            draft: at('cat', { ...entries, cat: hand([4]) }),
        }));
        pressOn('Save the round');
        await rest();
        expect(await storedNow(open)).toEqual(newer);
        expect(toastNow()).toBe(NOT_KEPT);
    });

    it('takes no round from a skip that would have finished it, and asks for no move of focus', async () => {
        const entries = { ann: hand([1]), ben: hand([2]) };
        const { open } = await draw(flip7(at('cat', entries)));
        const newer = await changeElsewhere(open, () => ({
            draft: at('cat', { ...entries, ann: hand([5]) }),
        }));
        const skip = pressOn('Skip Cat and finish the round');
        const said = heardFromNow();
        await rest(800);
        expect(await storedNow(open)).toEqual(newer);
        expect(skip).toHaveFocus();
        expect(said.join(' ')).not.toContain('is out');
    });

    it('sends focus to the main region and says why, once, as the game is gone', async () => {
        const { open } = await draw();
        await discardElsewhere(open);
        const said = heardFromNow();
        pressOn('7');
        expect(await screen.findByText(GONE, { selector: 'p' })).toBeVisible();
        await waitFor(() => {
            expect(screen.getByRole('main')).toHaveFocus();
        });
        await rest(800);
        expect(said.filter((words) => words === GONE)).toHaveLength(1);
        expect(toastNow()).toBe('');
        expect(await storedNow(open)).toBeNull();
    });

    it.each([
        ['a skip', 'Skip Ann this round', AT_ANN],
        ['a put back', 'Put Cat back', { ...AT_ANN, round: { entries: {}, out: ['cat'] } }],
        ['a discard', 'Discard the game', AT_ANN],
    ])('says only that the game is gone after %s in it', async (_, name, draft) => {
        const { open } = await draw(flip7(draft));
        await rest(800);
        await discardElsewhere(open);
        const said = heardFromNow();
        pressOn(name);
        await rest(800);
        expect(said).toEqual([GONE]);
        expect(toastNow()).toBe('');
    });

    it('starts the moment again with each press ignored in it', async () => {
        const later = heldClock();
        const { open } = await draw();
        const newer = await changeElsewhere(open, () => ({ draft: at('ben', { ann: hand([3]) }) }));
        for (const name of ['7', '9', '11']) {
            fireEvent.click(card(name));
            await rest();
            later(600);
        }
        expect(await storedNow(open)).toEqual(newer);
    });

    it.each([
        // Each in a round where, once kept, it would move focus to another button.
        ['a skip', 'Skip Ann this round', [], ['ann', 'ben', 'cat']],
        ['a put back', 'Put Cat back', ['cat'], ['ann', 'ben', 'cat', 'dan']],
    ])('leaves focus on %s refused for a newer copy', async (_, name, out, players) => {
        const round = (entries: Record<string, unknown>) => ({
            ...AT_ANN,
            round: { entries, out },
        });
        const { open } = await draw({ ...flip7(round({})), players });
        const newer = await changeElsewhere(open, () => ({ draft: round({ ann: hand([3]) }) }));
        const button = pressOn(name);
        await rest(200);
        expect(await storedNow(open)).toEqual(newer);
        expect(button).toBeInTheDocument();
        expect(button).toHaveFocus();
    });

    it.each([
        ['a skip', 'Skip Ann this round', [], ['ann']],
        ['a put back', 'Put Cat back', ['cat'], []],
    ])(
        'sends focus to the main region as %s is refused and its button goes',
        async (_, name, out, since) => {
            const { open } = await draw(flip7({ ...AT_ANN, round: { entries: {}, out } }));
            await changeElsewhere(open, () => ({
                draft: { ...at('ben'), round: { entries: {}, out: since } },
            }));
            const button = pressOn(name);
            await rest(200);
            expect(button).not.toBeInTheDocument();
            expect(screen.getByRole('main')).toHaveFocus();
        }
    );

    it('offers no summary of an entry refused at Next', async () => {
        const { open } = await draw(flip7(at('ann', { ann: hand([7]) })));
        const told = toldFromNow();
        const newer = await changeElsewhere(open, () => ({
            draft: at('ann', { ann: hand([3]) }),
        }));
        pressOn('Next: Ben');
        await rest(200);
        expect(await storedNow(open)).toEqual(newer);
        expect(told).toEqual([NOT_KEPT]);
    });

    it('does not say a game discarded here is gone', async () => {
        await draw();
        const said = heardFromNow();
        pressOn('Discard the game');
        await rest(800);
        expect(said).not.toContain(GONE);
    });

    it('does not say the words again with a card kept after they are closed', async () => {
        const later = heldClock();
        const { open } = await draw();
        await changeElsewhere(open, () => ({ draft: at('ann', { ann: hand([3]) }) }));
        press('7');
        await rest();
        expect(toastNow()).toBe(NOT_KEPT);
        press('Close');
        await rest();
        expect(toastNow()).toBe('');
        later();
        press('9');
        await rest();
        expect(card('9')).toHaveAttribute('aria-pressed', 'true');
        expect(toastNow()).toBe('');
    });

    it('says once that presses ignored after a read did not go through', async () => {
        const { open } = await draw();
        await changeElsewhere(open, () => ({ draft: at('ann', { ann: hand([3]) }) }));
        await unlock();
        const told = toldFromNow();
        press('7');
        await rest();
        expect(toastNow()).toBe(NOT_KEPT);
        press('9');
        await rest();
        press('Close');
        await rest();
        press('11');
        await rest();
        expect(told).toEqual([NOT_KEPT]);
        expect(toastNow()).toBe('');
        // The next copy that lands is another run of presses.
        await changeElsewhere(open, () => ({ draft: at('ann', { ann: hand([4]) }) }));
        await unlock();
        press('7');
        await rest();
        expect(toastNow()).toBe(NOT_KEPT);
    });

    it('takes an Undo off the toast as a newer copy lands', async () => {
        const { open } = await draw();
        press('7');
        await rest();
        press('Next: Ben');
        await screen.findByRole('button', { name: 'Undo' });
        await rest();
        await changeElsewhere(open, () => ({ draft: at('cat', { ann: hand([7]) }) }));
        await unlock();
        expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
        expect(toastNow()).toBe('');
    });

    it('says an Undo could not put back a game changed since', async () => {
        const { open } = await draw();
        press('7');
        await rest();
        press('Next: Ben');
        const undo = await screen.findByRole('button', { name: 'Undo' });
        await rest();
        const newer = await changeElsewhere(open, () => ({
            draft: at('cat', { ann: hand([7]) }),
        }));
        fireEvent.click(undo);
        await waitFor(() => {
            expect(toastNow()).toBe(
                'This could not be put back, since the game changed in another tab or the installed app.'
            );
        });
        expect(await storedNow(open)).toEqual(newer);
        expect(screen.getByRole('button', { name: 'Skip Cat this round' })).toBeInTheDocument();
    });
});
