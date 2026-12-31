import { createContext, type ReactNode, useContext, useEffect, useState } from 'react';

import { openPlay, type Play } from '../play/play.js';
import type { Store } from '../store/store.js';
import { type Tell, useTell } from './frame-places.js';

/*
 * The games in play as the app's frame shares them with its screens: the database and the model,
 * and the summary in the frame's toast. They are apart from the screens about a game, so a screen
 * that opens none, such as a new game's, loads none of their code.
 */

/** What is said of a change let go because the game stored was another tab's. */
export const NOT_KEPT =
    'That did not go through. Check the game, which changed in another tab or the installed app.';

/**
 * How long, in milliseconds, a press is ignored after a press, or a copy of the game saved in
 * another tab, changed what is under the finger.
 */
export const SETTLE = 1000;

/** The phone's database and the model of its games in play, as a screen borrows them. */
interface Lease {
    readonly store: Store;
    readonly play: Play;
    /** Gives them back once the screen is left. */
    readonly release: () => void;
}

/** Lends the database and the model to a screen, opened by the functions the screen gives. */
type Lend = (open: () => Promise<Store>, now: () => Date) => Promise<Lease>;

/**
 * Outside the app's frame, as a test draws a screen alone, each screen opens its own and lets it go
 * as it is left, once every change asked of it is written.
 */
const lendAlone: Lend = async (open, now) => {
    const store = await open();
    const play = playOver(store, now);
    return {
        store,
        play,
        release: () => {
            void play.settled().finally(() => {
                store.close();
            });
        },
    };
};

/** How a screen borrows the games, from the frame it is in or on its own. */
export const GamesContext = createContext<Lend>(lendAlone);

/**
 * The summary in the frame's toast, as every screen in the frame sees it: what takes it away while
 * it shows, and whether a press on the game is ignored meanwhile. It is the frame's, since the
 * toast is, so a screen arrived at after the summary was offered takes it away as its next entry
 * begins.
 */
export interface SummaryState {
    /** Keeps what takes the shown summary away, or null once it has gone. */
    readonly hold: (dismiss: (() => void) | null) => void;
    /** What takes the shown summary away, given once and forgotten, or null where none shows. */
    readonly take: () => (() => void) | null;
    readonly setUndoing: (undoing: boolean) => void;
    /** Marks the moment another tab's copy of the game on the screen took its place. */
    readonly settle: () => void;
    /**
     * Whether a press is ignored, as while an Undo is under way and for a moment after another
     * tab's copy landed, since the press was meant for what was there before. A press ignored for
     * that starts the moment again, as the start screen's do, and the toast says it did not go
     * through, once for each copy and not where it still says so of a change let go.
     */
    readonly ignoring: () => boolean;
    /** Runs a change that the shown summary's Undo waits out, and resolves or throws as it does. */
    readonly holdUndo: <Result>(change: () => Promise<Result>) => Promise<Result>;
    /** Whether such a change is running. */
    readonly held: () => boolean;
}

/** A summary state of its own, which tells of a press ignored for another tab's copy. */
const summaryState = (tell: Tell): SummaryState => {
    let dismiss: (() => void) | null = null;
    let undoing = false;
    let holding = 0;
    let landed = -SETTLE;
    let said = false;
    return {
        hold: (next) => {
            dismiss = next;
        },
        take: () => {
            const was = dismiss;
            dismiss = null;
            return was;
        },
        setUndoing: (next) => {
            undoing = next;
        },
        settle: () => {
            landed = performance.now();
            said = false;
        },
        ignoring: () => {
            const now = performance.now();
            if (now - landed >= SETTLE) return undoing;
            landed = now;
            if (!undoing && !said) said = tell(NOT_KEPT, true);
            return true;
        },
        holdUndo: async (change) => {
            holding += 1;
            try {
                return await change();
            } finally {
                holding -= 1;
            }
        },
        held: () => holding > 0,
    };
};

const SummaryContext = createContext<SummaryState | null>(null);

/** The frame's summary state, or one of the screen's own outside the frame. */
export const useSummaryState = (): SummaryState => {
    const shared = useContext(SummaryContext);
    const tell = useTell();
    const [own] = useState(() => summaryState(tell));
    return shared ?? own;
};

/** What the frame holds once a screen has asked: the database and the model, opened once. */
interface Shared {
    current: Promise<{ readonly store: Store; readonly play: Play }> | null;
}

/** The model of the games over a store, keeping time by the clock given. */
const playOver = (store: Store, now: () => Date): Play =>
    openPlay(store, () => now().toISOString());

/**
 * Lends what is shared, opening it for the first screen that asks, and afresh where the store has
 * been closed since, as a newer build in another tab closes it when it upgrades the database. The
 * first screen's way of opening the database and its clock are the frame's from then on.
 *
 * A change let go for another tab's copy is told in the frame's toast, on whichever screen it is
 * found out. An Undo whose change the model has forgotten, as it does with such a copy, goes.
 */
const lenderOf =
    (shared: Shared, summary: SummaryState, tell: Tell): Lend =>
    async (open, now) => {
        const held = (shared.current ??= open().then((store) => {
            // Nothing waits on it, and one that fails is tried again as the app next opens.
            void store.forgetPlayers().catch(() => undefined);
            const play = playOver(store, now);
            let told = 0;
            play.subscribe(() => {
                const { letGo, undo } = play.snapshot();
                if (undo === null) summary.take()?.();
                if (letGo === told) return;
                told = letGo;
                // Told once the stored copy is drawn, since the toast scrolls the control with
                // focus clear of itself, and the copy may have no place for that control.
                setTimeout(() => {
                    tell(NOT_KEPT);
                });
            });
            return { store, play };
        }));
        try {
            const both = await held;
            if (!both.store.closed()) return { ...both, release: () => undefined };
        } catch (error: unknown) {
            // A failure to open is the screen's to say, and the next screen asks afresh.
            if (shared.current === held) shared.current = null;
            throw error;
        }
        if (shared.current === held) shared.current = null;
        return lenderOf(shared, summary, tell)(open, now);
    };

/**
 * The games in play for every screen inside the app's frame: one database and one model, opened by
 * the first screen that asks and kept while the frame is, so a toast's Undo for a change made on
 * one screen still works on the next, and no tap is lost to a database closed as a screen is left.
 * The frame lets them go once it is left itself, after every change asked of them is written.
 */
export const GamesProvider = ({ children }: { readonly children: ReactNode }) => {
    const [shared] = useState<Shared>(() => ({ current: null }));
    const tell = useTell();
    const [summary] = useState(() => summaryState(tell));
    const [lend] = useState(() => lenderOf(shared, summary, tell));
    useEffect(
        () => () => {
            void shared.current?.then(({ store, play }) =>
                play.settled().finally(() => {
                    store.close();
                })
            );
            shared.current = null;
        },
        [shared]
    );
    return (
        <GamesContext.Provider value={lend}>
            <SummaryContext.Provider value={summary}>{children}</SummaryContext.Provider>
        </GamesContext.Provider>
    );
};
