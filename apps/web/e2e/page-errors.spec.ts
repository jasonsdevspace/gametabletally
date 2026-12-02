import { expect, type Page, test as guarded } from './support.js';

/*
 * The guard every test runs with: a test whose page throws an error it did not name fails with the
 * error's message, and a test that names an error no page threw fails too. Where a test here is
 * one the guard fails, the guard's message is caught and matched instead, so the test passes only
 * when the guard failed it and said why.
 */

const test = guarded.extend<{ guardSays: RegExp | undefined }>({
    guardSays: [undefined, { option: true }],
    pageErrorsReport: [
        async ({ pageErrorsReport, guardSays }, use) => {
            if (!guardSays) {
                await use(pageErrorsReport);
                return;
            }
            const said: string[] = [];
            await use((message) => said.push(message));
            expect(said.join('\n'), 'what the guard said').toMatch(guardSays);
        },
        { scope: 'test' },
    ],
});

/** Has the page throw an uncaught error with the message given, and waits until it has. */
const throwOnPage = async (page: Page, message: string): Promise<void> => {
    await Promise.all([
        page.waitForEvent('pageerror'),
        page.evaluate((text) => {
            setTimeout(() => {
                throw new Error(text);
            });
        }, message),
    ]);
};

test.describe('an error the test did not name', () => {
    test.use({
        guardSays:
            /^A page threw an error the test did not expect:\nError: Thrown on purpose\n\s+at /,
    });

    test('fails a test whose page throws it', async ({ page }) => {
        await page.goto('/');
        await throwOnPage(page, 'Thrown on purpose');
    });

    test('fails a test whose page in a context it opened throws it', async ({ browser }) => {
        const other = await browser.newContext();
        try {
            const opened = await other.newPage();
            await opened.goto('/');
            await throwOnPage(opened, 'Thrown on purpose');
        } finally {
            await other.close();
        }
    });
});

test('lets through an error the test names', async ({ page, pageErrors }) => {
    pageErrors.expect(/^Thrown on purpose$/);
    await page.goto('/');
    await throwOnPage(page, 'Thrown on purpose');
});

test('matches a named error the same each time, whatever flags its pattern carries', async ({
    page,
    pageErrors,
}) => {
    pageErrors.expect(/Thrown on purpose/gy);
    await page.goto('/');
    await throwOnPage(page, 'Thrown on purpose');
    await throwOnPage(page, 'Thrown on purpose');
});

test.describe('an error besides the one the test names', () => {
    test.use({
        guardSays:
            /^A page threw an error the test did not expect:\nError: Thrown by mistake\n\s+at /,
    });

    test('still fails the test', async ({ page, pageErrors }) => {
        pageErrors.expect(/^Thrown on purpose$/);
        await page.goto('/');
        await throwOnPage(page, 'Thrown on purpose');
        await throwOnPage(page, 'Thrown by mistake');
    });
});

test.describe('a named error no page threw', () => {
    test.use({
        guardSays: /^No page threw the error [^\n]+:\n\/\^Thrown on purpose\$\/$/,
    });

    test('fails the test', async ({ page, pageErrors }) => {
        pageErrors.expect(/^Thrown on purpose$/);
        await page.goto('/');
    });
});

test.describe('an error the test did not name beside a named error no page threw', () => {
    test.use({
        guardSays:
            /expect:\nError: Thrown by mistake\n[\s\S]+\n\nNo page threw.+\n\/\^Never thrown\$\/$/,
    });

    test('fails the test naming both', async ({ page, pageErrors }) => {
        pageErrors.expect(/^Never thrown$/);
        await page.goto('/');
        await throwOnPage(page, 'Thrown by mistake');
    });
});

test('leaves a test that skips itself after its page threw as skipped', async ({ page }) => {
    await page.goto('/');
    await throwOnPage(page, 'Thrown before the skip');
    test.skip(true, 'It skips itself once its page has thrown, and the guard leaves it skipped.');
});

test.describe('an error set off just before the test ends', () => {
    test.use({
        guardSays: /^A page threw an error the test did not expect:\nError: Thrown late\n\s+at /,
    });

    test("fails the test when it comes from a handler's timer after the last click", async ({
        page,
    }) => {
        await page.goto('/');
        await page.evaluate(() => {
            document.body.addEventListener('click', () => {
                setTimeout(() => {
                    throw new Error('Thrown late');
                });
            });
        });
        await page.locator('body').click();
    });

    test('fails the test when it comes at the next frame', async ({ page }) => {
        await page.goto('/');
        await page.evaluate(() => {
            requestAnimationFrame(() => {
                throw new Error('Thrown late');
            });
        });
    });

    test('fails the test when it comes from a promise rejected in a later task', async ({
        page,
    }) => {
        await page.goto('/');
        await page.evaluate(() => {
            setTimeout(() => void Promise.reject(new Error('Thrown late')));
        });
    });
});

test("catches React's hydration error when markup is added inside the root before React takes it over", async ({
    page,
    pageErrors,
}) => {
    // React's mismatch error, by its number, as the production build gives it.
    pageErrors.expect(/Minified React error #418;/);
    // The start page hydrates once its screen's module loads, so the module is held until the
    // markup is in, and React always meets it as it takes the page over.
    let release = (): void => undefined;
    const added = new Promise<void>((resolve) => {
        release = resolve;
    });
    await page.route('**/assets/Start-*.js', async (route) => {
        await added;
        await route.continue();
    });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => {
        const main = document.querySelector('#root main');
        if (!main) throw new Error('The start page has no main inside the root.');
        const stray = document.createElement('p');
        stray.textContent = 'Not drawn by React';
        main.prepend(stray);
    });
    release();
    // React marks each element it takes over with a key of its own, the one sign it has hydrated.
    await page.waitForFunction(() => {
        const main = document.querySelector('#root main');
        return main !== null && Object.keys(main).some((name) => name.startsWith('__reactFiber$'));
    });
    // React draws the root again in place of what it could not match, so the markup is gone.
    await expect(page.getByText('Not drawn by React')).toHaveCount(0);
});
