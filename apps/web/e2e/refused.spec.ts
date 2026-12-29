import { hrefOf, type RouteName } from '../src/routes.js';
import type { SavedGame } from '../src/store/format.js';
import { buildGame, openSaved, playersNamed } from './games.js';
import { audit, expect, test } from './support.js';

/*
 * A game played with rules this build does not have, as one restored from a phone with a newer
 * build is: every screen says so within a phone's width, and passes axe.
 */

const NEWER = /uses rules this version of the app does not have|^Cannot be scored in this version$/;

const build = async (finished: boolean): Promise<SavedGame> => {
    const game = await buildGame({
        id: 'g-newer',
        game: 'flip-7',
        players: ['ann', 'ben', 'cat'],
    });
    return { ...game, rules: 99, draft: finished ? null : game.draft };
};

const SCREENS: readonly (readonly [RouteName, boolean])[] = [
    ['play', false],
    ['game', false],
    ['scores', false],
    ['recap', false],
    ['history', true],
    ['game', true],
    ['recap', true],
];

for (const [route, finished] of SCREENS)
    test(`says on ${route} that a ${finished ? 'finished ' : ''}game cannot be scored in this version`, async ({
        page,
    }) => {
        await openSaved(
            page,
            route === 'play' || route === 'history' ? hrefOf(route) : hrefOf(route, 'g-newer'),
            { games: [await build(finished)], players: playersNamed(['Ann', 'Ben', 'Cat']) }
        );
        await expect(page.getByRole('main').getByText(NEWER)).toBeVisible();
        await audit(page);
        const [wide, room] = await page.evaluate(() => [
            document.documentElement.scrollWidth,
            document.documentElement.clientWidth,
        ]);
        expect(wide).toBeLessThanOrEqual(room);
    });
