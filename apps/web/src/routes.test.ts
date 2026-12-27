import { describe, expect, it } from 'vitest';

import { hrefOf, isUnder, routeAt, ROUTES, rulesOf, titleOf } from './routes.js';

describe('the addresses', () => {
    it('are exact paths that end in a slash, each once', () => {
        for (const { path } of ROUTES) expect(path).toMatch(/^\/([a-z0-9]+(-[a-z0-9]+)*\/)*$/);
        expect(new Set(ROUTES.map(({ path }) => path)).size).toBe(ROUTES.length);
    });

    it('name a game or a player by id in the query, never in the path', () => {
        expect(hrefOf('recap', 'g 1')).toBe('/recap/?id=g+1');
        expect(hrefOf('player', 'p-ann')).toBe('/player/?id=p-ann');
        expect(() => hrefOf('game')).toThrow(/by its id/);
        expect(hrefOf('history')).toBe('/history/');
    });

    it('find a route by its exact path alone', () => {
        expect(routeAt('/players/')?.name).toBe('players');
        expect(routeAt('/players')).toBeNull();
        expect(routeAt('/player/p-ann/')).toBeNull();
        expect(routeAt('/rules/flip-7/')?.name).toBe('rules-flip-7');
        expect(routeAt('/rules/flip-7')).toBeNull();
        expect(routeAt('/rules/bowling/')).toBeNull();
        // A page's own file is served for its address too.
        expect(routeAt('/about/index.html')?.name).toBe('about');
        expect(routeAt('/index.html')?.name).toBe('start');
    });

    it("give a game's rules by its id, under the list of them", () => {
        expect(rulesOf('flip-7')).toBe('/rules/flip-7/');
        expect(() => rulesOf('bowling')).toThrow(/no rules page/);
        expect(isUnder('rules-flip-7', 'rules')).toBe(true);
        expect(isUnder('rules', 'rules')).toBe(false);
        expect(isUnder('about', 'rules')).toBe(false);
    });

    it("title every page but the start with its heading and the app's name", () => {
        expect(titleOf('Game Table Tally')).toBe('Game Table Tally');
        expect(titleOf('Scores')).toBe('Scores, Game Table Tally');
    });
});
