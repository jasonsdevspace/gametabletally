import { IMPORTANT } from '../src/important.js';
import { hrefOf } from '../src/routes.js';
import { buildGame, hand, playersNamed, saveOnPhone } from './games.js';
import { endTheWait, releasing } from './releasing.js';
import { expect, type Page, test } from './support.js';

/*
 * A new version as the deployed app meets one, in Chromium: a newer worker installs and waits, the
 * round's screen never offers it, the scores page does, and agreeing hands the page to it with one
 * reload and the game as it was. The tests of the offer have its week be over. The last one has the
 * week begin, and an important update pass it.
 */

test.use({ serviceWorkers: 'allow' });

/** A game of Flip 7 with one round saved. */
const inSecondRound = () =>
    buildGame({ game: 'flip-7', players: ['ann', 'ben', 'cat'] }, async (model) => {
        for (const one of [hand([3, 7]), hand([12]), hand([10])]) await model.enter('g-1', one);
        await model.saveRound('g-1');
    });

/**
 * Installs a newer worker beside the one in charge, as a new build's is, and waits until it is
 * waiting. A worker at another address within the same scope is a newer worker.
 */
const installNewer = (page: Page): Promise<void> =>
    page.evaluate(async () => {
        const registration = await navigator.serviceWorker.register('/sw.js?build=2', {
            scope: '/',
        });
        const incoming = registration.installing ?? registration.waiting;
        if (incoming && incoming.state !== 'installed')
            await new Promise<void>((done, fail) => {
                incoming.addEventListener('statechange', () => {
                    if (incoming.state === 'installed') done();
                    if (incoming.state === 'redundant')
                        fail(new Error('The newer worker did not install.'));
                });
            });
    });

/** The worker in charge of the page, by its address. */
const inCharge = (page: Page): Promise<string | null> =>
    page.evaluate(() => navigator.serviceWorker.controller?.scriptURL ?? null);

test("offers a waiting version off the round's screen, and takes it once agreed, with the game as it was", async ({
    page,
}) => {
    await saveOnPhone(page, {
        games: [await inSecondRound()],
        players: playersNamed(['Ann', 'Ben', 'Cat']),
    });
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    // Opened again, so the first worker is in charge of the round's screen and the app watches it.
    await page.goto(hrefOf('game', 'g-1'));
    await page.waitForLoadState('load');
    await expect(page.locator('html')).toHaveAttribute('data-ready', 'true');
    expect(await inCharge(page)).toMatch(/\/sw\.js$/);
    await endTheWait(page);
    await installNewer(page);

    const toast = page.locator('.dk-app-toast');
    const update = toast.getByRole('button', { name: 'Update' });
    await expect(page.getByRole('heading', { level: 1, name: 'Game in play' })).toBeVisible();
    await expect(update).toBeHidden();

    // Followed by keyboard. Chrome wakes the worker in charge 200 milliseconds after a pointer
    // reaches a link, even one that has left the page, and the test can press Update at that very
    // moment. A worker woken as it stops holds the new one back until it has been idle for half a
    // minute, as decision record 8 sets out, and Playwright keeps it from going idle. The third test
    // here follows its link with a pointer.
    await page
        .getByRole('region', { name: 'Actions' })
        .getByRole('link', { name: 'Scores' })
        .press('Enter');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Scores');
    await expect(toast.locator('.dk-toast-message')).toHaveText(
        'A new version of the app is ready.'
    );
    const standings = page.getByRole('list', { name: 'Standings' }).getByRole('listitem');
    await expect(standings).toHaveCount(3);
    const before = await standings.allTextContents();

    let loads = 0;
    page.on('load', () => {
        loads += 1;
    });
    await page.evaluate(() => {
        Object.assign(window, { stayed: true });
    });
    await expect(update).toBeEnabled();
    const reloaded = page.waitForEvent('load');
    await update.click();
    await reloaded;
    await expect(page.locator('html')).toHaveAttribute('data-ready', 'true');
    expect(await inCharge(page)).toMatch(/\/sw\.js\?build=2$/);
    expect(await page.evaluate(() => 'stayed' in window)).toBe(false);
    await expect(page).toHaveURL(new RegExp(`\\${hrefOf('scores', 'g-1').replace('?', '\\?')}$`));
    await expect(standings).toHaveText(before);
    expect(loads).toBe(1);
});

test('tells a second tab the app was updated in the first, and reloads it only once it is hidden', async ({
    page,
    context,
}) => {
    await page.goto('/');
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await page.goto(hrefOf('play'));
    await page.waitForLoadState('load');
    const second = await context.newPage();
    await second.goto(hrefOf('history'));
    await second.waitForLoadState('load');
    for (const tab of [page, second]) {
        await expect(tab.locator('html')).toHaveAttribute('data-ready', 'true');
        expect(await inCharge(tab)).toMatch(/\/sw\.js$/);
    }
    await endTheWait(page);
    await installNewer(page);
    await second.evaluate(() => {
        Object.assign(window, { stayed: true });
    });

    const update = page.locator('.dk-app-toast').getByRole('button', { name: 'Update' });
    await expect(update).toBeEnabled();
    const reloaded = page.waitForEvent('load');
    await update.click();
    await reloaded;

    const notice = second.locator('.dk-app-toast');
    await expect(notice.locator('.dk-toast-message')).toHaveText(
        'The app was updated in another tab. Reload this page to keep scoring.'
    );
    await expect(notice.getByRole('button', { name: 'Reload' })).toBeVisible();
    expect(await second.evaluate(() => 'stayed' in window)).toBe(true);

    // Hidden, as when the visitor switches to the first tab, the second reloads into the new build.
    const hidden = second.waitForEvent('load');
    await second.evaluate(() => {
        Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
        document.dispatchEvent(new Event('visibilitychange'));
    });
    await hidden;
    expect(await second.evaluate(() => 'stayed' in window)).toBe(false);
    expect(await inCharge(second)).toMatch(/\/sw\.js\?build=2$/);
});

test('takes a waiting version at once where the worker in charge had stopped and a link was pressed', async ({
    page,
    context,
}) => {
    await page.goto('/');
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await page.goto(hrefOf('play'));
    await page.waitForLoadState('load');
    await expect(page.locator('html')).toHaveAttribute('data-ready', 'true');
    await endTheWait(page);
    await installNewer(page);

    // Chrome stops a worker left idle for half a minute, so the test stops it rather than waits.
    const devtools = await context.newCDPSession(page);
    const running = new Map<string, string>();
    let first = '';
    devtools.on('ServiceWorker.workerVersionUpdated', ({ versions }) => {
        for (const { versionId, scriptURL, status, runningStatus } of versions) {
            if (scriptURL.endsWith('/sw.js') && status === 'activated') first = versionId;
            running.set(versionId, runningStatus);
        }
    });
    await devtools.send('ServiceWorker.enable');
    await expect.poll(() => running.get(first)).toBe('running');
    await devtools.send('ServiceWorker.stopWorker', { versionId: first });
    await expect.poll(() => running.get(first)).toBe('stopped');

    // A pointer on a link has Chrome start the worker and hold it there, not yet running.
    await page.getByRole('link', { name: 'History' }).first().click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('History');
    await expect.poll(() => running.get(first)).toBe('starting');

    const update = page.locator('.dk-app-toast').getByRole('button', { name: 'Update' });
    const reloaded = page.waitForEvent('load', { timeout: 10_000 });
    await update.click();
    await reloaded;
    expect(await inCharge(page)).toMatch(/\/sw\.js\?build=2$/);
});

/** Has the browser look for a newer build, and waits until its worker has said what it holds. */
const findNewer = (page: Page): Promise<unknown> =>
    page.evaluate(async () => {
        const registration = await navigator.serviceWorker.ready;
        const before = registration.waiting;
        await registration.update();
        const installed = async (): Promise<ServiceWorker> => {
            const { waiting } = registration;
            if (waiting && waiting !== before) return waiting;
            await new Promise((next) => setTimeout(next, 50));
            return installed();
        };
        const worker = await installed();
        // The page asked before this, so by this answer it has had its own.
        return new Promise((resolve) => {
            const { port1, port2 } = new MessageChannel();
            port1.onmessage = ({ data }) => {
                resolve(data);
            };
            worker.postMessage('version', [port2]);
        });
    });

test('waits a week after an update taken by closing every page, and offers an important one at once', async ({
    page,
    context,
    baseURL,
}) => {
    const site = await releasing(baseURL ?? '');
    try {
        const play = `${site.origin}${hrefOf('play')}`;
        const buildOf = (at: Page) => at.locator('html').getAttribute('data-build');
        const offer = (at: Page) => at.locator('.dk-toast[data-shown] .dk-toast-message');
        await page.goto(play);
        await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
        await page.goto(play);
        await expect(page.locator('html')).toHaveAttribute('data-ready', 'true');
        const first = await buildOf(page);
        if (!first) throw new Error('The page names no build.');
        /** Releases a build as the last one was but for its version and how important it is. */
        const release = (from: string, to: string, important = IMPORTANT) => {
            site.release(
                (worker) => {
                    const changed = worker
                        .replaceAll(from, to)
                        .replace(/important: ?\d+/, `important:${String(important)}`);
                    expect(changed).toContain(to);
                    return changed;
                },
                (html) => html.replaceAll(from, to)
            );
        };

        await endTheWait(page);
        release(first, 'bbbbbbbbbbbb');
        expect(await findNewer(page)).toMatchObject({ important: IMPORTANT });
        await expect(offer(page)).toHaveText('A new version of the app is ready.');

        // Closed with the app, the older build gives way to the newer one, whose week begins.
        await page.close();
        const second = await context.newPage();
        await expect
            .poll(async () => {
                await second.goto(play);
                return buildOf(second);
            })
            .toBe('bbbbbbbbbbbb');
        await expect(second.locator('html')).toHaveAttribute('data-ready', 'true');
        release('bbbbbbbbbbbb', 'cccccccccccc');
        await findNewer(second);
        await second.getByRole('link', { name: 'History', exact: true }).press('Enter');
        await expect(second.getByRole('heading', { level: 1 })).toHaveText('History');
        await expect(offer(second)).toHaveCount(0);

        release('cccccccccccc', 'dddddddddddd', IMPORTANT + 1);
        expect(await findNewer(second)).toMatchObject({ important: IMPORTANT + 1 });
        await expect(offer(second)).toHaveText('A new version of the app is ready.');
    } finally {
        site.close();
    }
});
