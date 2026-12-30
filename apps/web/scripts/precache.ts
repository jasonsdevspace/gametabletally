/**
 * Writes the list of every file in the build into the service worker, with a version taken from
 * what the files hold, so each build's worker caches the whole app and a changed build is a new
 * worker. The version is written into each page too, so a page knows which build it is of and can
 * tell that it has been updated.
 *
 * Runs last, once the pages and the worker are written. Every file in the build is listed but the
 * worker itself and the source maps, which only a reader of a failure fetches, so no page that
 * opened once fails to open offline for want of a file.
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const TOKEN = /(['"])__GAME_TABLE_TALLY_PRECACHE__\1/g;

/** The list as it is written into the worker, text within text. */
const WRITTEN = /"\{\\"version\\":(?:[^"\\]|\\.)*"/g;

/** Where a page holds the version of its build, empty until this script writes it. */
const STAMP = /(<html\b[^>]*? data-build=")[^"]*(")/;

/**
 * What a file holds with nothing this script writes in it, so the version is the same before and
 * after it is written.
 */
const bare = (file: string, held: Buffer): Buffer | string => {
    if (file.endsWith('.html')) return held.toString('utf8').replace(STAMP, '$1$2');
    return file === '/sw.js' ? held.toString('utf8').replace(TOKEN, '').replace(WRITTEN, '') : held;
};

/**
 * Every file a build folder holds that the worker caches, and a version drawn from their contents
 * and the worker's own, so a change to the worker alone is a new build too.
 */
export const precacheOf = (dist: string): { version: string; files: string[] } => {
    const all = readdirSync(dist, { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map(
            (entry) => `/${relative(dist, join(entry.parentPath, entry.name)).split(sep).join('/')}`
        )
        .filter((path) => !path.endsWith('.map'))
        .sort();
    const hash = createHash('sha256');
    for (const file of all) hash.update(file).update(bare(file, readFileSync(join(dist, file))));
    return {
        version: hash.digest('hex').slice(0, 12),
        files: all.filter((path) => path !== '/sw.js'),
    };
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const DIST = 'dist';
    const WORKER = join(DIST, 'sw.js');
    const { version, files } = precacheOf(DIST);
    const worker = readFileSync(WORKER, 'utf8');
    const found = worker.match(TOKEN)?.length ?? 0;
    // Exactly one, so a worker that changes shape fails the build rather than caching nothing.
    if (found !== 1)
        throw new Error(`${WORKER}: expected one place for the file list, found ${found}`);
    // A function rather than a string, so a `$` in the list is never read as a pattern.
    writeFileSync(
        WORKER,
        worker.replace(TOKEN, () => JSON.stringify(JSON.stringify({ version, files })))
    );
    // The version is drawn with the stamps left out, so writing them does not change it.
    for (const file of files.filter((path) => path.endsWith('.html'))) {
        const page = readFileSync(join(DIST, file), 'utf8');
        if (!STAMP.test(page)) throw new Error(`${file}: found no place for the build's version`);
        writeFileSync(join(DIST, file), page.replace(STAMP, `$1${version}$2`));
    }
    console.log(`wrote ${files.length} files into ${WORKER}, version ${version}`);
}
