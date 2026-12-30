import { GAMES } from '@gametabletally/scoring';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { openPlay } from '../play/play.js';
import { BLOCKED_DATABASE, openStore } from '../store/store.js';
import { NOT_AFFILIATED } from '../website/Website.js';
import { PlayStart } from './PlayStart.js';
import { act, fireEvent, render, screen, waitFor, within } from './render.testing.js';
import { filledDatabase, player } from './saved-games.testing.js';

/* The start screen over a database in memory, with a game in play or none. */

/**
 * A database in memory, opened as the screen opens it, and a promise that settles once the screen
 * has read it and let it go, so a test waits for the read rather than for a while.
 */
const database = async (withGame: boolean) => {
    const { factory, open: openFilled } = await filledDatabase({
        players: [player('ann', 'Ann'), player('ben', 'Ben', { added: '2026-11-01T10:01:00Z' })],
        fill: async (store) => {
            if (withGame)
                await openPlay(store, undefined, () => Promise.resolve()).start({
                    id: 'g-1',
                    game: 'skyjo',
                    rules: 1,
                    options: {},
                    players: ['ann', 'ben'],
                });
        },
    });
    // Each read of the games settles the next of these, so a test waits for a read itself.
    const reads: (() => void)[] = [];
    const nextRead = () =>
        new Promise<void>((resolve) => {
            reads.push(resolve);
        });
    const open = async () => {
        const opened = await openFilled();
        return {
            ...opened,
            games: async () => {
                const games = await opened.games();
                queueMicrotask(() => reads.shift()?.());
                return games;
            },
        };
    };
    return { open, nextRead, factory };
};

describe('the start screen', () => {
    it('offers to continue the game in play, naming the game and whose turn it is', async () => {
        const { open } = await database(true);
        render(<PlayStart open={open} />);
        const section = await screen.findByRole('region', { name: 'Game in play' });
        const card = within(section);
        expect(card.getByText('Skyjo')).toBeVisible();
        expect(card.getByText('Round 1')).toBeVisible();
        expect(card.getByText("Ann's score is next.")).toBeVisible();
        expect(
            card.getByRole('link', { name: 'Continue the game of Skyjo, round 1' })
        ).toHaveAttribute('href', '/game/?id=g-1');
        expect(
            card.getByRole('button', { name: 'Discard the game of Skyjo, round 1' })
        ).toBeVisible();
    });

    it("names the game to continue with the kit's panel title, a heading under the section's", async () => {
        const { open } = await database(true);
        render(<PlayStart open={open} />);
        const section = await screen.findByRole('region', { name: 'Game in play' });
        expect(screen.getByRole('heading', { name: 'Game in play' })).toHaveProperty(
            'tagName',
            'H2'
        );
        const title = within(section).getByRole('heading', { level: 3, name: 'Skyjo' });
        expect(title).toHaveClass('dk-panel-title');
        expect(title.closest('.dk-panel')).toBeTruthy();
    });

    it('offers only to start a game when none is in play, each game named in plain text', async () => {
        const { open, nextRead } = await database(false);
        const read = nextRead();
        render(<PlayStart open={open} />);
        const games = within(screen.getByRole('list', { name: 'Start a new game' }));
        expect(games.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(
            GAMES.map((game) => `/new/?game=${game.id}`)
        );
        for (const game of GAMES) expect(games.getByText(game.name)).toBeVisible();
        await act(() => read);
        expect(screen.queryByRole('region', { name: /in play/ })).toBeNull();
    });

    it("says why the games could not be read, in the store's own words", async () => {
        render(<PlayStart open={() => Promise.reject(new Error(BLOCKED_DATABASE))} />);
        await waitFor(() => {
            expect(screen.getByRole('alert')).toHaveTextContent(BLOCKED_DATABASE);
        });
    });

    it('reads the games in play again when the app comes back to the front', async () => {
        const { open, factory, nextRead } = await database(false);
        const first = nextRead();
        render(<PlayStart open={open} />);
        await act(() => first);
        expect(screen.queryByRole('heading', { level: 3, name: 'Flip 7' })).toBeNull();
        // Another tab starts a game meanwhile.
        const other = await openStore(factory);
        await openPlay(other, undefined, () => Promise.resolve()).start({
            id: 'g-2',
            game: 'flip-7',
            rules: 1,
            options: {},
            players: ['ann', 'ben', 'cat'],
        });
        other.close();
        act(() => {
            window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
        });
        expect(await screen.findByRole('heading', { level: 3, name: 'Flip 7' })).toBeVisible();
    });

    it('lists two games in play, each to continue or discard, and takes a discarded one away at once', async () => {
        const { open, factory } = await database(true);
        const other = await openStore(factory);
        await openPlay(other, undefined, () => Promise.resolve()).start({
            id: 'g-2',
            game: 'flip-7',
            rules: 1,
            options: {},
            players: ['ann', 'ben', 'cat'],
        });
        other.close();
        render(<PlayStart open={open} />);
        const section = await screen.findByRole('region', { name: 'Games in play' });
        expect(within(section).getAllByRole('listitem')).toHaveLength(2);
        fireEvent.click(
            within(section).getByRole('button', { name: 'Discard the game of Skyjo, round 1' })
        );
        await waitFor(() => {
            expect(screen.queryByRole('heading', { level: 3, name: 'Skyjo' })).toBeNull();
        });
        expect(screen.getByRole('region', { name: 'Game in play' })).toBeTruthy();
    });

    it('tries a read that failed again when the app comes back to the front', async () => {
        const { open } = await database(true);
        let tries = 0;
        render(
            <PlayStart
                open={() => {
                    tries += 1;
                    return tries === 1 ? Promise.reject(new Error(BLOCKED_DATABASE)) : open();
                }}
            />
        );
        await waitFor(() => {
            expect(screen.getByRole('alert')).toHaveTextContent(BLOCKED_DATABASE);
        });
        act(() => {
            window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
        });
        expect(await screen.findByRole('region', { name: 'Game in play' })).toBeTruthy();
        expect(screen.queryByRole('alert')).toBeNull();
    });

    it('empties a failure as Try again reads afresh, and says it again where the read fails again', async () => {
        render(<PlayStart open={() => Promise.reject(new Error(BLOCKED_DATABASE))} />);
        fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
        expect(screen.queryByRole('alert')).toBeNull();
        // The kit shows a live callout's words a moment after it mounts, so the test waits for them.
        await waitFor(() => {
            expect(screen.getByRole('alert')).toHaveTextContent(BLOCKED_DATABASE);
        });
    });

    it('keeps a failure on the page as the app comes back to the front, so it is not said again', async () => {
        const { open, nextRead } = await database(true);
        let tries = 0;
        render(
            <PlayStart
                open={() => {
                    tries += 1;
                    return tries <= 2 ? Promise.reject(new Error(BLOCKED_DATABASE)) : open();
                }}
            />
        );
        const alert = await screen.findByRole('alert');
        act(() => {
            window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
        });
        expect(screen.getByRole('alert')).toBe(alert);
        await waitFor(() => {
            expect(tries).toBe(2);
        });
        await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
        expect(screen.getByRole('alert')).toBe(alert);
        // A read that works takes the failure's place.
        const read = nextRead();
        act(() => {
            window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
        });
        await act(() => read);
        expect(await screen.findByRole('region', { name: 'Game in play' })).toBeTruthy();
        expect(screen.queryByRole('alert')).toBeNull();
    });

    it("lets a discard that never finishes hold back only its own games, not another model's", async () => {
        const hung = await database(true);
        const stuck = async () => {
            const opened = await hung.open();
            return { ...opened, removeGame: () => new Promise<null>(() => undefined) };
        };
        const first = render(<PlayStart open={stuck} />);
        fireEvent.click(
            await within(first.container).findByRole('button', {
                name: 'Discard the game of Skyjo, round 1',
            })
        );
        const { open } = await database(true);
        const second = render(<PlayStart open={open} />);
        fireEvent.click(
            await within(second.container).findByRole('button', {
                name: 'Discard the game of Skyjo, round 1',
            })
        );
        await waitFor(() => {
            expect(
                within(second.container).queryByRole('heading', { level: 3, name: 'Skyjo' })
            ).toBeNull();
        });
    });

    it('discards one game at a time, letting a second discard go while the first runs', async () => {
        const { open, factory } = await database(true);
        const other = await openStore(factory);
        await openPlay(other, undefined, () => Promise.resolve()).start({
            id: 'g-2',
            game: 'flip-7',
            rules: 1,
            options: {},
            players: ['ann', 'ben', 'cat'],
        });
        other.close();
        render(<PlayStart open={open} />);
        const section = await screen.findByRole('region', { name: 'Games in play' });
        const skyjo = within(section).getByRole('button', {
            name: 'Discard the game of Skyjo, round 1',
        });
        const flip7 = within(section).getByRole('button', {
            name: 'Discard the game of Flip 7, round 1',
        });
        fireEvent.click(skyjo);
        expect(skyjo).toHaveAttribute('data-busy');
        expect(flip7).not.toHaveAttribute('data-busy');
        fireEvent.click(flip7);
        await waitFor(() => {
            expect(screen.queryByRole('heading', { level: 3, name: 'Skyjo' })).toBeNull();
        });
        // Long enough for a second discard, had it run, to be drawn.
        await act(() => new Promise((resolve) => setTimeout(resolve, 200)));
        expect(screen.getByRole('heading', { level: 3, name: 'Flip 7' })).toBeVisible();
    });

    it('offers a round being changed to continue or let go, never to discard its game', async () => {
        const { open, factory } = await database(false);
        const other = await openStore(factory);
        const model = openPlay(other, undefined, () => Promise.resolve());
        await model.start({
            id: 'g-3',
            game: 'flip-7',
            rules: 1,
            options: {},
            players: ['ann', 'ben', 'cat'],
        });
        for (const numbers of [[5], [7], [9]])
            await model.enter('g-3', { numbers, modifiers: [], bust: false });
        await model.saveRound('g-3');
        await model.reopen('g-3', 0);
        other.close();
        render(<PlayStart open={open} />);
        const card = within(await screen.findByRole('region', { name: 'Game in play' }));
        expect(card.getByText('Round 1 is being changed.')).toBeVisible();
        expect(
            card.getByRole('link', { name: 'Continue changing round 1 of Flip 7' })
        ).toHaveAttribute('href', '/game/?id=g-3&round=1');
        expect(card.queryByRole('button', { name: /Discard/ })).toBeNull();
        fireEvent.click(
            card.getByRole('button', { name: 'Cancel the change to round 1 of Flip 7' })
        );
        await waitFor(() => {
            expect(screen.queryByRole('region', { name: /in play/ })).toBeTruthy();
            expect(screen.queryByText('Round 1 is being changed.')).toBeNull();
        });
    });

    describe('a second press, on what takes the place of the button pressed', () => {
        /** Two games of Flip 7, the first changed last, each at its first round or changing it. */
        const flip7s = async (...changing: readonly boolean[]) => {
            const { open, factory } = await database(false);
            const store = await openStore(factory);
            const model = openPlay(store, undefined, () => Promise.resolve());
            for (const [at, one] of changing.entries()) {
                const id = `g-${String(at)}`;
                await model.start({
                    id,
                    game: 'flip-7',
                    rules: 1,
                    options: {},
                    players: ['ann', 'ben', 'cat'],
                });
                if (!one) continue;
                for (const numbers of [[5], [7], [9]])
                    await model.enter(id, { numbers, modifiers: [], bust: false });
                await model.saveRound(id);
                await model.reopen(id, 0);
            }
            store.close();
            render(<PlayStart open={open} />);
            await waitFor(() => {
                expect(screen.getAllByRole('listitem')).toHaveLength(
                    changing.length + GAMES.length
                );
            });
            return () => screen.getAllByRole('listitem').length - GAMES.length;
        };
        // The page's clock stands still but where a test moves it on, since the presses are told
        // apart by the time between them, so a slow machine never changes what a press does.
        let clock = 0;
        const later = (ms: number) => {
            clock += ms;
        };
        const settled = () => act(() => new Promise((resolve) => setTimeout(resolve, 100)));
        const discards = () => screen.queryAllByRole('button', { name: /^Discard/ });

        beforeEach(() => {
            clock = 10_000;
            vi.spyOn(performance, 'now').mockImplementation(() => clock);
        });

        afterEach(() => {
            vi.restoreAllMocks();
        });

        it('never discards the game whose change was let go, until a moment has passed', async () => {
            const inPlay = await flip7s(true);
            const button = screen.getByRole('button', { name: /^Cancel the change/ });
            fireEvent.click(button);
            await waitFor(() => {
                expect(discards()).toEqual([button]);
            });
            later(900);
            fireEvent.click(button);
            await settled();
            expect(inPlay()).toBe(1);
            // The ignored press started the moment again, so one just after it is ignored too.
            later(900);
            fireEvent.click(button);
            await settled();
            expect(inPlay()).toBe(1);
            later(1000);
            fireEvent.click(button);
            await waitFor(() => {
                expect(inPlay()).toBe(0);
            });
        });

        it('never discards the next game, or lets its change go', async () => {
            const inPlay = await flip7s(true, false);
            fireEvent.click(screen.getByRole('button', { name: /^Discard/ }));
            await waitFor(() => {
                expect(inPlay()).toBe(1);
            });
            fireEvent.click(screen.getByRole('button', { name: /^Cancel the change/ }));
            await settled();
            expect(screen.getByText('Round 1 is being changed.')).toBeVisible();
        });

        it('opens no game by key, where focus has moved to its link, and still opens one by tap', async () => {
            window.history.replaceState(null, '', '/play/');
            const inPlay = await flip7s(false, false);
            const [first] = screen.getAllByRole('button', { name: /^Discard/ });
            if (first) fireEvent.click(first);
            await waitFor(() => {
                expect(inPlay()).toBe(1);
            });
            const link = screen.getByRole('link', { name: /^Continue the game/ });
            await waitFor(() => {
                expect(link).toHaveFocus();
            });
            // A press of a key has no count of presses, and a tap or a click has one.
            fireEvent.click(link, { detail: 0 });
            expect(window.location.pathname).toBe('/play/');
            fireEvent.click(link, { detail: 1 });
            expect(window.location.pathname).toBe('/game/');
        });
    });

    it('says the app is not affiliated with the games’ publishers', () => {
        render(<PlayStart open={() => Promise.reject(new Error('No database here.'))} />);
        expect(screen.getByText(NOT_AFFILIATED)).toBeVisible();
    });
});
