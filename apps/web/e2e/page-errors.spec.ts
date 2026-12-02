import { expect, type Page, test } from './support.js';

/*
 * The guard every test runs with: a test whose page throws an error it did not name fails with the
 * error's message, and a test that names an error no page threw fails too. Each failing case is
 * marked as expected to fail, so the guard missing it would fail the run.
 */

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

test('fails a test whose page throws an error it did not name', async ({ page }) => {
    test.fail();
    await page.goto('/');
    await throwOnPage(page, 'Thrown on purpose');
});

test('fails a test whose page in a context it opened throws an error it did not name', async ({
    browser,
}) => {
    test.fail();
    const other = await browser.newContext();
    try {
        const opened = await other.newPage();
        await opened.goto('/');
        await throwOnPage(opened, 'Thrown on purpose');
    } finally {
        await other.close();
    }
});

test('lets through an error the test names', async ({ page, pageErrors }) => {
    pageErrors.expect(/^Thrown on purpose$/);
    await page.goto('/');
    await throwOnPage(page, 'Thrown on purpose');
});

test('still fails a test whose page throws an error besides the one it names', async ({
    page,
    pageErrors,
}) => {
    test.fail();
    pageErrors.expect(/^Thrown on purpose$/);
    await page.goto('/');
    await throwOnPage(page, 'Thrown on purpose');
    await throwOnPage(page, 'Thrown by mistake');
});

test('fails a test that names an error no page threw', async ({ page, pageErrors }) => {
    test.fail();
    pageErrors.expect(/^Thrown on purpose$/);
    await page.goto('/');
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
        const stray = document.createElement('p');
        stray.textContent = 'Not drawn by React';
        document.querySelector('#root main')?.prepend(stray);
    });
    release();
    // React marks each element it takes over with a key of its own, the one sign it has hydrated.
    await page.waitForFunction(() => {
        const main = document.querySelector('main');
        return main !== null && Object.keys(main).some((name) => name.startsWith('__reactFiber$'));
    });
    // React draws the root again in place of what it could not match, so the markup is gone.
    await expect(page.getByText('Not drawn by React')).toHaveCount(0);
});
