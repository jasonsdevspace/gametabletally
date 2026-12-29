import type { ProblemCode, ScoreResult } from '@gametabletally/scoring';

/**
 * Why the rules take nothing of a game: `newer` where it was played with a game, rules, an option
 * or a value this build does not hold and a newer one may, and `other` for any other reason.
 */
export type Refused = 'newer' | 'other';

/** The reasons a newer build of the app can answer. */
const NEWER: ReadonlySet<ProblemCode> = new Set<ProblemCode>([
    'unknown-game',
    'unknown-rules',
    'unknown-option',
    'value-not-allowed',
]);

/**
 * Whether the rules refused a game as a whole, which leaves it with no scores, no turn and no
 * winner, however many rounds it holds, or null for a game they take. A game with only a round
 * refused is one they take. A game refused for a newer option and for its players too is `other`,
 * since no update would score it.
 */
export const refusedOf = ({ problems }: Pick<ScoreResult, 'problems'>): Refused | null => {
    const whole = problems.filter(({ round }) => round === null);
    if (whole.length === 0) return null;
    return whole.every(({ code }) => NEWER.has(code)) ? 'newer' : 'other';
};
