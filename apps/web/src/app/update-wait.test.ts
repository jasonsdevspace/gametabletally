import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { isWaiting, KEPT_UNDER, noteBuild, startWait, WAIT } from './update-wait.js';

/*
 * The week an ordinary update waits, by the note the phone keeps, on a clock set by the test.
 */

const NOW = new Date('2027-01-20T12:00:00Z').getTime();
const MINUTE = 60_000;

/** The note as it is kept, for the build this page is of or another. */
const noteOf = (since: number | string, build = 'a1b2c3') => `${build} ${String(since)}`;

beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: NOW });
    document.documentElement.dataset['build'] = 'a1b2c3';
});

afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    localStorage.clear();
    delete document.documentElement.dataset['build'];
});

describe('the week between ordinary updates', () => {
    it.each([
        ['has only begun', noteOf(NOW), true],
        ['has a minute left', noteOf(NOW - WAIT + MINUTE), true],
        ['is over', noteOf(NOW - WAIT), false],
        ['began in the future, by a clock that was changed', noteOf(NOW + MINUTE), false],
        ['has a date that cannot be read', noteOf('yesterday'), false],
        ['has no date', 'a1b2c3', false],
    ])('holds an update back only while it lasts: a week that %s', (_when, note, waits) => {
        localStorage.setItem(KEPT_UNDER, note);
        expect(isWaiting()).toBe(waits);
    });

    it('is seven days', () => {
        startWait();
        vi.setSystemTime(new Date('2027-01-27T11:59:00Z'));
        expect(isWaiting()).toBe(true);
        vi.setSystemTime(new Date('2027-01-27T12:00:00Z'));
        expect(isWaiting()).toBe(false);
    });

    it.each([
        ['none is kept', null],
        ['another build ran last', noteOf(NOW - WAIT, 'd4e5f6')],
        ['a build whose version starts the same ran last', noteOf(NOW - WAIT, 'a1b2c3d4')],
    ])('starts as the app opens where %s', (_when, note) => {
        if (note !== null) localStorage.setItem(KEPT_UNDER, note);
        noteBuild();
        expect(localStorage.getItem(KEPT_UNDER)).toBe(noteOf(NOW));
        expect(isWaiting()).toBe(true);
    });

    it('goes on where the same build opens again', () => {
        localStorage.setItem(KEPT_UNDER, noteOf(NOW - MINUTE));
        noteBuild();
        expect(localStorage.getItem(KEPT_UNDER)).toBe(noteOf(NOW - MINUTE));
    });

    it('holds nothing back where the browser keeps nothing, and says so', () => {
        const refuse = () => {
            throw new DOMException('No storage.', 'SecurityError');
        };
        vi.spyOn(Storage.prototype, 'getItem').mockImplementation(refuse);
        vi.spyOn(Storage.prototype, 'setItem').mockImplementation(refuse);
        noteBuild();
        expect(startWait()).toBe(false);
        expect(isWaiting()).toBe(false);
    });
});
