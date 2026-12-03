import type { Route } from './routes.js';

/*
 * What a search engine reads of the site, written by the build from the routes: a sitemap of the
 * website's pages, and a robots.txt that names it. The app's own screens are left out of the
 * sitemap and kept out of a search by the `noindex` their pages carry, not by robots.txt, since a
 * crawler has to read a page to see its `noindex`.
 */

/** The site's own address, which every address in the sitemap is given in full on. */
export const ORIGIN = 'https://gametabletally.com';

/** The sitemap's file, at the site's root, so it may list any address on the site. */
export const SITEMAP_FILE = 'sitemap.xml';

/** The file a crawler reads first, which is only ever read at the site's root. */
export const ROBOTS_FILE = 'robots.txt';

/** Text as it is written inside an element of an XML file. */
const escaped = (text: string): string =>
    text
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&apos;');

/**
 * The sitemap: the full address of each of the website's pages, as the sitemap protocol asks. No
 * page has a date of its last change, since the build does not know when a page's words last
 * changed, and a date that moved with every build would mislead.
 */
export const sitemapOf = (routes: readonly Route[]): string =>
    [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
        ...routes
            .filter(({ kind }) => kind === 'website')
            .map(({ path }) => `  <url><loc>${escaped(`${ORIGIN}${path}`)}</loc></url>`),
        '</urlset>',
        '',
    ].join('\n');

/** robots.txt: every crawler may read every page, and the sitemap is named by its full address. */
export const robotsOf = (): string =>
    ['User-agent: *', 'Allow: /', '', `Sitemap: ${ORIGIN}/${SITEMAP_FILE}`, ''].join('\n');
