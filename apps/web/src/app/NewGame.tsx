import { type Game, GAMES, type OptionValue } from '@gametabletally/scoring';
import {
    Button,
    ChoiceField,
    SelectField,
    useBusy,
    useFocusAfterDraw,
    useStatus,
} from '@jasonsdevspace/design-kit/react';
import {
    type ComponentProps,
    useCallback,
    useEffect,
    useLayoutEffect,
    useRef,
    useState,
} from 'react';

import { navigate, usePlace, useRunning } from '../navigation.js';
import { NOT_SAVED, NOT_STARTED, openPlay } from '../play/play.js';
import { hrefOf } from '../routes.js';
import type { SavedPlayer } from '../store/format.js';
import { openStore, refusalOf, type Store, withStore } from '../store/store.js';
import { playersOf } from '../website/games.js';
import { fetchGameAhead } from './entries.js';
import { Failure } from './failure.js';
import { Dock, useToast } from './frame-places.js';
import { Icon } from './icon.js';
import { type Offered, offeredOf } from './offered.js';
import { named, namedFirst, optionsOf, pickOption, shownOf } from './options.js';
import { AddByName, usePlayersRead } from './player-parts.js';
import { cleanName, moveSeat, playerNamed, seatsProblem } from './seats.js';

/**
 * The new game screen: the game, the players and their seats, the game's rule options, and the
 * button that starts it. The game comes picked from the start screen's link, as `?game=`. The saved
 * players are read from the phone once the screen is running, and a name typed here is saved as a
 * player at once, so it is offered from then on. The seats are a list with a button to move each
 * one up and one to move it down, which a keyboard and a thumb both reach, and a screen reader is
 * told each seat's new place. The options are saved with the game and fixed once it starts.
 */

/** A seat's three actions, each with its icon and the words a screen reader says for it. */
const ACTIONS = {
    up: { icon: <path d="M12 19V5M6 11l6-6 6 6" />, words: (name: string) => `Move ${name} up` },
    down: {
        icon: <path d="M12 5v14M6 13l6 6 6-6" />,
        words: (name: string) => `Move ${name} down`,
    },
    remove: { icon: <path d="M6 6l12 12M18 6 6 18" />, words: (name: string) => `Remove ${name}` },
} as const;

type Action = keyof typeof ACTIONS;

/** What gets focus once the seats are drawn again, since the control pressed may be gone. */
type Focus =
    { readonly seat: string; readonly action: Action } | { readonly saved: string } | 'name';

/** The control a focus names, found by the data attributes the seats and saved players carry. */
const selectorOf = (wanted: Focus): string | null => {
    if (wanted === 'name') return null;
    if ('seat' in wanted)
        return `[data-seat="${CSS.escape(wanted.seat)}"][data-action="${wanted.action}"]`;
    return `[data-saved="${CSS.escape(wanted.saved)}"]`;
};

/** One seat: the player's name and place, and the buttons that move it and remove it. */
const SeatRow = ({
    id,
    name,
    at,
    last,
    onMove,
    onRemove,
}: {
    readonly id: string;
    readonly name: string;
    readonly at: number;
    readonly last: boolean;
    readonly onMove: (id: string, action: 'up' | 'down') => void;
    readonly onRemove: (id: string) => void;
}) => {
    const button = (action: Action, off: boolean, onClick: () => void) => (
        <Button data-seat={id} data-action={action} off={off} icon onClick={onClick}>
            <Icon>{ACTIONS[action].icon}</Icon>
            <span className="dk-visually-hidden">{ACTIONS[action].words(name)}</span>
        </Button>
    );
    return (
        <li>
            <div className="dk-row">
                <span className="dk-row-text">
                    <span className="dk-row-title">{name}</span>
                    <span className="dk-visually-hidden">,</span>{' '}
                    <span className="dk-row-detail dk-figures">Seat {at + 1}</span>
                </span>
                <span className="dk-row-actions">
                    {button('up', at === 0, () => {
                        onMove(id, 'up');
                    })}
                    {button('down', last, () => {
                        onMove(id, 'down');
                    })}
                    {button('remove', false, () => {
                        onRemove(id);
                    })}
                </span>
            </div>
        </li>
    );
};

/** Values picked for a game's options, by their ids. */
type Picked = Readonly<Record<string, OptionValue>>;

/**
 * The game's rule options, each in the kit's field for its kind: a select for a number and a
 * checkbox for a switch, with the package's name and description, the published rule chosen.
 */
const RuleFields = ({
    game,
    picked,
    onPick,
}: {
    readonly game: Game;
    readonly picked: Picked;
    readonly onPick: (id: string, value: OptionValue) => void;
}) => (
    <section className="dk-stack dk-stack-heading" aria-labelledby="rules">
        <h2 id="rules">Rules</h2>
        {shownOf(game).map((option) =>
            option.kind === 'number' ? (
                <SelectField
                    key={option.id}
                    label={option.name}
                    hint={option.description}
                    value={String(picked[option.id] ?? option.default)}
                    onChange={(event) => {
                        onPick(option.id, Number(event.currentTarget.value));
                    }}
                >
                    {option.values.map((value) => (
                        <option key={value} value={value}>
                            {value === option.default
                                ? `${String(value)}, the published rule`
                                : value}
                        </option>
                    ))}
                </SelectField>
            ) : (
                <ChoiceField
                    key={option.id}
                    label={option.name}
                    hint={option.description}
                    name={option.id}
                    type="checkbox"
                    choices={[
                        {
                            value: 'on',
                            label: option.name,
                            checked: (picked[option.id] ?? option.default) === true,
                            onChange: (event) => {
                                onPick(option.id, event.currentTarget.checked);
                            },
                        },
                    ]}
                />
            )
        )}
    </section>
);

/** Saved players, each a button that seats them. */
const Saved = ({
    label,
    players,
    onSeat,
}: {
    readonly label: string;
    readonly players: readonly SavedPlayer[];
    readonly onSeat: (player: SavedPlayer, among: readonly SavedPlayer[]) => void;
}) =>
    players.length === 0 ? null : (
        <div className="dk-actions" role="group" aria-label={label}>
            {players.map((player) => (
                <Button
                    key={player.id}
                    data-saved={player.id}
                    onClick={() => {
                        onSeat(player, players);
                    }}
                >
                    <span className="dk-button-label">
                        <span className="dk-visually-hidden">Add</span> {player.name}
                    </span>
                </Button>
            ))}
        </div>
    );

/** The words of the button that opens the players put apart from the ones of late, and their group. */
const EVERYONE_ELSE = 'Everyone else, A to Z';

/**
 * The players put apart from the ones of late, behind a button whose words stay the same, since a
 * screen reader hears whether it is open from the button itself.
 */
const Others = ({ players, onSeat }: Omit<ComponentProps<typeof Saved>, 'label'>) => {
    const [open, setOpen] = useState(false);
    if (players.length === 0) return null;
    return (
        <>
            <div className="dk-actions">
                <Button
                    aria-expanded={open}
                    onClick={() => {
                        setOpen(!open);
                    }}
                >
                    {EVERYONE_ELSE}
                    {/* So the button reads as one that opens, and not as one more player. */}
                    <Icon>
                        <path d={open ? 'm6 15 6-6 6 6' : 'm6 9 6 6 6-6'} />
                    </Icon>
                </Button>
            </div>
            {open ? <Saved label={EVERYONE_ELSE} players={players} onSeat={onSeat} /> : null}
        </>
    );
};

export interface NewGameProps {
    /** Opens the phone's database, which a test opens in memory. */
    readonly open?: () => Promise<Store>;
    /** Makes the id of a new player or a new game. */
    readonly newId?: () => string;
    readonly now?: () => Date;
    /** Asks the browser to keep what is saved, once the game has started, as the model does unless given. */
    readonly askToKeep?: (() => Promise<unknown>) | undefined;
    /** Moves to the started game, in the new game screen's place, so Back does not start it again. */
    readonly go?: (href: string) => void;
}

const today = () => new Date();
const randomId = () => crypto.randomUUID();
const goInPlace = (href: string) => {
    navigate(href, { replace: true });
};

/**
 * The saved players in the order they are offered. The games only order them, so a games read that
 * fails never keeps a player from being added.
 */
const savedPlayers = (open: () => Promise<Store>) =>
    withStore(open, async (store) => {
        const games = store.games().catch(() => []);
        return offeredOf(await store.players(), await games);
    });

/** No players, the same each time, so the seats' effects do not run again for nothing. */
const NONE: Offered = { players: [], rest: new Set() };

/**
 * Which seat deals first, in Wizard, the one game the app names a dealer in. It takes the dealer
 * from the seats and never asks, so a table has to know before it adds its players.
 */
const FirstDealer = ({ game }: { readonly game: Game | undefined }) =>
    game?.id === 'wizard' ? (
        <p className="dk-note">
            In Wizard, put the first dealer in seat 1, then go around to the left.
        </p>
    ) : null;

/**
 * The saved players, read as every screen that names players reads them, whether they have been,
 * and why they could not be, if so, with Try again reading them afresh.
 */
const usePlayers = (open: () => Promise<Store>) => {
    const { read, setRead, unread, tryAgain } = usePlayersRead(
        open,
        'Your saved players could not be opened in this browser.',
        savedPlayers
    );
    const setPlayers = useCallback(
        (change: (before: readonly SavedPlayer[]) => readonly SavedPlayer[]) => {
            setRead((now) => (now === null ? now : { ...now, players: change(now.players) }));
        },
        [setRead]
    );
    return { ...(read ?? NONE), setPlayers, loaded: read !== null, unread, tryAgain };
};

export const NewGame = ({
    open = openStore,
    newId = randomId,
    now = today,
    askToKeep,
    go = goInPlace,
}: NewGameProps) => {
    const { search } = usePlace();
    const running = useRunning();
    const { players, rest, setPlayers, loaded, unread, tryAgain } = usePlayers(open);
    // The game the visitor chose here, which stands over the one the start screen's link picked.
    const [chosen, setChosen] = useState<string | null>(null);
    const [seats, setSeats] = useState<readonly string[]>([]);
    // The options picked for each game, kept while another game is looked at.
    const [picked, setPicked] = useState<Readonly<Record<string, Picked>>>({});
    const say = useStatus();
    const show = useToast();
    const [refused, setRefused] = useState('');
    // Counts the presses of Start refused for a name not added, so each draws its alert afresh and
    // the same words are read again.
    const [stopped, setStopped] = useState(0);
    const [busy, setBusy] = useState(false);
    const startButton = useBusy<HTMLButtonElement>();
    const focusAfterDraw = useFocusAfterDraw();
    const screen = useRef<HTMLDivElement>(null);
    const nameField = useRef<HTMLInputElement>(null);
    // The seats and players as last drawn, for a name whose save is answered after they change.
    const latest = useRef({ seats, players });

    useLayoutEffect(() => {
        latest.current = { seats, players };
    }, [seats, players]);

    // After a press redraws the seats or the saved players, focus goes to the control the press
    // chose, which may be the one pressed or its neighbor, or to the name field when none is left.
    const focusOn = (wanted: Focus) => {
        const selector = selectorOf(wanted);
        focusAfterDraw(
            () => (selector ? (screen.current?.querySelector(selector) ?? null) : null),
            { fallbacks: [() => nameField.current] }
        );
    };

    // The link's game is read only once the screen is running, so the prerendered page, which
    // has no query, and the browser's first draw are the same.
    const asked = running ? new URLSearchParams(search).get('game') : null;
    const game = GAMES.find(({ id }) => id === (chosen ?? asked));
    // What the game moves between once started is fetched as it is picked.
    const gameId = game?.id;
    useEffect(() => {
        if (gameId !== undefined) fetchGameAhead(gameId);
    }, [gameId]);
    const why = seatsProblem(game, seats.length);
    const byId = new Map(players.map((player) => [player.id, player]));
    const nameOf = (id: string) => byId.get(id)?.name ?? '';
    const offered = players.filter(({ id, removed }) => !removed && !seats.includes(id));
    const ofLate = offered.filter(({ id }) => !rest.has(id));
    const others = offered
        .filter(({ id }) => rest.has(id))
        .sort((first, second) => first.name.localeCompare(second.name));

    /** Seats a player after the ones seated, `taken` of them, which a late answer passes. */
    const seat = (player: SavedPlayer, taken = seats.length) => {
        setSeats((before) => [...before, player.id]);
        say(`${player.name} takes seat ${taken + 1}.`);
    };

    const move = (id: string, action: 'up' | 'down') => {
        const moved = moveSeat(seats, id, action === 'up' ? -1 : 1);
        if (moved === seats) return;
        // Focus stays on the button pressed, unless the move took the seat to the end that turns it
        // off, when it goes to the seat's other move, which the kit's focus would not pass over.
        const at = moved.indexOf(id);
        const ended = action === 'down' ? at === moved.length - 1 : at === 0;
        focusOn({ seat: id, action: ended ? (action === 'down' ? 'up' : 'down') : action });
        setSeats(moved);
        say(`${nameOf(id)} moves to seat ${moved.indexOf(id) + 1}.`);
    };

    const remove = (id: string) => {
        const at = seats.indexOf(id);
        const left = seats.filter((other) => other !== id);
        const next = left[at] ?? left[at - 1];
        focusOn(next === undefined ? 'name' : { seat: next, action: 'remove' });
        setSeats(left);
        // The frame's toast says it and offers Undo, so a double tap that removes two seats can be
        // put right, and Undo puts the player back in the seat they left.
        const name = nameOf(id);
        show(`${name} is off the seats.`, {
            label: 'Undo',
            onAction: () => {
                const now = latest.current.seats;
                if (now.includes(id)) return;
                const back = Math.min(at, now.length);
                setSeats([...now.slice(0, back), id, ...now.slice(back)]);
                say(`${name} takes seat ${String(back + 1)} again.`);
            },
        });
    };

    /** Seats a player pressed, and moves focus on within the group they were pressed in. */
    const seatSaved = (player: SavedPlayer, among: readonly SavedPlayer[]) => {
        const at = among.indexOf(player);
        const next = among[at + 1] ?? among[at - 1];
        focusOn(next === undefined ? 'name' : { saved: next.id });
        seat(player);
    };

    const addByName = async (typed: string): Promise<string | null> => {
        // A name is matched against the saved players, so none is added before they are read.
        if (!loaded) return unread || 'Your saved players are still being read. Try again.';
        if (typed === '') return "Enter the player's name.";
        const known = playerNamed(players, typed);
        if (known && seats.includes(known.id)) return `${known.name} has a seat already.`;
        // A removed player is brought back by their name, so their games and this one are one
        // player's.
        const player: SavedPlayer = known
            ? { ...known, removed: false }
            : { id: newId(), name: typed, added: now().toISOString(), removed: false };
        try {
            if (!known || known.removed) await withStore(open, (store) => store.savePlayer(player));
        } catch (error) {
            return refusalOf(error) ?? 'The player could not be saved. Try again.';
        }
        // The seats may have changed while the player was saved.
        const seatedNow = latest.current.seats;
        if (seatedNow.includes(player.id)) return `${player.name} has a seat already.`;
        // Someone new goes first, and a name already saved keeps its place, for a seat taken back.
        setPlayers((before) =>
            before.some(({ id }) => id === player.id)
                ? before.map((one) => (one.id === player.id ? player : one))
                : [player, ...before]
        );
        seat(player, seatedNow.length);
        setRefused('');
        return null;
    };

    const start = async () => {
        if (!game || why !== null) return;
        // A name typed and not added would be left out of a game whose seats are fixed once it
        // starts.
        const typed = cleanName(nameField.current?.value ?? '');
        if (typed !== '') {
            setRefused(`${typed} is still in the name field. Press Add or clear it first.`);
            setStopped((count) => count + 1);
            return;
        }
        setBusy(true);
        setRefused('');
        const id = newId();
        try {
            const error = await withStore(open, async (store) => {
                const play = openPlay(store, () => now().toISOString(), askToKeep);
                await play.start({
                    id,
                    game: game.id,
                    rules: game.rules,
                    options: optionsOf(game, picked[game.id] ?? {}),
                    players: seats,
                });
                return play.snapshot().games.find(({ saved }) => saved.id === id)?.error ?? null;
            });
            if (error === null) {
                go(hrefOf('game', id));
                return;
            }
            setRefused(error === NOT_SAVED ? NOT_STARTED : error);
        } catch (error) {
            setRefused(refusalOf(error) ?? NOT_STARTED);
        }
        setBusy(false);
    };

    return (
        <div className="dk-stack" ref={screen}>
            <Failure words={unread} onTryAgain={tryAgain} />
            <ChoiceField
                label="Game"
                name="game"
                choices={GAMES.map((each) => ({
                    value: each.id,
                    label: each.name,
                    hint: `for ${playersOf(each)}`,
                    checked: game?.id === each.id,
                    onChange: () => {
                        setChosen(each.id);
                    },
                }))}
            />
            <section className="dk-stack dk-stack-heading" aria-labelledby="seats">
                <h2 id="seats">Players, in seat order</h2>
                <FirstDealer game={game} />
                {seats.length === 0 ? (
                    <div className="dk-empty">
                        <p>No one is seated yet. Add the players in the order they sit.</p>
                    </div>
                ) : (
                    <ol className="dk-rows" role="list" aria-labelledby="seats">
                        {seats.map((id, at) => (
                            <SeatRow
                                key={id}
                                id={id}
                                name={nameOf(id)}
                                at={at}
                                last={at === seats.length - 1}
                                onMove={move}
                                onRemove={remove}
                            />
                        ))}
                    </ol>
                )}
            </section>
            <section className="dk-stack dk-stack-heading" aria-labelledby="add">
                <h2 id="add">Add a player</h2>
                <Saved label="Saved players" players={ofLate} onSeat={seatSaved} />
                <AddByName
                    field={nameField}
                    onAdd={addByName}
                    onType={() => {
                        setRefused('');
                    }}
                />
                <Others players={others} onSeat={seatSaved} />
            </section>
            {game && shownOf(game).length > 0 ? (
                <RuleFields
                    game={game}
                    picked={picked[game.id] ?? {}}
                    onPick={(id, value) => {
                        // The switches turned off are read from this render's picks, for the announcement,
                        // and the picks are updated from the latest state, so two picks before a render both stick.
                        const { off } = pickOption(game, picked[game.id] ?? {}, id, value);
                        setPicked((now) => ({
                            ...now,
                            [game.id]: pickOption(game, now[game.id] ?? {}, id, value).picked,
                        }));
                        // A switch turned off by another is announced, since its box changed without being touched.
                        const turnedOn = game.options.find((one) => one.id === id);
                        for (const one of off)
                            say(
                                `${namedFirst(one)} is off, since it cannot be played with ${turnedOn ? named(turnedOn) : 'that rule'}.`
                            );
                    }}
                />
            ) : null}
            <Dock>
                {/* Beside the button that was pressed, which may be far below the body's top. */}
                <Failure key={stopped} words={refused} />
                {why === null ? null : (
                    <p className="dk-field-hint" id="start-why">
                        {why}
                    </p>
                )}
                <Button
                    ref={startButton}
                    accent
                    tall
                    off={why !== null}
                    busy={busy ? 'Starting the game.' : false}
                    aria-describedby={why === null ? undefined : 'start-why'}
                    onClick={() => void start()}
                >
                    Start the game
                </Button>
            </Dock>
        </div>
    );
};
