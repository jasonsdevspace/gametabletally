import { describe, expect, it } from 'vitest';

import { offeredOf } from './offered.js';
import { player, savedGame } from './saved-games.testing.js';

/* The order a new game offers the saved players in, and who is put apart from it. */

const day = (at: number) => `2026-11-${String(at).padStart(2, '0')}T10:00:00Z`;
const added = (id: string, at: number, removed = false) =>
    player(id, id, { added: day(at), removed });
const game = (id: string, at: number, players: readonly string[]) =>
    savedGame({ id, game: 'skyjo', players, started: day(at) });
const ids = ({ players }: ReturnType<typeof offeredOf>) => players.map(({ id }) => id);

describe('the players a new game offers', () => {
    it("starts with the last game's players in their seats, whatever order the games are read in", () => {
        const players = ['ann', 'ben', 'cat', 'dan'].map((id) => added(id, 1));
        const games = [game('g-2', 9, ['dan', 'ben']), game('g-1', 5, ['cat', 'ann', 'ben'])];
        for (const read of [games, games.toReversed()])
            expect(ids(offeredOf(players, read))).toEqual(['dan', 'ben', 'cat', 'ann']);
    });

    it('puts a player just added before the ones who played before that', () => {
        const players = [added('ann', 1), added('ben', 1), added('new', 7)];
        const read = offeredOf(players, [game('g-1', 5, ['ben', 'ann'])]);
        expect(ids(read)).toEqual(['new', 'ben', 'ann']);
    });

    it('puts apart everyone past the first 12, and counts no removed player among them', () => {
        const players = Array.from({ length: 14 }, (_, at) => added(`p${String(at)}`, 20 - at));
        expect(offeredOf(players.slice(0, 12), []).rest.size).toBe(0);
        expect([...offeredOf(players, []).rest]).toEqual(['p12', 'p13']);
        const one = players.map((each, at) => (at === 0 ? { ...each, removed: true } : each));
        expect([...offeredOf(one, []).rest]).toEqual(['p13']);
    });
});
