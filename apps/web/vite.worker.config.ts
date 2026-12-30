import { fileURLToPath } from 'node:url';

import { defineConfig } from 'vite';

import { releaseOf } from './scripts/release.js';

/** The repository's top folder, whose history the version is read from. */
const ROOT = fileURLToPath(new URL('../..', import.meta.url));

/**
 * The service worker as one file, `sw.js`, beside the pages it serves.
 *
 * Library mode bundles the worker whole, since a worker cannot load chunks of its own. It writes
 * into the pages' build folder after the pages are built, so it must not empty it. The list of
 * files it caches is written into it after, by `scripts/precache.ts`.
 */
export default defineConfig({
    // The version a waiting worker gives a page that asks.
    define: { __GAME_TABLE_TALLY_RELEASE__: JSON.stringify(releaseOf(ROOT)) },
    build: {
        outDir: 'dist',
        emptyOutDir: false,
        // The pages' build has copied the public files already.
        copyPublicDir: false,
        sourcemap: false,
        lib: {
            entry: 'worker/sw.ts',
            formats: ['es'],
            fileName: () => 'sw.js',
        },
        rolldownOptions: {
            output: { codeSplitting: false },
        },
    },
});
