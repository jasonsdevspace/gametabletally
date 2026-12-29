import { openSaved, playersNamed, savedGame } from './games.js';
import { audit, expect, test } from './support.js';

/*
 * A save the phone refuses, in a browser, where the alert that says so comes at the end of a
 * round's keys and the screen scrolls under the dock.
 */

const PLAYERS = playersNamed(['Ann', 'Ben', 'Cat']);

const GAME = savedGame({
    game: 'flip-7',
    players: PLAYERS.map(({ id }) => id),
    draft: { index: 0, round: { entries: {}, out: [] }, step: { part: 'entry', player: 'ann' } },
});

test('brings Try again into view on a small phone as a save is refused, and saves from it', async ({
    page,
}) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await openSaved(page, '/game/?id=g-1', { games: [GAME], players: PLAYERS });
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
