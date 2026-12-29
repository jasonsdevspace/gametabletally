import { score } from '@gametabletally/scoring';
import { describe, expect, it } from 'vitest';

import { refusedOf } from './refused.js';

/* Which games the rules refuse as a whole, and whether a newer build of the app may score them. */

const hand = (numbers: number[]) => ({ numbers, modifiers: [], bust: false });
const SCORED = { entries: { ann: hand([3]), ben: hand([4]) }, out: [] };

const answer = (change: Partial<Parameters<typeof score>[0]>) =>
    score({
        game: 'flip-7',
        rules: 1,
        options: {},
        players: ['ann', 'ben', 'cat'],
        rounds: [],
        ...change,
    });

describe('a game the rules refuse as a whole', () => {
    it.each([
        ['a game', { game: 'no-such-game' }],
        ['rules', { rules: 99 }],
        ['an option', { options: { 'no-such-option': true } }],
        ['a value', { options: { 'target-score': 1 } }],
    ])('may be scored by a newer build where it names %s this one lacks', (_, change) => {
        expect(refusedOf(answer(change))).toBe('newer');
    });

    it.each([
        ['too few players', { players: ['ann'] }],
        ['a player twice', { players: ['ann', 'ben', 'ben'] }],
        [
            'two rules on the same thing',
            { game: 'wizard', options: { 'plus-minus-one': true, canadian: true } },
        ],
        [
            'an option it lacks and a player twice',
            { players: ['ann', 'ben', 'ben'], options: { 'no-such-option': true } },
        ],
    ])('is not promised a score by an update where it holds %s', (_, change) => {
        expect(refusedOf(answer(change))).toBe('other');
    });

    it('is not a game with a round refused, or one with nothing refused', () => {
        const refused = answer({ rounds: [{ ...SCORED, out: ['dan'] }] });
        expect(refused.problems).not.toHaveLength(0);
        expect(refusedOf(refused)).toBeNull();
        expect(refusedOf(answer({}))).toBeNull();
    });
});
