import { dealerOf as dealerIn, type Problem, score, wizardRounds } from '@gametabletally/scoring';
import { attachStepper } from '@jasonsdevspace/design-kit/controls';
import {
    Button,
    StepperField,
    useFocusAfterDraw,
    useStatus,
} from '@jasonsdevspace/design-kit/react';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';

import { listOf } from '../joined-names.js';
import type { Play, StepValue } from '../play/play.js';
import { type DraftRound, playingIn } from '../play/steps.js';
import { isRecord, type SavedGame, toScoreInput } from '../store/format.js';
import { nameIn } from './player-names.js';
import {
    canSkip,
    costsTheWin,
    type GameWithDraft,
    keptOf,
    OutRow,
    RoundDock,
    skipWords,
    totalBefore,
    useRound,
} from './round.js';
import type { RoundLine } from './round-summary.js';
import type { Summary } from './summary.js';

/*
 * A round of Wizard, entered in the two moments it is played in. Before the hand, every player's
 * bid on one screen, each with a stepper from nothing to the cards dealt. While the hand is played
 * the phone sits on the table showing the bids, large enough to read from across it, and who deals.
 * After the hand, every player's tricks on the same screen, each starting at their bid, so a bid
 * made costs no taps, with the tricks still to give counted against the cards dealt, and the round
 * saved once they add up. A player skipped for the round has no bid and no tricks.
 */

/**
 * Who deals a round, from the scoring package's `dealerOf`, so the screen shows the dealer the
 * Canadian rule reads: the first seat in the first round and one seat on in each round after,
 * passing over a player out of it, or null where no one is in it.
 */
export const dealerOf = (
    players: readonly string[],
    round: DraftRound,
    index: number
): string | null => dealerIn(players, round.out, index);

/** A player's bid and tricks as the round holds them, each a number or nothing yet. */
export const countsOf = (
    entry: unknown
): { readonly bid: number | undefined; readonly tricks: number | undefined } => {
    const record = isRecord(entry) ? entry : {};
    const { bid, tricks } = record;
    return {
        bid: typeof bid === 'number' ? bid : undefined,
        tricks: typeof tricks === 'number' ? tricks : undefined,
    };
};

/** What a player's bid came to, in words: made, or missed and by how many. */
export const bidNote = (bid: number, tricks: number): string =>
    bid === tricks
        ? `made a bid of ${String(bid)}`
        : `missed a bid of ${String(bid)} by ${String(Math.abs(bid - tricks))}`;

/** Each player's line of a round of Wizard for the toast, with their bid made or missed. */
const wizardLines =
    (names: ReadonlyMap<string, string>) =>
    (player: string, round: DraftRound, score: number | undefined, out: boolean): RoundLine => {
        const name = nameIn(names, player);
        if (out) return { name, out };
        const { bid, tricks } = countsOf(round.entries[player]);
        return {
            name,
            ...(score === undefined ? {} : { score }),
            ...(bid === undefined || tricks === undefined ? {} : { note: bidNote(bid, tricks) }),
        };
    };

/** The tricks still to enter against the tricks in the hand, in a sentence. */
export const tricksLeftWords = (given: number, dealt: number): string => {
    if (given === dealt) return `Every trick is in, ${String(dealt)} of ${String(dealt)}.`;
    const left = dealt - given;
    if (left > 0)
        return `${String(left)} ${left === 1 ? 'trick' : 'tricks'} still to enter, of ${String(dealt)} in the hand.`;
    return `The tricks come to ${String(given)}, ${String(-left)} more than the ${String(dealt)} in the hand. Take ${String(-left)} off.`;
};

/**
 * What the rules refuse in a round of Wizard, in the screen's own words, from the problem's code
 * and data. A code the screen cannot meet is worded by the package's own sentence.
 */
export const wizardRefusalWords = (problem: Problem): string =>
    problem.code === 'trick-total'
        ? tricksLeftWords(Number(problem.data.given), Number(problem.data.dealt))
        : problem.message;

/** The bids tried for each saved game, by the round and who bids last, so none is tried twice. */
const tried = new WeakMap<SavedGame, Map<string, number | null>>();

/**
 * The bid the player who bids last cannot make, since the rules would refuse the bids it completes,
 * or null where they would refuse none. Each bid they could make is tried in the round, beside the
 * others' and any bid of a player marked out, so the rules' own refusal decides, under whatever
 * options the game was started with. The answer is kept for the game as saved and the bids given,
 * so a screen drawn again with the same bids scores nothing.
 */
export const barredBid = (
    game: SavedGame,
    index: number,
    round: DraftRound,
    last: string
): number | null => {
    const known = tried.get(game) ?? new Map<string, number | null>();
    tried.set(game, known);
    const key = JSON.stringify([index, round, last]);
    const kept = known.get(key);
    if (kept !== undefined) return kept;
    let barred: number | null = null;
    for (let bid = 0; bid <= index + 1 && barred === null; bid += 1) {
        const withBid = { ...round, entries: { ...round.entries, [last]: { bid } } };
        const rounds = [...game.rounds.slice(0, index), withBid];
        const { problems } = score({ ...toScoreInput(game), rounds });
        if (problems.some(({ code, round: at }) => code === 'bid-total' && at === index))
            barred = bid;
    }
    known.set(key, barred);
    return barred;
};

/** The bids kept in a round for players marked out of it after they bid, which the rules count. */
const keptBids = (round: DraftRound): { readonly player: string; readonly bid: number }[] =>
    round.out.flatMap((player) => {
        const { bid } = countsOf(round.entries[player]);
        return bid === undefined ? [] : [{ player, bid }];
    });

/**
 * What the bids come to against the cards dealt, naming any bid kept from a player skipped after
 * they bid, which the total counts.
 */
export const bidsLineWords = (
    total: number,
    dealt: number,
    kept: readonly { readonly name: string; readonly bid: number }[]
): string => {
    const each = `${String(dealt)} ${dealt === 1 ? 'card' : 'cards'} each`;
    if (kept.length === 0) return `The bids come to ${String(total)} for ${each}.`;
    const bids = listOf(
        kept.map(({ name, bid }) => `${name}'s bid of ${String(bid)}`),
        'and'
    );
    const who = listOf(
        kept.map(({ name }) => name),
        'and'
    );
    return `The bids come to ${String(total)} for ${each}, counting ${bids} from before ${who} ${kept.length === 1 ? 'was' : 'were'} skipped.`;
};

/** No bid barred, while a bid of the others is not one or every bid can be made. */
const NONE_BARRED = { words: '', blocked: false } as const;

/**
 * The bid the dealer, who bids last, cannot make against the others' counts as they stand, in
 * words, and whether the dealer's count is it, which holds the bids. It is worked out whatever the
 * others have entered, and the screen chooses when to show it.
 */
const barredNow = ({
    game,
    playing,
    dealer,
    countOf,
    nameOf,
}: {
    readonly game: GameWithDraft;
    readonly playing: readonly string[];
    readonly dealer: string | null;
    readonly countOf: (player: string) => number | null;
    readonly nameOf: (player: string) => string;
}): { readonly words: string; readonly blocked: boolean } => {
    const others = playing.filter((one) => one !== dealer);
    const bids = others.map((one) => [one, { bid: countOf(one) }] as const);
    if (dealer === null || bids.some(([, { bid }]) => bid === null)) return NONE_BARRED;
    const { index, round } = game.draft;
    const entries = { ...round.entries, ...Object.fromEntries(bids) };
    const bid = barredBid(game.saved, index, { ...round, entries }, dealer);
    if (bid === null) return NONE_BARRED;
    // The Canadian rule bars a bid only while the dealer has the highest score alone, so its
    // sentence gives that reason.
    const why =
        game.saved.options['canadian'] === true
            ? `${nameOf(dealer)} deals and has the highest score alone, so under the Canadian rule the bids must not add up to ${String(index + 1)}, the number of tricks, and ${nameOf(dealer)} cannot bid ${String(bid)}.`
            : `The bids must not add up to ${String(index + 1)}, the number of tricks, so ${nameOf(dealer)}, bidding last, cannot bid ${String(bid)}.`;
    return { words: why, blocked: countOf(dealer) === bid };
};

/**
 * Which line says why the round cannot move on: a count out of its limits, a barred bid, or the
 * tricks still to enter.
 */
const whyOf = (wrong: string, blocked: boolean): string => {
    if (wrong !== '') return 'counts-why';
    return blocked ? 'bids-barred' : 'tricks-left';
};

/** A round's heading: which round of how many, the cards each player holds, and who deals. */
const RoundTitle = ({
    index,
    rounds,
    dealer,
}: {
    readonly index: number;
    readonly rounds: number;
    readonly dealer: string | null;
}) => (
    <div className="dk-stack dk-stack-pair gtt-wizard-title">
        <p className="dk-eyebrow">
            {index + 1} {index === 0 ? 'card' : 'cards'} each
            {dealer === null ? null : `, ${dealer} deals`}
        </p>
        <h2 className="gtt-wizard-round">
            Round {index + 1} of {rounds}
        </h2>
    </div>
);

/**
 * One player's count, a bid or tricks, on the kit's stepper, its label to the left with the player's
 * name first, its buttons named for the player and what is counted, and stopping at nothing and at
 * the cards dealt. What is typed in its field is kept as it is typed, so a count can be typed over
 * and the kit can say a count outside its limits is refused. Every count is required, so a blank
 * one shows its error too. The kit says the field's name before the error, so the error's own words
 * name neither the player nor what is counted.
 */
const Count = ({
    id,
    name,
    what,
    detail,
    text,
    max,
    off,
    onText,
    describedBy,
    onFocusIn,
}: {
    readonly id: string;
    readonly name: string;
    readonly what: 'bid' | 'tricks';
    /** What sits after the name in the label, such as the player's bid beside their tricks. */
    readonly detail: string;
    readonly text: string;
    readonly max: number;
    readonly off: boolean;
    readonly onText: (text: string) => void;
    /** The id of the page's own words that describe the count too, such as a bid it cannot be. */
    readonly describedBy?: string | undefined;
    /** Called as focus moves into the stepper, its buttons or its value. */
    readonly onFocusIn?: (() => void) | undefined;
}) => {
    const field = useRef<HTMLInputElement>(null);
    const focusIn = useRef(onFocusIn);
    useEffect(() => {
        focusIn.current = onFocusIn;
    });
    useEffect(() => {
        const stepper = field.current?.closest('.dk-field') ?? field.current;
        if (!stepper) return undefined;
        const listen = () => focusIn.current?.();
        stepper.addEventListener('focusin', listen);
        return () => {
            stepper.removeEventListener('focusin', listen);
        };
    }, []);
    // The label read is the label shown with what is counted after it, in one piece out of sight,
    // since a browser puts a space before a piece out of sight that follows the words shown.
    const seen = detail === '' ? name : `${name} ${detail}`;
    // The stepper says the value of each press on the screen's status line, and describes its own
    // range. What the value means for the round is said by the round once the presses rest.
    const say = useStatus();
    useEffect(
        () => (field.current === null ? undefined : attachStepper(field.current, { say })),
        [say]
    );
    return (
        <StepperField
            ref={field}
            id={id}
            inline
            tall
            label={
                <>
                    <span aria-hidden="true">
                        {name}
                        {detail === '' ? null : (
                            <>
                                {' '}
                                <span className="dk-note">{detail}</span>
                            </>
                        )}
                    </span>
                    <span className="dk-visually-hidden">{`${seen}, ${what === 'bid' ? 'bid' : 'tricks taken'}`}</span>
                </>
            }
            subject={`${name}'s ${what}`}
            aria-describedby={describedBy}
            required
            min={0}
            max={max}
            value={text}
            rangeError={`Enter a number from 0 to ${String(max)}.`}
            onChange={(event) => {
                // A press while the round is saving is let go, as every key's is.
                if (!off) onText(event.currentTarget.value);
            }}
        />
    );
};

/**
 * Who is out of the round, with a way to put each back, and a way to skip each player still in it,
 * while the round keeps two. The list of players to skip closes once a skip is kept, and otherwise
 * gives focus back to the button that opened it.
 */
const SkipList = ({
    playing,
    out,
    noWin,
    names,
    skippable,
    off,
    onSkip,
    onBack,
    extra,
}: {
    readonly playing: readonly string[];
    readonly out: readonly string[];
    /** Whether being out keeps a player from the win, as `costsTheWin` says. */
    readonly noWin: boolean;
    readonly names: ReadonlyMap<string, string>;
    readonly skippable: boolean;
    readonly off: boolean;
    /** Resolves to whether the skip was kept, or null where it was let go and focus stays. */
    readonly onSkip: (player: string) => Promise<boolean | null>;
    readonly onBack: (player: string) => void;
    /** What shares the first row, such as the way back to the bids. */
    readonly extra?: ReactNode;
}) => {
    // The way to skip each player opens from one button, so the keys keep their place on a phone.
    const [open, setOpen] = useState(false);
    const focusAfterDraw = useFocusAfterDraw();
    const skip = async (one: string) => {
        const kept = await onSkip(one);
        if (kept) setOpen(false);
        else if (kept === false) focusAfterDraw('skip-player');
    };
    return (
        <>
            {skippable || extra !== undefined ? (
                <p className="dk-actions dk-note">
                    {extra}
                    {skippable ? (
                        <>
                            <Button
                                text
                                id="skip-player"
                                aria-expanded={open}
                                aria-controls="skip-players"
                                onClick={() => {
                                    setOpen((now) => !now);
                                }}
                            >
                                Skip a player this round
                            </Button>
                            <span id="skip-players" className="dk-actions" hidden={!open}>
                                {playing.map((one) => (
                                    <Button
                                        key={one}
                                        text
                                        id={`skip-${one}`}
                                        off={off}
                                        onClick={() => void skip(one)}
                                    >
                                        Skip {nameIn(names, one)}
                                    </Button>
                                ))}
                            </span>
                        </>
                    ) : null}
                </p>
            ) : null}
            {out.length === 0 ? null : (
                <OutRow
                    out={out.map((one) => ({ player: one, name: nameIn(names, one) }))}
                    noWin={noWin}
                    floor={!skippable}
                    off={off}
                    onBack={onBack}
                />
            )}
        </>
    );
};

/** Which screen a round of Wizard is at. */
type Phase = 'bids' | 'hand' | 'tricks';

/**
 * Which screen a round is at: the bids while any is still to enter, then the hand, until the
 * table says it is over or a trick is in, then the tricks. A saved round opened again has its
 * tricks, so it goes from its bids straight to them.
 */
const phaseOf = (game: GameWithDraft, playing: readonly string[], over: boolean): Phase => {
    const { draft } = game;
    if (draft.step?.part === 'bid') return 'bids';
    const anyTricks = playing.some(
        (one) => countsOf(draft.round.entries[one]).tricks !== undefined
    );
    return over || anyTricks ? 'tricks' : 'hand';
};

/** A count as typed, read as a whole number from nothing to the most, or null where it is not one. */
export const countIn = (text: string, most: number): number | null => {
    if (!/^\d+$/.test(text)) return null;
    const count = Number(text);
    return count <= most ? count : null;
};

/**
 * What each player bid or took, as typed or set on the steppers, started again from what is kept
 * as the round reaches each moment: a bid, or nothing, and tricks, or the bid, so a made bid costs
 * no taps. They start again too as another tab's copy lands. A player skipped or put back leaves
 * every other player's count as it was set.
 */
const useCounts = (game: GameWithDraft, playing: readonly string[], phase: Phase) => {
    const { draft } = game;
    const dealt = draft.index + 1;
    const keptOfPlayer = (one: string): string => {
        const { bid, tricks } = countsOf(draft.round.entries[one]);
        return String(phase === 'bids' ? (bid ?? 0) : (tricks ?? bid ?? 0));
    };
    const moment = `${String(draft.index)}|${phase}|${String(game.taken)}`;
    const [counts, setCounts] = useState<{
        readonly moment: string;
        readonly texts: Readonly<Record<string, string>>;
    }>(() => ({ moment, texts: {} }));
    const shown = counts.moment === moment ? counts : { moment, texts: {} };
    if (shown !== counts) setCounts(shown);
    const textOf = (one: string) => shown.texts[one] ?? keptOfPlayer(one);
    const countOf = (one: string) => countIn(textOf(one), dealt);
    /** The texts with one player's changed, for every player in the round. */
    const withText = (one: string, text: string) =>
        Object.fromEntries(playing.map((each) => [each, each === one ? text : textOf(each)]));
    /** The texts set at this moment, with one player's changed, and no other's. */
    const setWith = (one: string, text: string) => ({ ...shown.texts, [one]: text });
    /**
     * Whether a player's count was entered rather than shown at its start: set at this moment, or,
     * for a bid, one the round already holds.
     */
    const entered = (one: string) =>
        shown.texts[one] !== undefined || countsOf(draft.round.entries[one]).bid !== undefined;
    const set = (one: string, text: string) => {
        setCounts((now) => ({ ...now, texts: { ...now.texts, [one]: text } }));
    };
    return { textOf, countOf, withText, setWith, entered, set };
};

/** The label of the button that moves a round of Wizard on, at each of its moments. */
const labelOf = (phase: Phase, changing: boolean, index: number): string => {
    if (phase === 'bids') return 'Save the bids';
    if (phase === 'hand') return 'Enter the tricks';
    return changing ? `Save round ${String(index + 1)}` : 'Save the round';
};

/** The bids shown while the hand is played, each large enough to read from across the table. */
const HandView = ({
    playing,
    names,
    dealer,
    countOf,
}: {
    readonly playing: readonly string[];
    readonly names: ReadonlyMap<string, string>;
    readonly dealer: string | null;
    readonly countOf: (player: string) => number | null;
}) => (
    <section className="dk-stack dk-stack-heading gtt-keys" aria-labelledby="hand-title">
        <h3 id="hand-title" className="dk-eyebrow">
            The bids, while the hand is played
        </h3>
        <ul className="gtt-bids" role="list">
            {playing.map((one) => (
                <li key={one}>
                    <span className="gtt-name">
                        {nameIn(names, one)}
                        {one === dealer ? (
                            <>
                                {' '}
                                <span className="dk-note">deals</span>
                            </>
                        ) : null}
                    </span>
                    <span className="dk-numeral">
                        <span className="dk-visually-hidden">, bid</span> {countOf(one) ?? 0}
                    </span>
                </li>
            ))}
        </ul>
    </section>
);

/**
 * Every player's bid, or their tricks, on a stepper each, under a line that says what they add
 * up to, and why the round cannot move on where a count typed is not one.
 */
const CountsView = ({
    game,
    playing,
    names,
    dealer,
    what,
    off,
    counts,
    left,
    wrong,
    barred,
    onText,
    onDealerFocus,
}: {
    readonly game: GameWithDraft;
    readonly playing: readonly string[];
    readonly names: ReadonlyMap<string, string>;
    readonly dealer: string | null;
    readonly what: 'bid' | 'tricks';
    readonly off: boolean;
    readonly counts: ReturnType<typeof useCounts>;
    /** The tricks still to enter, in words. */
    readonly left: string;
    /** Why a count typed is refused, in words, or an empty string. */
    readonly wrong: string;
    /** The bid the last to bid cannot make, in words, or an empty string. */
    readonly barred: string;
    readonly onText: (player: string, text: string) => void;
    /** Called as focus moves into the dealer's stepper. */
    readonly onDealerFocus: () => void;
}) => {
    const { draft } = game;
    const dealt = draft.index + 1;
    const kept = keptBids(draft.round);
    const given =
        playing.reduce((sum, one) => sum + (counts.countOf(one) ?? 0), 0) +
        kept.reduce((sum, { bid }) => sum + bid, 0);
    // The bid beside each player's tricks, and who deals beside the bids.
    const detailOf = (one: string) => {
        if (what === 'tricks') return `bid ${String(countsOf(draft.round.entries[one]).bid ?? 0)}`;
        return one === dealer ? 'deals' : '';
    };
    return (
        <section
            className="dk-stack dk-stack-heading gtt-keys"
            aria-label={what === 'bid' ? 'Bids' : 'Tricks taken'}
        >
            {what === 'tricks' ? (
                <p className="dk-field-hint" id="tricks-left" tabIndex={-1}>
                    {left}
                </p>
            ) : (
                <p className="dk-field-hint" id="counts-line" tabIndex={-1}>
                    {bidsLineWords(
                        given,
                        dealt,
                        kept.map(({ player, bid }) => ({ name: nameIn(names, player), bid }))
                    )}
                </p>
            )}
            {wrong === '' ? null : (
                <p className="dk-field-hint" id="counts-why">
                    {wrong}
                </p>
            )}
            {barred === '' ? null : (
                <p className="dk-field-hint" id="bids-barred">
                    {barred}
                </p>
            )}
            <div className="dk-stack dk-stack-pair">
                {playing.map((one) => (
                    <Count
                        key={`${what}|${one}`}
                        id={`${what}-${one}`}
                        name={nameIn(names, one)}
                        what={what}
                        detail={detailOf(one)}
                        text={counts.textOf(one)}
                        max={dealt}
                        off={off}
                        onText={(text) => {
                            onText(one, text);
                        }}
                        describedBy={one === dealer && barred !== '' ? 'bids-barred' : undefined}
                        onFocusIn={one === dealer ? onDealerFocus : undefined}
                    />
                ))}
            </div>
        </section>
    );
};

/** How long presses or typing rest before the round says what a count means, in milliseconds. */
const SETTLE = 700;

/**
 * Says words once the presses or the typing that changed them rest, as the status line lets words
 * settle, or nothing while they are null. Words not yet said by then are let go where they change
 * again, turn null or the screen goes. They are marked said only as they are put on the line, so
 * words the line dropped are said with the next change, and the same words are not said again.
 * Gives a way to mark words as said, for a caller that says them itself or wants them said again.
 */
const useSettled = (
    words: string | null,
    say: ReturnType<typeof useStatus>,
    /** The words taken as said before any are. */
    first = ''
): ((words: string) => void) => {
    const said = useRef(first);
    useEffect(() => {
        if (words === null || said.current === words) return undefined;
        let live = true;
        say(
            () => {
                if (!live || said.current === words) return null;
                said.current = words;
                return words;
            },
            { settle: SETTLE }
        );
        return () => {
            live = false;
        };
    }, [words, say]);
    return useCallback((now) => {
        said.current = now;
    }, []);
};

/**
 * The bid the dealer cannot make, shown once every other player has entered a bid this round, so
 * a 0 shown at the start is not taken for a bid, or once focus moves into the dealer's stepper,
 * and always while the dealer's bid is it, which holds the bids. A press or a count typed that
 * lands the dealer on it says the words once the presses or the typing rest, so a value only passed
 * through says nothing of it.
 */
const useBarred = ({
    game,
    playing,
    dealer,
    counts,
    nameOf,
    phase,
    say,
}: {
    readonly game: GameWithDraft;
    readonly playing: readonly string[];
    readonly dealer: string | null;
    readonly counts: ReturnType<typeof useCounts>;
    readonly nameOf: (player: string) => string;
    readonly phase: Phase;
    readonly say: ReturnType<typeof useStatus>;
}) => {
    const [focusedAt, setFocusedAt] = useState<number | null>(null);
    const { index } = game.draft;
    const now =
        phase === 'bids'
            ? barredNow({ game, playing, dealer, countOf: counts.countOf, nameOf })
            : NONE_BARRED;
    const others = playing.filter((one) => one !== dealer);
    const shown = now.blocked || focusedAt === index || others.every(counts.entered);
    const words = shown ? now.words : '';
    const { blocked } = now;
    const markSaid = useSettled(blocked ? words : null, say);
    // Forgotten once the dealer leaves the bid, so the words are said each time they land on it.
    useEffect(() => {
        if (!blocked) markSaid('');
    }, [blocked, markSaid]);
    const onDealerFocus = () => {
        setFocusedAt(index);
    };
    return { words, blocked, onDealerFocus };
};

/** Where the round is and what it waits on, for a round another tab moved on. */
const movedWords = (round: number, players: number, phase: Phase): string =>
    `Round ${String(round)} of ${String(wizardRounds(players))}. ${phase === 'bids' ? 'Set the bids.' : 'Enter the tricks.'}`;

/**
 * Says the words as another tab's copy lands with the round moved on, as the other games' header
 * says who is next.
 */
const useMovedOn = (taken: number, words: string, say: (words: string) => void) => {
    const drawn = useRef({ taken, words });
    useEffect(() => {
        const was = drawn.current;
        drawn.current = { taken, words };
        if (was.taken !== taken && was.words !== words) say(words);
    });
};

/**
 * A round of Wizard being entered, at whichever of its moments it is: the bids, the hand, or the
 * tricks. Each moment keeps the round's title, its way to skip a player, and its dock. Every count
 * is kept as it is set, so a page loaded again and an Undo of the saved round come back to them.
 */
export const WizardRound = ({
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
    const players = game.saved.players;
    const nameOf = (one: string) => nameIn(names, one);
    const playing = playingIn(players, draft.round);
    const dealt = draft.index + 1;
    const round = draft.index + 1;
    const dealer = dealerOf(players, draft.round, draft.index);
    const actionsOf = useRound({ play, game, names, summary, lineOf: wizardLines(names) });
    const { busy, changing, say, focusOn } = actionsOf;
    // The table says the hand is over by asking for the tricks, which is kept for this round only.
    const [over, setOver] = useState<number | null>(null);
    const phase = phaseOf(game, playing, changing || over === draft.index);
    const counts = useCounts(game, playing, phase);
    const what = phase === 'bids' ? 'bid' : 'tricks';
    const given = playing.reduce((sum, one) => sum + (counts.countOf(one) ?? 0), 0);
    const left = tricksLeftWords(given, dealt);
    const refusedBy = playing.find((one) => counts.countOf(one) === null);
    const wrong =
        refusedBy === undefined || phase === 'hand'
            ? ''
            : `${nameOf(refusedBy)}'s ${what === 'bid' ? 'bid' : 'tricks'} can be from 0 to ${String(dealt)}.`;
    // The dealer bids last, so the bid they cannot make is said before they make it, and the bids
    // are held while theirs is it.
    const barred = useBarred({ game, playing, dealer, counts, nameOf, phase, say });
    const { blocked } = barred;

    // The tricks still to enter, said as they change, and not as the round opens on them.
    const markSaid = useSettled(phase === 'tricks' ? left : null, say, left);
    const sayInstead = (words: string, after: string) => {
        markSaid(after);
        say(words);
    };

    useMovedOn(game.taken, movedWords(round, players.length, phase), (words) => {
        sayInstead(words, left);
    });

    const valuesOf = (
        texts: Readonly<Record<string, string>>,
        of: readonly string[] = playing
    ): StepValue[] | null => {
        const values = of.map((one) => ({
            step: { part: what, player: one } as const,
            value: countIn(texts[one] ?? '', dealt),
        }));
        return values.every(({ value }) => value !== null) ? values : null;
    };

    /**
     * Sets a player's count as typed, and keeps every count set at this moment once each is one,
     * so a count never entered is not kept as if it were.
     */
    const change = (one: string, text: string) => {
        if (actionsOf.held()) return;
        summary.clear();
        counts.set(one, text);
        const texts = counts.setWith(one, text);
        const values = valuesOf(
            texts,
            playing.filter((each) => texts[each] !== undefined)
        );
        if (values !== null) void play.holdAll(id, values);
    };

    const saveBids = async () => {
        const values = valuesOf(counts.withText('', ''));
        if (values === null || blocked) return;
        const done = await actionsOf.run(
            () => play.enterAll(id, values),
            'The bids could not be saved. Try again.',
            { moves: true }
        );
        if (!done) return;
        const bids = playing.map((one) => `${nameOf(one)} ${String(counts.countOf(one) ?? 0)}`);
        summary.offer(
            `The bids for round ${String(round)} are in: ${listOf(bids, 'and')}.`,
            `The bids for round ${String(round)} are taken back.`
        );
    };

    const saveTricks = async () => {
        const values = valuesOf(counts.withText('', ''));
        if (values === null || given !== dealt) return;
        await actionsOf.run(
            () => actionsOf.saveRound(wizardRefusalWords, undefined, { values }),
            'The round could not be saved. Try again.',
            { moves: true, says: true }
        );
    };

    const enterTricks = () => {
        if (actionsOf.held()) return;
        summary.clear();
        setOver(draft.index);
        sayInstead(`Enter the tricks for round ${String(round)}. ${left}`, left);
        focusOn('tricks-left');
    };

    const skip = async (one: string): Promise<boolean | null> => {
        if (actionsOf.held()) return null;
        const done = await actionsOf.run(
            () => play.setOut(id, [...draft.round.out, one]),
            'The player could not be skipped. Try again.'
        );
        if (actionsOf.moved()) return null;
        if (!done) {
            // A skip the store refused is kept in the round, so the button pressed is gone.
            const out = keptOf(play, id)?.draft?.round.out.includes(one) ?? false;
            if (out) focusOn(`put-back-${one}`);
            return out;
        }
        const without = [...draft.round.out, one];
        const after = dealerOf(players, { ...draft.round, out: without }, draft.index);
        const deals = after !== null && after !== dealer ? ` ${nameOf(after)} deals instead.` : '';
        const before = totalBefore(game, one, draft.index);
        const words = skipWords(nameOf(one), draft.index, before, costsTheWin(game, without));
        sayInstead(`${words}${deals}`, left);
        focusOn(`put-back-${one}`);
        return true;
    };

    // A player put back keeps any bid they made before they were skipped, so the round goes back
    // to the bids, where it can be changed, or set where they had none, and the others are kept.
    const back = async (one: string) => {
        if (actionsOf.held()) return;
        const { bid } = countsOf(draft.round.entries[one]);
        // The round's own words for a put back are left unsaid, since these say what to do with
        // the bid.
        await actionsOf.back('', one, { focus: false, quiet: true });
        // The way back to the bids is for the round they were put back in, not another tab's.
        if (actionsOf.moved()) return;
        const step = keptOf(play, id)?.draft?.step;
        if (step?.part === 'tricks') await actionsOf.goTo({ part: 'bid', player: one });
        if (actionsOf.moved()) return;
        setOver(null);
        const name = nameOf(one);
        // One the store refused is said by the screen's alert.
        if (keptOf(play, id)?.error === null)
            sayInstead(
                bid === undefined
                    ? `${name} is back in round ${String(round)}. Set ${name}'s bid.`
                    : `${name} is back in round ${String(round)} with a bid of ${String(bid)}. Change it if ${name} bids again.`,
                left
            );
        focusOn('counts-line');
    };

    const changeBids = async () => {
        const first = playing[0];
        if (first === undefined || actionsOf.held()) return;
        setOver(null);
        const done = await actionsOf.goTo({ part: 'bid', player: first });
        if (actionsOf.moved()) return;
        // A move the store refused is kept in the round, so the button pressed is gone.
        if (!done && keptOf(play, id)?.draft?.step?.part !== 'bid') return;
        if (done) sayInstead(`Change the bids for round ${String(round)}.`, left);
        focusOn('counts-line');
    };

    const below = (
        <SkipList
            playing={playing}
            out={draft.round.out}
            names={names}
            noWin={actionsOf.noWin}
            skippable={canSkip(players, draft.round)}
            off={busy}
            onSkip={skip}
            onBack={(one) => void back(one)}
            extra={
                phase === 'bids' || changing ? undefined : (
                    <Button text off={busy} onClick={() => void changeBids()}>
                        Change the bids
                    </Button>
                )
            }
        />
    );
    const parts = { playing, names, dealer };
    const refused = wrong !== '' || blocked || (phase === 'tricks' && given !== dealt);

    return (
        <div className="gtt-game gtt-wizard">
            <div className="dk-stack dk-stack-heading">
                {changing ? null : actions}
                <RoundTitle
                    index={draft.index}
                    rounds={wizardRounds(players.length)}
                    dealer={dealer === null ? null : nameOf(dealer)}
                />
                {below}
            </div>
            {phase === 'hand' ? (
                <HandView {...parts} countOf={counts.countOf} />
            ) : (
                <CountsView
                    {...parts}
                    game={game}
                    what={what}
                    off={busy}
                    counts={counts}
                    left={left}
                    wrong={wrong}
                    barred={barred.words}
                    onDealerFocus={barred.onDealerFocus}
                    onText={change}
                />
            )}
            <RoundDock
                play={play}
                game={game}
                summary={summary}
                index={draft.index}
                changing={changing}
                off={busy}
                moving={actionsOf.moving}
                refused={refused}
                why={whyOf(wrong, blocked)}
                label={labelOf(phase, changing, draft.index)}
                onNext={() => {
                    if (phase === 'bids') void saveBids();
                    else if (phase === 'hand') enterTricks();
                    else void saveTricks();
                }}
                onCancel={() => void actionsOf.cancel()}
            />
        </div>
    );
};
