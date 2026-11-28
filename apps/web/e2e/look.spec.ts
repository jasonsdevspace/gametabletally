import { THEME_KEY } from '@jasonsdevspace/design-kit/theme';

import { hrefOf, ROUTES } from '../src/routes.js';
import { expect, fontsReady, test } from './support.js';

/*
 * The app's look in a browser: the design kit's theme, DM Sans and the website's serif from the
 * app's own files, the lip
 * on the kit's keys, and nothing asked of another origin.
 */

test('no page asks another origin for anything', async ({ page, context, baseURL }) => {
    const origin = new URL(baseURL ?? 'http://localhost').origin;
    const elsewhere: string[] = [];
    // The context hears the page's requests and any a service worker makes for itself.
    context.on('request', (request) => {
        const url = new URL(request.url());
        if (url.protocol.startsWith('http') && url.origin !== origin) elsewhere.push(request.url());
    });
    for (const { path } of ROUTES) {
        await page.goto(path);
        await fontsReady(page);
    }
    await page.goto('/no-such-page/');
    await fontsReady(page);
    expect(elsewhere).toEqual([]);
});

/** A font as the build writes it, under `/assets/`, named by its content's hash. */
const BUILT_FONT = (name: string) => new RegExp(`^/assets/${name}-[\\w-]{8}\\.woff2$`);

test("draws its text in DM Sans, loaded from the app's own files", async ({ page }) => {
    const fonts: string[] = [];
    page.on('request', (request) => {
        if (request.resourceType() === 'font') fonts.push(new URL(request.url()).pathname);
    });
    await page.goto(hrefOf('play'));
    await fontsReady(page);
    expect(await page.evaluate(() => document.fonts.check('16px "DM Sans"'))).toBe(true);
    expect(
        await page.evaluate(() => getComputedStyle(document.body).fontFamily.split(',')[0]?.trim())
    ).toMatch(/^"?DM Sans"?$/);
    // The serif is the website's alone, so a screen for keeping score never asks for it.
    expect(fonts).toEqual([expect.stringMatching(BUILT_FONT('dm-sans-latin'))]);
});

test("sets the website's display lines in Instrument Serif, from the app's own files", async ({
    page,
}) => {
    const fonts: string[] = [];
    page.on('request', (request) => {
        if (request.resourceType() === 'font') fonts.push(new URL(request.url()).pathname);
    });
    await page.goto('/');
    await fontsReady(page);
    expect(
        await page
            .getByRole('heading', { level: 1 })
            .evaluate((heading) => getComputedStyle(heading).fontFamily.split(',')[0]?.trim())
    ).toMatch(/^"?Instrument Serif"?$/);
    expect(await page.evaluate(() => document.fonts.check('48px "Instrument Serif"'))).toBe(true);
    expect(fonts.sort()).toEqual([
        expect.stringMatching(BUILT_FONT('dm-sans-latin')),
        expect.stringMatching(BUILT_FONT('instrument-serif-latin')),
    ]);
});

for (const theme of ['light', 'dark'] as const)
    test(`follows the theme chosen with the kit's switch, ${theme}, and paints the browser's bar to match`, async ({
        page,
    }) => {
        await page.addInitScript(
            ([key, value]) => {
                localStorage.setItem(key, value);
            },
            [THEME_KEY, theme] as const
        );
        await page.goto('/');
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
        const { bar, ground } = await page.evaluate(() => {
            // Each color read back through the page's own style, so both are written alike.
            const asDrawn = (color: string) => {
                const probe = document.createElement('i');
                probe.style.color = color;
                document.body.append(probe);
                const drawn = getComputedStyle(probe).color;
                probe.remove();
                return drawn;
            };
            const metas = [
                ...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]'),
            ];
            return {
                bar: [...new Set(metas.map((meta) => asDrawn(meta.content)))],
                ground: asDrawn(getComputedStyle(document.body).backgroundColor),
            };
        });
        expect(bar).toEqual([ground]);
    });

test("gives the kit's keys the lip, and a press moves a key straight down by its depth", async ({
    page,
}) => {
    // The start page hydrates once its screen's module loads, which can come after the load event.
    // The module is held until the key is in, so React always takes the page over after it, as on
    // a busy runner, and the page is read once its markup is parsed rather than at its load.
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
        const key = document.createElement('button');
        key.className = 'dk-button';
        key.id = 'key';
        key.textContent = 'Key';
        // Outside React's root, so hydrating the page cannot draw over the key.
        document.body.append(key);
    });
    release();
    // React marks each element it takes over with a key of its own, the one sign it has hydrated.
    await page.waitForFunction(() => {
        const main = document.querySelector('main');
        return main !== null && Object.keys(main).some((name) => name.startsWith('__reactFiber$'));
    });
    const key = page.locator('#key');
    // The key goes at the end of a long page, so it is brought into view before it is pressed.
    await key.scrollIntoViewIfNeeded();
    const look = () =>
        key.evaluate((element) => {
            const style = getComputedStyle(element);
            return { shadow: style.boxShadow, translate: style.translate };
        });
    const resting = await look();
    expect(resting.shadow).toMatch(/0px 2px 0px 0px$|0px 2px 0px$/);
    expect(resting.translate).toBe('none');
    // Held down, the key drops onto where its lip was, and the lip is gone.
    const box = await key.boundingBox();
    if (!box) throw new Error('The key is not on the page.');
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    expect(await look()).toEqual({ shadow: 'none', translate: '0px 2px' });
    await page.mouse.up();
});
