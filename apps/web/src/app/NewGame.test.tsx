import { dealerOf, GAMES } from '@gametabletally/scoring';
import { afterEach, describe, expect, it } from 'vitest';

import type { SavedPlayer } from '../store/format.js';
import { BLOCKED_DATABASE, type Store } from '../store/store.js';
import { AppFrame } from './AppFrame.js';
import { NewGame } from './NewGame.js';
import { act, appLine, fireEvent, render, screen, waitFor, within } from './render.testing.js';
import { filledDatabase, player } from './saved-games.testing.js';
import { heard, refusedInPlace } from './status.testing.js';

/* The new game screen in the app's frame, over a database in memory. */

/**
 * A database in memory holding the players given, a way to open it as the screen does, and a
 * promise that settles once the screen has first read it and let it go.
 */
const database = async (players: readonly SavedPlayer[]) => {
    const filled = await filledDatabase({ players });
    const settled: { done?: () => void } = {};
    const read = new Promise<void>((resolve) => {
        settled.done = resolve;
    });
    const open = async () => {
        const opened = await filled.open();
        return {
            ...opened,
            close: () => {
                opened.close();
                settled.done?.();
            },
        };
    };
    return { open, read };
};

/** The screen at an address, its ids made in order, and where it went once a game started. */
const draw = async (
    players: readonly SavedPlayer[] = [player('ann', 'Ann'), player('ben', 'Ben')],
    address = '/new/?game=skyjo'
) => {
    window.history.replaceState(null, '', address);
    const { open, read } = await database(players);
    const went: string[] = [];
    let made = 0;
    render(
        <AppFrame screen="new" title="New game">
            <NewGame
                open={open}
                newId={() => `id-${String((made += 1))}`}
                now={() => new Date('2026-11-15T09:00:00Z')}
                askToKeep={() => Promise.resolve()}
                go={(href) => {
                    went.push(href);
                }}
            />
        </AppFrame>
    );
    await act(() => read);
    return { open, went };
};

const seated = () =>
    within(screen.getByRole('list', { name: 'Players, in seat order' }))
        .getAllByRole('listitem')
        .map((row) => row.querySelector('.dk-row-title')?.textContent);

const addByName = (name: string) => {
    fireEvent.change(screen.getByRole('textbox', { name: "A new player's name" }), {
        target: { value: name },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
};

/** The app's status line, apart from the frame's toast. */
const status = appLine;

afterEach(() => {
    window.history.replaceState(null, '', '/');
});

describe('the new game screen', () => {
    it('offers the games as one named group of radios, the linked game chosen', async () => {
        await draw([], '/new/?game=wizard');
        const games = screen.getByRole('radiogroup', { name: 'Game' });
        const radios = within(games).getAllByRole('radio');
        expect(radios).toHaveLength(GAMES.length);
        expect(within(games).getByRole('radio', { name: /^Wizard/ })).toBeChecked();
        expect(within(games).getByRole('radio', { name: /^Skyjo/ })).not.toBeChecked();
        fireEvent.click(within(games).getByRole('radio', { name: /^Flip 7/ }));
        expect(within(games).getByRole('radio', { name: /^Flip 7/ })).toBeChecked();
    });

    it('chooses no game when the link names none it knows', async () => {
        await draw([], '/new/?game=chess');
        expect(screen.getAllByRole('radio').filter((radio) => radio.matches(':checked'))).toEqual(
            []
        );
        expect(screen.getByText('Choose a game, then add its players.')).toBeVisible();
    });

    it('offers the saved players but not a removed one, and seats one pressed', async () => {
        await draw([
            player('ann', 'Ann'),
            player('ben', 'Ben'),
            player('old', 'Old', { removed: true }),
        ]);
        const saved = screen.getByRole('group', { name: 'Saved players' });
        expect(
            within(saved)
                .getAllByRole('button')
                .map((button) => button.textContent)
        ).toEqual(['Add Ann', 'Add Ben']);
        fireEvent.click(within(saved).getByRole('button', { name: 'Add Ben' }));
        expect(seated()).toEqual(['Ben']);
        expect(within(saved).queryByRole('button', { name: 'Add Ben' })).toBeNull();
        await heard(status(), 'Ben takes seat 1.');
        // Focus moves on to the next saved player, since the one pressed is gone, in a frame of its
        // own.
        await waitFor(() => {
            expect(within(saved).getByRole('button', { name: 'Add Ann' })).toHaveFocus();
        });
    });

    it('puts everyone past the first 12 behind a button, A to Z, and seats one from there', async () => {
        const names = ['Zed', 'amy', 'Moe'];
        await draw([
            ...Array.from({ length: 12 }, (_, at) => player(`p${String(at)}`, `P${String(at)}`)),
            ...names.map((name) => player(name, name, { added: '2026-10-01T10:00:00Z' })),
        ]);
        const offered = (label: string) =>
            within(screen.getByRole('group', { name: label }))
                .getAllByRole('button')
                .map((button) => button.textContent);
        expect(offered('Saved players')).toHaveLength(12);
        const more = screen.getByRole('button', { name: 'Everyone else, A to Z' });
        expect(more).toHaveAttribute('aria-expanded', 'false');
        expect(screen.queryByRole('button', { name: 'Add Zed' })).toBeNull();

        fireEvent.click(more);
        expect(more).toHaveAttribute('aria-expanded', 'true');
        expect(offered('Everyone else, A to Z')).toEqual(['Add amy', 'Add Moe', 'Add Zed']);
        fireEvent.click(screen.getByRole('button', { name: 'Add Zed' }));
        expect(seated()).toEqual(['Zed']);
        // Focus stays among the players it was with, and no one moves over from there.
        await waitFor(() => {
            expect(screen.getByRole('button', { name: 'Add Moe' })).toHaveFocus();
        });
        fireEvent.click(screen.getByRole('button', { name: 'Add P0' }));
        expect(offered('Saved players')).toHaveLength(11);
        expect(offered('Everyone else, A to Z')).toEqual(['Add amy', 'Add Moe']);
    });

    it('keeps the place of a player typed and taken off, and puts someone new first', async () => {
        await draw();
        const offered = () =>
            within(screen.getByRole('group', { name: 'Saved players' }))
                .getAllByRole('button')
                .map((button) => button.textContent);
        const before = offered();
        const first = before[0]?.replace('Add ', '') ?? '';
        for (const [name, after] of [
            [first, before],
            ['Zoe', ['Add Zoe', ...before]],
        ] as const) {
            addByName(name);
            await waitFor(() => {
                expect(seated()).toEqual([name]);
            });
            fireEvent.click(screen.getByRole('button', { name: `Remove ${name}` }));
            expect(offered()).toEqual(after);
        }
    });

    it('offers every player where the games cannot be read', async () => {
        const { open } = await database([player('ann', 'Ann'), player('ben', 'Ben')]);
        render(
            <NewGame
                open={async () => ({
                    ...(await open()),
                    games: () => Promise.reject(new Error('not read')),
                })}
            />
        );
        expect(await screen.findByRole('button', { name: 'Add Ann' })).toBeVisible();
        expect(screen.getByRole('button', { name: 'Add Ben' })).toBeVisible();
        expect(screen.queryByRole('alert')).toBeNull();
    });

    it('saves a name typed as a new player and seats them', async () => {
        const { open } = await draw([player('ann', 'Ann')]);
        addByName('  Cat  ');
        await waitFor(() => {
            expect(seated()).toEqual(['Cat']);
        });
        expect(screen.getByRole('textbox', { name: "A new player's name" })).toHaveValue('');
        const store = await open();
        expect(await store.players()).toContainEqual({
            id: 'id-1',
            name: 'Cat',
            added: '2026-11-15T09:00:00.000Z',
            removed: false,
        });
        store.close();
    });

    it('brings back a removed player by their name, rather than adding another', async () => {
        const { open } = await draw([player('old', 'Dot', { removed: true })]);
        addByName('dot');
        await waitFor(() => {
            expect(seated()).toEqual(['Dot']);
        });
        const store = await open();
        expect(await store.players()).toEqual([player('old', 'Dot')]);
        store.close();
    });

    it('reads the saved players alone, so a games read that fails keeps no one from a seat', async () => {
        window.history.replaceState(null, '', '/new/?game=skyjo');
        const { open } = await database([player('ann', 'Ann')]);
        const noGames = async () => {
            const opened = await open();
            return {
                ...opened,
                games: () => Promise.reject(new Error('The games could not be read.')),
            };
        };
        render(
            <AppFrame screen="new" title="New game">
                <NewGame open={noGames} />
            </AppFrame>
        );
        fireEvent.click(await screen.findByRole('button', { name: 'Add Ann' }));
        expect(seated()).toEqual(['Ann']);
        expect(screen.queryByRole('alert')).toBeNull();
    });

    it('says why a name is not added, beside the field', async () => {
        await draw();
        const field = screen.getByRole('textbox', { name: "A new player's name" });
        addByName('   ');
        await refusedInPlace(field, "Enter the player's name.");
        expect(field).toHaveAccessibleDescription(/^Error: ?Enter the player's name\.$/);
        fireEvent.click(screen.getByRole('button', { name: 'Add Ann' }));
        // Seating the last saved player sends focus to the field, and the Add button is pressed.
        await waitFor(() => {
            expect(field).toHaveFocus();
        });
        screen.getByRole('button', { name: 'Add' }).focus();
        addByName('ANN');
        await refusedInPlace(field, 'Ann has a seat already.');
        expect(seated()).toEqual(['Ann']);
        // Refused by Enter in the field, where focus already is, the refusal is said instead.
        field.focus();
        fireEvent.submit(field);
        await refusedInPlace(field, 'Ann has a seat already.');
    });

    it('moves a seat up and down, says its new place and keeps focus on the button', async () => {
        await draw([player('ann', 'Ann'), player('ben', 'Ben'), player('cat', 'Cat')]);
        for (const name of ['Ann', 'Ben', 'Cat'])
            fireEvent.click(screen.getByRole('button', { name: `Add ${name}` }));
        expect(screen.getByRole('button', { name: 'Move Ann up' })).toHaveAttribute(
            'aria-disabled',
            'true'
        );
        expect(screen.getByRole('button', { name: 'Move Cat down' })).toHaveAttribute(
            'aria-disabled',
            'true'
        );
        const down = screen.getByRole('button', { name: 'Move Ann down' });
        fireEvent.click(down);
        expect(seated()).toEqual(['Ben', 'Ann', 'Cat']);
        await heard(status(), 'Ann moves to seat 2.');
        expect(screen.getByRole('button', { name: 'Move Ann down' })).toHaveFocus();
        fireEvent.click(screen.getByRole('button', { name: 'Move Cat up' }));
        expect(seated()).toEqual(['Ben', 'Cat', 'Ann']);
        await heard(status(), 'Cat moves to seat 2.');
        // A move past the first seat does nothing.
        fireEvent.click(screen.getByRole('button', { name: 'Move Ben up' }));
        expect(seated()).toEqual(['Ben', 'Cat', 'Ann']);
    });

    it('says the same words again when they are said twice', async () => {
        await draw();
        fireEvent.click(screen.getByRole('button', { name: 'Add Ann' }));
        await heard(status(), 'Ann takes seat 1.');
        fireEvent.click(screen.getByRole('button', { name: 'Remove Ann' }));
        fireEvent.click(screen.getByRole('button', { name: 'Add Ann' }));
        // The line is emptied before the words are put in again, so they are heard again.
        expect(status()).toHaveTextContent('');
        await heard(status(), 'Ann takes seat 1.');
    });

    it('removes a seat and moves focus to the seat that took its place', async () => {
        await draw();
        fireEvent.click(screen.getByRole('button', { name: 'Add Ann' }));
        fireEvent.click(screen.getByRole('button', { name: 'Add Ben' }));
        fireEvent.click(screen.getByRole('button', { name: 'Remove Ann' }));
        expect(seated()).toEqual(['Ben']);
        const toast = () => document.querySelector<HTMLElement>('.dk-app-toast [role="log"]');
        await waitFor(() => {
            expect(toast()).toHaveTextContent('Ann is off the seats.');
        });
        expect(screen.getByRole('button', { name: 'Remove Ben' })).toHaveFocus();
        fireEvent.click(screen.getByRole('button', { name: 'Remove Ben' }));
        expect(screen.queryByRole('list', { name: 'Players, in seat order' })).toBeNull();
        expect(screen.getByText(/No one is seated yet/)).toBeVisible();
        await waitFor(() => {
            expect(screen.getByRole('textbox', { name: "A new player's name" })).toHaveFocus();
        });
    });

    it('puts a removed seat back in the seat it left from the toast', async () => {
        await draw([player('ann', 'Ann'), player('ben', 'Ben'), player('cat', 'Cat')]);
        for (const name of ['Ann', 'Ben', 'Cat'])
            fireEvent.click(screen.getByRole('button', { name: `Add ${name}` }));
        fireEvent.click(screen.getByRole('button', { name: 'Remove Ben' }));
        expect(seated()).toEqual(['Ann', 'Cat']);
        fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
        expect(seated()).toEqual(['Ann', 'Ben', 'Cat']);
        await heard(status(), 'Ben takes seat 2 again.');
    });

    it('says which seat deals first in Wizard, as the scoring package deals, and in no other game', async () => {
        await draw(undefined, '/new/?game=wizard');
        const words =
            /^In Wizard, put the first dealer in seat (\d+), then go around to the left\.$/;
        const line = screen.getByText(words);
        // Read before the first control that seats a player.
        const add = screen.getByRole('button', { name: 'Add Ben' });
        expect(line.compareDocumentPosition(add) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(
            Node.DOCUMENT_POSITION_FOLLOWING
        );
        fireEvent.click(add);
        fireEvent.click(screen.getByRole('button', { name: 'Add Ann' }));
        const seat = Number(words.exec(screen.getByText(words).textContent)?.[1]);
        expect(seated()[seat - 1]).toBe(dealerOf(['Ben', 'Ann'], [], 0));
        // And before the buttons that move one.
        const list = screen.getByRole('list', { name: 'Players, in seat order' });
        expect(
            screen.getByText(words).compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING
        ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
        for (const other of ['Flip 7', 'Skyjo']) {
            fireEvent.click(screen.getByRole('radio', { name: new RegExp(`^${other}`) }));
            expect(screen.queryByText(/first dealer/)).toBeNull();
        }
    });

    it("offers the game's rule options below the players, with the published rules chosen", async () => {
        await draw();
        const target = screen.getByRole('combobox', { name: 'Target score' });
        expect(target).toHaveValue('100');
        expect(target).toHaveAccessibleDescription(
            'The game ends with the round in which a player reaches this total.'
        );
        expect(
            within(target)
                .getAllByRole('option')
                .map((one) => one.textContent)
        ).toEqual(['50', '100, the published rule', '150', '200']);
        // Below the players.
        const seats = screen.getByRole('heading', { name: 'Players, in seat order' });
        expect(seats.compareDocumentPosition(target) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(
            Node.DOCUMENT_POSITION_FOLLOWING
        );
        // Another game offers its own, and a switch is a checkbox in a group named for it.
        fireEvent.click(screen.getByRole('radio', { name: /^Wizard/ }));
        expect(screen.queryByRole('combobox', { name: 'Target score' })).toBeNull();
        const rule = screen.getByRole('group', { name: 'Plus or minus one' });
        expect(rule).toHaveAccessibleDescription(
            'The bids must not add up to the number of tricks in the round, so somebody misses their bid.'
        );
        expect(within(rule).getByRole('checkbox', { name: 'Plus or minus one' })).not.toBeChecked();
        expect(screen.getByRole('group', { name: 'Canadian rule' })).toHaveAccessibleDescription(
            'While the dealer has the highest score alone, their bid must not make the bids add up to the number of tricks in the round, unless it is 0.'
        );
    });

    it('starts a game with an option changed, saving every option with its value', async () => {
        const { open, went } = await draw();
        fireEvent.click(screen.getByRole('button', { name: 'Add Ann' }));
        fireEvent.click(screen.getByRole('button', { name: 'Add Ben' }));
        fireEvent.change(screen.getByRole('combobox', { name: 'Target score' }), {
            target: { value: '50' },
        });
        fireEvent.click(screen.getByRole('button', { name: 'Start the game' }));
        await waitFor(() => {
            expect(went).toEqual(['/game/?id=id-1']);
        });
        const store = await open();
        const game = await store.game('id-1');
        store.close();
        expect(game?.options).toEqual({ 'target-score': 50 });
    });

    it('starts a game of Wizard with its switch on', async () => {
        const { open, went } = await draw(
            [player('ann', 'Ann'), player('ben', 'Ben'), player('cat', 'Cat')],
            '/new/?game=wizard'
        );
        for (const name of ['Ann', 'Ben', 'Cat'])
            fireEvent.click(screen.getByRole('button', { name: `Add ${name}` }));
        fireEvent.click(screen.getByRole('checkbox', { name: 'Plus or minus one' }));
        fireEvent.click(screen.getByRole('button', { name: 'Start the game' }));
        await waitFor(() => {
            expect(went).toEqual(['/game/?id=id-1']);
        });
        const store = await open();
        const game = await store.game('id-1');
        store.close();
        expect(game?.options).toEqual({ 'plus-minus-one': true, canadian: false });
    });

    it('turns plus or minus one off as the Canadian rule is turned on, and says so', async () => {
        await draw([player('ann', 'Ann')], '/new/?game=wizard');
        const minus = screen.getByRole('checkbox', { name: 'Plus or minus one' });
        const canadian = screen.getByRole('checkbox', { name: 'Canadian rule' });
        fireEvent.click(minus);
        expect(minus).toBeChecked();
        fireEvent.click(canadian);
        expect(canadian).toBeChecked();
        expect(minus).not.toBeChecked();
        await heard(
            status(),
            'Plus or minus one is off, since it cannot be played with the Canadian rule.'
        );
        fireEvent.click(minus);
        expect(canadian).not.toBeChecked();
        await heard(
            status(),
            'The Canadian rule is off, since it cannot be played with plus or minus one.'
        );
    });

    it('keeps the start button off, saying how many the game takes, until enough are seated', async () => {
        const { went } = await draw([player('ann', 'Ann')]);
        const dock = screen.getByRole('region', { name: 'Actions' });
        const start = within(dock).getByRole('button', { name: 'Start the game' });
        expect(start).toHaveAttribute('aria-disabled', 'true');
        expect(start).toHaveAccessibleDescription('Skyjo takes 2 players or more. Add 2 more.');
        fireEvent.click(screen.getByRole('button', { name: 'Add Ann' }));
        expect(start).toHaveAccessibleDescription('Skyjo takes 2 players or more. Add 1 more.');
        fireEvent.click(start);
        await act(() => Promise.resolve());
        expect(went).toEqual([]);
    });

    it('starts the game under its newest rule set, at the first seat, and opens it', async () => {
        const { open, went } = await draw();
        fireEvent.click(screen.getByRole('button', { name: 'Add Ben' }));
        fireEvent.click(screen.getByRole('button', { name: 'Add Ann' }));
        const start = screen.getByRole('button', { name: 'Start the game' });
        expect(start).not.toHaveAttribute('aria-disabled');
        expect(start).not.toHaveAttribute('aria-describedby');
        fireEvent.click(start);
        await waitFor(() => {
            expect(went).toEqual(['/game/?id=id-1']);
        });
        const store = await open();
        const game = await store.game('id-1');
        store.close();
        expect(game).toMatchObject({
            game: 'skyjo',
            rules: GAMES.find(({ id }) => id === 'skyjo')?.rules,
            options: { 'target-score': 100 },
            players: ['ben', 'ann'],
            rounds: [],
            draft: { index: 0, step: { player: 'ben' } },
            started: '2026-11-15T09:00:00.000Z',
        });
    });

    it('opens the started game in the new game screen’s place, so Back does not start it again', async () => {
        window.history.replaceState(null, '', '/new/?game=skyjo');
        const { open, read } = await database([player('ann', 'Ann'), player('ben', 'Ben')]);
        render(
            <AppFrame screen="new" title="New game">
                <NewGame open={open} askToKeep={() => Promise.resolve()} />
            </AppFrame>
        );
        await act(() => read);
        const entries = window.history.length;
        fireEvent.click(screen.getByRole('button', { name: 'Add Ann' }));
        fireEvent.click(screen.getByRole('button', { name: 'Add Ben' }));
        fireEvent.click(screen.getByRole('button', { name: 'Start the game' }));
        await waitFor(() => {
            expect(window.location.pathname).toBe('/game/');
        });
        expect(window.history.length).toBe(entries);
    });

    it('saves a typed name once, however quickly it is added twice', async () => {
        const { open } = await draw([player('ann', 'Ann')]);
        const field = screen.getByRole('textbox', { name: "A new player's name" });
        fireEvent.change(field, { target: { value: 'Cat' } });
        const add = screen.getByRole('button', { name: 'Add' });
        fireEvent.click(add);
        fireEvent.click(add);
        await waitFor(() => {
            expect(seated()).toEqual(['Cat']);
        });
        await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
        expect(seated()).toEqual(['Cat']);
        const store = await open();
        expect((await store.players()).map(({ name }) => name)).toEqual(['Ann', 'Cat']);
        store.close();
    });

    it('adds no name before the saved players are read, so none is saved twice', async () => {
        window.history.replaceState(null, '', '/new/?game=skyjo');
        const { open } = await database([player('ann', 'Ann')]);
        let release: () => void = () => undefined;
        const held = new Promise<void>((resolve) => {
            release = resolve;
        });
        let opened = 0;
        const slow = async (): Promise<Store> => {
            opened += 1;
            if (opened === 1) await held;
            return open();
        };
        render(<NewGame open={slow} />);
        addByName('Ann');
        await refusedInPlace(
            screen.getByRole('textbox', { name: "A new player's name" }),
            'Your saved players are still being read. Try again.'
        );
        release();
        expect(await screen.findByRole('button', { name: 'Add Ann' })).toBeVisible();
        const store = await open();
        expect(await store.players()).toEqual([player('ann', 'Ann')]);
        store.close();
    });

    it('says the seat a typed name takes as it is when the save is answered', async () => {
        window.history.replaceState(null, '', '/new/?game=skyjo');
        const { open, read } = await database([player('ann', 'Ann')]);
        let release: () => void = () => undefined;
        const held = new Promise<void>((resolve) => {
            release = resolve;
        });
        const slowSave = async (): Promise<Store> => {
            const store = await open();
            return {
                ...store,
                savePlayer: async (one) => {
                    await held;
                    await store.savePlayer(one);
                },
            };
        };
        render(
            <AppFrame screen="new" title="New game">
                <NewGame open={slowSave} newId={() => 'cat'} />
            </AppFrame>
        );
        await act(() => read);
        addByName('Cat');
        fireEvent.click(screen.getByRole('button', { name: 'Add Ann' }));
        await act(() => {
            release();
            return held;
        });
        await waitFor(() => {
            expect(seated()).toEqual(['Ann', 'Cat']);
        });
        await heard(status(), 'Cat takes seat 2.');
    });

    it('says why a game was not started beside the start button', async () => {
        window.history.replaceState(null, '', '/new/?game=skyjo');
        const { open, read } = await database([player('ann', 'Ann'), player('ben', 'Ben')]);
        const refusing = async (): Promise<Store> => ({
            ...(await open()),
            saveGame: () => Promise.reject(new Error('The phone is out of room.')),
        });
        render(
            <AppFrame screen="new" title="New game">
                <NewGame open={refusing} askToKeep={() => Promise.resolve()} go={() => undefined} />
            </AppFrame>
        );
        await act(() => read);
        fireEvent.click(screen.getByRole('button', { name: 'Add Ann' }));
        fireEvent.click(screen.getByRole('button', { name: 'Add Ben' }));
        fireEvent.click(screen.getByRole('button', { name: 'Start the game' }));
        const dock = screen.getByRole('region', { name: 'Actions' });
        await waitFor(() => {
            expect(within(dock).getByRole('alert')).toHaveTextContent(
                'Error: The game could not be started. Try again.'
            );
        });
    });

    it('starts no game while a name typed is not added, and says so at each press', async () => {
        const { went } = await draw([
            player('ann', 'Ann'),
            player('ben', 'Ben'),
            player('dan', 'Dan'),
        ]);
        fireEvent.click(screen.getByRole('button', { name: 'Add Ann' }));
        fireEvent.click(screen.getByRole('button', { name: 'Add Ben' }));
        const field = screen.getByRole('textbox', { name: "A new player's name" });
        const type = (value: string) => fireEvent.change(field, { target: { value } });
        type(' Cat ');
        const start = screen.getByRole('button', { name: 'Start the game' });
        const dock = screen.getByRole('region', { name: 'Actions' });
        // The callout gives its alert the words a moment after it is drawn, so they are read.
        const alertSaying = async (words: string) => {
            await waitFor(() => {
                expect(within(dock).getByRole('alert')).toHaveTextContent(words);
            });
            return within(dock).getByRole('alert');
        };
        const words = 'Error: Cat is still in the name field. Press Add or clear it first.';
        start.focus();
        fireEvent.click(start);
        const first = await alertSaying(words);
        // A new alert is read, where the same words left in the old one are not.
        fireEvent.click(start);
        expect(await alertSaying(words)).not.toBe(first);
        expect(start).toHaveFocus();
        // A saved player seated leaves them, since the name is still in the field.
        fireEvent.click(screen.getByRole('button', { name: 'Add Dan' }));
        await alertSaying(words);
        // The words go as the name is changed, and as it is added.
        type('Cate');
        expect(within(dock).queryByRole('alert')).toBeNull();
        fireEvent.click(start);
        await alertSaying('Error: Cate is still in the name field.');
        fireEvent.click(screen.getByRole('button', { name: 'Add' }));
        await waitFor(() => {
            expect(seated()).toEqual(['Ann', 'Ben', 'Dan', 'Cate']);
        });
        expect(within(dock).queryByRole('alert')).toBeNull();
        expect(went).toEqual([]);
        // Spaces alone are no name.
        type('   ');
        fireEvent.click(start);
        await waitFor(() => {
            expect(went).toHaveLength(1);
        });
    });

    it("says why the saved players could not be read, in the store's own words", async () => {
        window.history.replaceState(null, '', '/new/?game=skyjo');
        render(<NewGame open={() => Promise.reject(new Error(BLOCKED_DATABASE))} />);
        await waitFor(() => {
            expect(screen.getByRole('alert')).toHaveTextContent(BLOCKED_DATABASE);
        });
    });
});
