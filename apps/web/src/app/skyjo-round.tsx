import type { Problem } from '@gametabletally/scoring';
import {
    Button,
    ChoiceField,
    useFocusAfterDraw,
    useRoving,
} from '@jasonsdevspace/design-kit/react';
import { type ReactNode, useEffect, useRef, useState } from 'react';

import { listOf } from '../joined-names.js';
import { type Play, previewWith, stepAfter } from '../play/play.js';
import { type DraftRound, playingIn } from '../play/steps.js';
import { isRecord, type SavedStep } from '../store/format.js';
import { nameIn } from './player-names.js';
import {
    BarTurn,
    canSkip,
    type GameWithDraft,
    nextLabel,
    OutRow,
    outWords,
    RoundDock,
    SkipRows,
    totalBefore,
    useRound,
} from './round.js';
import type { RoundLine } from './round-summary.js';
import { drawnOf, ScoreHeader, spokenOf } from './ScoreHeader.js';
import type { Summary } from './summary.js';

/*
 * A round of Skyjo being entered. Players count their own cards, so each types the sum they
 * counted on a number pad, or taps their cards in on a pad of the card values and lets the app add
 * them up, from a strip where a tapped card can be taken out again. The screen never calls it a
 * total, which is the game's alone, so neither is typed for the other. A sum has to be in before
 * the turn moves on, since a sum of nothing would be the best score there is. Once every sum is in,
 * the round asks who ended it, among the players who played it, and the rules double that
 * player's score where it was not the lowest alone, which the round's summary says in words.
 */

/** The card values, from minus two to twelve. */
const CARDS = Array.from({ length: 15 }, (_, at) => at - 2);

/** The most digits a sum takes, since no hand comes to more than three. */
const DIGITS = 3;

/** The keys of the number pad, in the order they are laid out. */
const PAD = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'minus', '0', 'delete'] as const;

/** The most cards a hand holds, in a grid of four columns of three that never gains one. */
const MOST_CARDS = 12;

/** A key of the number pad. */
type PadKey = (typeof PAD)[number];

/** The key of the number pad a key of a keyboard types, or null for one it does not. */
export const padKeyOf = (key: string): PadKey | null => {
    if (key === '-') return 'minus';
    if (key === 'Backspace' || key === 'Delete') return 'delete';
    return PAD.find((one) => one === key && /^\d$/.test(one)) ?? null;
};

/** How a player's sum is being entered: typed, or added up from the cards tapped in. */
export interface SkyjoInput {
    readonly mode: 'total' | 'cards';
    /** The sum as typed, a minus sign included. */
    readonly typed: string;
    readonly cards: readonly number[];
}

const EMPTY: SkyjoInput = { mode: 'total', typed: '', cards: [] };

/** How an entry the round holds is entered again: as its sum, or as its cards. */
export const inputOf = (entry: unknown): SkyjoInput => {
    if (!isRecord(entry)) return EMPTY;
    const { total, cards } = entry;
    if (Array.isArray(cards))
        return {
            mode: 'cards',
            typed: '',
            cards: cards.filter((card): card is number => typeof card === 'number'),
        };
    return typeof total === 'number' ? { ...EMPTY, typed: String(total) } : EMPTY;
};

/**
 * The entry a player's input makes, or nothing where it holds no sum yet: a minus sign alone,
 * or no cards.
 */
export const entryOf = ({ mode, typed, cards }: SkyjoInput): unknown => {
    if (mode === 'cards') return cards.length === 0 ? undefined : { cards: [...cards] };
    return typed === '' || typed === '-' ? undefined : { total: Number(typed) };
};

/** What a player holds by an entry, the sum or the cards added up, or nothing with none. */
export const heldOf = (entry: unknown): number | undefined => {
    if (!isRecord(entry)) return undefined;
    const { mode, typed, cards } = inputOf(entry);
    if (mode === 'cards') return sumOf(cards);
    return typed === '' ? undefined : Number(typed);
};

/** What cards come to, added up. */
const sumOf = (cards: readonly number[]): number => cards.reduce((sum, card) => sum + card, 0);

/** The input after a key of the number pad is pressed. */
export const pressed = (typed: string, key: PadKey): string => {
    if (key === 'delete') return typed.slice(0, -1);
    if (key === 'minus') return typed.startsWith('-') ? typed.slice(1) : `-${typed}`;
    const digits = typed.replace('-', '');
    if (digits.length >= DIGITS) return typed;
    // A leading zero is replaced, so a typed 0 then 5 is 5.
    return digits === '0' ? `${typed.slice(0, -1)}${key}` : `${typed}${key}`;
};

/** A card's value drawn with its spoken name, so a screen reader says "minus 2" for −2. */
const CardFace = ({ card }: { readonly card: number }) =>
    card < 0 ? (
        <>
            <span aria-hidden="true">{drawnOf(card)}</span>
            <span className="dk-visually-hidden">{spokenOf(card)}</span>
        </>
    ) : (
        <>{card}</>
    );

/**
 * What the rules refuse in a Skyjo entry, in the screen's own words, from the problem's code and
 * data. A code the screen cannot meet is worded by the package's own sentence.
 */
export const skyjoRefusalWords = (problem: Problem): string => {
    const { code, data } = problem;
    if (code === 'impossible-total')
        return `No hand comes to ${String(data.given)}. The least is ${String(data.min)} and the most is ${String(data.max)}.`;
    if (code === 'too-many-cards')
        return `A hand holds ${String(data.max)} cards at most. Take one out.`;
    if (code === 'too-many-copies')
        return `The deck holds ${String(data.max)} of the ${String(data.card)}, so a hand holds no more. Take one out.`;
    if (code === 'no-ender') return 'Say who ended the round to save it.';
    return problem.message;
};

/**
 * What the rules did to a player's score in a round of Skyjo, in words: doubled for ending the
 * round without the lowest score alone, or that they ended it, or nothing.
 */
export const skyjoNote = (held: number | undefined, score: number | undefined, ender: boolean) => {
    if (held !== undefined && score !== undefined && score !== held)
        return `doubled from ${String(held)}, for ending the round without the lowest score alone`;
    return ender ? 'ended the round' : '';
};

/**
 * Each player's line of a round of Skyjo for the toast, from the round as kept and the score the
 * rules gave it, with what they hold where the rules gave none yet.
 */
const skyjoLines =
    (names: ReadonlyMap<string, string>) =>
    (player: string, round: DraftRound, score: number | undefined, out: boolean): RoundLine => {
        const name = nameIn(names, player);
        if (out) return { name, out };
        const held = heldOf(round.entries[player]);
        const given = score ?? held;
        return {
            name,
            ...(given === undefined ? {} : { score: given }),
            note: skyjoNote(held, score, round['ender'] === player),
        };
    };

/** How a player's total adds up, in a sentence, with the round as it stands. */
export const skyjoLineOf = ({
    before,
    held,
    first,
}: {
    readonly before: number;
    readonly held: number | undefined;
    readonly first: boolean;
}): string => {
    if (held === undefined)
        return first ? 'Nothing this round yet.' : `${String(before)} before this round.`;
    return first
        ? `${String(held)} this round.`
        : `${String(before)} before this round, and ${String(held)} this round.`;
};

/** What a pad of keys takes from the keys that hold it. */
interface PadParts {
    readonly input: SkyjoInput;
    readonly off: boolean;
    readonly describedBy: string | undefined;
    /** What starts the pad's stop again at its first key, as for the next player. */
    readonly fresh: string;
    /** Says whether the press was taken, or ignored. */
    readonly set: (input: SkyjoInput) => boolean;
}

/**
 * The number pad a sum is typed on, one stop for the Tab key, which also takes the digits, a
 * minus sign and Backspace typed on a keyboard.
 */
const NumberPad = ({ input, off, describedBy, fresh, set }: PadParts) => {
    const pad = useRoving<HTMLDivElement>();
    return (
        // Drawn afresh for each player, so the pad's stop starts at its first key.
        <div
            key={fresh}
            ref={pad}
            className="dk-button-grid gtt-pad"
            role="group"
            aria-label="Number pad"
            aria-describedby={describedBy}
            onKeyDown={(event) => {
                // The arrow keys, Home and End are the kit's, which it marks as handled.
                const key =
                    event.altKey || event.ctrlKey || event.metaKey ? null : padKeyOf(event.key);
                if (key === null || event.defaultPrevented) return;
                event.preventDefault();
                set({ ...input, typed: pressed(input.typed, key) });
            }}
        >
            {PAD.map((key) => (
                <Button
                    key={key}
                    {...(key === 'minus' ? { pressed: input.typed.startsWith('-') } : {})}
                    off={off || (key === 'delete' && input.typed === '')}
                    onClick={() => {
                        set({ ...input, typed: pressed(input.typed, key) });
                    }}
                >
                    {key === 'minus' ? 'Minus' : key === 'delete' ? 'Delete' : key}
                </Button>
            ))}
        </div>
    );
};

/**
 * The cards a sum is added up from: the strip of cards tapped in, each a key that takes it out
 * again, then the pad of card values, each one stop for the Tab key. The keys stand at the foot of
 * the screen, so a row of cards tapped in takes its room from above and leaves the pad where it is.
 * A card taken out leaves focus on the card that takes its place in the strip, or on the one before
 * it after the last, or on the pad once the strip is empty.
 */
const CardPad = ({ input, off, describedBy, fresh, set }: PadParts) => {
    const { cards } = input;
    const pad = useRoving<HTMLDivElement>();
    const strip = useRoving<HTMLDivElement>();
    const full = cards.length >= MOST_CARDS;
    const stripRef = useRef<HTMLDivElement>(null);
    const padRef = useRef<HTMLDivElement>(null);
    // Each grid's ref holds it for the focus below and attaches it to the kit's keys. The kit keeps
    // a grid's control through a ref made afresh as a press draws the grid again, so its stop stays
    // where it is.
    const stripAt = (element: HTMLDivElement) => {
        stripRef.current = element;
        return strip(element);
    };
    const padAt = (element: HTMLDivElement) => {
        padRef.current = element;
        return pad(element);
    };
    // Where focus goes once a card taken out is drawn, by its place in the strip, or the pad's stop
    // once the strip is empty.
    const focusAfterDraw = useFocusAfterDraw();
    const focusAt = (at: number) => {
        focusAfterDraw(
            () => {
                const chips = stripRef.current?.querySelectorAll(':scope > button');
                return chips?.[Math.min(at, chips.length - 1)] ?? null;
            },
            { fallbacks: [() => padRef.current?.querySelector('[tabindex="0"]') ?? null] }
        );
    };
    const hints = [describedBy, full ? 'cards-full' : null].filter(Boolean).join(' ');
    return (
        <>
            {cards.length === 0 ? null : (
                <div
                    key={`strip|${fresh}`}
                    ref={stripAt}
                    className="dk-button-grid gtt-strip"
                    role="group"
                    aria-label={`Cards tapped in, ${spokenOf(sumOf(cards))} so far`}
                >
                    {cards.map((card, at) => (
                        <Button
                            // Known by place, so the card that takes a taken card's place keeps
                            // its key, and focus with it.
                            key={at}
                            off={off}
                            onClick={() => {
                                if (off) return;
                                const rest = cards.filter((_, place) => place !== at);
                                if (set({ ...input, cards: rest })) focusAt(at);
                            }}
                        >
                            <span aria-hidden="true">{drawnOf(card)}</span>
                            <span aria-hidden="true" className="gtt-take-out">
                                ×
                            </span>
                            <span className="dk-visually-hidden">Take out {spokenOf(card)}</span>
                        </Button>
                    ))}
                </div>
            )}
            {cards.length === 0 ? (
                <p className="dk-field-hint">Tap each card your hand holds.</p>
            ) : null}
            <div
                key={`cards|${fresh}`}
                ref={padAt}
                className="dk-button-grid gtt-cards"
                role="group"
                aria-label="Cards"
                aria-describedby={hints === '' ? undefined : hints}
            >
                {CARDS.map((card) => (
                    <Button
                        key={card}
                        off={full || off}
                        onClick={() => {
                            if (!full && !off) set({ ...input, cards: [...cards, card] });
                        }}
                    >
                        <CardFace card={card} />
                    </Button>
                ))}
            </div>
            {full ? (
                <p className="dk-field-hint" id="cards-full">
                    A hand holds {MOST_CARDS} cards at most. Take one out to add another.
                </p>
            ) : null}
        </>
    );
};

/** The ways a sum is entered, as the tabs over the keys name them. */
const MODES = [
    { mode: 'total', label: 'Type the sum' },
    { mode: 'cards', label: 'Add it up for me' },
] as const;

/**
 * The keys a Skyjo sum is entered with: tabs for typing it or adding up the cards, one stop for
 * the Tab key with the arrow keys choosing between them, then the panel they choose, the number pad
 * or the strip of cards tapped in above the pad of card values, then what the rules refuse in it,
 * or what it needs before the turn moves on. Choosing a way keeps what was entered the other way.
 */
export const SkyjoKeys = ({
    name,
    input,
    why,
    off = false,
    onChange,
    onMode,
}: {
    readonly name: string;
    readonly input: SkyjoInput;
    /** What the rules refuse in the entry, in words, or an empty string. */
    readonly why: string;
    readonly off?: boolean;
    /** Says whether the press was taken, since one that is ignored moves no focus. */
    readonly onChange: (input: SkyjoInput) => boolean;
    readonly onMode: (mode: SkyjoInput['mode']) => void;
}) => {
    const tabs = useRoving<HTMLDivElement>();
    const empty = entryOf(input) === undefined;
    // A reason comes only with an entry, so the line and the reason never show at once.
    const asks = empty && why === '';
    const describedBy = asks ? 'entry-hint' : why === '' ? undefined : 'hand-why';
    const set = (next: SkyjoInput) => !off && onChange(next);
    const choose = (mode: SkyjoInput['mode']) => {
        if (!off && mode !== input.mode) onMode(mode);
    };
    const parts = { input, off, describedBy, fresh: name, set };
    return (
        <section className="dk-stack dk-stack-heading gtt-keys" aria-label={`${name}'s cards`}>
            <div
                className="dk-tabs gtt-modes"
                role="tablist"
                ref={tabs}
                aria-label={`How to enter ${name}'s cards`}
            >
                {MODES.map(({ mode, label }) => (
                    <button
                        key={mode}
                        type="button"
                        role="tab"
                        id={`mode-${mode}`}
                        className="dk-tab"
                        aria-selected={input.mode === mode}
                        aria-controls="skyjo-entry"
                        aria-disabled={off || undefined}
                        // A tab is chosen as focus reaches it, since choosing keeps both ways.
                        onFocus={() => {
                            choose(mode);
                        }}
                        onClick={() => {
                            choose(mode);
                        }}
                    >
                        {label}
                    </button>
                ))}
            </div>
            <div
                className="dk-stack dk-stack-heading gtt-keys"
                role="tabpanel"
                id="skyjo-entry"
                aria-labelledby={`mode-${input.mode}`}
            >
                {input.mode === 'cards' ? <CardPad {...parts} /> : <NumberPad {...parts} />}
                <div className="gtt-keys-note">
                    {why === '' ? null : (
                        <div className="dk-field-hint" id="hand-why">
                            {why}
                        </div>
                    )}
                    {/*
                     * Once a sum is typed the line is hidden and not taken out, since the keys
                     * would move into its room. It gives up its id too, since a button reads out a
                     * line that describes it even where the line is hidden. Cards tapped in take
                     * the line out, since the strip above their pad grows into its room.
                     */}
                    {asks || input.mode === 'total' ? (
                        <div
                            className="dk-field-hint"
                            id={asks ? 'entry-hint' : undefined}
                            aria-hidden={asks ? undefined : true}
                        >
                            {input.mode === 'cards'
                                ? `Tap ${name}'s cards in to go on.`
                                : typeWords(name)}
                        </div>
                    ) : null}
                </div>
            </div>
        </section>
    );
};

/** What asks for the sum of a player's cards, in the hint under the pad and as it is said. */
const typeWords = (name: string): string => `Type what ${name}'s cards add up to.`;

/** The first problem the rules find in a player's entry of a round, or none. */
const problemFor = (preview: ReturnType<typeof previewWith>, index: number, player: string) =>
    preview?.problems.find((one) => one.round === index && one.player === player);

/**
 * A player's input as pressed, which runs ahead of what is kept while a save takes, judged at once
 * by the rules over the round as pressed, so a sum the rules refuse is caught before the save of
 * it lands, and the last sum the rules took, which the header keeps showing while one is refused,
 * so a refusal is said once, beside the pad, and never reads as a sum of nothing. Each starts
 * again from what is kept at each turn.
 */
const useEntry = (game: GameWithDraft, player: string) => {
    const { draft } = game;
    const turn = `${String(draft.index)}|${player}|${String(game.taken)}`;
    const fresh = () => {
        const input = inputOf(draft.round.entries[player]);
        return { turn, input, taken: heldOf(entryOf(input)) };
    };
    const [state, setState] = useState(fresh);
    let shown = state.turn === turn ? state : fresh();
    const entry = entryOf(shown.input);
    const problem =
        entry === undefined ? undefined : problemFor(previewWith(game, entry), draft.index, player);
    const taken = entry === undefined ? undefined : problem ? shown.taken : heldOf(entry);
    if (taken !== shown.taken) shown = { ...shown, taken };
    if (shown !== state) setState(shown);
    const setInput = (change: (input: SkyjoInput) => SkyjoInput) => {
        setState((now) => ({ ...now, input: change(now.input) }));
    };
    return {
        input: shown.input,
        entry,
        why: problem ? skyjoRefusalWords(problem) : '',
        taken,
        setInput,
    };
};

/**
 * A player's cards in a round of Skyjo being entered. It stays on the page from player to player,
 * so the button for the next player keeps focus as the turn moves on. What was pressed is judged
 * at once, by the rules over the round as pressed, so a sum the rules refuse is caught before the
 * save of it lands. Focus is put on the keys of a player reached from who ended the round, back to
 * change a sum or on to the next round.
 */
export const SkyjoRound = ({
    play,
    game,
    player,
    names,
    summary,
    actions,
    arrival = null,
}: {
    readonly play: Play;
    readonly game: GameWithDraft;
    readonly player: string;
    readonly names: ReadonlyMap<string, string>;
    readonly summary: Summary;
    readonly actions: ReactNode;
    /** Reached from who ended the round: back to change a sum, or on to the next round. */
    readonly arrival?: 'back' | 'next' | null;
}) => {
    const { draft } = game;
    const id = game.saved.id;
    const nameOf = (one: string) => nameIn(names, one);
    const name = nameOf(player);
    const before = totalBefore(game, player, draft.index);
    const { input, entry, why, taken, setInput } = useEntry(game, player);
    // With nothing entered, the step after is read as if a sum were, so the label names it.
    const following = stepAfter(game, entry ?? { total: 0 });
    const actionsOf = useRound({ play, game, names, summary, lineOf: skyjoLines(names) });
    const { busy, changing, say } = actionsOf;
    const focusAfterDraw = useFocusAfterDraw();
    useEffect(() => {
        if (why !== '') say(why);
    }, [why, say]);
    // Reached from who ended the round, focus goes to the player's keys, with why it is there. A
    // new round says who is next in the words the header uses from one player to the next.
    // The request is called off where the keys go before it lands, so it never lands elsewhere.
    useEffect(() => {
        if (arrival === null) return undefined;
        const off = focusAfterDraw(() => document.querySelector('#skyjo-entry [tabindex="0"]'));
        const held = heldOf(draft.round.entries[player]);
        if (arrival === 'next') say(`${name} is next. ${typeWords(name)}`);
        else
            say(
                held === undefined
                    ? `Change ${name}'s cards.`
                    : `Change ${name}'s cards. They add up to ${spokenOf(held)}.`
            );
        return off;
        // Said once, as the player is reached.
        // eslint-disable-next-line react-hooks/exhaustive-deps -- see above
    }, []);

    const change = (next: SkyjoInput) => {
        if (actionsOf.held()) return false;
        summary.clear();
        setInput(() => next);
        void play.hold(id, entryOf(next));
        return true;
    };
    // A change of the way a sum is entered changes nothing kept, so the last Undo stays.
    const choose = (mode: SkyjoInput['mode']) => {
        setInput((now) => ({ ...now, mode }));
    };

    const finishes = following === null && !changing;
    const refused = why !== '' || entry === undefined;

    return (
        <div className="gtt-game">
            <div className="dk-stack dk-stack-heading">
                {changing ? null : actions}
                <BarTurn name={name} index={draft.index} changing={changing} />
                <ScoreHeader
                    name={name}
                    total={before + (taken ?? 0)}
                    roundNumber={changing ? undefined : draft.index + 1}
                    line={skyjoLineOf({ before, held: taken, first: draft.index === 0 })}
                    round={taken ?? null}
                    next={entry === undefined ? typeWords(name) : undefined}
                />
                <SkipRows
                    name={name}
                    out={draft.round.out.map((one) => ({ player: one, name: nameOf(one) }))}
                    noWin={actionsOf.noWin}
                    skippable={canSkip(game.saved.players, draft.round)}
                    last={finishes}
                    off={busy}
                    onSkip={() => void actionsOf.skip(player, finishes, skyjoRefusalWords)}
                    onBack={(who) => void actionsOf.back(player, who)}
                />
            </div>
            <SkyjoKeys
                name={name}
                input={input}
                why={why}
                off={busy}
                onChange={change}
                onMode={choose}
            />
            <RoundDock
                play={play}
                game={game}
                summary={summary}
                index={draft.index}
                changing={changing}
                off={busy}
                moving={actionsOf.moving}
                refused={refused}
                why={why === '' ? 'entry-hint' : 'hand-why'}
                label={nextLabel(following, names, draft.index, changing)}
                onNext={() => {
                    if (!refused) void actionsOf.next(entry, skyjoRefusalWords);
                }}
                onCancel={() => void actionsOf.cancel()}
            />
        </div>
    );
};

/** What naming a player as ender comes to, in a sentence, from the round scored with them named. */
const enderWords = (
    names: ReadonlyMap<string, string>,
    {
        chosen,
        held,
        score,
        beaten,
    }: { chosen: string; held: number; score: number | undefined; beaten: readonly string[] }
): string => {
    const name = nameIn(names, chosen);
    if (score === undefined || score === held) return `${name} keeps ${spokenOf(held)}.`;
    const others = beaten.map((one) => nameIn(names, one));
    return `${name}'s ${spokenOf(held)} doubles to ${spokenOf(score)}, since ${listOf(others, 'and')} ${others.length === 1 ? 'has' : 'have'} as little or less.`;
};

/**
 * Who ended a round of Skyjo, asked once every sum is in, among the players who played it, each
 * with what they hold. The choice is kept as it is made, and what the rules make of it, a doubled
 * score or none, is shown under the choices and said as it is made, before the round is saved. Who
 * is out of the round is said as the question is reached, with a way to put each back, and a way
 * goes back to the last player's cards.
 */
export const SkyjoEnder = ({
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
    const id = game.saved.id;
    const nameOf = (one: string) => nameIn(names, one);
    const playing = playingIn(game.saved.players, draft.round);
    const out = draft.round.out;
    const kept = draft.round['ender'];
    // Another tab's copy of the round brings its own choice, in the place of the one made here.
    const { taken } = game;
    const fresh = {
        taken,
        chosen: typeof kept === 'string' && playing.includes(kept) ? kept : null,
    };
    const [choice, setChoice] = useState(fresh);
    const { chosen } = choice.taken === taken ? choice : fresh;
    const actionsOf = useRound({ play, game, names, summary, lineOf: skyjoLines(names) });
    const { busy, changing, say } = actionsOf;
    const focusAfterDraw = useFocusAfterDraw();
    const heldBy = (one: string) => heldOf(draft.round.entries[one]) ?? 0;

    /** What naming a player comes to, by the rules over the round with them named. */
    const outcomeOf = (one: string) =>
        enderWords(names, {
            chosen: one,
            held: heldBy(one),
            score: previewWith(game, one)?.rounds[draft.index]?.scores[one],
            beaten: playing.filter((other) => other !== one && heldBy(other) <= heldBy(one)),
        });

    // Focus moves into the question as it is drawn, at the choice made or the first one, and who
    // is out of the round is said, since a skip that brings the round here leaves that to this.
    // The request is called off where the question goes before it lands, as on a press that goes
    // back to the last sum, so it never sends focus to the screen's main region in its place.
    const field = useRef<HTMLFieldSetElement>(null);
    useEffect(() => {
        const off = focusAfterDraw(() => {
            const radios = field.current?.querySelectorAll<HTMLInputElement>('input[type="radio"]');
            return [...(radios ?? [])].find((radio) => radio.checked) ?? radios?.[0] ?? null;
        });
        if (out.length > 0) say(outWords(out.map(nameOf), actionsOf.noWin));
        return off;
        // Said once, as the question is reached.
        // eslint-disable-next-line react-hooks/exhaustive-deps -- see above
    }, []);

    const choose = (one: string) => {
        if (actionsOf.held()) return;
        summary.clear();
        setChoice({ taken, chosen: one });
        say(outcomeOf(one));
        void play.hold(id, one);
    };

    // The last player still in the round, whose cards are the ones to go back to.
    const last = playing.at(-1);
    const following = stepAfter(game, chosen ?? playing[0] ?? null);

    return (
        <div className="gtt-game">
            <div className="dk-stack dk-stack-heading">{changing ? null : actions}</div>
            <ChoiceField
                ref={field}
                label="Who ended the round?"
                hint="The player who turned their last card first. Their score doubles if it is above zero and another player has as little or less."
                name="ender"
                choices={playing.map((one) => ({
                    value: one,
                    label: nameOf(one),
                    hint: `cards add up to ${spokenOf(heldBy(one))}`,
                    checked: chosen === one,
                    disabled: busy,
                    onChange: () => {
                        choose(one);
                    },
                }))}
            />
            {chosen === null ? (
                <p className="dk-field-hint" id="ender-hint">
                    Choose who ended the round to save it.
                </p>
            ) : (
                <p id="ender-outcome">{outcomeOf(chosen)}</p>
            )}
            {out.length === 0 ? null : (
                <OutRow
                    out={out.map((one) => ({ player: one, name: nameOf(one) }))}
                    noWin={actionsOf.noWin}
                    floor={false}
                    off={busy}
                    onBack={(one) => void actionsOf.back('', one)}
                />
            )}
            {last === undefined ? null : (
                <p className="dk-actions">
                    <Button
                        text
                        off={busy}
                        onClick={() => {
                            const step: SavedStep = { part: 'entry', player: last };
                            void actionsOf.goTo(step);
                        }}
                    >
                        Change {nameOf(last)}&apos;s cards
                    </Button>
                </p>
            )}
            <RoundDock
                play={play}
                game={game}
                summary={summary}
                index={draft.index}
                changing={changing}
                off={busy}
                moving={actionsOf.moving}
                refused={chosen === null}
                why="ender-hint"
                described={chosen === null ? undefined : 'ender-outcome'}
                label={nextLabel(following, names, draft.index, changing)}
                onNext={() => {
                    if (chosen !== null) void actionsOf.next(chosen, skyjoRefusalWords);
                }}
                onCancel={() => void actionsOf.cancel()}
            />
        </div>
    );
};
