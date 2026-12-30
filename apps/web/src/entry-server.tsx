import { StrictMode } from 'react';
import { renderToString } from 'react-dom/server';

import { App } from './App.js';
import { ROBOTS_FILE, robotsOf, SITEMAP_FILE, sitemapOf } from './crawlers.js';
import { drawAt } from './navigation.js';
import { inApp, NOT_FOUND_FILE, NOT_FOUND_TITLE, ROUTES, titleOf } from './routes.js';
import { filesAt, loadEveryScreen } from './screens.js';

/**
 * Each page as the build writes it, drawn ahead of time so it reads with no script. The client
 * build writes one empty page, and the prerender script fills a copy of it for each address.
 */

export interface Prerendered {
    /** Where the page is written, relative to the build's folder. */
    readonly file: string;
    readonly title: string;
    readonly markup: string;
    /** The source files of the page's own code, whose built files it fetches beside the shell. */
    readonly files: readonly string[];
    /**
     * Whether the page asks a search not to index it, as each of the app's own screens does, since
     * a crawler sees only an empty screen there.
     */
    readonly noindex: boolean;
}

/** A file the build writes beside the pages, for a search engine to read. */
export interface CrawlerFile {
    /** Where the file is written, relative to the build's folder, which is the site's root. */
    readonly file: string;
    readonly text: string;
}

const draw = (path: string): string => {
    drawAt({ path, search: '' });
    return renderToString(
        <StrictMode>
            <App />
        </StrictMode>
    );
};

/**
 * Every page the build writes: one for each address, and the not-found page. Every screen's code is
 * loaded first, so each page is drawn whole rather than with its loading line.
 */
export const prerender = async (): Promise<Prerendered[]> => {
    await loadEveryScreen();
    return [
        ...ROUTES.map((route) => ({
            file: route.path === '/' ? 'index.html' : `${route.path.slice(1)}index.html`,
            title: titleOf(route.title),
            markup: draw(route.path),
            files: filesAt(route),
            noindex: inApp(route),
        })),
        {
            file: NOT_FOUND_FILE,
            title: titleOf(NOT_FOUND_TITLE),
            markup: draw(`/${NOT_FOUND_FILE}`),
            files: filesAt(null),
            noindex: false,
        },
    ];
};

/** The sitemap of the website's pages and the robots.txt that names it, from the routes. */
export const crawlerFiles = (): CrawlerFile[] => [
    { file: SITEMAP_FILE, text: sitemapOf(ROUTES) },
    { file: ROBOTS_FILE, text: robotsOf() },
];
