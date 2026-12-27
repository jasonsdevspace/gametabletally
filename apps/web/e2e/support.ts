import AxeBuilder from '@axe-core/playwright';
import {
    type BrowserContext,
    expect,
    type Locator,
    type Page,
    test as base,
} from '@playwright/test';
import { IDBFactory } from 'fake-indexeddb';

import { openPlay } from '../src/play/play.js';
import { FORMAT_VERSION, type SavedGame, type SavedPlayer } from '../src/store/format.js';
import { DATABASE, GAMES, openStore, PLAYERS, SCHEMA } from '../src/store/store.js';

/*
 * What the browser tests share: the test itself, which fails when a page throws, an axe audit that
 * names what it found, a check of every control's target size, and a way to seed the browser's
 * database with a game built by the app's own model, so a test of a later screen starts where it
 * needs to.
 */

export { expect };
export type { Page };

/** What a test says about the errors its pages throw. */
export interface PageErrors {
    /**
     * Names an error the test makes a page throw on purpose, by its message, so that error is let
     * through and every other still fails the test. The test fails if no such error was thrown.
     */
    expect: (message: RegExp) => void;
}

/** What the guard does with why it fails a test: it throws it, unless a test of it listens. */
export type PageErrorsReport = (message: string) => void;

/** The browser contexts watched for the test a worker runs, and the errors their pages threw. */
interface Watched {
    contexts: Set<BrowserContext>;
    thrown: { message: string; stack: string }[];
}

/** What the worker's one running test watches, and nothing between tests. */
let watched: Watched | undefined;

/** Hears every uncaught error from any page of the context, its pages opened later among them. */
const watch = (context: BrowserContext): void => {
    const into = watched;
    if (!into || into.contexts.has(context)) return;
    into.contexts.add(context);
    context.on('weberror', (webError) => {
        const { message, stack } = webError.error();
        into.thrown.push({ message, stack: stack ?? message });
    });
};

/**
 * Lets every open page of the context draw its next frame and run the tasks due by then, so an
 * error the test set off just before it ended, in a handler's timer, a frame or a rejected promise,
 * is heard before the guard looks. A timer set to run later than that is past the test.
 */
const settle = async (context: BrowserContext): Promise<void> => {
    await Promise.all(
        context.pages().map((page) =>
            page
                .evaluate(
                    () =>
                        new Promise<void>((done) => {
                            const next = () => setTimeout(done);
                            // A hidden page draws no frames.
                            if (document.visibilityState === 'visible') requestAnimationFrame(next);
                            else next();
                        })
                )
                // A page that closes or moves on meanwhile has nothing left to run.
                .catch(() => undefined)
        )
    );
};

/**
 * The test every spec runs, with a guard on every page: an uncaught error thrown by any page of any
 * browser context the test opens, the test's own or one it makes, fails the test once it has run,
 * naming the error's message. Without it, a test held up by the error says only that a locator ran
 * out of time. A test that opens no page starts no browser for the guard.
 */
export const test = base.extend<{ pageErrors: PageErrors; pageErrorsReport: PageErrorsReport }>({
    pageErrorsReport: [
        // eslint-disable-next-line no-empty-pattern -- The runner reads what a fixture needs here.
        async ({}, use) => {
            await use((message) => {
                throw new Error(message);
            });
        },
        { scope: 'test' },
    ],
    pageErrors: [
        async ({ pageErrorsReport }, use, testInfo) => {
            const expected: RegExp[] = [];
            const into: Watched = { contexts: new Set(), thrown: [] };
            watched = into;
            // The test's own failure is caught by the runner, so this goes on once it has run.
            await use({
                // Without the global and sticky flags, so a pattern matches the same each time.
                expect: (message) =>
                    expected.push(new RegExp(message.source, message.flags.replace(/[gy]/g, ''))),
            });
            watched = undefined;
            // A test that skipped itself as it ran asks for no verdict.
            if (testInfo.status === 'skipped') return;
            // A pattern names an error by its message, and the report gives each error's stack.
            const unexpected = into.thrown.filter(
                ({ message }) => !expected.some((named) => named.test(message))
            );
            // A test that failed before its page could throw has said why already.
            const missing =
                testInfo.status === 'passed'
                    ? expected.filter(
                          (named) => !into.thrown.some(({ message }) => named.test(message))
                      )
                    : [];
            const said: string[] = [];
            if (unexpected.length > 0) {
                const stacks = unexpected.map(({ stack }) => stack).join('\n');
                said.push(`A page threw an error the test did not expect:\n${stacks}`);
            }
            if (missing.length > 0)
                said.push(`No page threw the error the test expected:\n${missing.join('\n')}`);
            if (said.length > 0) pageErrorsReport(said.join('\n\n'));
        },
        { auto: true },
    ],
    // The test's own context names the guard so it is set up after it and closed before it looks,
    // and its pages run their last tasks while they are still open. A page with scripts turned off
    // runs no task, and throws nothing either. A test that has failed, timed out or skipped itself
    // has its verdict, and a page stuck in it would only add a wait. A context the test opens
    // itself is heard until it closes, with no last tasks run.
    context: [
        async ({ context, javaScriptEnabled, pageErrors }, use, testInfo) => {
            watch(context);
            await use(context);
            if (javaScriptEnabled !== false && testInfo.status === 'passed') await settle(context);
            // Named above only for the order.
            void pageErrors;
        },
        { scope: 'test' },
    ],
    // Every context the test opens itself is watched as well, from the browser that makes it.
    browser: [
        async ({ browser }, use) => {
            browser.on('context', watch);
            await use(browser);
        },
        { scope: 'worker' },
    ],
});

/** Waits for the page's fonts, so nothing is measured before its text has its final size. */
export const fontsReady = (page: Page): Promise<unknown> =>
    page.evaluate(() => document.fonts.ready);

/**
 * Doubles the root's text size, as a reader who raises only the text size in the browser does, and
 * waits until what is measured has grown with it, so nothing is measured before the new size lands.
 */
export const doubleTheText = async (
    page: Page,
    measured: Locator,
    side: 'width' | 'height'
): Promise<void> => {
    await fontsReady(page);
    const size = async () => (await measured.boundingBox())?.[side] ?? 0;
    const before = await size();
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    await expect.poll(async () => (await size()) / before).toBeGreaterThan(1.9);
};

/** The words of an element that are drawn on more than one line, broken inside. */
export const splitWords = (element: Locator): Promise<string[]> =>
    element.evaluate((node) => {
        const text = document.createTreeWalker(node, NodeFilter.SHOW_TEXT).nextNode();
        if (!text) return ['no words'];
        return [...(text.textContent ?? '').matchAll(/\S+/g)].flatMap(({ 0: word, index }) => {
            const range = document.createRange();
            range.setStart(text, index);
            range.setEnd(text, index + word.length);
            return new Set([...range.getClientRects()].map(({ top }) => Math.round(top))).size > 1
                ? [word]
                : [];
        });
    });

/**
 * Audits the page as it stands with axe, and fails naming each rule broken and the elements that
 * break it.
 */
export const audit = async (page: Page): Promise<void> => {
    // Contrast for large text depends on its size, so the fonts are in before axe measures.
    await fontsReady(page);
    const results = await new AxeBuilder({ page }).analyze();
    expect(
        results.violations.map(
            (violation) =>
                `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`
        )
    ).toEqual([]);
};

/** The least a control's target may measure, in CSS pixels, by WCAG 2.5.8. */
const TARGET = 24;

/**
 * Every control on the page that misses WCAG 2.5.8's target size, each named by its text, so a
 * failure says which. A control passes when it is at least 24 by 24 pixels. One smaller passes
 * when a circle 24 pixels across, around its center, meets no other control and no other small
 * control's circle. A region that takes focus only to scroll, such as the frame's body, is left
 * out when it holds controls, since it holds them rather than standing beside them. A link set
 * inline within a sentence is left out, as the rule leaves it, and so is a control drawn at a
 * single pixel until it has focus, such as a skip link.
 */
export const smallTargets = async (page: Page): Promise<string[]> => {
    await fontsReady(page);
    return page.evaluate((least) => {
        const controls = [
            ...document.querySelectorAll<HTMLElement>(
                'a[href], button, input, select, textarea, summary, [role="button"], [tabindex]:not([tabindex="-1"])'
            ),
        ].filter((control) => {
            // A region that takes focus only so it can be scrolled, such as the frame's body,
            // holds controls rather than being one beside them.
            if (
                !control.matches(
                    'a[href], button, input, select, textarea, summary, [role="button"]'
                ) &&
                control.querySelector('a[href], button, input, select, textarea, summary')
            )
                return false;
            const box = control.getBoundingClientRect();
            return control.getClientRects().length > 0 && box.width > 1 && box.height > 1;
        });
        const boxes = controls.map((control) => control.getBoundingClientRect());
        const centers = boxes.map(
            (box) => [box.x + box.width / 2, box.y + box.height / 2] as const
        );
        const small = boxes.map((box) => box.width < least || box.height < least);
        /** How far a point is from the nearest edge of a box, nothing when it is inside. */
        const gap = (box: DOMRect, x: number, y: number) =>
            Math.hypot(
                Math.max(box.left - x, 0, x - box.right),
                Math.max(box.top - y, 0, y - box.bottom)
            );
        /** Whether a link is set inline among the words of a sentence. */
        const inSentence = (control: HTMLElement) =>
            control.tagName === 'A' &&
            getComputedStyle(control).display === 'inline' &&
            [...(control.parentElement?.childNodes ?? [])].some(
                (node) => node.nodeType === Node.TEXT_NODE && (node.textContent ?? '').trim() !== ''
            );
        return controls.flatMap((control, at) => {
            const center = centers[at];
            if (!center || !small[at] || inSentence(control)) return [];
            const [x, y] = center;
            const crowded = boxes.some((other, near) => {
                if (near === at) return false;
                if (gap(other, x, y) < least / 2) return true;
                const [ox, oy] = centers[near] ?? [Number.NaN, Number.NaN];
                return small[near] === true && Math.hypot(ox - x, oy - y) < least;
            });
            return crowded ? [(control.textContent || control.outerHTML).trim().slice(0, 40)] : [];
        });
    }, TARGET);
};

/**
 * A clock that moves on a second at each reading from a fixed start, so a seeded game's dates are
 * fixed.
 */
const fixedClock = () => {
    let at = Date.parse('2026-11-14T10:00:00Z');
    return () => {
        at += 1000;
        return new Date(at).toISOString();
    };
};

/**
 * A game built by the app's own model, as the steps given leave it: a new game is started and
 * handed to `play`, which drives it, and what the model saved is returned.
 */
export const buildGame = async (
    game: Parameters<ReturnType<typeof openPlay>['start']>[0],
    play: (model: ReturnType<typeof openPlay>) => Promise<void> = () => Promise.resolve()
): Promise<SavedGame> => {
    const store = await openStore(new IDBFactory(), 'seed');
    // Built outside the browser, where nothing is counted.
    const model = openPlay(store, fixedClock(), undefined, () => undefined);
    await model.start(game);
    await play(model);
    const built = await store.game(game.id);
    store.close();
    if (!built) throw new Error(`The model saved no game ${game.id}.`);
    return built;
};

/**
 * Writes games, and the players they name, into the browser's database for the page's origin, as
 * the app's store keeps them, making the database first where the app has not yet. The page has
 * to be on the app's origin.
 */
export const seed = async (
    page: Page,
    games: readonly SavedGame[],
    players: readonly SavedPlayer[] = []
): Promise<void> => {
    await page.evaluate(
        ({ name, version, schema, records }) =>
            new Promise<void>((resolve, reject) => {
                const opening = indexedDB.open(name, version);
                opening.onupgradeneeded = () => {
                    // The app's own schema, so a database seeded first is the one the app makes.
                    for (const { name: kind, keyPath } of schema)
                        if (!opening.result.objectStoreNames.contains(kind))
                            opening.result.createObjectStore(kind, { keyPath });
                };
                opening.onerror = () => {
                    reject(opening.error ?? new Error('The database could not be opened.'));
                };
                opening.onsuccess = () => {
                    const database = opening.result;
                    const writing = database.transaction(
                        records.map(([kind]) => kind),
                        'readwrite'
                    );
                    for (const [kind, rows] of records)
                        for (const row of rows) writing.objectStore(kind).put(row);
                    writing.oncomplete = () => {
                        database.close();
                        resolve();
                    };
                    writing.onerror = () => {
                        reject(
                            writing.error ?? new Error('The games and players were not seeded.')
                        );
                    };
                };
            }),
        {
            name: DATABASE,
            version: FORMAT_VERSION,
            schema: SCHEMA,
            records: [
                [GAMES, games],
                [PLAYERS, players],
            ] as const,
        }
    );
};

/** The status line every screen speaks on, drawn once for the whole app, apart from any toast's. */
export const appLine = (page: Page): Locator => page.locator('#root > div[role="log"]');

/**
 * The messages on the app's status line, each in an element of its own, so a test holds the whole
 * list. The kit keeps words another part said in the same moment, so the line can hold two.
 */
export const messages = (page: Page): Locator => appLine(page).locator(':scope > *');

/**
 * Records every message the app's status line adds from now on, in the order added, and gives a
 * function that reads them, so a test holds all that was said rather than what is on the line at
 * one moment.
 */
export const recordLine = async (page: Page) => {
    await appLine(page).evaluate((line) => {
        const added: string[] = [];
        new MutationObserver((changes) => {
            for (const change of changes)
                for (const node of change.addedNodes) added.push(node.textContent ?? '');
        }).observe(line, { childList: true });
        Object.assign(window, { saidOnLine: added });
    });
    return () =>
        page.evaluate(() => {
            const added: unknown = Reflect.get(window, 'saidOnLine');
            return Array.isArray(added) ? added.map(String) : [];
        });
};
