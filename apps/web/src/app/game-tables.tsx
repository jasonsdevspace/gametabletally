import { GAMES, type RoundResult } from '@gametabletally/scoring';
import { attachTable } from '@jasonsdevspace/design-kit/controls';
import { Button, useFocusAfterDraw } from '@jasonsdevspace/design-kit/react';
import { useEffect, useRef } from 'react';

import { listOf } from '../joined-names.js';
import { movedHere, navigate, usePlace } from '../navigation.js';
import { type GameInPlay, isChanging, isMoved, type Play, ROUND_OPEN } from '../play/play.js';
import { type ChangedFrom, changingRoundOf, roundIn } from '../routes.js';
import { refusalOf } from '../store/store.js';
import { useTell } from './frame-places.js';
import { canEnter, gameNameOf } from './in-play.js';
import { nameIn } from './player-names.js';
import { useSummary } from './summary.js';

/*
 * A game's standings and its every round, as the scores screen and the recap both show them: the
 * standings first, ranked the way the game ranks, with who is ahead said in words, then every
 * player's score in every round, in the kit's table with the players' names and totals pinned
 * while the rounds scroll. A round still being entered shows what stands so far, marked as not yet
 * counted.
 */

/** A player's place in the standings, whether another player shares it, and whether they missed a round. */
export interface Standing {
    readonly player: string;
    readonly total: number;
    /** The place, from 1, which players level on a total share. */
    readonly place: number;
    readonly shared: boolean;
    /** Whether the player missed a scored round, so the rules rank them behind those who did not. */
    readonly missed: boolean;
}

/**
 * The players ranked as the rules rank them: those who missed no scored round first, as the rules
 * let only them lead or win while any of them is left, then those who did, each group the highest
 * total first or the lowest, as the game ranks. Players level on a total share a place and the next
 * place is counted past them, as 1, 1, 3. Players level keep their seat order.
 */
export const standingsOf = (
    players: readonly string[],
    totals: Readonly<Record<string, number>>,
    ahead: 'highest' | 'lowest',
    missed: readonly string[] = []
): Standing[] => {
    const totalOf = (player: string) => totals[player] ?? 0;
    // Where every player has missed a round, none is held behind another for it.
    const behind = (player: string) =>
        missed.includes(player) && !players.every((one) => missed.includes(one));
    const byTotal = (first: string, second: string) =>
        ahead === 'highest' ? totalOf(second) - totalOf(first) : totalOf(first) - totalOf(second);
    const ranked = [...players].sort(
        (first, second) => Number(behind(first)) - Number(behind(second)) || byTotal(first, second)
    );
    const keyOf = (player: string) => `${String(behind(player))}|${String(totalOf(player))}`;
    const level = new Map<string, number>();
    for (const player of ranked) level.set(keyOf(player), (level.get(keyOf(player)) ?? 0) + 1);
    let place = 0;
    let last = '';
    return ranked.map((player, at) => {
        if (keyOf(player) !== last) place = at + 1;
        last = keyOf(player);
        return {
            player,
            total: totalOf(player),
            place,
            shared: (level.get(keyOf(player)) ?? 0) > 1,
            missed: behind(player),
        };
    });
};

/** A place in words, such as "1st", "2nd" or "11th". */
export const placeWords = (place: number): string => {
    const tens = place % 100;
    if (tens >= 11 && tens <= 13) return `${String(place)}th`;
    const last = place % 10;
    const ending = last === 1 ? 'st' : last === 2 ? 'nd' : last === 3 ? 'rd' : 'th';
    return `${String(place)}${ending}`;
};

/** A total's unit, one point or several. */
const pointsOf = (total: number): string => (Math.abs(total) === 1 ? 'point' : 'points');

/**
 * Who is ahead, in a sentence: the winners once the game is over, or the leaders the rules name,
 * with their total, said as the lowest where the lowest total leads, or that no round is counted
 * yet.
 */
export const leadWords = ({
    leaders,
    total,
    ahead,
    counted,
    over = false,
}: {
    readonly leaders: readonly string[];
    readonly total: number;
    readonly ahead: 'highest' | 'lowest';
    readonly counted: boolean;
    readonly over?: boolean;
}): string => {
    if (!counted || leaders.length === 0) return 'No round is counted yet.';
    const lowest = ahead === 'lowest' ? ', the lowest total' : '';
    const names = listOf(leaders, 'and');
    if (over)
        return leaders.length === 1
            ? `${names} won with ${String(total)}${lowest}.`
            : `${names} won together, level on ${String(total)}${lowest}.`;
    return leaders.length === 1
        ? `${names} leads with ${String(total)}${lowest}.`
        : `${names} lead, level on ${String(total)}${lowest}.`;
};

/** A column of the table: a round, what the rules made of it, and whether it is counted yet. */
interface Column {
    readonly index: number;
    readonly result: RoundResult;
    /** What each player has entered in a round still being entered, which a counted round needs not. */
    readonly entered: ReadonlySet<string> | null;
}

/**
 * The rounds as columns, newest first, as the drawing has them, since the latest round is the one
 * a table checks. A round being entered after the last saved one comes first, from what stands so
 * far.
 */
const columnsOf = (game: GameInPlay): Column[] => {
    const saved = game.result.rounds.map((result, index) => ({ index, result, entered: null }));
    const { draft } = game;
    const current = draft?.preview.rounds[draft.index];
    const entering =
        draft?.index === saved.length && current !== undefined
            ? [
                  {
                      index: draft.index,
                      result: current,
                      // The player whose turn it is holds a hand still being tapped, not entered.
                      entered: new Set(
                          Object.keys(draft.round.entries).filter(
                              (player) => player !== draft.step?.player
                          )
                      ),
                  },
              ]
            : [];
    return [...saved, ...entering].reverse();
};

/** A player's score in a round, or why there is none, as the cell says it. */
const Cell = ({ column, player }: { readonly column: Column; readonly player: string }) => {
    const { result, entered } = column;
    if (result.out.includes(player)) return <td className="dk-table-number dk-muted">Out</td>;
    const score = result.scores[player];
    const waiting = entered !== null && !entered.has(player);
    if (score === undefined || waiting)
        return (
            <td className="dk-table-number dk-muted">
                <span className="dk-visually-hidden">{waiting ? 'Nothing yet' : 'No score'}</span>
            </td>
        );
    return <td className="dk-table-number">{score}</td>;
};

/**
 * The standings and every round of one game, as the scores page and the recap both show them, with
 * each saved round's heading opening the round to change it, and the page it was opened from
 * putting focus back on that heading once the change is saved or let go. A page that names the
 * winners itself leaves the sentence that says who leads out.
 */
export const GameTables = ({
    play,
    id,
    names,
    game,
    from,
    lead = true,
}: {
    readonly play: Play;
    readonly id: string;
    readonly names: ReadonlyMap<string, string>;
    readonly game: GameInPlay;
    readonly from: ChangedFrom;
    readonly lead?: boolean;
}) => {
    const tell = useTell();
    const summary = useSummary(play);
    const { search } = usePlace();
    const arrivedFrom = roundIn(search);
    const frame = useRef<HTMLDivElement>(null);
    // A frame whose headings hold buttons brings the one the keyboard reaches clear of the pinned
    // column.
    const columns = columnsOf(game);
    const drawn = columns.length > 0;
    useEffect(() => {
        const element = frame.current;
        if (!drawn || element === null) return undefined;
        return attachTable(element);
    }, [drawn]);
    // The round's heading takes focus on arriving from a change to it. The app moves focus to the
    // main region as a move begins, and the kit's arrival leaves focus a script moved, so the page
    // asks for the heading itself. It asks only after a move inside the app, never on the page's
    // first draw, only while focus is still on the main region, so focus the visitor moved while
    // the screen loaded stays, and only where that round has a heading to take it, since a request
    // for one not drawn would go to the frame's fallbacks.
    const focusAfterDraw = useFocusAfterDraw();
    const headed =
        arrivedFrom !== null &&
        canEnter(game.saved.game) &&
        columns.some((column) => column.index + 1 === arrivedFrom && column.entered === null);
    useEffect(() => {
        const main = document.getElementById('main');
        if (!headed || !movedHere() || main === null || document.activeElement !== main)
            return undefined;
        return focusAfterDraw(`round-${String(arrivedFrom)}`);
    }, [headed, arrivedFrom, focusAfterDraw]);

    /**
     * Opens a saved round on its entry screen, filled with what was entered, to change it, in this
     * page's place, so the page it goes back to is the one place in the history. A round already
     * open to change is gone back to as it stands. A summary from an earlier save goes once the
     * round is open, since its Undo would reach past it, and stays where the round is refused, with
     * the reason ahead of it. A press ignored for another tab's copy, which may have moved the
     * headings under the finger, opens nothing.
     */
    const change = async (index: number) => {
        if (summary.ignoring()) return;
        const { draft } = game.saved;
        const changing = isChanging(game.saved, draft);
        tell('');
        try {
            if (!changing || draft?.index !== index) {
                await summary.holdUndo(() => play.reopen(id, index));
                summary.clear();
            }
            navigate(changingRoundOf(id, index, from), { replace: true });
        } catch (error: unknown) {
            // The frame has said that the game changed in another tab.
            if (isMoved(error)) return;
            const round = `Round ${String(index + 1)}`;
            const open = `round ${String((draft?.index ?? 0) + 1)}`;
            tell(
                !(error instanceof Error && error.message === ROUND_OPEN)
                    ? (refusalOf(error) ?? `${round} could not be opened.`)
                    : changing
                      ? `Save or cancel the change to ${open} first.`
                      : `${round} can be changed once ${open} is saved.`
            );
        }
    };
    const nameOf = (player: string) => nameIn(names, player);
    const { result, saved } = game;
    const ahead = GAMES.find((one) => one.id === saved.game)?.ahead ?? 'highest';
    const counted = result.rounds.some((round) => round.state === 'scored');
    const over = result.state === 'over';
    const shown = over ? result.winners : result.leaders;
    // Before a round is counted no one has a place, so the players keep their seats.
    const standings = counted
        ? standingsOf(saved.players, result.totals, ahead, result.missed)
        : saved.players.map((player) => ({
              player,
              total: 0,
              place: 0,
              shared: false,
              missed: false,
          }));
    // A round opens only on a screen its game has for entering one.
    const enterable = canEnter(saved.game);
    return (
        <>
            <section>
                <h2 id="standings-title">Standings</h2>
                {lead ? (
                    <p>
                        {leadWords({
                            leaders: shown.map(nameOf),
                            total: result.totals[shown[0] ?? ''] ?? 0,
                            ahead,
                            counted,
                            over,
                        })}
                    </p>
                ) : null}
                <ol className="dk-rows" role="list" aria-labelledby="standings-title">
                    {standings.map(({ player, total, place, shared, missed }) => (
                        <li key={player}>
                            <div className="dk-row">
                                <span className="dk-row-text">
                                    <span className="dk-row-title">{nameOf(player)}</span>
                                    {place === 0 ? null : (
                                        <>
                                            <span className="dk-visually-hidden">,</span>{' '}
                                            <span className="dk-row-detail">
                                                {shared ? 'Level for ' : ''}
                                                {placeWords(place)}
                                                {shared ? '' : ' place'}
                                                {missed ? ', missed a round' : ''}
                                            </span>
                                        </>
                                    )}
                                </span>
                                <span className="dk-visually-hidden">,</span>{' '}
                                <span className="dk-row-figure">
                                    {total}{' '}
                                    <span className="dk-visually-hidden">{pointsOf(total)}</span>
                                </span>
                            </div>
                        </li>
                    ))}
                </ol>
                {standings.some(({ missed }) => missed) ? (
                    <p className="dk-note">
                        Players who missed a round rank behind everyone who missed none, whatever
                        their score, until everyone has missed one.
                    </p>
                ) : null}
            </section>
            <section>
                <h2>By round</h2>
                {columns.length === 0 ? (
                    <p>No round of this game of {gameNameOf(saved.game)} is entered yet.</p>
                ) : (
                    <>
                        <p className="dk-table-title" id="scores-title">
                            Scores by round, newest first
                        </p>
                        <div
                            ref={frame}
                            className="dk-table-scroll"
                            role="region"
                            aria-labelledby="scores-title"
                            tabIndex={0}
                        >
                            <table
                                className="dk-table dk-table-pinned"
                                aria-labelledby="scores-title"
                            >
                                <thead>
                                    <tr>
                                        <th scope="col">Player and total</th>
                                        {columns.map((column) => (
                                            <th
                                                key={column.index}
                                                scope="col"
                                                className="dk-table-number"
                                            >
                                                {column.entered === null && enterable ? (
                                                    <Button
                                                        text
                                                        id={`round-${String(column.index + 1)}`}
                                                        onClick={() => void change(column.index)}
                                                    >
                                                        <span className="dk-visually-hidden">
                                                            Change
                                                        </span>{' '}
                                                        Round {column.index + 1}
                                                    </Button>
                                                ) : (
                                                    <>Round {column.index + 1}</>
                                                )}
                                                {column.result.state === 'scored' ? null : (
                                                    <>
                                                        <span className="dk-visually-hidden">
                                                            ,
                                                        </span>{' '}
                                                        <div className="dk-note">
                                                            not yet counted
                                                        </div>
                                                    </>
                                                )}
                                            </th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody>
                                    {saved.players.map((player) => (
                                        <tr key={player}>
                                            <th scope="row">
                                                {nameOf(player)}
                                                <span className="dk-visually-hidden">,</span>{' '}
                                                <div className="dk-muted">
                                                    {result.totals[player] ?? 0}{' '}
                                                    <span className="dk-visually-hidden">
                                                        in all
                                                    </span>
                                                </div>
                                            </th>
                                            {columns.map((column) => (
                                                <Cell
                                                    key={column.index}
                                                    column={column}
                                                    player={player}
                                                />
                                            ))}
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </>
                )}
            </section>
        </>
    );
};
