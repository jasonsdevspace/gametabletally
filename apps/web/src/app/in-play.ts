import { GAMES } from '@gametabletally/scoring';

import type { GameInPlay } from '../play/play.js';
import type { Refused } from '../play/refused.js';
import { knowsGame } from '../play/steps.js';
import { listOf } from '../website/games.js';
import { nameIn } from './opened-game.js';

/**
 * A game the start screen lists: its name, the round it is at and whose turn it is, in words, to
 * continue or discard, or why the rules refuse it, to discard alone.
 */
export interface Continuing {
    readonly id: string;
    /** Which game it is, by the scoring package's id. */
    readonly game: string;
    /** The game's name, as the scoring package gives it. */
    readonly name: string;
    /** Why the rules take nothing of it, so it cannot be continued, or null for a game they score. */
    readonly refused: Refused | null;
    /** The players, in seat order, in words. */
    readonly players: string;
    /** The round being entered, counted from one. */
    readonly round: number;
    /** Whose turn it is, or what the round waits on, as a sentence. */
    readonly turn: string;
    /** The saved round opened to change, from 0, which is let go rather than the game, or null. */
    readonly changing: number | null;
}

/** A game's name, as the scoring package gives it, or its id for a game the package does not know. */
export const gameNameOf = (game: string): string =>
    GAMES.find(({ id }) => id === game)?.name ?? game;

/**
 * Whether the app knows the steps of a round of the game, which stands for having a screen to enter
 * one. A test starts every game the scoring package holds and finds that screen.
 */
export const canEnter = (game: string): boolean => knowsGame(game);

/**
 * What the round being entered waits on, in a sentence: whose score is next, the bids or the
 * tricks of a Wizard round, which are entered for every player on one screen, who ended a Skyjo
 * round, or a round whose every score is in, which the rules take or refuse.
 */
export const turnOf = (game: GameInPlay, names: ReadonlyMap<string, string>): string => {
    const { draft } = game;
    if (draft === null) return 'The next round has not started.';
    const { step } = draft;
    if (step === null)
        return draft.ready
            ? 'Every score is in. The round is ready to save.'
            : 'Every score is in. Check the round before saving it.';
    if (step.player === null || step.part === 'ender') return 'Next, say who ended the round.';
    if (step.part === 'bid') return 'The bids are next.';
    if (step.part === 'tricks') return 'The tricks are next.';
    const name = names.get(step.player);
    return `${name === undefined ? "Another player's" : `${name}'s`} score is next.`;
};

/**
 * Every game in play, in the start screen's words, last changed first: each game the rules have
 * not ended, and each finished game with a round opened to change, which is in play until it is
 * saved or let go. A game the rules refuse is among them while its record holds a round being
 * entered, and in the history otherwise, since no rules say whether it is over.
 */
export const inPlayOf = (
    games: readonly GameInPlay[],
    names: ReadonlyMap<string, string>
): Continuing[] =>
    games
        .filter(({ result, refused, draft, saved }) =>
            refused === null
                ? result.state === 'in-play' ||
                  (draft !== null && draft.index < saved.rounds.length)
                : saved.draft !== null
        )
        .map((game) => ({
            id: game.saved.id,
            game: game.saved.game,
            name: gameNameOf(game.saved.game),
            refused: game.refused,
            players: listOf(
                game.saved.players.map((one) => nameIn(names, one)),
                'and'
            ),
            // A game the rules refuse has only the round its record holds.
            round: ((game.draft ?? game.saved.draft)?.index ?? game.saved.rounds.length) + 1,
            turn: turnOf(game, names),
            changing:
                game.draft !== null && game.draft.index < game.saved.rounds.length
                    ? game.draft.index
                    : null,
        }));
