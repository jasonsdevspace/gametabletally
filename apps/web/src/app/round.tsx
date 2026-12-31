import type { Problem } from '@gametabletally/scoring';
import { moveFocus } from '@jasonsdevspace/design-kit/controls';
import { Button, useBusy, useFocusAfterDraw, useStatus } from '@jasonsdevspace/design-kit/react';
import { useContext, useState } from 'react';
import { createPortal } from 'react-dom';

import { listOf } from '../joined-names.js';
import { Link, navigate, usePlace } from '../navigation.js';
import {
    type GameInPlay,
    isChanging,
    type Play,
    type SavedRound,
    stepAfter,
    type StepValue,
} from '../play/play.js';
import { type DraftRound, playingIn, read, stepsOf, toDraftRound, withOut } from '../play/steps.js';
import { atRound, changedFrom, hrefOf } from '../routes.js';
import { MOST_ROUNDS, type SavedStep } from '../store/format.js';
import { refusalOf } from '../store/store.js';
import { BarContext, Dock, useTell } from './frame-places.js';
import { nameIn } from './player-names.js';
import { entrySummary, type RoundLine, roundSummary } from './round-summary.js';
import { type Summary, useLetGo } from './summary.js';
import { canSaveAgain, NotSaved, TryAgain, Unsaved } from './unsaved.js';

/*
 * What a round being entered does the same for every game: moving the turn on, saving the round,
 * letting a changed round go, and skipping a player and putting them back, each with what the
 * frame's toast and the status line say of it, and the dock and the rows under the header that
 * hold them. A game draws its own keys and gives its own words for each player's part of a round.
 */

/** What is said where a game already holds as many rounds as it can. */
const FULL = `This game has ${String(MOST_ROUNDS)} rounds, the most one can hold, so this round was not saved.`;

/** Whether a save has nothing more to ask of the round, which went in, was refused or was let go. */
const settled = (saved: SavedRound): boolean =>
    saved.saved || saved.error !== null || saved.full === true;

/** A game whose round is being entered. */
export type GameWithDraft = GameInPlay & { readonly draft: NonNullable<GameInPlay['draft']> };

/**
 * Whose turn it is, in the frame's bar over the round, so the name stays in view as the score header
 * scrolls away. It is drawn into the bar's heading, whose title the sheet then takes from view, and
 * is for the eye alone. A screen reader still gets the title, which names the main region, so that
 * name stays the same from turn to turn. It is here and not in the frame, so only a round loads it.
 */
export const BarTurn = ({
    name,
    index,
    changing,
}: {
    readonly name: string;
    /** The round's place in the game, from 0. */
    readonly index: number;
    /** Whether the round is a saved one being changed. */
    readonly changing: boolean;
}) => {
    const heading = useContext(BarContext)?.querySelector('h1');
    return heading
        ? createPortal(
              <span className="gtt-turn" aria-hidden="true">
                  <span className="gtt-name">{name}</span>
                  <span className="dk-note">
                      {changing ? 'Changing round' : 'Round'} {index + 1}
                  </span>
              </span>,
              heading
          )
        : null;
};

/**
 * A player's total over the scored rounds before the one being entered, so a reopened round is
 * never counted twice, once as saved and again as it stands.
 */
export const totalBefore = (game: GameInPlay, player: string, index: number): number =>
    game.result.rounds
        .slice(0, index)
        .reduce(
            (total, round) =>
                round.state === 'scored' ? total + (round.scores[player] ?? 0) : total,
            0
        );

/** A game as the model holds it now, read once a change is kept. */
export const keptOf = (play: Play, id: string): GameInPlay | undefined =>
    play.snapshot().games.find(({ saved }) => saved.id === id);

/** Whether a round can spare one more player, since it needs two in it, as the rules hold. */
export const canSkip = (players: readonly string[], round: DraftRound): boolean =>
    playingIn(players, round).length > 2;

/**
 * Whether missing a round keeps a player from the win, as it does while some player has missed
 * none, counting `out` as missing the round being entered. A saved round opened again counts by
 * who is out of it now, not by who was out as it was saved.
 */
export const costsTheWin = (
    { saved, result, draft }: GameWithDraft,
    out: readonly string[] = draft.round.out
): boolean =>
    saved.players.some(
        (player) =>
            !out.includes(player) &&
            !result.rounds.some(
                (round, at) =>
                    at !== draft.index && round.state === 'scored' && round.out.includes(player)
            )
    );

/**
 * Who is out of a round, in a sentence, and that they cannot win where it costs them that, short
 * enough to share a line with the way to put one back on the narrowest phone.
 */
export const outWords = (names: readonly string[], noWin: boolean): string =>
    `${listOf(names, 'and')} ${names.length === 1 ? 'is' : 'are'} out${noWin ? ' and cannot win.' : ' of this round.'}`;

/** Why no one else can sit a round out, after who already is, in a sentence. */
export const floorWords = (names: readonly string[], noWin: boolean): string => {
    if (names.length === 0)
        return 'A round needs two players, so no one else can sit this one out.';
    if (!noWin)
        return `${listOf(names, 'and')} ${names.length === 1 ? 'is' : 'are'} out, and a round needs two players.`;
    // The short ending keeps one name to a line. After two names it would seem to mean them.
    return `${outWords(names, true)} ${names.length === 1 ? 'Two must play.' : 'A round needs two players.'}`;
};

/**
 * Who a player put back into a round comes after, as the turn runs on from the player whose turn
 * it is, and whether that is the player entering now, or null where the turn reaches them first.
 */
export const comesAfter = (
    {
        game,
        players,
        round,
    }: { readonly game: string; readonly players: readonly string[]; readonly round: DraftRound },
    current: string,
    back: string
): { readonly player: string; readonly now: boolean } | null => {
    const steps = stepsOf(game, players, round);
    const at = steps.findIndex((step) => step.player === current);
    if (at < 0) return null;
    const order = [...steps.slice(at), ...steps.slice(0, at)].filter(
        (step, place) => place === 0 || read(round, step) === undefined
    );
    const where = order.findIndex((step) => step.player === back);
    const before = order[where - 1];
    // At 0 the player is the one entering, and at -1 they are not in the round.
    return where < 1 || before === undefined || before.player === null
        ? null
        : { player: before.player, now: where === 1 };
};

/**
 * Who is out of the round, each with a way to put them back, and, where the round can spare no one
 * else, that this is why.
 */
export const OutRow = ({
    out,
    noWin,
    floor,
    off,
    onBack,
}: {
    readonly out: readonly { readonly player: string; readonly name: string }[];
    /** Whether being out keeps them from the win, as `costsTheWin` says. */
    readonly noWin: boolean;
    /** Whether the round is down to the fewest players it takes. */
    readonly floor: boolean;
    readonly off: boolean;
    readonly onBack: (player: string) => void;
}) => {
    const names = out.map((one) => one.name);
    return (
        <p className="dk-actions dk-note">
            <span className="gtt-name">
                {floor ? floorWords(names, noWin) : outWords(names, noWin)}
            </span>
            {out.map((one) => (
                <Button
                    key={one.player}
                    text
                    id={`put-back-${one.player}`}
                    off={off}
                    onClick={() => {
                        onBack(one.player);
                    }}
                >
                    Put {one.name} back
                </Button>
            ))}
        </p>
    );
};

/**
 * The way to skip the player whose turn it is, under the header and so the whole hand away from
 * the button for the next player, then who is out of the round with a way to put each back, or,
 * where a skip would leave one player in the round, why no one else can sit it out.
 */
export const SkipRows = ({
    name,
    out,
    noWin,
    skippable,
    last,
    off,
    onSkip,
    onBack,
}: {
    readonly name: string;
    readonly out: readonly { readonly player: string; readonly name: string }[];
    /** Whether being out keeps a player from the win, as `costsTheWin` says. */
    readonly noWin: boolean;
    readonly skippable: boolean;
    /** Whether the player is the last still to enter, so a skip saves the round. */
    readonly last: boolean;
    readonly off: boolean;
    readonly onSkip: () => void;
    readonly onBack: (player: string) => void;
}) => {
    const who = <OutRow out={out} noWin={noWin} floor={!skippable} off={off} onBack={onBack} />;
    // Where no one else can be skipped, who is out and why share one line, so the keys keep their
    // place above the dock on a phone.
    if (!skippable) return who;
    return (
        <>
            <p className="dk-actions">
                <Button text id="skip-player" off={off} onClick={onSkip}>
                    {last ? `Skip ${name} and finish the round` : `Skip ${name} this round`}
                </Button>
            </p>
            {out.length === 0 ? null : who}
        </>
    );
};

/** Where focus goes after a put back: the way to put back the next player still out, or the skip. */
const focusAfterBack = (rest: readonly string[]): string => {
    const [stillOut] = rest;
    return stillOut === undefined ? 'skip-player' : `put-back-${stillOut}`;
};

/**
 * What the button that moves a round on says while its press runs, from its label: the save it
 * makes, or the entry it keeps on the way to the next player, and nothing for a move that saves
 * nothing, such as from the hand to the tricks.
 */
export const busyWordsOf = (label: string): string => {
    if (label.startsWith('Save ')) return `Saving ${label.slice('Save '.length)}.`;
    if (label.startsWith('Next: ')) return 'Keeping the entry.';
    return '';
};

/**
 * A round's dock: the button that moves the round on, last, nearest the thumb, and beside it the
 * way to the scores, or, for a saved round opened again, the way to let the change go. The button
 * that moves the round on is design-kit's busy button while what it started runs, so a second
 * press is let go.
 *
 * While the game's last save is refused the row says so, with Try again in the place of the
 * scores, so a quick second press after a save that works lands on nothing that changes the game.
 * A saved round opened again keeps Cancel there instead, since such a press would let the change
 * go, and the button that moves it on saves again. Where only a reload would help, that is said
 * whole above the row.
 */
export const RoundDock = ({
    play,
    game,
    summary,
    index,
    changing,
    off,
    moving = false,
    refused,
    why = 'hand-why',
    described,
    label,
    onNext,
    onCancel,
}: {
    readonly play: Play;
    readonly game: GameInPlay;
    readonly summary: Summary;
    readonly index: number;
    readonly changing: boolean;
    /** Whether a change to the round is under way, which turns the dock's buttons off. */
    readonly off: boolean;
    /** Whether that change is the press of the button that moves the round on, which it says. */
    readonly moving?: boolean;
    /** Whether the round cannot move on, which the element named by `why` says why. */
    readonly refused: boolean;
    /** The id of what says why the round cannot move on. */
    readonly why?: string;
    /** The id of what says what moving on will do, while it can. */
    readonly described?: string | undefined;
    readonly label: string;
    readonly onNext: () => void;
    readonly onCancel: () => void;
}) => {
    const next = useBusy<HTMLButtonElement>();
    const busyWords = busyWordsOf(label);
    const again = canSaveAgain(game);
    return (
        <Dock>
            {again ? null : <Unsaved play={play} game={game} summary={summary} />}
            <div className="dk-app-dock-inline">
                {changing ? (
                    <Button tall off={off} onClick={onCancel}>
                        Cancel{' '}
                        <span className="dk-visually-hidden">the change to round {index + 1}</span>
                    </Button>
                ) : again ? (
                    <TryAgain play={play} game={game} summary={summary} tall />
                ) : (
                    <Link
                        className="dk-button dk-button-tall"
                        href={hrefOf('scores', game.saved.id)}
                    >
                        Scores
                    </Link>
                )}
                {again && game.error !== null ? <NotSaved error={game.error} /> : null}
                <Button
                    ref={next}
                    accent
                    tall
                    off={refused || (off && !(moving && busyWords !== ''))}
                    busy={moving && busyWords !== '' ? busyWords : false}
                    aria-describedby={refused ? why : described}
                    onClick={onNext}
                >
                    {label}
                </Button>
            </div>
        </Dock>
    );
};

/**
 * The label of the button that moves a round on: the next player, the question of who ended it,
 * or the save, of the round being entered or of a saved round opened again.
 */
export const nextLabel = (
    following: SavedStep | null,
    names: ReadonlyMap<string, string>,
    index: number,
    changing: boolean
): string => {
    if (following?.part === 'ender') return 'Next: who ended the round';
    const player = following?.player ?? null;
    if (player !== null) return `Next: ${nameIn(names, player)}`;
    return changing ? `Save round ${String(index + 1)}` : 'Save the round';
};

/**
 * What every game's round does, for the player whose turn it is, or for no one at a step that
 * belongs to the round, such as who ended it. `lineOf` gives a player's part of the round in the
 * toast's words, from the round as it is kept and the score the rules gave them.
 */
export const useRound = ({
    play,
    game,
    names,
    summary,
    lineOf,
}: {
    readonly play: Play;
    readonly game: GameWithDraft;
    readonly names: ReadonlyMap<string, string>;
    readonly summary: Summary;
    readonly lineOf: (
        player: string,
        round: DraftRound,
        score: number | undefined,
        out: boolean
    ) => RoundLine;
}) => {
    const { draft } = game;
    const id = game.saved.id;
    const nameOf = (one: string) => nameIn(names, one);
    const [busy, setBusy] = useState(false);
    // Whether what is under way is the press of the button that moves the round on, the one
    // action the dock's busy words name, apart from a skip, a put back or a change let go.
    const [moving, setMoving] = useState(false);
    const say = useStatus();
    const tell = useTell();
    const letGo = useLetGo(play);

    // A saved round opened again from the scores, which its address and so the bar name, and
    // which goes back to its heading there once it is saved or let go.
    const changing = isChanging(game.saved, draft);
    // The scores or the recap, whichever the round was opened from.
    const { search } = usePlace();
    const backToScores = (ended = false) => {
        navigate(atRound(id, draft.index, ended ? 'recap' : changedFrom(search)), {
            replace: true,
        });
    };

    /**
     * Whether a tap would land in whichever step a change under way reaches, or in a copy of the
     * game another tab saved, which has only just taken the place of the one tapped.
     */
    const held = () => busy || summary.ignoring();

    /**
     * Whether another tab's copy of the game has taken the place of the one a press was made on, or
     * the game is gone, so nothing the press asked for was kept and nothing more of it is done.
     */
    const moved = (): boolean => keptOf(play, id)?.taken !== game.taken;

    /**
     * Whether the last change came to nothing or the store refused it. The frame says of one that
     * another tab got ahead of, and the screen sees to focus. One the store refused the game keeps
     * all the same, so what a press takes off the screen goes as it would have and focus follows
     * it. The dock's alert says why as it comes. One already up with the same words is not read
     * again, so those are said here. A change that closed the round took its buttons off the
     * screen, and focus with them.
     */
    const unsaved = (): boolean => {
        const kept = keptOf(play, id);
        if (kept?.taken !== game.taken) return true;
        if (kept.error === null) return false;
        if (kept.draft === null || (changing && kept.draft.index !== draft.index))
            moveFocus('main');
        if (kept.draft !== null && kept.error === game.error) say(kept.error);
        return true;
    };

    /** Lets the change go, and goes back to the scores once that is kept, or says why it is not. */
    const cancel = async () => {
        if (held()) return;
        summary.clear();
        setBusy(true);
        const gone = await letGo(id);
        setBusy(false);
        if (gone) backToScores();
    };

    /**
     * Says why the round was not saved: in the toast where the game is full, since nothing on the
     * screen shows how many rounds it can hold, and otherwise in the words for what the rules
     * refuse.
     */
    const notSaved = (
        { problems, full }: Extract<SavedRound, { saved: false }>,
        refusal: (problem: Problem) => string,
        quiet: boolean
    ) => {
        if (full) tell(FULL);
        else if (!quiet) say(problems[0] ? refusal(problems[0]) : 'The round could not be saved.');
    };

    /**
     * Saves the round, with the players named first taken out of it, and says what each scored,
     * or what keeps it from being saved. `refusal` words what the rules refuse, and `noWin` says
     * that who is out of it cannot win.
     */
    const saveRound = async (
        refusal: (problem: Problem) => string,
        out?: readonly string[],
        {
            quiet = false,
            noWin,
            values,
        }: { quiet?: boolean; noWin?: boolean; values?: readonly StepValue[] } = {}
    ) => {
        const index = (keptOf(play, id)?.draft ?? draft).index;
        const saved = await play.saveRound(id, out, values);
        // Said by the frame's toast, which stays on the page when the round ends the game and as a
        // changed round goes back to the scores. Each line is read from the round as it was saved
        // and scored, so a player taken out in the same change counts as out of it.
        if (saved.saved) {
            const after = keptOf(play, id);
            const round = toDraftRound(after?.saved.rounds[index]);
            const scored = after?.result.rounds[index];
            const scores = scored?.state === 'scored' ? scored.scores : {};
            const lines = game.saved.players.map((one) =>
                lineOf(one, round, scores[one], round.out.includes(one))
            );
            // Undo needs no words of its own here, since the header says whose turn it is again.
            summary.offer(roundSummary(index, lines, noWin), null);
            // A round that ends the game opens its recap, where the table looks at the phone
            // together, and a changed round that does not goes back to the page it was opened from.
            // The recap takes the round's place, since a finished game's screen only leads to it.
            const ended = saved.outcome === 'ended';
            if (changing) backToScores(ended);
            else if (ended) navigate(hrefOf('recap', id), { replace: true });
        } else if (saved.error !== null) unsaved();
        else notSaved(saved, refusal, quiet);
        return saved;
    };

    // Where focus goes once a skip or a put back is drawn, by the id of the button it lands on.
    const focusAfterDraw = useFocusAfterDraw();

    /**
     * Moves the round on with the value given for the step it is at: to the next step, or, after
     * the last, keeps the value where it is and saves the round at once, so the round never stands
     * with no step, which would take the round's view off the page.
     */
    const next = async (value: unknown, refusal: (problem: Problem) => string) => {
        // A second press while this one runs is let go by the dock's busy button.
        if (summary.ignoring()) return;
        // Moving on begins the next entry, so the last summary and its Undo go before it does.
        summary.clear();
        setBusy(true);
        setMoving(true);
        try {
            const step = draft.step;
            if (stepAfter(game, value) === null) {
                await play.hold(id, value);
                // Another tab's round, where one stands there now, was not asked to be saved.
                if (!moved()) await saveRound(refusal);
                return;
            }
            await play.enter(id, value);
            // What the rules made of the entry as it was entered, read once it is kept. No summary
            // says an entry the store refused is in.
            const kept = keptOf(play, id);
            const player = step?.player ?? null;
            if (!unsaved() && kept?.draft && player !== null)
                summary.offer(
                    entrySummary(
                        lineOf(
                            player,
                            kept.draft.round,
                            kept.draft.preview.rounds[draft.index]?.scores[player],
                            false
                        )
                    ),
                    null
                );
        } finally {
            setBusy(false);
            setMoving(false);
        }
    };

    /**
     * Who is next, as a sentence after a skip or a put back, where the turn moved to another player
     * than `before`, read from the round as kept. The header says who is next as well, a moment
     * before, so these words carry it, since they take its place on the status line.
     */
    const turnNow = (): string | null => keptOf(play, id)?.draft?.step?.player ?? null;
    const nextWords = (before: string | null): string => {
        const now = turnNow();
        return now === null || now === before ? '' : ` ${nameOf(now)} is next.`;
    };

    /**
     * Skips the player whose turn it is for the round, or, where `finishes`, skips them and saves
     * the round at once. The summary goes first, so its Undo cannot take back the skip.
     */
    const skip = async (
        player: string,
        finishes: boolean,
        refusal: (problem: Problem) => string
    ) => {
        if (held() || keptOf(play, id)?.draft?.step?.player !== player) return;
        summary.clear();
        setBusy(true);
        try {
            const without = [...draft.round.out, player];
            const noWin = costsTheWin(game, without);
            if (finishes) {
                const saved = await saveRound(refusal, without, { quiet: true, noWin });
                if (settled(saved)) return;
                // The round is not whole without them, as where the player taken out had ended
                // it, so they are taken out and the round asks for what it still needs.
            }
            await play.setOut(id, without);
            if (moved()) return;
            // Where the round comes to a step that is no player's, that step says who is out.
            if (!unsaved() && turnNow() !== null)
                say(`${outWords([nameOf(player)], noWin)}${nextWords(player)}`);
            // Focus stays on the skip, which names the next player, unless no one else can be
            // skipped, when it goes to the way to put this player back.
            if (
                !canSkip(
                    game.saved.players,
                    withOut(draft.round, game.saved.players, without, changing)
                )
            )
                focusAfterDraw(`put-back-${player}`);
        } catch (error: unknown) {
            say(refusalOf(error) ?? 'The player could not be skipped. Try again.');
        } finally {
            setBusy(false);
        }
    };

    /**
     * What a put back says: the player is back, and, in a round being entered, after whom they are
     * asked, with `rest` still out of it.
     */
    const backWords = (player: string, who: string, rest: readonly string[]): string => {
        const after = changing
            ? null
            : comesAfter(
                  {
                      game: game.saved.game,
                      players: game.saved.players,
                      round: withOut(draft.round, game.saved.players, rest, changing),
                  },
                  player,
                  who
              );
        const where =
            after === null
                ? ''
                : after.now
                  ? `, and is next after ${nameOf(after.player)}`
                  : `, and is asked after ${nameOf(after.player)}`;
        return `${nameOf(who)} is back in round ${String(draft.index + 1)}${where}.`;
    };

    /**
     * Puts a skipped player back in the round, to be asked as the turn reaches them. `quiet` leaves
     * the words to a screen that says its own.
     */
    const back = async (
        player: string,
        who: string,
        { focus: move = true, quiet = false } = {}
    ) => {
        if (held()) return;
        // Whose turn it was, so a put back that moves the turn says who is next.
        const turn = turnNow();
        summary.clear();
        setBusy(true);
        try {
            const rest = draft.round.out.filter((one) => one !== who);
            await play.setOut(id, rest);
            if (moved()) return;
            if (!unsaved() && !quiet) say(`${backWords(player, who, rest)}${nextWords(turn)}`);
            if (move) focusAfterDraw(focusAfterBack(rest));
        } catch (error: unknown) {
            say(refusalOf(error) ?? 'The player could not be put back. Try again.');
        } finally {
            setBusy(false);
        }
    };

    /**
     * Makes a change to the round while nothing else is, with the last summary taken away first,
     * and resolves to whether it was kept, saying why where it was not, unless `says` leaves that
     * to the work.
     */
    const run = async (
        work: () => Promise<unknown>,
        failed: string,
        { moves = false, says = false }: { readonly moves?: boolean; readonly says?: boolean } = {}
    ): Promise<boolean> => {
        if (held()) return false;
        summary.clear();
        setBusy(true);
        setMoving(moves);
        try {
            await work();
            // A save of the round says for itself why it was not made, the rules' reason included.
            return says ? keptOf(play, id)?.error === null : !unsaved();
        } catch (error: unknown) {
            say(refusalOf(error) ?? failed);
            return false;
        } finally {
            setBusy(false);
            setMoving(false);
        }
    };

    /** Moves the round to a step of its own, to correct an entry, or says why it did not. */
    const goTo = (step: SavedStep) =>
        run(() => play.goTo(id, step), 'The round could not go back. Try again.');

    return {
        id,
        draft,
        changing,
        /** Whether being out of the round as it stands keeps a player from the win. */
        noWin: costsTheWin(game),
        busy,
        moving,
        say,
        held,
        moved,
        cancel,
        saveRound,
        next,
        skip,
        back,
        goTo,
        run,
        /** Moves focus to the element with the id given, once the change that draws it is drawn. */
        focusOn: (to: string) => {
            focusAfterDraw(to);
        },
    };
};
