import type { Refused } from '../play/refused.js';

/*
 * What the screens say of a game the rules refuse as a whole, in place of its scores, its winner
 * or a round to enter.
 */

/**
 * Why a game has no scores on this phone, and what to do about it where anything can be done. The
 * words hold on the newest build too, where there is no update. An ordinary update waits a week
 * before the toast offers it, so they send the player to Settings, which has one as soon as it is
 * found.
 */
export const refusedWords = (refused: Refused, gameName: string): string =>
    refused === 'newer'
        ? `This game of ${gameName} uses rules this version of the app does not have. With a connection, open Settings from Play, press Check for updates, then press Update if a newer version is ready.`
        : `This game of ${gameName} cannot be scored, since it was saved in a way its rules do not allow.`;

/** The same in a few words, where the history says who won. */
export const refusedInShort = (refused: Refused): string =>
    refused === 'newer' ? 'Cannot be scored in this version' : 'Cannot be scored';
