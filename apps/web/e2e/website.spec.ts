import { GAMES } from '@gametabletally/scoring';
import { THEME_KEY } from '@jasonsdevspace/design-kit/theme';

import { hrefOf, rulesOf } from '../src/routes.js';
import { audit, doubleTheText, expect, fontsReady, test } from './support.js';

/*
 * The website's pages, the first visit, the install page, the rules and the about page, with the
 * not-found page beside them: read with no script, laid out at the narrowest phone and a laptop,
 * the header's links in view and the current one marked, the app's name over its line at a large
 * text size, the not-found page's two ways on in view and its cards readable in every theme, and
 * the browser's offer to install where it makes one.
 */

const RULES = [hrefOf('rules'), ...GAMES.map(({ id }) => rulesOf(id))];
const PAGES = ['/', '/install/', '/about/', ...RULES, '/no-such-page/'] as const;
const LINKS = ['Rules', 'Install', 'Open the app'] as const;

test.describe('with no script', () => {
    test.use({ javaScriptEnabled: false });

    for (const path of ['/', '/install/', '/about/', ...RULES] as const)
        test(`${path} shows its heading, its text and its links`, async ({ page }) => {
            await page.goto(path);
            await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
            await expect(page.locator('main p').first()).toBeVisible();
            const nav = page
                .getByRole('banner')
                .getByRole('navigation', { name: 'Site', exact: true });
            for (const name of LINKS) await expect(nav.getByRole('link', { name })).toBeVisible();
            await expect(page.getByRole('contentinfo')).toContainText('not affiliated');
        });

    test('the install page gives both sets of steps, and no button that would do nothing', async ({
        page,
    }) => {
        await page.goto(hrefOf('install'));
        for (const name of ['On an iPhone or iPad', 'On an Android phone'])
            await expect(page.getByRole('region', { name }).getByRole('listitem')).toHaveCount(4);
        await expect(page.getByRole('button', { name: 'Install the app' })).toHaveCount(0);
    });
});

for (const width of [320, 1280])
    test(`at ${width} wide no page scrolls sideways, no text is cut off, and every header link is in view`, async ({
        page,
    }) => {
        await page.setViewportSize({ width, height: 800 });
        for (const path of PAGES) {
            await page.goto(path);
            await fontsReady(page);
            const { scroll, outside, clipped } = await page.evaluate(() => {
                const all = [...document.body.querySelectorAll<HTMLElement>('*')].filter(
                    (element) => element.getClientRects().length > 0
                );
                const named = (element: Element) =>
                    `${element.tagName.toLowerCase()}.${element.className}: ${element.textContent.trim().slice(0, 30)}`;
                return {
                    scroll: document.documentElement.scrollWidth,
                    // A box past the right edge, other than one drawn out of sight on purpose.
                    outside: all
                        .filter((element) => {
                            const box = element.getBoundingClientRect();
                            return box.width > 1 && box.right > window.innerWidth + 0.5;
                        })
                        .map(named),
                    // Text wider than a box that hides what overflows it.
                    clipped: all
                        .filter((element) => {
                            const { overflowX } = getComputedStyle(element);
                            // A box a pixel wide is out of sight on purpose, such as the skip link.
                            return (
                                (overflowX === 'hidden' || overflowX === 'clip') &&
                                element.clientWidth > 1 &&
                                element.scrollWidth > element.clientWidth + 1
                            );
                        })
                        .map(named),
                };
            });
            expect(scroll, path).toBeLessThanOrEqual(width);
            expect(outside, path).toEqual([]);
            expect(clipped, path).toEqual([]);
            const nav = page
                .getByRole('banner')
                .getByRole('navigation', { name: 'Site', exact: true });
            for (const name of LINKS)
                await expect(nav.getByRole('link', { name }), `${path} ${name}`).toBeInViewport({
                    ratio: 1,
                });
        }
    });

for (const width of [320, 1280])
    test(`at ${width} wide the not-found page never scrolls sideways at twice the text size`, async ({
        page,
    }) => {
        await page.setViewportSize({ width, height: 800 });
        await page.goto('/no-such-page/');
        await doubleTheText(page, page.getByRole('main').locator('.dk-eyebrow'), 'height');
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
            width
        );
    });

test('shows both ways on from the not-found page before its drawing, with no scrolling on the smallest phone', async ({
    page,
}) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('/no-such-page/');
    await fontsReady(page);
    const main = page.getByRole('main');
    const drawing = await main.getByRole('img').boundingBox();
    for (const name of ['Open the app', 'Back to the start']) {
        const way = main.getByRole('link', { name });
        await expect(way).toBeInViewport({ ratio: 1 });
        const box = await way.boundingBox();
        expect((box?.y ?? Infinity) + (box?.height ?? 0)).toBeLessThanOrEqual(drawing?.y ?? 0);
    }
});

// In a contrast theme the ground is the system's while a drawing keeps the page's own colors, so
// the cards are read against each ground under each theme a visitor can have saved.
for (const forcedColors of ['none', 'active'] as const)
    for (const colorScheme of ['light', 'dark'] as const)
        for (const theme of ['light', 'dark'] as const)
            test(`keeps the not-found page's cards readable in the ${theme} theme on a ${colorScheme} system${forcedColors === 'active' ? ' in a contrast theme' : ''}`, async ({
                page,
            }) => {
                await page.emulateMedia({ colorScheme, forcedColors });
                await page.addInitScript(
                    ([key, value]) => {
                        localStorage.setItem(key, value);
                    },
                    [THEME_KEY, theme] as const
                );
                await page.goto('/no-such-page/');
                await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
                const cards = await page
                    .getByRole('main')
                    .getByRole('img')
                    .evaluate((drawing) => {
                        type Color = readonly [number, number, number];
                        const read = (color: string): Color => {
                            const parts = /^rgb\((\d+), (\d+), (\d+)\)$/.exec(color);
                            if (!parts) throw new Error(`${color} is not a solid color`);
                            return [Number(parts[1]), Number(parts[2]), Number(parts[3])];
                        };
                        const luminance = (color: Color) => {
                            const [r, g, b] = color.map((channel) => {
                                const value = channel / 255;
                                return value <= 0.04045
                                    ? value / 12.92
                                    : ((value + 0.055) / 1.055) ** 2.4;
                            });
                            return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
                        };
                        const contrast = (one: Color, two: Color) => {
                            const [a, b] = [luminance(one), luminance(two)];
                            return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
                        };
                        const ground = read(getComputedStyle(document.body).backgroundColor);
                        return [...drawing.querySelectorAll('g > g')].map((card) => {
                            const drawn = getComputedStyle(
                                card.querySelector('rect:not(.gtt-card-lip)') ?? card
                            );
                            const face = read(drawn.fill);
                            return {
                                // The card is told from the page by its face or by its edge.
                                card: Math.max(
                                    contrast(face, ground),
                                    contrast(read(drawn.stroke), ground)
                                ),
                                // The number and the symbols, a see-through one as it is seen.
                                marks: [...card.querySelectorAll('path')].map((mark) => {
                                    const { fill, opacity } = getComputedStyle(mark);
                                    const [r, g, b] = read(fill);
                                    const over = Number(opacity);
                                    const mix = (top: number, under: number) =>
                                        top * over + under * (1 - over);
                                    return contrast(
                                        [mix(r, face[0]), mix(g, face[1]), mix(b, face[2])],
                                        face
                                    );
                                }),
                            };
                        });
                    });
                expect(cards).toHaveLength(3);
                // WCAG's least for a large number and for a shape that carries meaning.
                for (const { card, marks } of cards) {
                    expect(card).toBeGreaterThanOrEqual(3);
                    expect(marks.length).toBeGreaterThan(1);
                    for (const mark of marks) expect(mark).toBeGreaterThanOrEqual(3);
                }
            });

// On a phone the name is limited by the screen, so the line under it is held to less. On a screen
// narrower still that share comes under the body's size, which the line keeps.
for (const width of [320, 280])
    test(`draws the line under the app's name smaller than the name and no smaller than the body, at twice the text size on a screen ${width} wide`, async ({
        page,
    }) => {
        await page.setViewportSize({ width, height: 800 });
        await page.goto('/');
        await doubleTheText(page, page.getByRole('main').locator('.dk-eyebrow').first(), 'height');
        const sizeOf = (locator: ReturnType<typeof page.locator>) =>
            locator.evaluate((element) => Number.parseFloat(getComputedStyle(element).fontSize));
        const line = await sizeOf(page.locator('.gtt-hero-line'));
        expect(await sizeOf(page.getByRole('heading', { level: 1 }))).toBeGreaterThan(line);
        expect(line).toBeGreaterThanOrEqual(await sizeOf(page.locator('body')));
    });

// The serif is lighter than the sans the sections' headings are set in, so a title only a little
// larger than one of them reads as the lesser of the two.
test("keeps the install page's title well over its sections' headings at twice the text size on the narrowest phone", async ({
    page,
}) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await page.goto(hrefOf('install'));
    await doubleTheText(page, page.getByRole('main').locator('.dk-eyebrow').first(), 'height');
    const sizeOf = (level: 1 | 2) =>
        page
            .getByRole('main')
            .getByRole('heading', { level })
            .first()
            .evaluate((element) => Number.parseFloat(getComputedStyle(element).fontSize));
    expect((await sizeOf(1)) / (await sizeOf(2))).toBeGreaterThanOrEqual(1.15);
});

for (const [path, marked] of [
    ['/rules/', 'page'],
    ['/rules/flip-7/', 'true'],
] as const)
    test(`marks the rules in the header by more than their color on ${path}`, async ({ page }) => {
        await page.goto(path);
        const style = (name: string) =>
            page
                .getByRole('banner')
                .getByRole('link', { name, exact: true })
                .evaluate((link) => {
                    const drawn = getComputedStyle(link);
                    return {
                        current: link.getAttribute('aria-current'),
                        weight: Number(drawn.fontWeight),
                        ground: drawn.backgroundColor,
                    };
                });
        const [current, other] = await Promise.all([style('Rules'), style('Install')]);
        expect(current.current).toBe(marked);
        expect(other.current).toBeNull();
        expect(current.weight).toBeGreaterThan(other.weight);
        expect(current.ground).not.toBe(other.ground);
    });

test("keeps the install page's status on the page while it is empty, taking no step of it", async ({
    page,
}) => {
    await page.goto(hrefOf('install'));
    await expect(page.locator('html')).toHaveAttribute('data-ready', 'true');
    const status = page.getByRole('main').getByRole('status');
    await expect(status).toBeAttached();
    await expect(status).toHaveText('');
    const read = await status.evaluate((element) => {
        // The piece of the page's flow that holds the status, its own box or the callout's.
        const piece = element.closest('.dk-page > *') ?? element.parentElement ?? document.body;
        const probe = document.createElement('div');
        probe.style.height = 'var(--dk-space-7)';
        document.body.append(probe);
        const step = probe.getBoundingClientRect().height;
        probe.remove();
        const drawn = getComputedStyle(piece);
        const actions = document.querySelector('main .dk-actions')?.getBoundingClientRect();
        const steps = document.querySelector('main .dk-sections')?.getBoundingClientRect();
        return {
            empty: piece.matches('.dk-callout[data-empty]'),
            position: drawn.position,
            gap: (steps?.top ?? 0) - (actions?.bottom ?? 0),
            step,
        };
    });
    // The kit's live callout, marked empty, so it is out of the flow and the next piece stands a
    // step from the actions, as with nothing between them.
    expect(read.empty).toBe(true);
    expect(read.position).toBe('absolute');
    expect(read.gap).toBeCloseTo(read.step, 1);
});

test("offers the browser's own prompt, and shows it when pressed", async ({ page }) => {
    await page.goto(hrefOf('install'));
    await expect(page.locator('html')).toHaveAttribute('data-ready', 'true');
    await page.evaluate(() => {
        const event = new Event('beforeinstallprompt', { cancelable: true });
        Object.assign(window, { prompted: 0 });
        Object.assign(event, {
            prompt: () => {
                Object.assign(window, { prompted: 1 });
                return Promise.resolve();
            },
            userChoice: Promise.resolve({ outcome: 'accepted' }),
        });
        window.dispatchEvent(event);
    });
    await page.getByRole('button', { name: 'Install the app' }).click();
    expect(await page.evaluate(() => 'prompted' in window && window.prompted === 1)).toBe(true);
    const status = page.getByRole('main').getByRole('status');
    await expect(status).toHaveText(
        'Success: The app is installed. Open it from your home screen.'
    );
    await expect(status).toBeVisible();
    await expect(page.getByRole('button', { name: 'Install the app' })).toHaveCount(0);
    // The button is gone, so focus is on the way on rather than back at the page's start.
    await expect(page.getByRole('main').getByRole('link', { name: 'Open the app' })).toBeFocused();
});

test("gives the about page's Privacy section its host's statement, a contact and the month it took effect", async ({
    page,
}) => {
    await page.goto(hrefOf('about'));
    const privacy = page.getByRole('region', { name: 'Privacy' });
    await expect(
        privacy.getByRole('link', { name: "GitHub's Pages documentation" })
    ).toHaveAttribute(
        'href',
        'https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages#data-collection'
    );
    await expect(privacy.getByRole('link', { name: "GitHub's privacy statement" })).toHaveAttribute(
        'href',
        'https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement'
    );
    await expect(privacy.getByRole('link', { name: 'Open an issue on GitHub' })).toHaveAttribute(
        'href',
        'https://github.com/jasonsdevspace/gametabletally/issues'
    );
    // The history of the file that holds the section's words alone, not the whole repository's.
    await expect(privacy.getByRole('link', { name: "the repository's history" })).toHaveAttribute(
        'href',
        'https://github.com/jasonsdevspace/gametabletally/commits/main/apps/web/src/website/About.tsx'
    );
    // The month the section's words took effect, a valid month string, written in words in the
    // sentence that introduces it.
    const since = privacy.locator('time');
    const month = await since.getAttribute('datetime');
    expect(month).toMatch(/^\d{4}-(0[1-9]|1[0-2])$/);
    const words = new Intl.DateTimeFormat('en-US', {
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
    }).format(new Date(`${month ?? ''}-01T00:00:00Z`));
    await expect(since).toHaveText(words);
    await expect(since.locator('xpath=..')).toContainText(
        new RegExp(`^In effect since ${words}\\.`)
    );
});

test('switches between light and dark from the about page', async ({ page }) => {
    await page.goto(hrefOf('about'));
    await page.getByRole('radio', { name: 'Dark' }).check();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

for (const theme of ['light', 'dark'] as const)
    test(`passes the axe audit in the ${theme} theme, the game tiles' text among it`, async ({
        page,
    }) => {
        await page.addInitScript(
            ([key, value]) => {
                localStorage.setItem(key, value);
            },
            [THEME_KEY, theme] as const
        );
        for (const path of PAGES) {
            await page.goto(path);
            await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
            await audit(page);
        }
    });

test("draws each game's tile on its own ground, apart from the band it sits on", async ({
    page,
}) => {
    await page.goto('/');
    const grounds = await page
        .locator('.gtt-ground[data-game]')
        .evaluateAll((tiles) =>
            tiles.map((tile) => [
                getComputedStyle(tile).backgroundColor,
                getComputedStyle(tile.closest('section') ?? document.body).backgroundColor,
            ])
        );
    expect(grounds.length).toBeGreaterThan(0);
    expect(new Set(grounds.map(([ground]) => ground)).size).toBe(grounds.length);
    for (const [ground, band] of grounds) expect(ground).not.toBe(band);
});

test("sets the reasons as the kit's group of sections, each a section named by its heading", async ({
    page,
}) => {
    await page.goto('/');
    const group = page.locator('section[aria-labelledby="why"] > .dk-sections');
    await expect(group).toHaveCount(1);
    await expect(group.locator(':scope > section > h3')).toHaveText([
        'One phone for the table',
        'No connection needed',
        'Nothing to sign up for',
    ]);
    await expect(group.locator(':scope > :not(section)')).toHaveCount(0);
    const least = await group.evaluate((element) =>
        getComputedStyle(element).getPropertyValue('--dk-sections-least').trim()
    );
    expect(least).toBe('14rem');
});

for (const theme of ['light', 'dark'] as const)
    test(`sets the band of reasons apart on the card's ground as the kit does, so what it holds steps to the page's, ${theme}`, async ({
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
        const band = page.locator('section[aria-labelledby="why"]');
        const read = await band.evaluate((element) => {
            const style = getComputedStyle(element);
            const color = (value: string) => {
                const probe = document.createElement('span');
                probe.style.color = value;
                element.append(probe);
                const drawn = getComputedStyle(probe).color;
                probe.remove();
                return drawn;
            };
            return {
                painted: style.backgroundColor,
                text: style.color,
                body: getComputedStyle(document.body).backgroundColor,
                surface: color('var(--dk-surface)'),
                ground: color('var(--dk-ground)'),
                step: color('var(--dk-ground-step)'),
                page: color('var(--dk-bg)'),
            };
        });
        // A token that is gone reads as the band's own text color, so each one is held apart from
        // it, and the band apart from the page it sits on.
        for (const token of [read.surface, read.ground, read.step, read.page]) {
            expect(token).not.toBe(read.text);
        }
        expect(read.painted).not.toBe(read.body);
        expect(read.painted).toBe(read.surface);
        expect(read.ground).toBe(read.surface);
        expect(read.step).toBe(read.page);
    });
