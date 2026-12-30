import { Button, useBusy, useStatus } from '@jasonsdevspace/design-kit/react';
import { type ReactNode, Suspense, use, useEffect, useState } from 'react';

import { Link, navigate, usePlace } from '../navigation.js';
import { type GameInPlay, isChanging, type Play } from '../play/play.js';
import { changedFrom, changingRoundOf, hrefOf, roundIn } from '../routes.js';
import type { SavedGame, SavedStep } from '../store/format.js';
import { useKeepAwake } from './awake.js';
import { Contained } from './contained.js';
import { useDiscard } from './discard.js';
import { ENTRIES, fetchGameAhead, isEntered, RULES_PANEL } from './entries.js';
import { Dock } from './frame-places.js';
import { gameNameOf } from './in-play.js';
import { GameGone, type OpenedGameProps, useGame, WithOpenedGame } from './opened-game.js';
import { refusedWords } from './refused-words.js';
import type { GameWithDraft } from './round.js';
import { RulesAgain } from './rules-failed.js';
import { type Summary, useSummary } from './summary.js';
import { Unsaved } from './unsaved.js';

/*
 * The game in play: the score header on top, and below it, in reach of a thumb, the keys a round
 * is entered with, player by player in seat order. Flip 7 is entered by tapping the cards a player
 * ends the round holding. Each tap is kept at once, so a page loaded again in the middle of a hand
 * comes back to it, and the header's total, which the rules work out from what was kept, shows the
 * round as it stands. The button for the next player names them, and after the last it saves the
 * round. After each entry and each save the frame's toast says what each player scored, with any
 * rule that changed a score in words, and offers one Undo, until the next entry begins. A player
 * can be skipped for the round from under the header, the whole hand away from that button, and
 * put back until the round is saved. Nothing here adds anything up. Each game's entry is a file of
 * its own, loaded for a game of that kind alone.
 */

/**
 * The ways out of a game in play, at the top of its screen, out of the way of the keys: leaving it
 * as it is, which the start screen offers to continue, and discarding it, at once, with the
 * frame's toast offering Undo, as the app does in place of asking first.
 */
const GameActions = ({
    play,
    id,
    gameName,
}: {
    readonly play: Play;
    readonly id: string;
    readonly gameName: string;
}) => {
    const say = useStatus();
    const [discardGame, discarding] = useDiscard(play);
    const discardButton = useBusy<HTMLButtonElement>();
    const discard = async () => {
        const done = await discardGame(id, gameName);
        if (done === true) navigate(hrefOf('play'));
        else if (done !== null) say(done);
    };
    return (
        <>
            <p className="dk-actions gtt-game-actions">
                <Link className="dk-button dk-button-text" href={hrefOf('play')}>
                    Leave for now
                </Link>
                <Button
                    ref={discardButton}
                    text
                    busy={discarding === null ? false : 'Discarding the game.'}
                    onClick={() => void discard()}
                >
                    Discard the game
                </Button>
            </p>
        </>
    );
};

/** The button and its panel, once their file is in. */
const Panel = ({ saved, opened }: { readonly saved: SavedGame; readonly opened: boolean }) => {
    const { RulesPanel } = use(RULES_PANEL.load());
    return <RulesPanel saved={saved} opened={opened} />;
};

/**
 * The way to the game's rules, in the bar once the first try at its panel's file is over. Where
 * the file did not load, the round is left alone, and a press on the button fetches it again and
 * opens the panel.
 */
const Rules = ({ saved }: { readonly saved: SavedGame }) => {
    const [opened, setOpened] = useState(false);
    return (
        <Contained
            failed={(again) => (
                <RulesAgain
                    onLoaded={() => {
                        setOpened(true);
                        again();
                    }}
                />
            )}
        >
            <Suspense fallback={null}>
                <Panel saved={saved} opened={opened} />
            </Suspense>
        </Contained>
    );
};

/** The way to a game's recap, in the dock. */
const ToRecap = ({ id }: { readonly id: string }) => (
    <Dock>
        <Link className="dk-button dk-button-accent dk-button-tall" href={hrefOf('recap', id)}>
            See the recap
        </Link>
    </Dock>
);

/** The round being entered of one game, drawn from the model as it stands. */
const Entry = ({
    play,
    id,
    names,
}: {
    readonly play: Play;
    readonly id: string;
    readonly names: ReadonlyMap<string, string>;
}) => {
    const summary = useSummary(play);
    const game = useGame(play, id);
    const kind = game?.saved.game;
    // The game's round entry, its scores and its rules are fetched as the game opens.
    useEffect(() => {
        if (kind !== undefined) fetchGameAhead(kind);
    }, [kind]);
    // The screen stays lit while the game is in play, and not once it is over.
    useKeepAwake(game !== undefined && game.draft !== null);
    // The address names a round being changed, so the bar and the page's title do. One arrived at
    // another way, such as Back to the game, is put right in place, as is one that names a round
    // no longer opened.
    const { search } = usePlace();
    const named = roundIn(search);
    const from = changedFrom(search);
    const opened = game?.draft && isChanging(game.saved, game.draft) ? game.draft.index + 1 : null;
    useEffect(() => {
        if (game === undefined || named === opened) return;
        navigate(opened === null ? hrefOf('game', id) : changingRoundOf(id, opened - 1, from), {
            replace: true,
        });
    }, [game, named, opened, id, from]);
    if (!game) return <GameGone />;
    const gameName = gameNameOf(game.saved.game);
    const { draft, refused, saved } = game;
    // A game the rules refuse has no round to enter and no winner. One saved with a round being
    // entered is left or discarded here, and any other is deleted from its recap.
    if (refused !== null)
        return (
            <>
                {saved.draft === null ? null : (
                    <GameActions play={play} id={id} gameName={gameName} />
                )}
                <p>{refusedWords(refused, gameName)}</p>
                {saved.draft === null ? <ToRecap id={id} /> : null}
            </>
        );
    // A finished game's screen says so, and its recap is in the dock. One whose last round could
    // not be saved is here in place of its recap, so it can be saved again.
    if (draft === null)
        return (
            <>
                <p>This game of {gameName} is over.</p>
                <Unsaved play={play} game={game} summary={summary} />
                <ToRecap id={id} />
            </>
        );
    // The round's entry is a file of the game's own, which holds its own place while it loads, so
    // the screen around it stays drawn. The way to the rules is inside, since React holds back what
    // loads just after another part has appeared, and the rules appearing first would hold the round.
    return (
        <Suspense
            fallback={
                <div aria-busy="true">
                    <p className="dk-loading">Loading the round.</p>
                </div>
            }
        >
            <Rules saved={game.saved} />
            <RoundFor
                play={play}
                game={{ ...game, draft }}
                names={names}
                summary={summary}
                actions={<GameActions play={play} id={id} gameName={gameName} />}
            />
        </Suspense>
    );
};

/**
 * How a player's entry was reached from who ended the round: back in the same round to change a
 * total, or on to the next round once it was saved. Null where it was reached any other way. Read
 * from the round and the part of it each draw is at, so the entry can say which it is.
 */
const useArrival = (round: number, part: string | null): 'back' | 'next' | null => {
    const [was, setWas] = useState({ round, part });
    const [arrival, setArrival] = useState<'back' | 'next' | null>(null);
    if (was.part !== part || was.round !== round) {
        setArrival(was.part !== 'ender' ? null : was.round === round ? 'back' : 'next');
        setWas({ round, part });
    }
    return arrival;
};

/**
 * Which screen draws the step a round is at: a round of Wizard, entered a moment at a time for
 * every player on one screen, who ended a round of Skyjo, which is a step of the round's own, a
 * player's entry in Skyjo or Flip 7, or none, for a round whose every entry is in or a game this
 * phone has no screen for.
 */
const screenOf = (
    game: string,
    step: SavedStep | null
): 'wizard' | 'ender' | 'skyjo' | 'flip-7' | null => {
    if (step === null) return null;
    if (game === 'wizard') return 'wizard';
    if (game === 'skyjo') return step.part === 'ender' ? 'ender' : 'skyjo';
    return game === 'flip-7' ? 'flip-7' : null;
};

/**
 * The step a round is at, drawn by its game's own screen: a player's entry, or who ended a round of
 * Skyjo, which is a step of the round's own, or a word that the game cannot be entered here.
 */
const RoundFor = ({
    play,
    game,
    names,
    summary,
    actions,
}: {
    readonly play: Play;
    readonly game: GameWithDraft;
    readonly names: ReadonlyMap<string, string>;
    readonly summary: Summary;
    readonly actions: ReactNode;
}) => {
    const { draft } = game;
    const step = draft.step;
    const parts = { play, game, names, summary, actions };
    const arrival = useArrival(draft.index, step?.part ?? null);
    const player = step?.player ?? null;
    const kind = game.saved.game;
    const screen = screenOf(kind, step);
    // Each game's entry is read from its own file, which the screen's boundary waits for.
    if (screen === 'wizard') {
        const { WizardRound } = use(ENTRIES.wizard.load());
        return <WizardRound {...parts} />;
    }
    if (screen === 'ender' || screen === 'skyjo') {
        const { SkyjoEnder, SkyjoRound } = use(ENTRIES.skyjo.load());
        if (screen === 'ender') return <SkyjoEnder {...parts} />;
        if (player !== null) return <SkyjoRound {...parts} player={player} arrival={arrival} />;
    }
    if (screen === 'flip-7' && player !== null) {
        const { Flip7Round } = use(ENTRIES['flip-7'].load());
        return <Flip7Round {...parts} player={player} />;
    }
    return (
        <div className="gtt-game">
            <div className="dk-stack dk-stack-heading">
                {isChanging(game.saved, draft) ? null : actions}
            </div>
            <p>
                {player === null
                    ? 'Every score of the round is in.'
                    : `A game of ${gameNameOf(kind)} cannot be entered on this phone, though its scores can be read.`}
            </p>
            <Dock>
                <Link
                    className="dk-button dk-button-accent dk-button-tall"
                    href={hrefOf('scores', game.saved.id)}
                >
                    Scores
                </Link>
            </Dock>
        </div>
    );
};

export type GameScreenProps = OpenedGameProps;

/**
 * The longest a game that is read waits for its round's files, in milliseconds. Past this the
 * loading state shows, and React then holds it for about 300 ms, so a file that just misses is
 * drawn later than with no wait. Kept short for that, and still ample for files the phone holds.
 */
const FILE_WAIT = 100;

/**
 * Waits for the files a game's round and its rules are drawn with, so a game opened by its address
 * draws them at once where the phone holds the app. A slower file is left to the round's own
 * loading state, and one that fails to the words the screen has for it.
 */
const roundFiles = async ({ saved, draft }: GameInPlay): Promise<void> => {
    if (draft === null || !isEntered(saved.game)) return;
    fetchGameAhead(saved.game);
    await Promise.race([
        Promise.all([ENTRIES[saved.game].load(), RULES_PANEL.load()]).catch(() => undefined),
        new Promise((resolve) => setTimeout(resolve, FILE_WAIT)),
    ]);
};

/**
 * The game in play named by the address, read once the screen is running, so the prerendered page
 * holds only the frame. The database stays open while the screen is shown, since every tap saves.
 */
export const GameScreen = (props: GameScreenProps) => (
    <WithOpenedGame {...props} ready={roundFiles}>
        {({ id, play, names }) => <Entry play={play} id={id} names={names} />}
    </WithOpenedGame>
);
