import type { SavedGame } from '../src/store/format.js';
import { audit, expect, type Page, seed, test } from './support.js';

/*
 * A save the phone refuses, in a browser, where a card tapped saves the round and the next tap may
 * already be on its way. So the dock says it, in view, and no card moves as it comes or goes.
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

/** Where each card's key stands on the screen, but for the 10, which sinks as it is pressed. */
const cards = (page: Page) =>
    page
        .getByRole('main')
        .locator('button[aria-pressed]')
        .filter({ hasNotText: /^10\b/ })
        .evaluateAll((keys) =>
            keys.map((key) => {
                const { x, y, width, height } = key.getBoundingClientRect();
                return { x, y, width, height };
            })
        );

for (const [width, height] of [
    [320, 568],
    [390, 844],
] as const)
    test(`says in the dock that a card was not saved, and moves no card, at ${String(width)} by ${String(height)}`, async ({
        page,
    }) => {
        await page.setViewportSize({ width, height });
        await page.goto('/');
        await seed(page, [GAME], PLAYERS);
        await page.goto('/game/?id=g-1');
        await expect(page.locator('html')).toHaveAttribute('data-ready', 'true');
        await page.evaluate(() => {
            const put = Object.getOwnPropertyDescriptor(IDBObjectStore.prototype, 'put');
            IDBObjectStore.prototype.put = () => {
                throw new DOMException('Encountered full disk.', 'QuotaExceededError');
            };
            addEventListener('room-again', () => {
                if (put) Object.defineProperty(IDBObjectStore.prototype, 'put', put);
            });
        });
        const card = page.getByRole('main').getByRole('button', { name: /^10\b/ });
        await card.scrollIntoViewIfNeeded();
        const before = await cards(page);
        expect(before.length).toBeGreaterThan(0);
        await card.click();
        const again = page.getByRole('button', { name: 'Try again' });
        await expect(again).toBeInViewport({ ratio: 1 });
        await expect(page.getByRole('alert')).toBeInViewport({ ratio: 1 });
        await expect(page.getByRole('alert')).toContainText('could not be saved on this phone');
        await expect(page.locator('body')).not.toContainText('full disk');
        expect(await cards(page)).toEqual(before);
        await audit(page);
        await page.evaluate(() => {
            dispatchEvent(new Event('room-again'));
        });
        await again.click();
        await expect(again).toHaveCount(0);
        await expect(page.getByRole('main')).toBeFocused();
        expect(await cards(page)).toEqual(before);
        await page.reload();
        await expect(card).toHaveAttribute('aria-pressed', 'true');
    });
