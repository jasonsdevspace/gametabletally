import type { Refused } from '../play/refused.js';

/*
 * What the screens say of a game the rules refuse as a whole, in place of its scores, its winner
 * or a round to enter.
 */

/** Why a game has no scores on this phone, and what to do about it where anything can be done. */
export const refusedWords = (refused: Refused, gameName: string): string =>
    refused === 'newer'
        ? `This game of ${gameName} needs a newer version of the app. Open the app with a connection, and choose Update when it is offered.`
        : `This game of ${gameName} cannot be scored.`;

/** The same in a few words, where the history says who won. */
export const refusedInShort = (refused: Refused): string =>
    refused === 'newer' ? 'Needs a newer version of the app' : 'Cannot be scored';
