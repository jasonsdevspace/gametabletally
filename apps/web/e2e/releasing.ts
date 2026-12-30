import { readdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { type AddressInfo } from 'node:net';
import { join, relative, sep } from 'node:path';

import { KEPT_UNDER, WAIT } from '../src/app/update-wait.js';
import { DIST } from './built.js';
import type { Page } from './support.js';

/*
 * A newer build of the app, as a test releases one, and the week the app waits before it offers
 * one that is ordinary.
 */

/** Has the week be over since the last update or the last offer closed, on a page of the app. */
export const endTheWait = (page: Page): Promise<void> =>
    page.evaluate(
        ({ key, wait }) => {
            const build = document.documentElement.dataset['build'] ?? '';
            localStorage.setItem(key, `${build} ${String(Date.now() - wait)}`);
        },
        { key: KEPT_UNDER, wait: WAIT }
    );

/** The built site, read once, each file with its type under each address it is served at. */
const built = async (site: string) => {
    const files = new Map<string, { readonly type: string; readonly body: Buffer }>();
    for (const file of readdirSync(DIST, { recursive: true, withFileTypes: true })) {
        if (!file.isFile()) continue;
        const address = relative(DIST, join(file.parentPath, file.name)).split(sep).join('/');
        const from = await fetch(new URL(address, site));
        const held = {
            type: from.headers.get('content-type') ?? 'text/plain',
            body: Buffer.from(await from.arrayBuffer()),
        };
        files.set(`/${address}`, held);
        files.set(`/${address.replace(/(^|\/)index\.html$/, '$1')}`, held);
    }
    return files;
};

/**
 * The site at an address of its own, whose worker's file a test can swap for a newer build's. The
 * browser fetches that file itself to look for a newer build, past any answer a test gives a page.
 */
export const releasing = async (site: string) => {
    const files = await built(site);
    const server = createServer((request, response) => {
        const file = files.get(new URL(request.url ?? '/', site).pathname);
        response.writeHead(file ? 200 : 404, {
            'content-type': file?.type ?? 'text/plain',
            'cache-control': 'no-cache',
        });
        response.end(file?.body);
    });
    await new Promise<void>((listening) => {
        server.listen(0, listening);
    });
    const address: AddressInfo | string | null = server.address();
    if (address === null || typeof address === 'string') throw new Error('The site has no port.');
    return {
        origin: `http://localhost:${String(address.port)}`,
        /**
         * Releases the build again, with its worker's file changed into a newer one's, and each
         * page as well where a change to them is given.
         */
        release: (
            change: (worker: string) => string,
            changePage: (page: string) => string = (page) => page
        ) => {
            const worker = files.get('/sw.js');
            if (!worker) throw new Error('The build has no worker.');
            files.set('/sw.js', {
                ...worker,
                body: Buffer.from(change(worker.body.toString('utf8'))),
            });
            for (const [address, file] of files)
                if (file.type.includes('text/html'))
                    files.set(address, {
                        ...file,
                        body: Buffer.from(changePage(file.body.toString('utf8'))),
                    });
        },
        close: () => {
            server.closeAllConnections();
            server.close();
        },
    };
};
