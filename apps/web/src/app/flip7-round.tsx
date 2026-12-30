import {
    FLIP_7_BONUS,
    FLIP_7_MODIFIERS,
    type Flip7Entry,
    type Flip7Modifier,
    type Problem,
} from '@gametabletally/scoring';
import { Button, useRoving } from '@jasonsdevspace/design-kit/react';
import { type ReactNode, useEffect, useState } from 'react';

import { type Play, stepAfter } from '../play/play.js';
import { isRecord } from '../store/format.js';
import { nameIn } from './player-names.js';
import {
    BarTurn,
    canSkip,
    type GameWithDraft,
    nextLabel,
    RoundDock,
    SkipRows,
    totalBefore,
    useRound,
} from './round.js';
import { flip7Note, type RoundLine } from './round-summary.js';
import { ScoreHeader } from './ScoreHeader.js';
import type { Summary } from './summary.js';

/*
 * A round of Flip 7, entered by tapping the cards a player ends the round holding. Each tap is
 * kept at once, so a page loaded again in the middle of a hand comes back to it, and the header's
 * total, which the rules work out from what was kept, shows the round as it stands. It is a file
 * of its own, loaded only for a game of Flip 7.
 */

/** The number cards, from 0 to 12. */
const NUMBERS = Array.from({ length: 13 }, (_, card) => card);

/** How many different numbers end a round of Flip 7, and what its bonus for them adds. */
const { numbers: FLIP, points: BONUS } = FLIP_7_BONUS;

const EMPTY: Flip7Entry = { numbers: [], modifiers: [], bust: false };

/** A player's hand as the round holds it, or an empty one where nothing is entered yet. */
export const handOf = (entry: unknown): Flip7Entry => {
    if (!isRecord(entry)) return EMPTY;
    const { numbers, modifiers, bust } = entry;
    return {
        numbers: Array.isArray(numbers)
            ? numbers.filter((card): card is number => typeof card === 'number')
            : [],
        modifiers: Array.isArray(modifiers)
            ? modifiers.filter((card): card is Flip7Modifier =>
                  FLIP_7_MODIFIERS.some((known) => known === card)
              )
            : [],
        bust: bust === true,
    };
};

/** A list with a card taken out where it is held, and put in, in order, where it is not. */
const toggled = <Card,>(cards: readonly Card[], card: Card, order: readonly Card[]): Card[] =>
    cards.includes(card)
        ? cards.filter((held) => held !== card)
        : order.filter((one) => one === card || cards.includes(one));

/**
 * What the rules refuse in a hand, in the screen's own words, from the problem's code and data. A
 * code the screen cannot meet is worded by the package's own sentence.
 */
export const refusalWords = (problem: Problem): string => {
    if (problem.code === 'too-many-numbers')
        return `A round ends at ${String(problem.data.max)} numbers, so a hand holds no more. Take one off.`;
    if (problem.code === 'number-twice')
        return `The ${String(problem.data.number)} is held twice, which is a bust.`;
    if (problem.code === 'modifier-twice') return `The deck holds one ${problem.data.modifier}.`;
    return problem.message;
};

/** How a player's total adds up, in a sentence, with the round as it stands. */
export const lineOf = ({
    before,
    round,
    first,
    hand,
}: {
    readonly before: number;
    readonly round: number;
    readonly first: boolean;
    readonly hand: Flip7Entry;
}): string => {
    const now = hand.bust
        ? 'bust this round, so nothing'
        : hand.numbers.length === FLIP
          ? `${String(round)} this round, with ${String(BONUS)} for ${String(FLIP)} numbers`
          : `${String(round)} this round`;
    return first
        ? `${now.charAt(0).toUpperCase()}${now.slice(1)}.`
        : `${String(before)} before this round, and ${now}.`;
};

/**
 * The keys a Flip 7 hand is tapped in with: Bust first, since a table settles whether a player bust
 * before what they hold, then the numbers, what the rules refuse in them, and the modifiers. Bust
 * keeps its name, its pressed state saying whether the player bust, so the keys it turns off sit
 * under it and the button for the next player is the whole hand away. The numbers and the modifiers
 * are one stop each for the Tab key, with the arrow keys moving between their cards.
 */
export const Flip7Keys = ({
    name,
    hand,
    why,
    off = false,
    onChange,
}: {
    readonly name: string;
    readonly hand: Flip7Entry;
    /** What the rules refuse in the hand, in words, or an empty string. */
    readonly why: string;
    /** Whether every key is off, as while the turn moves on. */
    readonly off?: boolean;
    readonly onChange: (hand: Flip7Entry) => void;
}) => {
    const numbers = useRoving<HTMLDivElement>();
    const modifiers = useRoving<HTMLDivElement>();
    return (
        <section className="dk-stack dk-stack-heading gtt-keys" aria-label={`${name}'s cards`}>
            <div className="dk-button-grid gtt-bust" role="group" aria-label="Bust">
                <Button
                    pressed={hand.bust}
                    off={off}
                    aria-describedby={hand.bust ? 'bust-hint' : undefined}
                    onClick={() => {
                        if (off) return;
                        onChange(hand.bust ? EMPTY : { ...EMPTY, bust: true });
                    }}
                >
                    Bust
                </Button>
            </div>
            {hand.bust ? (
                <div className="dk-field-hint" id="bust-hint">
                    {name} bust, so nothing counts this round. Press Bust again to take it back.
                </div>
            ) : null}
            {/* Drawn afresh for each player, so their grid's stop starts at its first card. */}
            <div
                key={`numbers|${name}`}
                ref={numbers}
                className="dk-button-grid gtt-numbers"
                role="group"
                aria-label="Number cards"
                aria-describedby={why === '' ? undefined : 'hand-why'}
            >
                {NUMBERS.map((card) => (
                    <Button
                        key={card}
                        pressed={hand.numbers.includes(card)}
                        off={hand.bust || off}
                        onClick={() => {
                            if (hand.bust || off) return;
                            onChange({ ...hand, numbers: toggled(hand.numbers, card, NUMBERS) });
                        }}
                    >
                        {card}
                    </Button>
                ))}
            </div>
            {why === '' ? null : (
                <div className="dk-field-hint" id="hand-why">
                    {why}
                </div>
            )}
            <div
                key={`modifiers|${name}`}
                ref={modifiers}
                className="dk-button-grid gtt-modifiers"
                role="group"
                aria-label="Modifier cards"
            >
                {FLIP_7_MODIFIERS.map((card) => (
                    <Button
                        key={card}
                        pressed={hand.modifiers.includes(card)}
                        off={hand.bust || off}
                        onClick={() => {
                            if (hand.bust || off) return;
                            onChange({
                                ...hand,
                                modifiers: toggled(hand.modifiers, card, FLIP_7_MODIFIERS),
                            });
                        }}
                    >
                        {card === 'x2' ? (
                            <>
                                <span aria-hidden="true">×2</span>
                                <span className="dk-visually-hidden">Times 2</span>
                            </>
                        ) : (
                            card
                        )}
                    </Button>
                ))}
            </div>
        </section>
    );
};

/** A player's line of a round of Flip 7, from their hand and the score the rules gave it. */
const flip7Line = (
    name: string,
    hand: Flip7Entry,
    score: number | undefined,
    out = false
): RoundLine =>
    out
        ? { name, out }
        : { name, ...(score === undefined ? {} : { score }), note: flip7Note(hand) };

/**
 * A round of Flip 7 being entered. It stays on the page from player to player, so the button for
 * the next player keeps focus as the turn moves on, and the header and the status line, staying
 * too, say who is next and that a round was saved.
 */
export const Flip7Round = ({
    play,
    game,
    player,
    names,
    summary,
    actions,
}: {
    readonly play: Play;
    readonly summary: Summary;
    /** The ways out of the game, above its header, where the round is not one being changed. */
    readonly actions: ReactNode;
    readonly game: GameWithDraft;
    readonly player: string;
    readonly names: ReadonlyMap<string, string>;
}) => {
    const { draft } = game;
    const id = game.saved.id;
    const nameOf = (one: string) => nameIn(names, one);
    const name = nameOf(player);
    const before = totalBefore(game, player, draft.index);
    const round = draft.preview.rounds[draft.index]?.scores[player] ?? 0;
    const problem = draft.preview.problems.find(
        (one) => one.round === draft.index && one.player === player
    );
    const why = problem ? refusalWords(problem) : '';
    const turn = `${String(draft.index)}|${player}|${String(game.taken)}`;
    // The hand as tapped, which runs ahead of what is kept while a save takes, so two taps made at
    // once both count, and the round's last score the rules took, which the header keeps showing
    // while a hand is refused, so a refusal never reads as a total of nothing. Both start again
    // from what is kept at each turn.
    const [state, setState] = useState(() => ({
        turn,
        hand: handOf(draft.round.entries[player]),
        taken: round,
    }));
    let shown = state;
    if (state.turn !== turn)
        shown = { turn, hand: handOf(draft.round.entries[player]), taken: round };
    else if (problem === undefined && state.taken !== round) shown = { ...state, taken: round };
    if (shown !== state) setState(shown);
    const { hand, taken } = shown;
    const following = stepAfter(game, hand);
    const actionsOf = useRound({
        play,
        game,
        names,
        summary,
        lineOf: (one, kept, score, out) =>
            flip7Line(nameOf(one), handOf(kept.entries[one]), score, out),
    });
    const { busy, changing, say } = actionsOf;
    // A refusal is said once as it appears, since focus is on the key that caused it.
    useEffect(() => {
        if (why !== '') say(why);
    }, [why, say]);

    const change = (next: Flip7Entry) => {
        if (actionsOf.held()) return;
        // The next entry has begun, so the last summary and its Undo go.
        summary.clear();
        setState((now) => ({ ...now, hand: next }));
        void play.hold(id, next);
    };

    const out = draft.round.out;
    // Skipping the last player still to enter saves the round. A saved round opened again is
    // saved only from its own button, so a skip there takes the player out and nothing more.
    const finishes = following === null && !changing;

    return (
        <div className="gtt-game">
            <div className="dk-stack dk-stack-heading">
                {changing ? null : actions}
                <BarTurn name={name} index={draft.index} changing={changing} />
                <ScoreHeader
                    name={name}
                    total={before + taken}
                    roundNumber={changing ? undefined : draft.index + 1}
                    line={lineOf({ before, round: taken, first: draft.index === 0, hand })}
                />
                <SkipRows
                    name={name}
                    out={out.map((one) => ({ player: one, name: nameOf(one) }))}
                    noWin={actionsOf.noWin}
                    skippable={canSkip(game.saved.players, draft.round)}
                    last={finishes}
                    off={busy}
                    onSkip={() => void actionsOf.skip(player, before, finishes, refusalWords)}
                    onBack={(who) => void actionsOf.back(player, who)}
                />
            </div>
            <Flip7Keys name={name} hand={hand} why={why} off={busy} onChange={change} />
            <RoundDock
                play={play}
                game={game}
                summary={summary}
                index={draft.index}
                changing={changing}
                off={busy}
                moving={actionsOf.moving}
                refused={why !== ''}
                label={nextLabel(following, names, draft.index, changing)}
                onNext={() => {
                    if (why === '') void actionsOf.next(hand, refusalWords);
                }}
                onCancel={() => void actionsOf.cancel()}
            />
        </div>
    );
};
