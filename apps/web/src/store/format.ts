import type { ScoreInput } from '@gametabletally/scoring';

/**
 * What the app saves, and the one shape it is saved, backed up and handed on in.
 *
 * The same records sit in the phone's database and in an exported file, and a later sync or a
 * phone app in another language reads them too, so the shape is a contract with a version. It
 * is described in docs/saved-games.md, which changes with it.
 *
 * Totals are never saved. A game holds what was entered and the rule set it was played under,
 * and the scoring package works the scores out from that, every time.
 */

/** What an exported file names itself, so another kind of file is told apart at once. */
export const FORMAT = 'gametabletally';

/** The version of the saved shape this build writes, and the newest it reads. */
export const FORMAT_VERSION = 1;

/** The most players one game holds, far more than any table seats. */
export const MOST_PLAYERS = 100;

/** The most rounds one game holds, far more than a table plays. */
export const MOST_ROUNDS = 200;

/** Someone who plays. */
export interface SavedPlayer {
    /** The player's id, which games name them by. It never changes. */
    readonly id: string;
    /** What they are called, which can change. */
    readonly name: string;
    /** When they were added, as an ISO 8601 date and time in UTC. */
    readonly added: string;
    /**
     * Whether they were removed. A removed player is offered for no new game and is kept, so the
     * games they played still say who played.
     */
    readonly removed: boolean;
}

/** The parts of a round a step can be, across every game. */
export const STEP_PARTS = ['entry', 'ender', 'bid', 'tricks'] as const;

/** A part of a round: a player's entry, who ended it, a bid or a count of tricks. */
export type StepPart = (typeof STEP_PARTS)[number];

/**
 * One step of a round: what is entered, and for which player, or null where the step is about the
 * round, such as who ended it.
 */
export interface SavedStep {
    readonly part: StepPart;
    readonly player: string | null;
}

/**
 * The round being entered or reopened, kept beside the saved rounds and never among them, so a
 * hand half entered is never read as a whole one.
 */
export interface SavedDraft {
    /**
     * The round's place in the game, counted from zero: the number of saved rounds for the next
     * round, or the place of a saved round that was reopened.
     */
    readonly index: number;
    /** The round as entered so far, in the shape the game's rules read. */
    readonly round: Readonly<Record<string, unknown>>;
    /**
     * The step it is at, or null when no step is left to enter. A reopened round starts at its
     * first step.
     */
    readonly step: SavedStep | null;
}

/** A game, in play or finished: what was entered, and nothing worked out from it. */
export interface SavedGame {
    readonly id: string;
    /** The game played, by the scoring package's id for it. */
    readonly game: string;
    /** The version of the game's rule set it is played under, a whole number from 1. */
    readonly rules: number;
    /** The options it was started with. */
    readonly options: Readonly<Record<string, unknown>>;
    /** The players' ids, in seat order. */
    readonly players: readonly string[];
    /** Every round saved, in order, in the shape the game's rules read. */
    readonly rounds: readonly unknown[];
    /**
     * The round being entered or reopened, or null when there is none, as once the game is over.
     */
    readonly draft: SavedDraft | null;
    /** When it was started, as an ISO 8601 date and time in UTC. */
    readonly started: string;
    /** When it was last changed, as an ISO 8601 date and time in UTC. A merge keeps the later. */
    readonly changed: string;
}

/** Everything saved, as one file. */
export interface SavedFile {
    readonly format: typeof FORMAT;
    readonly version: number;
    /** When the file was written, as an ISO 8601 date and time in UTC. */
    readonly exported: string;
    readonly players: readonly SavedPlayer[];
    readonly games: readonly SavedGame[];
}

/** Why a file cannot be read, in a sentence a person can act on. */
export interface FileProblem {
    readonly code: 'not-a-file' | 'newer-format';
    readonly message: string;
}

export const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const isText = (value: unknown): value is string => typeof value === 'string' && value !== '';

/** A date and time as it is saved: UTC, to the second or finer, ending in Z. */
const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;

/**
 * Whether text is a date and time in the one form that is saved. Every writer keeps to it, so
 * two of them are never the same moment written two ways.
 */
const isInstant = (value: unknown): value is string =>
    typeof value === 'string' && INSTANT.test(value) && Number.isFinite(Date.parse(value));

/**
 * Which of two saved dates and times is later: above zero when the first is, below when the
 * second is. They are compared as moments, so one written to the second and one written to the
 * millisecond fall in the right order.
 */
export const compareInstants = (first: string, second: string): number =>
    Date.parse(first) - Date.parse(second);

/** Reads a player as saved, or null when what is there is not a player. */
export const readPlayer = (raw: unknown): SavedPlayer | null => {
    if (!isRecord(raw)) return null;
    const { id, name, added, removed } = raw;
    if (!isText(id) || !isText(name) || !isInstant(added) || typeof removed !== 'boolean')
        return null;
    return { id, name, added, removed };
};

const isPart = (value: unknown): value is StepPart => STEP_PARTS.some((part) => part === value);

/** Reads a step as saved, or undefined when what is there is not one. Null is no step. */
const readStep = (raw: unknown): SavedStep | null | undefined => {
    if (raw === null) return null;
    if (!isRecord(raw)) return undefined;
    const { part, player } = raw;
    if (!isPart(part) || !(player === null || isText(player))) return undefined;
    return { part, player };
};

/**
 * Reads a game's draft as saved, or undefined when what is there is not one. Null is no draft.
 * Its place is a saved round's, or the next round's, and nothing further on.
 */
const readDraft = (raw: unknown, saved: number): SavedDraft | null | undefined => {
    if (raw === null) return null;
    if (!isRecord(raw)) return undefined;
    const { index, round } = raw;
    const step = readStep(raw['step']);
    if (typeof index !== 'number' || !Number.isSafeInteger(index)) return undefined;
    if (index < 0 || index > saved || !isRecord(round) || step === undefined) return undefined;
    return { index, round, step };
};

/** Whether a value is a list that holds no more than a game may. */
const isListOf = (value: unknown, most: number): value is readonly unknown[] =>
    Array.isArray(value) && value.length <= most;

/** Reads a game as saved, or null when what is there is not a game. */
export const readGame = (raw: unknown): SavedGame | null => {
    if (!isRecord(raw)) return null;
    const { id, game, rules, options, players, rounds, started, changed } = raw;
    if (!isText(id) || !isText(game) || !isInstant(started) || !isInstant(changed)) return null;
    if (typeof rules !== 'number' || !Number.isSafeInteger(rules) || rules < 1) return null;
    if (!isRecord(options)) return null;
    if (!isListOf(players, MOST_PLAYERS) || !isListOf(rounds, MOST_ROUNDS)) return null;
    const ids = players.filter(isText);
    if (ids.length !== players.length) return null;
    const draft = readDraft(raw['draft'], rounds.length);
    if (draft === undefined) return null;
    return { id, game, rules, options, players: ids, rounds, draft, started, changed };
};

const NOT_A_FILE: FileProblem = {
    code: 'not-a-file',
    message: 'This is not a file of saved games, so nothing changed. Choose a file this app saved.',
};

/** Every record a list holds, read, or null when one of them is not what the list is of. */
const readAll = <Saved>(
    list: unknown,
    read: (raw: unknown) => Saved | null
): readonly Saved[] | null => {
    if (!Array.isArray(list)) return null;
    const saved = list.flatMap((raw: unknown) => read(raw) ?? []);
    return saved.length === list.length ? saved : null;
};

/** Whether no two records share an id. A file that names one twice says two things of it. */
const eachOnce = (records: readonly { readonly id: string }[]): boolean =>
    new Set(records.map(({ id }) => id)).size === records.length;

/**
 * Reads an exported file from its text, or says why it cannot be read.
 *
 * A file from a newer version of the saved shape is refused whole. Reading what this build
 * understands of it and dropping the rest would lose what the newer app saved, with nothing
 * said.
 */
export const readFile = (text: string): SavedFile | FileProblem => {
    let raw: unknown;
    try {
        raw = JSON.parse(text);
    } catch {
        return NOT_A_FILE;
    }
    if (!isRecord(raw) || raw['format'] !== FORMAT) return NOT_A_FILE;
    const { version, exported } = raw;
    if (typeof version !== 'number' || !Number.isSafeInteger(version) || version < 1)
        return NOT_A_FILE;
    if (version > FORMAT_VERSION)
        return {
            code: 'newer-format',
            message:
                'This file was saved by a newer version of the app. Update the app, then open the file again.',
        };
    const players = readAll(raw['players'], readPlayer);
    const games = readAll(raw['games'], readGame);
    if (!isInstant(exported) || players === null || games === null) return NOT_A_FILE;
    if (!eachOnce(players) || !eachOnce(games)) return NOT_A_FILE;
    return { format: FORMAT, version: FORMAT_VERSION, exported, players, games };
};

/** A saved game as the scoring package takes it: its saved rounds, and never its draft. */
export const toScoreInput = ({ game, rules, options, players, rounds }: SavedGame): ScoreInput => ({
    game,
    rules,
    options,
    players,
    rounds,
});
