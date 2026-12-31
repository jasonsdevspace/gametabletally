import { moveFocus } from '@jasonsdevspace/design-kit/controls';
import { useStatus } from '@jasonsdevspace/design-kit/react';
import {
    type ReactNode,
    useCallback,
    useContext,
    useEffect,
    useState,
    useSyncExternalStore,
} from 'react';

import { Link, usePlace, useRunning } from '../navigation.js';
import { type GameInPlay, type Play } from '../play/play.js';
import { hrefOf } from '../routes.js';
import { openStore, refusalOf, type Store } from '../store/store.js';
import { Failure } from './failure.js';
import { useKeptPlace } from './frame-places.js';
import { GamesContext, useSummaryState } from './games-provider.js';
import { gameNameOf } from './in-play.js';

/*
 * A screen about one game in play, the round's or the scores', reads the game named by its address
 * the same way: once the screen is running, so the prerendered page holds only the frame, with the
 * database kept open while the screen is shown and let go once it is left.
 */

export interface OpenedGameProps {
    /** Opens the phone's database, which a test opens in memory. */
    readonly open?: () => Promise<Store>;
    readonly now?: () => Date;
}

/** What a screen draws once the game is read: the model of the games in play, and the names. */
export interface OpenedGame {
    readonly id: string;
    readonly play: Play;
    readonly names: ReadonlyMap<string, string>;
    /** The ids of the players this phone still holds, not removed, as a new game may seat them. */
    readonly present: ReadonlySet<string>;
}

/** The game in play of the id given, as the model holds it now, kept in step with every change. */
export const useGame = (play: Play, id: string): GameInPlay | undefined =>
    useSyncExternalStore(play.subscribe, play.snapshot, play.snapshot).games.find(
        ({ saved }) => saved.id === id
    );

/** What is said of a game this phone does not hold. */
export const GONE = 'This game is not on this phone. It may have been deleted.';

/**
 * What a screen about one game says where this phone does not hold it, as after a delete, with a
 * way to the history, where a game deleted a moment ago can be put back from the toast.
 */
export const GameGone = () => (
    <>
        <p>{GONE}</p>
        <p>
            <Link href={hrefOf('history')}>Go to the history</Link>
        </p>
    </>
);

const today = () => new Date();

/** The games in play as a screen has them once read, or why they could not be. */
type Lent = Omit<OpenedGame, 'id'> | { readonly failed: string };

/**
 * The model of the games in play and the players' names, lent to a screen once it is running and
 * read afresh on each arrival, so a change made in another tab is drawn, or why they could not be
 * read. It is read again for each key given, and null while it is being read.
 */
const useLent = (
    key: string | null,
    open: () => Promise<Store>,
    now: () => Date,
    {
        keep = () => false,
        until,
    }: {
        /** Whether what was read for an earlier key is kept in view while a later one is read. */
        readonly keep?: (earlier: { readonly key: string; readonly lent: Lent }) => boolean;
        /** Anything else to wait for once the games are read, before they are drawn. */
        readonly until?: (play: Play) => Promise<unknown>;
    }
): { readonly key: string; readonly lent: Lent } | null => {
    // What was read, and for which key, so a move to another game never draws the last one.
    const [read, setRead] = useState<{ readonly key: string; readonly lent: Lent } | null>(null);
    const lend = useContext(GamesContext);
    useEffect(() => {
        if (key === null) return undefined;
        // Set once the screen is left, so what was lent after that is given back at once.
        const shown: { left: boolean; release: (() => void) | null } = {
            left: false,
            release: null,
        };
        const left = () => shown.left;
        const borrow = async () => {
            const { store, play, release } = await lend(open, now);
            shown.release = release;
            if (left()) {
                release();
                return;
            }
            const [, players] = await Promise.all([
                play.load().then(() => until?.(play)),
                store.players(),
            ]);
            // Read again past the wait, since the screen may have been left during it.
            if (!left())
                setRead({
                    key,
                    lent: {
                        play,
                        names: new Map(players.map((one) => [one.id, one.name])),
                        present: new Set(
                            players.filter((one) => !one.removed).map((one) => one.id)
                        ),
                    },
                });
        };
        borrow().catch((error: unknown) => {
            if (!left())
                setRead({
                    key,
                    lent: { failed: refusalOf(error) ?? 'Your saved games could not be read.' },
                });
        });
        return () => {
            shown.left = true;
            shown.release?.();
        };
    }, [key, open, now, lend, until]);
    const current = read !== null && (read.key === key || keep(read)) ? read : null;
    useKeptPlace(current !== null && !('failed' in current.lent));
    return current;
};

/**
 * Calls `again` whenever the app comes back to the front. The browser shows the page once as its
 * load ends too, which can be after the first read, so only a page it kept and shows again, as Back
 * does, counts as shown then. `again` is the same across renders.
 */
const useShownAgain = (again: () => void) => {
    useEffect(() => {
        const shown = () => {
            if (document.visibilityState === 'visible') again();
        };
        const restored = (event: PageTransitionEvent) => {
            if (event.persisted) shown();
        };
        document.addEventListener('visibilitychange', shown);
        window.addEventListener('pageshow', restored);
        return () => {
            document.removeEventListener('visibilitychange', shown);
            window.removeEventListener('pageshow', restored);
        };
    }, [again]);
};

/**
 * Keeps an open game in step with other tabs. It is read again as the app comes back to the front,
 * which draws nothing where no other tab has changed it.
 *
 * As a copy saved in another tab lands, by that read or by a change the store refused, a press is
 * ignored for a moment, since it was aimed at what was there before and could be kept in another
 * player's hand. A game that is gone, or that ended there, is said, once. Focus stays where it is
 * unless the copy has no place for the control that held it, when it goes to the main region, with
 * the page kept where it is scrolled to.
 */
const useInStep = (play: Play | null, id: string | null) => {
    const { settle } = useSummaryState();
    const say = useStatus();
    useShownAgain(
        useCallback(() => {
            // A read that fails leaves the screen as it is, and the next entry says why.
            play?.load().catch(() => undefined);
        }, [play])
    );
    useEffect(() => {
        if (play === null) return undefined;
        const gameNow = () => play.snapshot().games.find(({ saved }) => saved.id === id);
        let game = gameNow();
        return play.subscribe(() => {
            const was = game;
            game = gameNow();
            const { undo } = play.snapshot();
            // A game discarded here is not another tab's doing, and its screen is on its way out.
            const discarded = undo?.kind === 'discard' && undo.game === id;
            if (was === undefined || game?.taken === was.taken || discarded) return;
            if (game === undefined) say(GONE);
            else {
                settle();
                if (was.draft !== null && game.draft === null && game.refused === null)
                    say(`This game of ${gameNameOf(game.saved.game)} is over.`);
            }
            const held = document.activeElement;
            setTimeout(() => {
                if (held?.isConnected === false && document.activeElement === document.body)
                    moveFocus('main', { preventScroll: true });
            });
        });
    }, [play, id, settle, say]);
};

/**
 * The game named by the address, read once the screen is running. A screen draws what it is given
 * once the game is read, and the same words as every other screen about a game while it is not.
 */
export const WithOpenedGame = ({
    open = openStore,
    now = today,
    ready,
    children,
}: OpenedGameProps & {
    /** Waits for what the game's screen draws with, given the game once it is read. */
    readonly ready?: (game: GameInPlay) => Promise<unknown>;
    readonly children: (game: OpenedGame) => ReactNode;
}) => {
    const running = useRunning();
    const { search } = usePlace();
    const id = running ? new URLSearchParams(search).get('id') : null;
    // Each Try again reads the game afresh.
    const [attempts, setAttempts] = useState(0);
    const until = useCallback(
        async (play: Play) => {
            const game = play.snapshot().games.find(({ saved }) => saved.id === id);
            if (game) await ready?.(game);
        },
        [id, ready]
    );
    const read = useLent(id === null ? null : `${id} ${String(attempts)}`, open, now, { until });
    useInStep(read === null || 'failed' in read.lent ? null : read.lent.play, id);
    if (!running) return null;
    if (id === null)
        return (
            <p>
                No game is named here. <a href={hrefOf('play')}>Start or continue a game</a>.
            </p>
        );
    if (read === null) return null;
    if ('failed' in read.lent)
        return (
            <Failure
                words={read.lent.failed}
                onTryAgain={() => {
                    setAttempts((count) => count + 1);
                }}
            />
        );
    return children({ id, ...read.lent });
};

/**
 * Every game in play, read once the screen is running, for a screen about all of them, as the
 * start screen is. It draws nothing while they are read, and only the refusal where they could not
 * be.
 */
export const WithGames = ({
    open = openStore,
    now = today,
    children,
}: OpenedGameProps & { readonly children: (games: Omit<OpenedGame, 'id'>) => ReactNode }) => {
    const running = useRunning();
    // Read again whenever the app comes back to the front, since a game may have moved on or ended
    // in another tab, or a player been added there, with what was read kept in view meanwhile. A
    // read that failed is tried again the same way, and a database another tab closed is opened
    // afresh.
    const [arrivals, setArrivals] = useState(0);
    useShownAgain(
        useCallback(() => {
            setArrivals((count) => count + 1);
        }, [])
    );
    // Each Try again reads afresh too, and only a Try again takes a failure out of view while the
    // games are read again, so it comes back and is heard again where the read fails again. A read
    // as the app comes back to the front keeps what was read in view, a failure as well, so the
    // alert is not said again each time the visitor returns.
    const [retries, setRetries] = useState(0);
    const read = useLent(running ? `all|${String(arrivals)}|${String(retries)}` : null, open, now, {
        keep: (earlier) =>
            !('failed' in earlier.lent) || earlier.key.endsWith(`|${String(retries)}`),
    });
    if (read === null) return null;
    if ('failed' in read.lent)
        return (
            <Failure
                words={read.lent.failed}
                onTryAgain={() => {
                    setRetries((count) => count + 1);
                }}
            />
        );
    return children(read.lent);
};
