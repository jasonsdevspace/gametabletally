import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { precacheOf } from './precache.js';

const builds: string[] = [];

/** A build folder holding the files given, by path. */
const buildOf = (files: Record<string, string>): string => {
    const dist = mkdtempSync(join(tmpdir(), 'precache-'));
    builds.push(dist);
    for (const [path, text] of Object.entries(files)) {
        mkdirSync(join(dist, path, '..'), { recursive: true });
        writeFileSync(join(dist, path), text);
    }
    return dist;
};

afterEach(() => {
    for (const dist of builds.splice(0)) rmSync(dist, { recursive: true });
});

describe('the precache list of a build', () => {
    it('lists every file but the worker itself', () => {
        const dist = buildOf({ 'index.html': 'a', 'about/index.html': 'b', 'sw.js': 'w' });
        expect(precacheOf(dist).files).toEqual(['/about/index.html', '/index.html']);
    });

    it('takes a new version when a file changes and keeps its name', () => {
        const before = precacheOf(buildOf({ 'index.html': 'a', 'manifest.webmanifest': '{}' }));
        const after = precacheOf(buildOf({ 'index.html': 'a', 'manifest.webmanifest': '{ }' }));
        expect(after.files).toEqual(before.files);
        expect(after.version).not.toBe(before.version);
    });

    it('takes a new version when the worker alone changes', () => {
        const versionWith = (worker: string) =>
            precacheOf(buildOf({ 'index.html': 'a', 'sw.js': worker })).version;
        expect(versionWith('answers')).not.toBe(versionWith('answers more'));
    });

    it('keeps its version once it is written into the worker and each page', () => {
        const page = (build: string) => `<html lang="en" data-build="${build}"><p>Play</p></html>`;
        const list = JSON.stringify(JSON.stringify({ version: 'abc', files: ['/index.html'] }));
        const before = { 'index.html': page(''), 'sw.js': 'x("__GAME_TABLE_TALLY_PRECACHE__")' };
        const after = { 'index.html': page('abc'), 'sw.js': `x(${list})` };
        expect(precacheOf(buildOf(after)).version).toBe(precacheOf(buildOf(before)).version);
        // What the page and the worker hold beside it still counts.
        for (const file of ['index.html', 'sw.js'] as const)
            expect(precacheOf(buildOf({ ...after, [file]: `${after[file]} ` })).version).not.toBe(
                precacheOf(buildOf(after)).version
            );
    });

    it('keeps its version when nothing changes', () => {
        const files = { 'index.html': 'a', 'assets/app.js': 'b' };
        expect(precacheOf(buildOf(files)).version).toBe(precacheOf(buildOf(files)).version);
    });
});
