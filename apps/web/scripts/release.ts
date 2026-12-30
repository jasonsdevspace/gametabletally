/**
 * The app's version, as Settings shows it: the date of the newest commit that changed the app or
 * the scoring package, such as 2026.12.30, with a number after it from the second such commit of a
 * day, as in 2026.12.30.2.
 *
 * It is read from the repository's history, so it takes no upkeep and two builds of one commit
 * agree. A commit to tests or docs alone leaves it as it was, so a deploy of one is the same build
 * and offers nobody an update. An update to the build tool alone can change the build and not the
 * version, so a newer build with the same version is offered without naming one.
 */
import { execFileSync } from 'node:child_process';

/**
 * What the build is made of. Whole folders are counted and what shapes nothing in the build is left
 * out by name, so a new file counts until it is added here.
 */
const PATHS = [
    'apps/web',
    'packages/scoring/src',
    'source-condition.ts',
    ':(exclude)apps/web/e2e',
    ':(exclude)apps/web/vitest.setup.ts',
    ':(exclude)apps/web/scripts/lighthouse.mjs',
    ':(exclude)apps/web/scripts/serve.mjs',
    ':(exclude,glob)**/*.test.*',
    ':(exclude,glob)**/*.testing.*',
];

/** The version of the commit a repository has out, from the repository's top folder. */
export const releaseOf = (root: string): string => {
    const git = (...args: readonly string[]) =>
        execFileSync('git', args, {
            cwd: root,
            encoding: 'utf8',
            // One zone wherever the build runs, so a merge late in the evening keeps its day.
            env: { ...process.env, TZ: 'America/Chicago' },
        }).trim();
    // With part of the history missing, git gives every file to the oldest commit it has.
    if (git('rev-parse', '--is-shallow-repository') !== 'false')
        throw new Error('The version needs the whole history. Fetch it with a depth of 0.');
    const days = git(
        'log',
        '--first-parent',
        '--date=format-local:%Y.%m.%d',
        '--format=%cd',
        '--',
        ...PATHS
    ).split('\n');
    const day = days[0];
    if (!day) throw new Error('No commit has changed the app, so it has no version.');
    const older = days.findIndex((one) => one !== day);
    const count = older < 0 ? days.length : older;
    return count === 1 ? day : `${day}.${String(count)}`;
};
