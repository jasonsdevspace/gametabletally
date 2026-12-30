import { useStatus } from '@jasonsdevspace/design-kit/react';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

import { RELEASE } from '../release.js';
import { REPLACED } from '../store/store.js';
import {
    applying,
    registration as watched,
    subscribeUpdate,
    type UpdateState,
    updateState,
    waiting as held,
    type Worker,
    workers,
} from '../update.js';

/*
 * Checking for a newer version on the settings page, and what the page says of one. It is part of
 * the settings page's own file, so no other screen carries it.
 */

/** How long a check goes on with nothing found before it is said to have failed, in milliseconds. */
export const CHECK_WAIT = 10_000;

/** How long the words said of a waiting version hold for its number, in milliseconds. */
export const NAME_WAIT = 2000;

/** What the page says of the app's version, or null while there is nothing to say. */
type Status = 'replaced' | 'ready' | 'downloading' | 'newest' | 'failed' | null;

const watchedNow = () => watched;

/** The worker of a newer build that has installed and waits. */
const waitingNow = () => held;

/** The worker of a newer build still downloading. A first visit's own worker is not one. */
const incomingNow = (): Worker | null => {
    const worker = watched?.installing;
    return worker?.state === 'installing' && workers?.controller ? worker : null;
};

const nothing = () => null;
const none = (): UpdateState => 'none';

/** The version a worker's answer names, or null where it names none. */
const releaseIn = (answer: unknown): string | null => {
    if (typeof answer !== 'object' || answer === null) return null;
    const release: unknown = Reflect.get(answer, 'release');
    return typeof release === 'string' ? release : null;
};

/**
 * Asks a waiting worker which version it holds, over a channel, which needs no connection. A
 * worker too slow to answer is first given as naming none, and then as it answers. Returns what
 * stops asking.
 */
const askRelease = (worker: Worker, answer: (release: string | null) => void): (() => void) => {
    const { port1, port2 } = new MessageChannel();
    const timer = setTimeout(() => {
        answer(null);
    }, NAME_WAIT);
    port1.onmessage = ({ data }: MessageEvent<unknown>) => {
        clearTimeout(timer);
        answer(releaseIn(data));
    };
    worker.postMessage('version', { transfer: [port2] });
    return () => {
        clearTimeout(timer);
        port1.close();
    };
};

/** The version the waiting worker names, with the worker that named it, once it has been asked. */
const useNamed = (waiting: Worker | null) => {
    const [named, setNamed] = useState<{
        readonly worker: Worker;
        readonly release: string | null;
    } | null>(null);
    useEffect(
        () =>
            waiting === null
                ? undefined
                : askRelease(waiting, (release) => {
                      setNamed({ worker: waiting, release });
                  }),
        [waiting]
    );
    return named?.worker === waiting ? named : null;
};

const statusOf = (
    state: UpdateState,
    at: {
        readonly waiting: Worker | null;
        readonly incoming: Worker | null;
        readonly found: 'newest' | 'failed' | null;
    }
): Status => {
    if (state === 'closed' || state === 'replaced') return 'replaced';
    if (at.waiting !== null) return 'ready';
    return at.incoming === null ? at.found : 'downloading';
};

const wordsOf = (status: Status, release: string | null): string | null => {
    switch (status) {
        case 'replaced':
            return REPLACED;
        case 'ready':
            // An update to the build's tools alone makes a newer build with the same version.
            return release === null || release === RELEASE
                ? 'A newer version is ready.'
                : `Version ${release} is ready.`;
        case 'downloading':
            return 'A newer version is downloading.';
        case 'newest':
            return 'You have the newest version.';
        case 'failed':
            return 'The app could not get a newer version. Check your connection and try again.';
        case null:
            return null;
    }
};

const updatingNow = () => applying;
const notUpdating = () => false;

/** Whether Update was pressed, on this visit to the page or one before, and the page waits. */
export const useUpdating = (): boolean =>
    useSyncExternalStore(subscribeUpdate, updatingNow, notUpdating);

/** What is known of a check, and how many have been answered, so each answer is said. */
interface Checked {
    readonly running: boolean;
    readonly answered: number;
    readonly found: 'newest' | 'failed' | null;
}

/**
 * What the page shows of a newer version, and the check for one. A version found is shown ahead of
 * the check's answer, since a browser answers a check before or after the version it found has
 * downloaded. The words are said as they change and once for each check, and never as the page
 * opens.
 */
export const useUpdateCheck = () => {
    const say = useStatus();
    const state = useSyncExternalStore(subscribeUpdate, updateState, none);
    const registration = useSyncExternalStore(subscribeUpdate, watchedNow, nothing);
    const waiting = useSyncExternalStore(subscribeUpdate, waitingNow, nothing);
    const incoming = useSyncExternalStore(subscribeUpdate, incomingNow, nothing);
    const named = useNamed(waiting);
    const [{ running, answered, found }, setChecked] = useState<Checked>({
        running: false,
        answered: 0,
        found: null,
    });
    // Ends the check under way, whose answer is then not waited for.
    const going = useRef<AbortController | null>(null);
    useEffect(
        () => () => {
            going.current?.abort();
        },
        []
    );

    const answer = (result: Checked['found']) => {
        going.current?.abort();
        setChecked((before) => ({
            running: false,
            answered: before.answered + 1,
            found: result,
        }));
    };

    // A download that fails leaves a worker that is no use, with a check under way or none. It is
    // read from the draw the change brings and not from an event of the worker's, since that draw
    // comes before a second listener to the event would be called.
    const downloading = useRef<Worker | null>(null);
    useEffect(() => {
        const was = downloading.current;
        downloading.current = incoming;
        if (was?.state === 'redundant' && incoming === null && waiting === null) answer('failed');
    }, [incoming, waiting]);

    // A newer version found since makes the last answer old, so it never shows again once that
    // version has moved on.
    if (found !== null && (waiting ?? incoming) !== null)
        setChecked((before) => ({ ...before, found: null }));

    const check = () => {
        if (registration === null || running) return;
        const controller = new AbortController();
        const { signal } = controller;
        going.current = controller;
        setChecked((before) => ({ ...before, running: true, found: null }));
        const end = (result: Checked['found']) => {
            if (signal.aborted) return;
            answer((waitingNow() ?? incomingNow()) ? null : result);
        };
        const timer = setTimeout(end, CHECK_WAIT, 'failed');
        signal.addEventListener('abort', () => {
            clearTimeout(timer);
        });
        // Heard apart from the answer, which WebKit gives only once the download has ended.
        registration.addEventListener(
            'updatefound',
            () => {
                if (incomingNow() !== null) end(null);
            },
            { signal }
        );
        registration.update().then(
            () => {
                end('newest');
            },
            () => {
                end('failed');
            }
        );
    };

    const status = statusOf(state, { waiting, incoming, found });
    const words = wordsOf(status, named?.release ?? null);
    // What was last said, or stood as the page opened.
    const told = useRef<{
        readonly status: Status;
        readonly waiting: Worker | null;
        readonly answered: number;
    } | null>(null);
    const unnamed = status === 'ready' && named === null;
    useEffect(() => {
        if (registration === null) return;
        const was = told.current;
        if (was?.status === status && was.waiting === waiting && was.answered === answered) return;
        // Said once the waiting version has given its number, or has been too slow to.
        if (was !== null && unnamed) return;
        told.current = { status, waiting, answered };
        // The toast says first that another tab replaced the page, and a check says it again.
        const first = status === 'replaced' && was?.status !== 'replaced';
        if (was !== null && words !== null && !first) say(words);
    }, [registration, status, waiting, answered, unnamed, words, say]);

    return { canCheck: registration !== null, checking: running, check, status, words };
};
