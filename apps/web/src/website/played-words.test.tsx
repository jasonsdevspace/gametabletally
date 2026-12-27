import { type Game, GAMES, score, type WizardEntry } from '@gametabletally/scoring';
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { changedFromPublished } from '../app/changed-options.js';
import { flip7Words } from './Flip7Rules.js';
import { type Played, RulesContents, RulesSections, type WordsOf } from './RulesSections.js';
import { skyjoWords } from './SkyjoRules.js';
import { WizardRules, wizardWords } from './WizardRules.js';

/*
 * A game's rules as the panel over a round draws them, told the options the game was started with
 * and held to the scoring package: the total it is played to wherever the rules name one, and what
 * each of Wizard's options does to the bids.
 */

const WORDS: Readonly<Record<string, WordsOf>> = {
    'flip-7': flip7Words,
    skyjo: skyjoWords,
    wizard: wizardWords,
};

const TITLE = "This game's options";

const gameNamed = (id: string): Game => {
    const game = GAMES.find((one) => one.id === id);
    if (!game) throw new Error(`No game is named ${id}.`);
    return game;
};

/** A game's rules as the panel draws them, with a way to read the words of one section. */
const drawn = (id: string, played: Played) => {
    const words = WORDS[id]?.(played, 'playing');
    if (!words) throw new Error(`No rules are named ${id}.`);
    const { container } = render(
        <>
            <RulesContents words={words} label="Jump to" optionsTitle={TITLE} />
            <RulesSections words={words} level={3} optionsTitle={TITLE} options={words.chosen} />
        </>
    );
    return {
        container,
        section: (name: string) =>
            container.querySelector(`#${name}`)?.closest('section')?.textContent ?? '',
    };
};

/** Every total each game can be played to. */
const TOTALS = GAMES.flatMap((game) =>
    game.options.flatMap((option) =>
        option.kind === 'number'
            ? option.values.map((value) => [game.name, value, game, option] as const)
            : []
    )
);

/** Whether a game is over once one player has the total given, under the options. */
const overAt = (id: string, total: number, played: Played): boolean => {
    // Two players hold nothing, and the first comes to the total in rounds of cards or of points.
    const rounds =
        id === 'skyjo'
            ? Array.from({ length: Math.ceil(total / 100) }, (_, at) => ({
                  entries: {
                      a: { total: Math.min(100, total - at * 100) },
                      b: { total: 0 },
                      c: { total: 0 },
                  },
                  ender: 'b',
              }))
            : Array.from({ length: Math.floor(total / 25) }, () => ({
                  entries: {
                      a: { numbers: [12, 11, 2], modifiers: [], bust: false },
                      b: { numbers: [], modifiers: [], bust: false },
                      c: { numbers: [], modifiers: [], bust: false },
                  },
              }));
    const result = score({
        game: id,
        rules: gameNamed(id).rules,
        options: played,
        players: ['a', 'b', 'c'],
        rounds,
    });
    expect(result.problems).toEqual([]);
    expect(result.totals['a']).toBe(total);
    return result.state === 'over';
};

describe("a game's rules over a round", () => {
    it.each(TOTALS)('say %s plays to %i wherever they name the total', (_, total, game, option) => {
        const played = { [option.id]: total };
        const { section } = drawn(game.id, played);
        expect(section('end')).toContain(
            `If anyone has ${String(total)} points or more at the end of a round, the game is over.`
        );
        // Every number in the section is this game's total.
        expect([...new Set(section('end').match(/\d+/g))]).toEqual([String(total)]);
        expect(section('app')).toContain(
            total === option.default
                ? `This game plays to ${String(total)}, as the published rules do.`
                : `This game was started with a target score of ${String(total)}. The published rules play to ${String(option.default)}.`
        );
        expect(section('app')).not.toContain('when you start');
        expect(changedFromPublished({ game: game.id, rules: game.rules, options: played })).toEqual(
            total === option.default
                ? []
                : [
                      `This game plays to ${String(total)}. The published rules play to ${String(option.default)}.`,
                  ]
        );
        const step = game.id === 'skyjo' ? 1 : 25;
        expect(overAt(game.id, total, played)).toBe(true);
        expect(overAt(game.id, total - step, played)).toBe(false);
    });

    /**
     * Whether the package takes a second round of two cards with these bids, in which b deals
     * and so bids last, after a first round that leaves the players named ahead. */
    const takes = (
        played: Played,
        lead: 'a' | 'b' | 'b and c',
        bids: readonly [number, number, number]
    ) => {
        const entry = (bid: number, tricks?: number): WizardEntry =>
            tricks === undefined ? { bid } : { bid, tricks };
        // Its own bids never add up to the one card dealt, so no option refuses it.
        const first = {
            entries: {
                a: lead === 'a' ? entry(1, 1) : entry(0, lead === 'b' ? 0 : 1),
                b: lead === 'b' ? entry(1, 1) : entry(0, 0),
                c: lead === 'b and c' ? entry(0, 0) : entry(1, 0),
            },
        };
        const [a, b, c] = bids;
        const result = score({
            game: 'wizard',
            rules: 1,
            options: played,
            players: ['a', 'b', 'c'],
            rounds: [first, { entries: { a: entry(a), b: entry(b), c: entry(c) } }],
        });
        return result.problems.length === 0;
    };

    it.each([
        {
            on: 'nothing',
            played: {},
            answer: 'No. They can add up to more, fewer or the same.',
            chosen: 'This game follows the published rules, which let anyone bid any number.',
            line: [],
            // Bids that add up to the tricks: from a dealer ahead who bids 1, from one behind who
            // bids 1, from one ahead who bids 0 and from one tied for the lead who bids 1. Then
            // from a dealer ahead, bids that add up to more and to fewer.
            taken: [true, true, true, true, true, true],
        },
        {
            on: 'plus-minus-one',
            played: { 'plus-minus-one': true },
            answer: 'No, and in this game they never can. They have to add up to more or fewer.',
            chosen: 'Plus or minus one',
            line: [
                'This game is played with the plus or minus one rule. The published rules play without it.',
            ],
            taken: [false, false, false, false, true, true],
        },
        {
            on: 'canadian',
            played: { canadian: true },
            answer: 'No. They can add up to more, fewer or the same. In this game there is one limit, on the dealer, who bids last. While the dealer has a higher total score than everyone else, they cannot bid the number that makes the bids add up to the number of tricks. A bid of 0 is always allowed.',
            chosen: 'The Canadian rule',
            line: [
                'This game is played with the Canadian rule. The published rules play without it.',
            ],
            taken: [false, true, true, true, true, true],
        },
    ])('say what Wizard with $on does to the bids, as the package does', (one) => {
        const { section } = drawn('wizard', one.played);
        expect(section('questions')).toContain(one.answer);
        expect(section('app')).toContain(one.chosen);
        for (const option of gameNamed('wizard').options.filter(({ id }) => id !== one.on))
            expect(section('app')).not.toContain(option.name);
        expect(changedFromPublished({ game: 'wizard', rules: 1, options: one.played })).toEqual(
            one.line
        );
        expect([
            takes(one.played, 'b', [1, 1, 0]),
            takes(one.played, 'a', [1, 1, 0]),
            takes(one.played, 'b', [1, 0, 1]),
            takes(one.played, 'b and c', [1, 1, 0]),
            takes(one.played, 'b', [1, 1, 1]),
            takes(one.played, 'b', [0, 1, 0]),
        ]).toEqual(one.taken);
    });

    it('leave out what Wizard says only to someone choosing a game, which its page says', () => {
        const { section } = drawn('wizard', {});
        expect(section('setup')).toContain('The deal then passes to the left each round.');
        const { container } = render(<WizardRules />);
        const page = (name: string) =>
            container.querySelector(`#${name}`)?.closest('section')?.textContent ?? '';
        for (const [name, words] of [
            [
                'setup',
                ' When you add the players to the app, start with the first dealer and go to the left.',
            ],
            [
                'questions',
                ' Two options in the app can stop them from adding up to exactly that number.',
            ],
        ] as const) {
            expect(page(name)).toContain(words);
            // Nothing else of the section differs, so what is left reads on without the sentence.
            expect(section(name)).toBe(page(name).replace(words, ''));
        }
    });

    it.each(GAMES.map(({ name, id }) => [name, id] as const))(
        'head the sections of %s one level under the panel, each part held to its first paragraph',
        (_, id) => {
            const { container } = drawn(id, {});
            expect(container.querySelectorAll('h1, h2')).toHaveLength(0);
            const links = [...container.querySelectorAll('nav a')];
            expect(links.map((link) => [link.getAttribute('href'), link.textContent])).toEqual(
                [...container.querySelectorAll('[id]:is(h3, h4)')].map((heading) => [
                    `#${heading.id}`,
                    heading.textContent,
                ])
            );
            for (const part of container.querySelectorAll('h4')) {
                expect(part.parentElement?.className).toBe('dk-stack dk-stack-pair');
                expect(part.nextElementSibling?.tagName).toBe('P');
            }
        }
    );
});
