import {
    dealerOf,
    FLIP_7_BONUS,
    type Flip7Entry,
    type Game,
    GAMES,
    score,
    type SkyjoEntry,
    type WizardEntry,
} from '@gametabletally/scoring';
import { render, screen, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';

import { App } from '../App.js';
import { listOf } from '../joined-names.js';
import { hrefOf, newGameOf, ROUTES, rulesOf } from '../routes.js';
import { loadEveryScreen } from '../screens.js';
import { cardOf, playersOf } from './games.js';

/*
 * The rules pages, held to the scoring package: a page for every game it scores, naming its
 * players, its target scores and its options, with each worked example read off the page and
 * scored by the package, and a tie settled as the package settles it.
 */

beforeAll(loadEveryScreen);

afterEach(() => {
    window.history.pushState(null, '', '/');
});

const at = (path: string) => {
    window.history.pushState(null, '', path);
    render(<App />);
};

/** The words of one section of a game's page, found by the id its heading carries. */
const wordsOf = (game: string, section: string): string => {
    at(rulesOf(game));
    return document.getElementById(section)?.closest('section')?.textContent ?? '';
};

/** The numbers a sentence names, in order, or a failure where the page does not say it. */
const numbersIn = (words: string, sentence: RegExp): number[] => {
    const said = sentence.exec(words);
    if (!said) throw new Error(`The page does not say ${sentence.source}.`);
    return said.slice(1).flatMap((part) => (part.match(/\d+/g) ?? []).map(Number));
};

const PLAYERS = ['a', 'b', 'c'] as const;

/** A game scored under its newest rules, every round accepted. */
const played = (id: string, rounds: readonly unknown[]) => {
    const rules = GAMES.find((game) => game.id === id)?.rules ?? NaN;
    const result = score({ game: id, rules, options: {}, players: PLAYERS, rounds });
    expect(result.problems).toEqual([]);
    return result;
};

const EACH = GAMES.map((game: Game) => [game.name, game] as const);

describe('the rules pages', () => {
    it.each(EACH)('hold one for %s, titled with its name', (name, game) => {
        const route = ROUTES.find((one) => one.path === `/rules/${game.id}/`);
        expect(route, `a rules page for ${name}`).toMatchObject({
            name: `rules-${game.id}`,
            title: `${name} rules`,
            kind: 'website',
        });
    });

    it('are each reached from the list, by a tile that names the game, its line and its players', () => {
        at(hrefOf('rules'));
        const tiles = within(screen.getByRole('main')).getAllByRole('link');
        expect(tiles.map((tile) => [tile.getAttribute('href'), tile.textContent])).toEqual(
            GAMES.map((game) => [
                `/rules/${game.id}/`,
                `${game.name}, ${cardOf(game.id).line} ${playersOf(game)}›`,
            ])
        );
    });

    it.each(EACH)(
        'give %s a way back to the list, links to its own sections and a way to start a game',
        (name, game) => {
            at(rulesOf(game.id));
            const main = within(screen.getByRole('main'));
            expect(
                within(main.getByRole('navigation', { name: 'Breadcrumb' })).getByRole('link')
            ).toHaveAttribute('href', hrefOf('rules'));
            const links = within(
                main.getByRole('navigation', { name: 'On this page' })
            ).getAllByRole('link');
            // Every heading a link can lead to, in the page's order, each by its own name.
            const headings = [...document.querySelectorAll('main :is(h2, h3)[id]')];
            expect(links.map((link) => [link.getAttribute('href'), link.textContent])).toEqual(
                headings.map((heading) => [`#${heading.id}`, heading.textContent])
            );
            expect(
                main.getByRole('link', { name: `Start a new game of ${name}, ${playersOf(game)}` })
            ).toHaveAttribute('href', newGameOf(game.id));
            expect(document.getElementById('setup')?.closest('section')).toHaveTextContent(
                `${playersOf(game)}.`
            );
        }
    );

    it.each(
        GAMES.flatMap((game) =>
            game.options.flatMap((option) =>
                option.kind === 'number' ? [[game.name, game, option] as const] : []
            )
        )
    )('give the total %s is played to and every other a table can pick', (_, game, option) => {
        const others = option.values.filter((value) => value !== option.default).map(String);
        expect(wordsOf(game.id, 'app')).toContain(
            `which play to ${String(option.default)}. For a shorter or longer game, change the target score to ${listOf(others, 'or')} when you start.`
        );
        expect(document.getElementById('end')?.closest('section')).toHaveTextContent(
            `If anyone has ${String(option.default)} points or more at the end of a round, the game is over.`
        );
    });

    it.each(
        GAMES.flatMap((game) =>
            game.options.flatMap((option) =>
                option.kind === 'switch' ? [[option.name, game] as const] : []
            )
        )
    )('name the option %s', (name, game) => {
        expect(wordsOf(game.id, 'app')).toContain(name);
    });
});

describe("Flip 7's rules", () => {
    const hand = (
        numbers: readonly number[],
        modifiers: Flip7Entry['modifiers'] = []
    ): Flip7Entry => ({ numbers, modifiers, bust: false });
    const round = (a: Flip7Entry, b = hand([])) => ({ entries: { a, b, c: hand([]) } });
    const scoreOf = (entry: Flip7Entry) => played('flip-7', [round(entry)]).totals['a'] ?? NaN;

    it('work the example as the package scores its hand, step by step', () => {
        const words = wordsOf('flip-7', 'scoring');
        const cards = numbersIn(words, /For example, (.+?) add up to/);
        const [sum, doubled, plus, bonus, all] = numbersIn(
            words,
            /add up to (\d+)\. An x2 makes it (\d+), a \+4 makes it (\d+), and the (\d+) makes it (\d+)\./
        );
        expect(cards).toHaveLength(FLIP_7_BONUS.numbers);
        expect(bonus).toBe(FLIP_7_BONUS.points);
        // The package adds the bonus to every step, and the page adds it last.
        const before = (entry: Flip7Entry) => scoreOf(entry) - FLIP_7_BONUS.points;
        expect(before(hand(cards))).toBe(sum);
        expect(before(hand(cards, ['x2']))).toBe(doubled);
        expect(before(hand(cards, ['x2', '+4']))).toBe(plus);
        expect(scoreOf(hand(cards, ['x2', '+4']))).toBe(all);
        expect(scoreOf({ ...hand(cards, ['x2', '+4']), bust: true })).toBe(0);
    });

    it('play on when the top total is tied, as the package does', () => {
        expect(wordsOf('flip-7', 'end')).toContain('If the top total is tied, play another round.');
        const best = hand([6, 7, 8, 9, 10, 11, 12], ['x2', '+10']);
        const level = played('flip-7', [round(best, best), round(best, best)]);
        expect(level.totals['a']).toBe(level.totals['b']);
        expect(level.totals['a']).toBeGreaterThanOrEqual(200);
        expect(level.state).toBe('in-play');
    });
});

describe("Skyjo's rules", () => {
    const round = (a: number, b: number, c = 20) => {
        const entries: Record<string, SkyjoEntry> = {
            a: { total: a },
            b: { total: b },
            c: { total: c },
        };
        return { entries, ender: 'a' };
    };
    const ended = (own: number, other: number) => played('skyjo', [round(own, other)]).totals['a'];

    it('double the example as the package does, and no score of zero or less', () => {
        const words = wordsOf('skyjo', 'scoring');
        const [own = NaN, other = NaN, doubled] = numbersIn(
            words,
            /you end the round with (\d+) points\. If another player has (\d+) or fewer, you score (\d+)\./
        );
        expect(ended(own, other)).toBe(doubled);
        expect(ended(own, other - 1)).toBe(doubled);
        expect(ended(own, other + 1)).toBe(own);
        expect(words).toContain('A score of zero or less is never doubled.');
        expect(ended(0, -1)).toBe(0);
        expect(ended(-1, -2)).toBe(-1);
    });

    it('share the win on a tie for the lowest total, as the package does', () => {
        expect(wordsOf('skyjo', 'end')).toContain(
            'The app shares the win between everyone tied for the lowest total.'
        );
        expect(played('skyjo', [round(-1, -1, 100)]).winners).toEqual(['a', 'b']);
    });
});

describe("Wizard's rules", () => {
    const round = (...entries: readonly WizardEntry[]) => ({
        entries: Object.fromEntries(PLAYERS.map((player, seat) => [player, entries[seat]])),
    });
    /** Whole rounds from the first, in which the last player takes every trick. */
    const upTo = (cards: number) =>
        Array.from({ length: cards }, (_, index) =>
            round({ bid: 0, tricks: 0 }, { bid: 0, tricks: 0 }, { bid: 0, tricks: index + 1 })
        );
    /** What a bid scores in the round of five cards, with the tricks it took. */
    const scoreOf = (bid: number, tricks: number) =>
        played('wizard', [
            ...upTo(4),
            round({ bid, tricks }, { bid: 0, tricks: 5 - tricks }, { bid: 0, tricks: 0 }),
        ]).rounds.at(-1)?.scores['a'];

    it('score the example bids as the package does', () => {
        const [bid = NaN, met = NaN, points, again, under = NaN, over = NaN, lost = NaN] =
            numbersIn(
                wordsOf('wizard', 'scoring'),
                /a bid of (\d+) that takes (\d+) tricks scores (\d+)\. If you bid (\d+) and take (\d+) trick or (\d+), you lose (\d+)\./
            );
        expect(again).toBe(bid);
        expect(scoreOf(bid, met)).toBe(points);
        expect(scoreOf(bid, under)).toBe(-lost);
        expect(scoreOf(bid, over)).toBe(-lost);
    });

    it('have the first dealer added first, as the package deals', () => {
        expect(wordsOf('wizard', 'setup')).toContain(
            'When you add the players to the app, start with the first dealer and go to the left.'
        );
        expect([0, 1, 2, 3].map((index) => dealerOf(PLAYERS, [], index))).toEqual([
            'a',
            'b',
            'c',
            'a',
        ]);
    });

    it('end the game after the rounds the page gives, with a tie for the highest total shared', () => {
        const words = wordsOf('wizard', 'end');
        expect(words).toContain(
            'That is 20 rounds with 3 players, 15 with 4, 12 with 5 and 10 with 6.'
        );
        expect(words).toContain('It shares the win between everyone tied for the highest total.');
        expect(played('wizard', upTo(19)).state).toBe('in-play');
        expect(played('wizard', upTo(20))).toMatchObject({ state: 'over', winners: ['a', 'b'] });
    });
});
