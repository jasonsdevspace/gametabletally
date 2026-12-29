import type { Refused } from '../play/refused.js';

/*
 * What the screens say of a game the rules refuse as a whole, in place of its scores, its winner
 * or a round to enter.
 */

/**
 * Why a game has no scores on this phone, and what to do about it where anything can be done. The
 * words hold on the newest build and with no connection too, where no update is offered. An update
 * is looked for as the app is opened or shown again, and a waiting one is not offered on the
 * game's own screen, so they send the player to the Play screen for it.
 */
export const refusedWords = (refused: Refused, gameName: string): string =>
    refused === 'newer'
        ? `This game of ${gameName} uses rules this version of the app does not have. Open the app again with a connection, and press Update if the Play screen offers it.`
        : `This game of ${gameName} cannot be scored, since it was saved in a way its rules do not allow.`;

/** The same in a few words, where the history says who won. */
export const refusedInShort = (refused: Refused): string =>
    refused === 'newer' ? 'Cannot be scored in this version' : 'Cannot be scored';
