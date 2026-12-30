import { GAMES } from '@gametabletally/scoring';
import { Button, useBusy, useFocusAfterDraw, useStatus } from '@jasonsdevspace/design-kit/react';
import {
    type MouseEvent,
    type MouseEventHandler,
    type RefObject,
    useEffect,
    useRef,
    useSyncExternalStore,
} from 'react';

import { Link } from '../navigation.js';
import type { Play } from '../play/play.js';
import { changingRoundOf, hrefOf, newGameOf } from '../routes.js';
import { openStore, type Store } from '../store/store.js';
import { cardOf, playersOf } from '../website/games.js';
import { NOT_AFFILIATED } from '../website/Website.js';
import { useDiscard } from './discard.js';
import { fetchGameAhead } from './entries.js';
import { SETTLE } from './games-provider.js';
import { type Continuing, inPlayOf } from './in-play.js';
import { GONE, WithGames } from './opened-game.js';
import { refusedWords } from './refused-words.js';
import { useLetGo } from './summary.js';

/**
 * The start screen, where the app opens: every game in play, to continue or discard, and each game
 * to start a new one of. The games in play are read from the phone once the screen is running,
 * never in the prerender, so the prerendered page holds only what every visitor sees.
 */

/**
 * One game in play, to continue or discard. A game with a saved round opened to change is
 * continued at that round, and what is let go is the change, never the game, as the round's own
 * screen offers only Cancel then. A game the rules refuse says why and can only be discarded.
 */
const GamePanel = ({
    game,
    discarding,
    onDiscard,
    onLetGo,
}: {
    readonly game: Continuing;
    /** Whether the game is being discarded, while its Discard is busy. */
    readonly discarding: boolean;
    readonly onDiscard: MouseEventHandler;
    readonly onLetGo: MouseEventHandler;
}) => {
    const discardButton = useBusy<HTMLButtonElement>();
    // What the game moves between is fetched as it is offered, so continuing it never waits.
    useEffect(() => {
        fetchGameAhead(game.game);
    }, [game.game]);
    const discardGame = (which: string) => (
        <p className="dk-actions">
            <Button
                ref={discardButton}
                text
                busy={discarding ? 'Discarding the game.' : false}
                onClick={onDiscard}
            >
                Discard{' '}
                <span className="dk-visually-hidden">
                    the game of {game.name}
                    {which}
                </span>
            </Button>
        </p>
    );
    // A game the rules refuse has no turn, so its players and the round it reached tell it from
    // another of the same kind.
    if (game.refused !== null)
        return (
            <li className="dk-panel dk-panel-raised">
                <div className="dk-split">
                    <h3 className="dk-panel-title">{game.name}</h3>
                    <p className="dk-note dk-figures">Round {game.round}</p>
                </div>
                <p className="dk-note">{game.players}</p>
                <p>{refusedWords(game.refused, game.name)}</p>
                {discardGame(` with ${game.players}, round ${String(game.round)}`)}
            </li>
        );
    return (
        <li className="dk-panel dk-panel-raised">
            <div className="dk-split">
                <h3 className="dk-panel-title">{game.name}</h3>
                <p className="dk-note dk-figures">Round {game.round}</p>
            </div>
            <p>
                {game.changing === null
                    ? game.turn
                    : `Round ${String(game.round)} is being changed.`}
            </p>
            {game.changing === null ? (
                <>
                    <Link
                        className="dk-button dk-button-accent dk-button-tall dk-button-full"
                        href={hrefOf('game', game.id)}
                    >
                        Continue the game{' '}
                        <span className="dk-visually-hidden">
                            of {game.name}, round {game.round}
                        </span>
                    </Link>
                    {discardGame(`, round ${String(game.round)}`)}
                </>
            ) : (
                <>
                    <Link
                        className="dk-button dk-button-accent dk-button-tall dk-button-full"
                        href={changingRoundOf(game.id, game.changing)}
                    >
                        Continue changing round {game.round}{' '}
                        <span className="dk-visually-hidden">of {game.name}</span>
                    </Link>
                    <p className="dk-actions">
                        <Button text onClick={onLetGo}>
                            Cancel the change{' '}
                            <span className="dk-visually-hidden">
                                to round {game.round} of {game.name}
                            </span>
                        </Button>
                    </p>
                </>
            )}
        </li>
    );
};

/** Marks the moment a press took something away, or found the game changed, in the list's ref. */
const mark = (at: RefObject<number>) => {
    at.current = performance.now();
};

/** Whether a press comes within a moment of the one marked. */
const isSettling = (at: RefObject<number>): boolean => performance.now() - at.current < SETTLE;

/**
 * The games in play from the model the frame shares, each to continue or to discard. A discard is
 * at once, with the frame's toast offering Undo, as the app does in place of asking first.
 *
 * What is let go or discarded gives its place to another button that takes something away, the same
 * game's Discard or the next game's. So that a double tap takes nothing more, every such press in
 * the list is ignored for a moment after one that worked, and an ignored press starts the moment
 * again. The same key pressed twice opens no game either. A game that leaves the list takes the
 * button pressed with it, so focus goes to the game now in its place, to the one before it where it
 * was the last, or to the main region where none is left.
 */
const InPlay = ({
    play,
    names,
}: {
    readonly play: Play;
    readonly names: ReadonlyMap<string, string>;
}) => {
    const games = useSyncExternalStore(play.subscribe, play.snapshot, play.snapshot).games;
    const [discard, discarding] = useDiscard(play);
    const dropChange = useLetGo(play);
    const say = useStatus();
    const shown = inPlayOf(games, names);
    const list = useRef<HTMLUListElement>(null);
    const focusAfterDraw = useFocusAfterDraw();
    const goneAt = useRef(-Infinity);

    /**
     * Takes something away with a press on a button of the game at `at`. A button that went with
     * its game sends focus to the game now in its place, or to the one before it where it was the
     * last. The button is read from the press, since Safari does not focus one that is tapped.
     *
     * Where another tab had changed the game, nothing is taken away and the list draws the game as
     * it is now, so a press is ignored for a moment too, and focus moves only where the button is
     * gone. A game that is gone is said here, since its row was all there was of it.
     */
    const take = async (pressed: Element, at: number, id: string, away: () => Promise<boolean>) => {
        const takenNow = () => play.snapshot().games.find(({ saved }) => saved.id === id)?.taken;
        const was = takenNow();
        const done = await away();
        const now = takenNow();
        if (!done && now === was) return;
        mark(goneAt);
        if (!done && now === undefined) say(GONE);
        if (!done && pressed.isConnected) return;
        focusAfterDraw(
            () => {
                const left = list.current?.children;
                return pressed.isConnected
                    ? pressed
                    : ((left?.[at] ?? left?.[at - 1])?.querySelector('a, button') ?? null);
            },
            { from: pressed }
        );
    };

    /**
     * Stops a press that comes too soon after the last before it reaches its button. A link is
     * where focus goes, so it is held back from a key pressed twice or held down, whose press
     * carries no count, and never from a tap.
     */
    const holdBack = (event: MouseEvent) => {
        const onLink = event.target instanceof Element && event.target.closest('a') !== null;
        if (!isSettling(goneAt) || (onLink && event.detail > 0)) return;
        mark(goneAt);
        event.preventDefault();
        event.stopPropagation();
    };

    /** Lets a round's change go, leaving the game as it was saved. */
    const letGo = async (game: Continuing) => {
        const done = await dropChange(game.id);
        if (done) say(`The change to round ${String(game.round)} of ${game.name} is let go.`);
        return done;
    };

    return (
        <>
            {shown.length === 0 ? null : (
                <section
                    className="dk-stack dk-stack-heading gtt-in-play"
                    aria-labelledby="in-play"
                >
                    <h2 className="dk-eyebrow" id="in-play">
                        {shown.length === 1 ? 'Game in play' : 'Games in play'}
                    </h2>
                    <ul ref={list} className="dk-stack" role="list" onClickCapture={holdBack}>
                        {shown.map((game, at) => (
                            <GamePanel
                                key={game.id}
                                game={game}
                                discarding={discarding === game.id}
                                onDiscard={({ currentTarget }) =>
                                    void take(currentTarget, at, game.id, () =>
                                        discard(game.id, game.name)
                                    )
                                }
                                onLetGo={({ currentTarget }) =>
                                    void take(currentTarget, at, game.id, () => letGo(game))
                                }
                            />
                        ))}
                    </ul>
                </section>
            )}
        </>
    );
};

export const PlayStart = ({ open = openStore }: { readonly open?: () => Promise<Store> }) => (
    <>
        <WithGames open={open}>
            {({ play, names }) => <InPlay play={play} names={names} />}
        </WithGames>
        <div className="dk-stack dk-stack-heading">
            <h2 className="dk-eyebrow" id="start">
                Start a new game
            </h2>
            <ul className="dk-rows dk-rows-tiles" role="list" aria-labelledby="start">
                {GAMES.map((game) => (
                    <li key={game.id}>
                        <Link
                            className="dk-row gtt-ground"
                            data-game={game.id}
                            href={newGameOf(game.id)}
                        >
                            <span className="dk-row-text">
                                <span className="dk-row-title">{game.name}</span>
                                <span className="dk-visually-hidden">,</span>{' '}
                                <span className="dk-row-detail">
                                    {cardOf(game.id).line} {playersOf(game)}.
                                </span>
                            </span>
                            <span className="dk-row-sign" aria-hidden="true">
                                ›
                            </span>
                        </Link>
                    </li>
                ))}
            </ul>
        </div>
        <p className="dk-note">{NOT_AFFILIATED}</p>
    </>
);
