/**
 * What the tests that read the whole repository share with the lint
 * settings: the files they read and the workspace's packages.
 *
 * A test reads the repository its own file sits in, from the top, wherever
 * it is started. It reads tracked files and new ones not yet added, and skips
 * whatever the repository ignores.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * The repository's files a check reads, by path from its top, with their text.
 * Only the paths `wanted` keeps are opened, and a listed folder, such as a
 * submodule, is passed over.
 *
 * @param {string} scriptUrl the reading file's `import.meta.url`
 * @param {(path: string) => boolean} wanted
 * @returns {Map<string, string>}
 */
export const repositoryFiles = (scriptUrl, wanted) => {
    const here = dirname(fileURLToPath(scriptUrl));
    process.chdir(
        execFileSync('git', ['rev-parse', '--show-toplevel'], {
            cwd: here,
            encoding: 'utf8',
        }).trim()
    );
    const listed = execFileSync(
        'git',
        ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
        {
            encoding: 'utf8',
            maxBuffer: 64 * 1024 * 1024,
        }
    ).split('\0');
    const paths = [...new Set(listed)].filter(
        (path) =>
            path !== '' &&
            wanted(path) &&
            statSync(path, { throwIfNoEntry: false })?.isFile() === true
    );
    return new Map(paths.map((path) => [path, readFileSync(path, 'utf8')]));
};

/**
 * Every workspace package, as its path from the root, in the folders the
 * root's manifest names: a folder ending in `/*` stands for each folder in
 * it, and any other names one package. A folder with no manifest, such as
 * one left behind by another branch, is not a package.
 *
 * @param {string} root the repository's root, as a path
 * @returns {string[]}
 */
export const workspacePackages = (root) => {
    /** @type {{ workspaces?: string[] }} */
    const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
    return (manifest.workspaces ?? [])
        .flatMap((entry) => {
            const folder = entry.replace(/\/\*$/, '');
            if (folder === entry) return [entry];
            return readdirSync(join(root, folder), { withFileTypes: true })
                .filter((child) => child.isDirectory())
                .map((child) => `${folder}/${child.name}`);
        })
        .filter((path) => existsSync(join(root, path, 'package.json')));
};
