import { hrefOf, type RouteName } from '../src/routes.js';
import type { SavedGame, SavedPlayer } from '../src/store/format.js';
import { audit, buildGame, expect, seed, test } from './support.js';

/*
 * A game played with rules this build does not have, as one restored from a phone with a newer
 * build is: every screen says so within a phone's width, and passes axe.
 */

const player = (name: string): SavedPlayer => ({
    id: name.toLowerCase(),
    name,
    added: '2026-11-01T10:00:00Z',
    removed: false,
});

const NEWER = /uses rules this version of the app does not have|^Cannot be scored in this version$/;

const build = async (finished: boolean): Promise<SavedGame> => {
    const game = await buildGame({
        id: 'g-newer',
        game: 'flip-7',
        rules: 1,
        options: {},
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
        await page.goto('/');
        await seed(page, [await build(finished)], [player('Ann'), player('Ben'), player('Cat')]);
        await page.goto(
            route === 'play' || route === 'history' ? hrefOf(route) : hrefOf(route, 'g-newer')
        );
        await expect(page.getByRole('main').getByText(NEWER)).toBeVisible();
        await audit(page);
        const [wide, room] = await page.evaluate(() => [
            document.documentElement.scrollWidth,
            document.documentElement.clientWidth,
        ]);
        expect(wide).toBeLessThanOrEqual(room);
    });
