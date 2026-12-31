import { compareInstants, type SavedGame, type SavedPlayer } from '../store/format.js';
import { byAdded } from '../store/store.js';

/**
 * The saved players as a new game offers them: the ones of late first, so the usual table is a few
 * taps from the top, and past a dozen the rest apart, A to Z.
 */

/** How many players are offered before the rest are put apart: a full table and some guests. */
const OF_LATE = 12;

/**
 * What the screen offers, set as the players are read and not as they are seated, so no name moves
 * from one group to the other under a finger.
 */
export interface Offered {
    /** Every player, the removed ones among them, the ones of late first. */
    readonly players: readonly SavedPlayer[];
    /** The ids of the players put apart from the ones of late. */
    readonly rest: ReadonlySet<string>;
}

/**
 * Puts the players in order by the later of when they last started a game and when they were added,
 * so one just added is not buried. Those level on it are in their seats' order in that game, so the
 * last table can be tapped in from first to last.
 */
export const offeredOf = (
    players: readonly SavedPlayer[],
    games: readonly SavedGame[]
): Offered => {
    const late = new Map(players.map(({ id, added }) => [id, { at: added, seat: 0 }]));
    for (const { players: seats, started } of games)
        for (const [seat, id] of seats.entries()) {
            const before = late.get(id);
            if (before && compareInstants(started, before.at) >= 0)
                late.set(id, { at: started, seat });
        }
    const inOrder = [...players].sort((first, second) => {
        const [one, other] = [late.get(first.id), late.get(second.id)];
        if (!one || !other) return 0;
        return compareInstants(other.at, one.at) || one.seat - other.seat || byAdded(first, second);
    });
    const rest = inOrder.filter(({ removed }) => !removed).slice(OF_LATE);
    return { players: inOrder, rest: new Set(rest.map(({ id }) => id)) };
};
