import { describe, expect, it } from 'vitest';

import { ORIGIN, robotsOf, SITEMAP_FILE, sitemapOf } from './crawlers.js';
import { type Route, ROUTES } from './routes.js';

/*
 * What a search engine reads of the site: a sitemap of the website's pages, written from the
 * routes by their mark, and a robots.txt that lets every crawler in and names the sitemap.
 */

const SITEMAP_NAMESPACE = 'http://www.sitemaps.org/schemas/sitemap/0.9';

/** The addresses a sitemap lists, read as XML, or a failure where it is not a valid sitemap. */
const addressesIn = (sitemap: string): string[] => {
    const document = new DOMParser().parseFromString(sitemap, 'application/xml');
    expect(document.getElementsByTagName('parsererror')).toHaveLength(0);
    const root = document.documentElement;
    expect(root.localName).toBe('urlset');
    expect(root.namespaceURI).toBe(SITEMAP_NAMESPACE);
    return [...root.children].map((url) => {
        expect(url.localName).toBe('url');
        expect(url.namespaceURI).toBe(SITEMAP_NAMESPACE);
        // A location and nothing else, since the build cannot know when a page's words changed.
        expect([...url.children].map(({ localName }) => localName)).toEqual(['loc']);
        return url.children[0]?.textContent ?? '';
    });
};

describe('the routes', () => {
    it("are each marked as one of the website's pages or one of the app's own screens", () => {
        for (const route of ROUTES) expect(['website', 'app'], route.path).toContain(route.kind);
        expect(ROUTES.filter(({ kind }) => kind === 'website').map(({ path }) => path)).toEqual([
            '/',
            '/about/',
            '/install/',
            '/rules/',
            '/rules/flip-7/',
            '/rules/skyjo/',
            '/rules/wizard/',
        ]);
    });

    it('cannot leave a route unmarked', () => {
        // @ts-expect-error A route has to say whether it is the website's or the app's own.
        const unmarked: Route = { name: 'x', path: '/x/', title: 'X', byId: false };
        expect(unmarked).not.toHaveProperty('kind');
    });
});

describe('the sitemap', () => {
    it("lists the full address of each of the website's pages, and no other", () => {
        expect(addressesIn(sitemapOf(ROUTES))).toEqual([
            'https://gametabletally.com/',
            'https://gametabletally.com/about/',
            'https://gametabletally.com/install/',
            'https://gametabletally.com/rules/',
            'https://gametabletally.com/rules/flip-7/',
            'https://gametabletally.com/rules/skyjo/',
            'https://gametabletally.com/rules/wizard/',
        ]);
    });

    it('is written from the routes by their mark, so a page added later is listed by it', () => {
        const routes: readonly Route[] = [
            ...ROUTES,
            { name: 'news', path: '/news/', title: 'News', byId: false, kind: 'website' },
            { name: 'stats', path: '/stats/', title: 'Stats', byId: false, kind: 'app' },
        ];
        expect(addressesIn(sitemapOf(routes))).toEqual(
            routes.filter(({ kind }) => kind === 'website').map(({ path }) => `${ORIGIN}${path}`)
        );
    });

    it('is UTF-8 XML, as the sitemap protocol asks', () => {
        expect(sitemapOf(ROUTES)).toMatch(/^<\?xml version="1\.0" encoding="UTF-8"\?>\n<urlset /);
    });
});

describe('robots.txt', () => {
    it('lets every crawler read every page, and names the sitemap by its full address', () => {
        expect(robotsOf()).toBe(
            'User-agent: *\nAllow: /\n\nSitemap: https://gametabletally.com/sitemap.xml\n'
        );
        expect(`${ORIGIN}/${SITEMAP_FILE}`).toBe('https://gametabletally.com/sitemap.xml');
    });
});
