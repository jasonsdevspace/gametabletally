import { type Problem, score, type ScoreResult } from '@gametabletally/scoring';

import { type Counted, countEvent } from '../analytics.js';
import {
    compareInstants,
    MOST_ROUNDS,
    type SavedDraft,
    type SavedGame,
    type SavedPlayer,
    type SavedStep,
    toScoreInput,
} from '../store/format.js';
import { keepStorage, refusalOf, type Store } from '../store/store.js';
import { type Refused, refusedOf } from './refused.js';
import {
    type DraftRound,
    emptyRound,
    knowsGame,
    playingIn,
    read,
    sameStep,
    sameValue,
    stepsOf,
    toDraftRound,
    withOut,
    write,
} from './steps.js';

/**
 * Games in progress: the one place the round being entered, whose turn it is, undo and a reopened
 * round are worked out, for every game alike.
 *
 * It holds each game as the store saved it, its draft included, and saves it again after every
 * change. Scores are never held here: each game is handed to the scoring package as it stands and
 * the answer is read, problems included. Only saved rounds count toward a game's result, so a hand
 * half entered scores nothing and ends no game. The draft is scored apart, as a preview of the
 * round so far. A screen reads it through React's hook for an outside store, by `subscribe` and
 * `snapshot`, and a test drives it with no page.
 */

/** A game's draft as a screen shows it. */
export interface DraftInPlay extends SavedDraft {
    readonly round: DraftRound;
    /** The steps of the round, in order, for the players in it. */
    readonly steps: readonly SavedStep[];
    /** The players in the round, in seat order. */
    readonly playing: readonly string[];
    /**
     * The game scored with the draft in its place, for what the rules say of the round so far.
     * Its totals count nothing of a round that is not whole.
     */
    readonly preview: ScoreResult;
    /** Whether the round is whole by the rules, and so can be saved. */
    readonly ready: boolean;
}

/** A value for a step of a round, as several are entered in one change. */
export interface StepValue {
    readonly step: SavedStep;
    readonly value: unknown;
}

/** A round with the values given written in, in order. */
const writeAll = (round: DraftRound, values: readonly StepValue[]): DraftRound =>
    values.reduce((written, { step, value }) => write(written, step, value), round);

/** A game as a screen shows it. */
export interface GameInPlay {
    /** The game as it is saved, or as it will be once a failed save goes through. */
    readonly saved: SavedGame;
    /** The scoring package's answer for the saved rounds. */
    readonly result: ScoreResult;
    /** Why the rules take nothing of the game, or null for a game they score. */
    readonly refused: Refused | null;
    /** The round being entered, or null for a game that is over or that the rules refuse. */
    readonly draft: DraftInPlay | null;
    /** Why the last change was not saved, or null when everything is. */
    readonly error: string | null;
    /**
     * Goes up each time a copy saved in another tab takes the place of the one held here, so a
     * screen lets go of what was tapped over the earlier one.
     */
    readonly taken: number;
}

/** The kind of change that can be taken back. */
export type UndoKind = 'entry' | 'out' | 'round' | 'draft' | 'discard';

export interface PlaySnapshot {
    /** Every game, the last changed first. */
    readonly games: readonly GameInPlay[];
    /** The last change and the game it was in, while it can be taken back, or null. */
    readonly undo: { readonly kind: UndoKind; readonly game: string } | null;
    /**
     * Goes up as a change made here is let go for a copy saved in another tab, once for each copy
     * taken, where the game is still on the phone. The frame tells the visitor as it does. An Undo
     * let go is not counted, since `undo` resolves to whether it was.
     */
    readonly letGo: number;
}

/** What saving a round came to. */
export type SavedRound =
    | {
          readonly saved: true;
          /**
           * `ended` when the round ended the game, or ended it at another round than before, and
           * `resumed` when it put a finished one back in play, and null when it did neither.
           */
          readonly outcome: 'ended' | 'resumed' | null;
      }
    | {
          readonly saved: false;
          /** What the rules refuse in the round, which keeps it from being whole. */
          readonly problems: readonly Problem[];
          /**
           * Why the store refused the save, or null when the round was not whole. A refused save
           * leaves the round saved in memory, to save again with `retry`. Where another tab had
           * changed the game it is `MOVED`, and the round is let go for the copy stored.
           */
          readonly error: string | null;
          /** Set where the game holds as many rounds as it can, and this one was let go. */
          readonly full?: true;
      };

/** A new game, as a screen starts one. */
export interface NewGame {
    readonly id: string;
    readonly game: string;
    readonly rules: number;
    readonly options: Readonly<Record<string, unknown>>;
    readonly players: readonly string[];
}

export interface Play {
    readonly subscribe: (listener: () => void) => () => void;
    readonly snapshot: () => PlaySnapshot;
    /**
     * Reads every game from the store, as when the app opens or a page is shown again, so a change
     * made in another tab is read. A game no other tab has changed stays the very record it was,
     * with a change whose save failed.
     */
    readonly load: () => Promise<void>;
    readonly start: (game: NewGame) => Promise<void>;
    /**
     * Enters the value of the step the round is at, and moves to the next step still empty, from
     * the start again after the last.
     */
    readonly enter: (id: string, value: unknown) => Promise<void>;
    /**
     * Enters several steps' values in one change, as a game that takes every player's bid on one
     * screen does, and moves to the next step still empty after the last of them, or, in a saved
     * round opened again, to the step after it.
     */
    readonly enterAll: (id: string, values: readonly StepValue[]) => Promise<void>;
    /**
     * Keeps several steps' values without moving on, as every player's bid is set on one screen,
     * so a page loaded again comes back to them. Like a hold, it offers no undo of its own.
     */
    readonly holdAll: (id: string, values: readonly StepValue[]) => Promise<void>;
    /**
     * Keeps a value for the step the round is at without moving on, as a hand is tapped in a card
     * at a time, so a page loaded again in the middle of a hand comes back to it. It is taken back
     * by tapping again, so it offers no undo of its own, and leaves the last one in place.
     */
    readonly hold: (id: string, value: unknown) => Promise<void>;
    /** Moves the round to a step of its own, to correct an entry. */
    readonly goTo: (id: string, step: SavedStep) => Promise<void>;
    /**
     * Names the players out of the round, who are then passed over, with what they had entered
     * taken out.
     */
    readonly setOut: (id: string, out: readonly string[]) => Promise<void>;
    /**
     * Saves the round being entered. Players named as out are taken out of it first, and the
     * values given written in, in the same change, as when the last player still to enter is
     * skipped or every player's tricks are entered on one screen, so the round never stands with no
     * step, and undo puts it back as it was before.
     */
    readonly saveRound: (
        id: string,
        out?: readonly string[],
        values?: readonly StepValue[]
    ) => Promise<SavedRound>;
    /**
     * Makes a draft of a saved round. The round stays as it was until the draft is saved. It is
     * refused while the round being entered holds anything of its own. Like `dropDraft` and
     * `discard`, it throws `MOVED` where another tab has changed the game.
     */
    readonly reopen: (id: string, index: number) => Promise<void>;
    /**
     * Lets the draft go: a reopened round stays as it was saved, and the game goes on with an
     * empty next round, or none once it is over. Where the store refuses that, it throws and the
     * draft stays open, since what was let go here would be back once the game was read again.
     */
    readonly dropDraft: (id: string) => Promise<void>;
    /** Removes a game, which undo puts back. */
    readonly discard: (id: string) => Promise<void>;
    /**
     * Puts back what was there before the last change, and resolves to whether it did. It does
     * not when the game has changed since, in another tab. It throws, and leaves the games as they
     * were, where the database is closed or the store fails to put a discarded game back, which
     * can then be undone again. Any other change the store refuses to save is taken back all the
     * same, to save again with `retry`.
     */
    readonly undo: () => Promise<boolean>;
    /** Forgets the last change, as its toast goes. */
    readonly dismissUndo: () => void;
    /**
     * Saves a game again whose last save failed, as it is held here. Like any change, it is let go
     * where another tab has saved the game since.
     */
    readonly retry: (id: string) => Promise<void>;
    /**
     * Resolves once every change asked for so far is saved or refused, so a screen that is left
     * lets its database go only after the last tap is written.
     */
    readonly settled: () => Promise<void>;
}

/**
 * Whether a round being entered is a saved round opened again to change it, rather than the next
 * one. False where no round is being entered.
 */
export const isChanging = (
    saved: Pick<SavedGame, 'rounds'>,
    draft: Pick<SavedDraft, 'index'> | null
): boolean => draft !== null && draft.index < saved.rounds.length;

/**
 * Whether the rules have ended a game and no saved round of it is open to change, which would put
 * it back in play until it is saved or let go, as the start screen offers it then. It reads the
 * game as saved and the scoring package's answer for it, so a player's record counts the same
 * games the history names a winner for. A game the rules refuse is never finished by this, though
 * the history may list it.
 */
export const isFinished = ({
    result,
    saved,
}: {
    readonly result: ScoreResult;
    readonly saved: SavedGame;
}): boolean => result.state === 'over' && !isChanging(saved, saved.draft);

/** The game scored as it is saved. */
const scored = (game: SavedGame): ScoreResult => score(toScoreInput(game));

/** The saved rounds with a round in a place, replacing a saved one or after the last. */
const withRound = (rounds: readonly unknown[], index: number, round: unknown): unknown[] =>
    index < rounds.length
        ? rounds.map((saved, at) => (at === index ? round : saved))
        : [...rounds, round];

/**
 * Whether a step of a round being entered is still to be entered and can be asked now: a player's
 * entry still empty, or a step of the round's own, such as who ended it, once every player's entry
 * is in, so a player put back in the round is asked before it.
 */
const isOpen = (steps: readonly SavedStep[], round: DraftRound) => {
    const empty = (step: SavedStep) => read(round, step) === undefined;
    const playersLeft = steps.some((step) => step.player !== null && empty(step));
    return (step: SavedStep): boolean => empty(step) && (step.player !== null || !playersLeft);
};

/**
 * The step a round moves to from the place given: in a round being entered, the first still to be
 * entered from there on and then from the start, or null when all are. In a saved round opened
 * again, whose every step is entered, the next step in order, or null after the last, so each
 * entry can be changed in turn before the round is saved.
 */
const nextStep = (
    steps: readonly SavedStep[],
    round: DraftRound,
    from: number,
    reopened = false
): SavedStep | null => {
    if (reopened) return steps[from] ?? null;
    const open = isOpen(steps, round);
    return steps.slice(from).find(open) ?? steps.find(open) ?? null;
};

/**
 * The step a round moves to once the value given is entered for the step it is at, or null when
 * none is left, as `enter` moves it. A screen names what comes next by it.
 */
export const stepAfter = (game: GameInPlay, value: unknown): SavedStep | null => {
    const draft = game.draft;
    const step = draft?.step ?? null;
    if (draft === null || step === null) return null;
    const round = write(draft.round, step, value);
    const steps = stepsOf(game.saved.game, game.saved.players, round);
    const at = steps.findIndex((one) => sameStep(one, step));
    return nextStep(steps, round, at + 1, isChanging(game.saved, draft));
};

/**
 * The game scored with the value given entered for the step the round is at, as a tap makes it
 * before the save of it lands, so a screen judges what was tapped rather than what is kept. It is
 * null where the round has no step.
 */
export const previewWith = (game: GameInPlay, value: unknown): ScoreResult | null => {
    const draft = game.draft;
    const step = draft?.step ?? null;
    if (draft === null || step === null) return null;
    const round = write(draft.round, step, value);
    return score({
        ...toScoreInput(game.saved),
        rounds: withRound(game.saved.rounds, draft.index, round),
    });
};

/** A draft of a new round at a place, at its first step. */
const newDraft = (game: SavedGame, index: number): SavedDraft => {
    const round = emptyRound();
    return { index, round, step: stepsOf(game.game, game.players, round)[0] ?? null };
};

/**
 * The draft a game goes on with after a round is saved or let go: the next round, or none once it
 * is over.
 */
const followingDraft = (game: SavedGame): SavedDraft | null =>
    scored(game).state === 'over' ? null : newDraft(game, game.rounds.length);

/**
 * Whether a draft holds anything of its own: for a new round anything entered, and for a reopened
 * one anything that differs from the round as it was saved.
 */
const touched = (game: SavedGame): boolean => {
    if (game.draft === null) return false;
    const { index, round } = game.draft;
    const origin = isChanging(game, game.draft) ? toDraftRound(game.rounds[index]) : emptyRound();
    return !sameValue(toDraftRound(round), origin);
};

/** How many rounds a finished game was scored to, which says at which round it ended. */
const scoredTo = (result: ScoreResult): number =>
    result.rounds.filter(({ state }) => state === 'scored').length;

const view = (game: SavedGame, error: string | null, taken: number): GameInPlay => {
    const result = scored(game);
    const refused = refusedOf(result);
    // No round of a refused game can be entered or saved, so none is drawn. The saved one is kept.
    if (game.draft === null || refused !== null)
        return { saved: game, result, refused, draft: null, error, taken };
    const { index } = game.draft;
    const round = toDraftRound(game.draft.round);
    const preview = score({ ...toScoreInput(game), rounds: withRound(game.rounds, index, round) });
    // The scoring package scores a round only once it is whole and nothing in it is refused.
    const ready = preview.rounds[index]?.state === 'scored';
    return {
        saved: game,
        result,
        refused,
        draft: {
            ...game.draft,
            round,
            steps: stepsOf(game.game, game.players, round),
            playing: playingIn(game.players, round),
            preview,
            ready,
        },
        error,
        taken,
    };
};

/** What saving a round did to the game, from its scores before and after. */
const outcomeOf = (before: ScoreResult, after: ScoreResult): 'ended' | 'resumed' | null => {
    if (after.state !== 'over') return before.state === 'over' ? 'resumed' : null;
    return before.state !== 'over' || scoredTo(before) !== scoredTo(after) ? 'ended' : null;
};

const lastChangedFirst = (first: GameInPlay, second: GameInPlay): number =>
    compareInstants(second.saved.changed, first.saved.changed);

/** What is said of a game the store refused with no sentence of its own for a visitor. */
export const NOT_SAVED =
    "The game's latest changes could not be saved on this phone. Keep the app open and try again.";

/** What is said of a game that could not be started, where the store has no words of its own. */
export const NOT_STARTED = 'The game could not be started. Try again.';

/** Why a saved round does not open over one that holds something, for the screen to put in words. */
export const ROUND_OPEN = 'The round being entered holds something.';

/**
 * Why a change came to nothing where the store held another copy of the game than the one it was
 * made to. The frame says so, as `letGo` goes up. An Undo that comes to this has words of its own,
 * and a game that is gone is said by its screen.
 */
const MOVED = 'The game changed in another tab.';

/**
 * Whether a change was let go for a copy saved in another tab. The frame has said so, or the screen
 * where the game is gone.
 */
export const isMoved = (error: unknown): boolean =>
    error instanceof Error && error.message === MOVED;

/**
 * What a store's refusal says, as a sentence: its own where it was written for a visitor, and never
 * the browser's, which may be technical or empty.
 */
const reason = (error: unknown): string => refusalOf(error) ?? NOT_SAVED;

/** The last change, with what was there before it. */
interface Last {
    readonly kind: UndoKind;
    readonly game: string;
    readonly before: SavedGame;
    /**
     * The removed players a discarded game names. Another tab lets go of one no game names, so Undo
     * puts back any that have gone.
     */
    readonly removed?: readonly SavedPlayer[];
}

/**
 * Opens the games in progress over a store. `now` gives the time each change is saved at, as an
 * ISO 8601 date and time in UTC, and a test passes its own. `askToKeep` asks the browser to keep
 * what is saved each time a started game is saved, since from then the phone holds something worth
 * keeping. A browser that has agreed already is not asked again. `count` counts a game started
 * and a game finished by the game it is, and a game is counted as finished once while the model is
 * open, however often it is put back in play and ended again. A saved game does not say whether
 * it was over before, since undo and a changed round put it back as if it never was, so a game
 * put back in play and ended again after the app is opened afresh is counted as finished again.
 *
 * A change replaces only the copy of the game this model last read or wrote. Where another tab has
 * saved the game since, nothing is written and the stored copy takes the place of the one held here.
 */
export const openPlay = (
    store: Store,
    now: () => string = () => new Date().toISOString(),
    askToKeep: () => Promise<unknown> = () => keepStorage(),
    count: (event: Counted, game: string) => void = countEvent
): Play => {
    const games = new Map<string, SavedGame>();
    const errors = new Map<string, string>();
    // When the stored copy of each game was changed, as this model last read or wrote it. A save
    // the store failed leaves it as it was, while the game held here has moved on.
    const stored = new Map<string, string>();
    const taken = new Map<string, number>();
    // The games with a change let go since their stored copy was last taken, each counted once.
    const lost = new Set<string>();
    let letGo = 0;
    let last: Last | null = null;
    const listeners = new Set<() => void>();
    let current: PlaySnapshot = { games: [], undo: null, letGo: 0 };
    // Each game's view is kept by its record until its error changes, so a change to one game
    // leaves the others as they were scored, however many are kept, and reading the saved games
    // again scores only those another tab has changed.
    const views = new WeakMap<SavedGame, GameInPlay>();
    // Each change waits for the one before it, so two taps never save over each other.
    let queue: Promise<unknown> = Promise.resolve();
    // The games counted as finished, so a round undone and saved again is not counted twice, and
    // the ones the last round has ended, counted once that round is saved.
    const finished = new Set<string>();
    const ending = new Set<string>();

    const viewOf = (game: SavedGame): GameInPlay => {
        const error = errors.get(game.id) ?? null;
        const cached = views.get(game);
        if (cached?.error === error) return cached;
        const fresh = view(game, error, taken.get(game.id) ?? 0);
        views.set(game, fresh);
        return fresh;
    };

    const publish = () => {
        current = {
            games: [...games.values()].map(viewOf).sort(lastChangedFirst),
            undo: last === null ? null : { kind: last.kind, game: last.game },
            letGo,
        };
        for (const listener of listeners) listener();
    };

    /** Forgets the last change, which leaves none to take back. */
    const forget = () => {
        if (last === null) return;
        last = null;
        publish();
    };

    const inOrder = <Result>(work: () => Promise<Result>): Promise<Result> => {
        const run = queue.then(work, work);
        queue = run.catch(() => undefined);
        return run;
    };

    /**
     * Puts the copy the store holds in the place of the one held here, or takes the game away where
     * the store holds none. What was still to be done to the earlier one goes with it, its Undo
     * included, which could only be refused.
     */
    const take = (id: string, copy: SavedGame | null) => {
        taken.set(id, (taken.get(id) ?? 0) + 1);
        lost.delete(id);
        errors.delete(id);
        ending.delete(id);
        if (last?.game === id) last = null;
        if (copy === null) {
            games.delete(id);
            stored.delete(id);
        } else {
            games.set(id, copy);
            stored.set(id, copy.changed);
        }
    };

    /** Counts a change let go for another tab's copy, where that left a game to look at. */
    const lose = (id: string) => {
        if (lost.has(id) || !games.has(id)) return;
        lost.add(id);
        letGo += 1;
    };

    /**
     * The time to save a change at, always later than the copy it replaces. Another tab tells the
     * two copies apart by their times, so two saves in one thousandth of a second, or a phone's
     * clock set back, never give both the same one.
     */
    const later = (id: string): string => {
        const at = now();
        const was = Date.parse(stored.get(id) ?? '');
        return Date.parse(at) <= was ? new Date(was + 1).toISOString() : at;
    };

    const gameOf = (id: string): SavedGame => {
        const game = games.get(id);
        if (!game) throw new Error('There is no game in progress with this id.');
        return game;
    };

    const draftOf = (game: SavedGame): SavedDraft => {
        if (game.draft === null) throw new Error('The game has no round being entered.');
        return game.draft;
    };

    /**
     * Makes a change to a game as it is held, once every change before it is made, and says of one
     * another tab got ahead of that it was let go. A change waits its turn, and one asked for before
     * another tab's copy was taken is let go too, since it could be written into another player's
     * part of the round. `moved` gives what a change let go comes to.
     */
    const change = <Result>(
        id: string,
        moved: () => Result,
        work: (game: SavedGame) => Promise<Result>
    ): Promise<Result> => {
        const seen = taken.get(id);
        return inOrder(async () => {
            if (taken.get(id) === seen) return work(gameOf(id));
            lose(id);
            publish();
            return moved();
        });
    };

    /** A change to the round being entered, which comes to nothing more where it is let go. */
    const enterInto = (id: string, work: (game: SavedGame) => Promise<unknown>): Promise<void> =>
        change(
            id,
            () => undefined,
            async (game) => {
                await work(game);
            }
        );

    /** What a change to more than the round's entries comes to where it is let go. */
    const refuse = (): never => {
        throw new Error(MOVED);
    };

    /** Takes the stored copy in place of a change made straight to the store, and says so. */
    const giveWay = (id: string, copy: SavedGame | null): never => {
        take(id, copy);
        lose(id);
        publish();
        return refuse();
    };

    /** The game with players named as out of the round being entered, which then has no step. */
    const withPlayersOut = (game: SavedGame, out: readonly string[]): SavedGame => {
        const draft = draftOf(game);
        const reopened = isChanging(game, draft);
        const round = withOut(toDraftRound(draft.round), game.players, out, reopened);
        return { ...game, draft: { ...draft, round, step: null } };
    };

    /** The game with values written into the round being entered. */
    const withValues = (game: SavedGame, values: readonly StepValue[]): SavedGame => {
        const draft = draftOf(game);
        return { ...game, draft: { ...draft, round: writeAll(toDraftRound(draft.round), values) } };
    };

    /**
     * Saves a game as it stands over the copy it was made from, and resolves to why the store
     * refused it, or null. Where another copy is stored, that one is taken and it says `MOVED`.
     */
    const save = async (game: SavedGame): Promise<string | null> => {
        try {
            const standing = await store.saveGame(game, stored.get(game.id) ?? null);
            if (standing !== null) {
                take(game.id, standing.stored);
                return MOVED;
            }
            stored.set(game.id, game.changed);
            errors.delete(game.id);
            if (ending.delete(game.id) && scored(game).state === 'over') {
                finished.add(game.id);
                count('Game finished', game.game);
            }
            return null;
        } catch (error) {
            const why = reason(error);
            errors.set(game.id, why);
            return why;
        }
    };

    /**
     * Keeps a game as changed and saves it, and resolves to why the store refused it, or null. A
     * refused save leaves the change in place, with the reason beside it, so the entry is still
     * there to save again. The change becomes the one undo takes back, or, where it is not one to
     * take back, leaves none, so undo never goes back further than one step. A change another tab
     * got ahead of is let go, and undo with it.
     */
    const keep = async (
        game: SavedGame,
        undo: { readonly kind: UndoKind; readonly before: SavedGame } | null | 'carry'
    ): Promise<string | null> => {
        const changed = { ...game, changed: later(game.id) };
        games.set(changed.id, changed);
        const why = await save(changed);
        // A change offered no undo of its own leaves the last one in place, still able to take
        // the game back past it.
        if (why !== MOVED && undo !== 'carry')
            last = undo === null ? null : { ...undo, game: changed.id };
        if (why === MOVED) lose(changed.id);
        publish();
        return why;
    };

    return {
        subscribe: (listener) => {
            listeners.add(listener);
            return () => {
                listeners.delete(listener);
            };
        },
        snapshot: () => current,
        load: () =>
            inOrder(async () => {
                const saved = new Map((await store.games()).map((game) => [game.id, game]));
                const over: string[] = [];
                let moved = false;
                // A game is taken only where another tab has changed it. Any other keeps its record,
                // with a change the store refused, so a screen draws nothing again.
                for (const id of new Set([...games.keys(), ...saved.keys()])) {
                    const copy = saved.get(id) ?? null;
                    const was = stored.get(id);
                    if (copy?.changed === was) continue;
                    if (games.get(id)?.changed !== was) over.push(id);
                    take(id, copy);
                    moved = true;
                }
                for (const id of over) lose(id);
                if (moved) publish();
            }),
        start: (game) =>
            inOrder(async () => {
                if (!knowsGame(game.game))
                    throw new Error('The app cannot enter a round of this game.');
                if (games.has(game.id))
                    throw new Error('A game with this id is already in progress.');
                const at = now();
                const fresh: SavedGame = {
                    ...game,
                    rounds: [],
                    draft: null,
                    started: at,
                    changed: at,
                };
                // Where no game begins, the Undo on offer still has its change to take back.
                const refused = await keep({ ...fresh, draft: newDraft(fresh, 0) }, 'carry');
                if (refused !== null) return;
                forget();
                count('Game started', game.game);
                // The answer is not waited for, since a browser may ask the visitor first.
                void askToKeep().catch(() => undefined);
            }),
        enter: (id, value) =>
            enterInto(id, async (game) => {
                const draft = draftOf(game);
                if (draft.step === null) throw new Error('Every step of the round is entered.');
                const round = write(toDraftRound(draft.round), draft.step, value);
                const steps = stepsOf(game.game, game.players, round);
                const at = steps.findIndex((step) => sameStep(step, draft.step));
                const step = nextStep(steps, round, at + 1, isChanging(game, draft));
                await keep(
                    { ...game, draft: { ...draft, round, step } },
                    { kind: 'entry', before: game }
                );
            }),
        enterAll: (id, values) =>
            enterInto(id, async (game) => {
                const draft = draftOf(game);
                const last = values.at(-1)?.step ?? null;
                if (last === null) return;
                const round = writeAll(toDraftRound(draft.round), values);
                const steps = stepsOf(game.game, game.players, round);
                const at = steps.findIndex((step) => sameStep(step, last));
                const step = nextStep(steps, round, at + 1, isChanging(game, draft));
                await keep(
                    { ...game, draft: { ...draft, round, step } },
                    { kind: 'entry', before: game }
                );
            }),
        holdAll: (id, values) => enterInto(id, (game) => keep(withValues(game, values), 'carry')),
        hold: (id, value) =>
            enterInto(id, async (game) => {
                const draft = draftOf(game);
                if (draft.step === null) throw new Error('Every step of the round is entered.');
                const round = write(toDraftRound(draft.round), draft.step, value);
                await keep({ ...game, draft: { ...draft, round } }, 'carry');
            }),
        goTo: (id, step) =>
            enterInto(id, async (game) => {
                const draft = draftOf(game);
                const steps = stepsOf(game.game, game.players, toDraftRound(draft.round));
                if (!steps.some((one) => sameStep(one, step)))
                    throw new Error('The round has no such step.');
                await keep({ ...game, draft: { ...draft, step } }, null);
            }),
        setOut: (id, out) =>
            enterInto(id, async (game) => {
                const draft = draftOf(game);
                const before = toDraftRound(draft.round);
                const reopened = isChanging(game, draft);
                const round = withOut(before, game.players, out, reopened);
                const steps = stepsOf(game.game, game.players, round);
                const still = steps.some((step) => sameStep(step, draft.step));
                // The turn moves as entering moves it: from a player taken out, to the next seat
                // still in the round, and in a round being entered, the next still to enter, from
                // the start again after the last. A saved round opened again has every step
                // entered, so a player put back in it is asked at once.
                const seats = stepsOf(game.game, game.players, before);
                const at = seats.findIndex((step) => sameStep(step, draft.step));
                const inRound = (step: SavedStep) => steps.some((one) => sameStep(one, step));
                const empty = steps.find((step) => read(round, step) === undefined) ?? null;
                const open = isOpen(steps, round);
                // A step of the round's own, such as who ended it, waits while a player put back
                // is still to enter.
                const stays = still && (draft.step?.player !== null || open(draft.step));
                const step = reopened
                    ? (empty ??
                      (still
                          ? draft.step
                          : (seats.slice(at + 1).find(inRound) ?? steps.at(-1) ?? null)))
                    : stays
                      ? draft.step
                      : ([...seats.slice(at + 1), ...seats.slice(0, at + 1)].find(
                            (one) => inRound(one) && open(one)
                        ) ??
                        steps.find(open) ??
                        null);
                await keep(
                    { ...game, draft: { ...draft, round, step } },
                    { kind: 'out', before: game }
                );
            }),
        saveRound: (id, out, values) => {
            const moved = (): SavedRound => ({ saved: false, problems: [], error: MOVED });
            return change(id, moved, async (kept) => {
                const given = values === undefined ? kept : withValues(kept, values);
                const game = out === undefined ? given : withPlayersOut(given, out);
                const draft = viewOf(game).draft;
                if (draft === null) throw new Error('The game has no round being entered.');
                if (!draft.ready)
                    return {
                        saved: false,
                        problems: draft.preview.problems.filter(
                            (problem) => problem.round === draft.index
                        ),
                        error: null,
                    };
                // One more round would not be read as a game again. It is let go, since a saved
                // round opens to be changed only while the one being entered is empty.
                if (draft.index >= MOST_ROUNDS) {
                    const why = await keep({ ...kept, draft: followingDraft(kept) }, null);
                    return { saved: false, problems: [], error: why, full: true };
                }
                const before = scored(game);
                // The round is saved as it was judged, so what is saved scores as it was previewed.
                const rounds = withRound(game.rounds, draft.index, draft.round);
                const next = { ...game, rounds, draft: null };
                const after = scored(next);
                // Undo puts a round being entered back as it was being entered. A saved round opened
                // again and saved is put back as it was saved, with the round in play as it was
                // before it was opened, since a round can be opened only while that one is empty.
                const reopened = isChanging(game, draft);
                if (before.state !== 'over' && after.state === 'over' && !finished.has(id))
                    ending.add(id);
                const why = await keep(
                    { ...next, draft: followingDraft(next) },
                    {
                        kind: 'round',
                        before: reopened ? { ...kept, draft: followingDraft(kept) } : kept,
                    }
                );
                if (why !== null) return { saved: false, problems: [], error: why };
                return { saved: true, outcome: outcomeOf(before, after) };
            });
        },
        reopen: (id, index) =>
            change(id, refuse, async (game) => {
                if (!Number.isSafeInteger(index) || index < 0 || index >= game.rounds.length)
                    throw new Error('The game has no saved round at this place.');
                if (touched(game)) throw new Error(ROUND_OPEN);
                const round = toDraftRound(game.rounds[index]);
                const step = stepsOf(game.game, game.players, round)[0] ?? null;
                const why = await keep({ ...game, draft: { index, round, step } }, null);
                if (why === MOVED) refuse();
            }),
        dropDraft: (id) =>
            change(id, refuse, async (game) => {
                draftOf(game);
                const without = { ...game, draft: followingDraft(game), changed: later(id) };
                const standing = await store.saveGame(without, stored.get(id) ?? null);
                if (standing !== null) giveWay(id, standing.stored);
                games.set(id, without);
                stored.set(id, without.changed);
                errors.delete(id);
                last = { kind: 'draft', game: id, before: game };
                publish();
            }),
        discard: (id) =>
            change(id, refuse, async (game) => {
                // Only an Undo needs these, so players that cannot be read stop no discard.
                const players = await store.players().catch(() => []);
                const removed = players.filter(
                    (one) => one.removed && game.players.includes(one.id)
                );
                const standing = await store.removeGame(id, stored.get(id) ?? null);
                if (standing !== null) giveWay(id, standing.stored);
                games.delete(id);
                stored.delete(id);
                errors.delete(id);
                last = { kind: 'discard', game: id, before: game, removed };
                publish();
            }),
        undo: () =>
            inOrder(async () => {
                if (last === null) return false;
                const undone = last;
                const { kind, before, removed = [] } = undone;
                last = null;
                // Saved at the time it is put back, so a backup taken before the undo, holding
                // the change, does not win a later merge over it. A discard changed nothing in the
                // game, which keeps its own time, so it does not win over a later copy elsewhere.
                const back = kind === 'discard' ? before : { ...before, changed: later(before.id) };
                const { id } = back;
                const held = games.get(id);
                const error = errors.get(id);
                games.set(id, back);
                // A game changed since, in another tab, is left as it is rather than lost.
                const why = await save(back);
                // A discarded game that is not stored is not back, and nothing is once the
                // database is closed. Any other change is taken back, to save again with `retry`.
                const failed =
                    why !== null && why !== MOVED && (kind === 'discard' || store.closed());
                if (failed) {
                    // The only copy left of a discarded game is the one its Undo holds.
                    if (!store.closed()) last = undone;
                    if (held) games.set(id, held);
                    else games.delete(id);
                    if (error === undefined) errors.delete(id);
                    else errors.set(id, error);
                }
                // Once the game is stored, so no tab lets go of them again. The game is back even
                // where a name could not be saved, so that is no failure of the Undo.
                if (!failed && removed.length > 0)
                    await store.keepPlayers(removed).catch(() => undefined);
                publish();
                if (failed) throw new Error(why);
                return why !== MOVED;
            }),
        dismissUndo: forget,
        retry: (id) =>
            enterInto(id, async (game) => {
                const why = await save(game);
                if (why === MOVED) lose(id);
                publish();
            }),
        settled: () => queue.then(() => undefined),
    };
};
