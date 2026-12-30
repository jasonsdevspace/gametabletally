import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { releaseOf } from './release.js';

const folders: string[] = [];

const folder = (): string => {
    const made = mkdtempSync(join(tmpdir(), 'release-'));
    folders.push(made);
    return made;
};

/** Runs git with an identity of its own, clear of the settings of whoever runs the test. */
const git = (cwd: string, args: readonly string[], date = '2026-01-01T12:00:00-06:00') =>
    execFileSync('git', args, {
        cwd,
        encoding: 'utf8',
        env: {
            PATH: process.env['PATH'],
            GIT_CONFIG_GLOBAL: '/dev/null',
            GIT_CONFIG_SYSTEM: '/dev/null',
            GIT_AUTHOR_NAME: 'A',
            GIT_AUTHOR_EMAIL: 'a@example.com',
            GIT_COMMITTER_NAME: 'A',
            GIT_COMMITTER_EMAIL: 'a@example.com',
            GIT_AUTHOR_DATE: date,
            GIT_COMMITTER_DATE: date,
        },
    });

/** A repository with a commit for each file and date given, in order. */
const historyOf = (commits: readonly (readonly [path: string, date: string])[]): string => {
    const root = folder();
    git(root, ['init', '--quiet']);
    commits.forEach(([path, date], at) => {
        mkdirSync(dirname(join(root, path)), { recursive: true });
        writeFileSync(join(root, path), String(at));
        git(root, ['add', '--all']);
        git(root, ['commit', '--quiet', '--message', path], date);
    });
    return root;
};

afterEach(() => {
    for (const made of folders.splice(0)) rmSync(made, { recursive: true });
});

const APP = 'apps/web/src/app/Play.tsx';

describe("the app's version", () => {
    it('is the day of the newest commit to the app, numbered from the second of that day', () => {
        const first = ['apps/web/index.html', '2026-12-29T09:00:00-06:00'] as const;
        const second = [APP, '2026-12-30T09:00:00-06:00'] as const;
        const third = ['packages/scoring/src/skyjo.ts', '2026-12-30T10:00:00-06:00'] as const;
        expect(releaseOf(historyOf([first, second]))).toBe('2026.12.30');
        expect(releaseOf(historyOf([first, second, third]))).toBe('2026.12.30.2');
    });

    it.each([
        'README.md',
        'package-lock.json',
        'apps/web/e2e/bar.spec.ts',
        'apps/web/src/app/Play.test.tsx',
        'apps/web/src/app/status.testing.ts',
        'apps/web/scripts/serve.mjs',
    ])('stays as it was after a commit to %s alone', (path) => {
        const root = historyOf([
            [APP, '2026-12-29T09:00:00-06:00'],
            [path, '2026-12-30T09:00:00-06:00'],
        ]);
        expect(releaseOf(root)).toBe('2026.12.29');
    });

    it('takes the day where the app is made, whatever zone a commit was made in', () => {
        expect(releaseOf(historyOf([[APP, '2026-12-31T04:30:00+00:00']]))).toBe('2026.12.30');
    });

    it('is refused where part of the history is missing, or no commit is to the app', () => {
        const whole = historyOf([
            [APP, '2026-12-29T09:00:00-06:00'],
            ['README.md', '2026-12-30T09:00:00-06:00'],
        ]);
        const part = folder();
        git(part, ['clone', '--quiet', '--depth=1', `file://${whole}`, '.']);
        expect(() => releaseOf(part)).toThrow('whole history');
        expect(() => releaseOf(historyOf([['README.md', '2026-12-30T09:00:00-06:00']]))).toThrow(
            'has no version'
        );
    });
});
