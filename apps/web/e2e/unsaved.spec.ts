import type { SavedGame } from '../src/store/format.js';
import { audit, expect, seed, test } from './support.js';

/*
 * A save the phone refuses, in a browser, where the alert that says so comes at the end of a
 * round's keys and the screen scrolls under the dock.
 */

const PLAYERS = ['Ann', 'Ben', 'Cat'].map((name) => ({
    id: name.toLowerCase(),
    name,
    added: '2026-11-01T10:00:00Z',
    removed: false,
}));

const GAME: SavedGame = {
    id: 'g-1',
    game: 'flip-7',
    rules: 1,
    options: {},
    players: PLAYERS.map(({ id }) => id),
    rounds: [],
    draft: { index: 0, round: { entries: {}, out: [] }, step: { part: 'entry', player: 'ann' } },
    started: '2026-11-14T10:00:00Z',
    changed: '2026-11-14T10:00:00Z',
};

test('brings Try again into view on a small phone as a save is refused, and saves from it', async ({
    page,
}) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('/');
    await seed(page, [GAME], PLAYERS);
    await page.goto('/game/?id=g-1');
    await expect(page.locator('html')).toHaveAttribute('data-ready', 'true');
    const next = page.getByRole('button', { name: 'Next: Ben' });
    await expect(next).toBeVisible();
    await page.evaluate(() => {
        const put = Object.getOwnPropertyDescriptor(IDBObjectStore.prototype, 'put');
        IDBObjectStore.prototype.put = () => {
            throw new DOMException('Encountered full disk.', 'QuotaExceededError');
        };
        addEventListener('room-again', () => {
            if (put) Object.defineProperty(IDBObjectStore.prototype, 'put', put);
        });
    });
    await next.click();
    const again = page.getByRole('button', { name: 'Try again' });
    await expect(again).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('main')).not.toContainText('full disk');
    await audit(page);
    await page.evaluate(() => {
        dispatchEvent(new Event('room-again'));
    });
    // The dock covers what is under it, so a press lands only where the button can be reached.
    await again.click();
    await expect(again).toHaveCount(0);
    await expect(page.getByRole('main')).toBeFocused();
    await page.reload();
    await expect(page.getByRole('button', { name: 'Next: Cat' })).toBeVisible();
});
