import { hearNewer } from './store/newer.js';

/**
 * A newer build of the app, which the service worker installs beside the one running and keeps
 * waiting until the visitor agrees to it.
 *
 * The page watches the worker's registration for a worker that has installed and waits, and asks
 * the browser for a newer build each time the page is shown again, so a phone picked up the next
 * day finds one. A screen offers what is waiting, and agreeing hands the page to it: the waiting
 * worker is asked to take over, and the page reloads once it has.
 *
 * A worker that takes over takes over every tab of the app, so a tab that did not agree finds the
 * build it runs replaced, as it does when a newer build closes the database under it. Such a tab
 * reloads at once where it is hidden, and otherwise says so and waits for the visitor.
 */

/**
 * What the page has to offer, the most pressing first: a reload, once a newer build has closed
 * the database under it or taken over from another tab, or once a screen's file did not load, a
 * reload or the waiting build where the phone's games were saved by a newer one, the waiting
 * build, or nothing.
 */
export type UpdateState =
    'closed' | 'replaced' | 'missing' | 'reload' | 'needed' | 'ready' | 'none';

/** What the page reads of a worker. */
export interface Worker extends EventTarget {
    readonly state: ServiceWorkerState;
    readonly postMessage: (message: unknown, options?: StructuredSerializeOptions) => void;
}

/** What the page reads of the worker's registration. */
export interface Registration extends EventTarget {
    readonly waiting: Worker | null;
    readonly installing: Worker | null;
    readonly update: () => Promise<unknown>;
}

/** What the page reads of its workers: the one in charge of it, which a first visit has none of. */
interface Workers extends EventTarget {
    readonly controller: unknown;
}

/** The page's own reload, which a test stands in for. */
export const page = {
    reload: (): void => {
        location.reload();
    },
};

/*
 * What the page watches. The settings page reads these as they stand, and is told of a change as
 * any listener is, so what it does with them is in its own file and not on every page.
 */

/** The registration the page watches, or null where no worker runs. */
export let registration: Registration | null = null;
export let workers: Workers | null = null;
/** The worker of a newer build that has installed and waits. */
export let waiting: Worker | null = null;
/** Whether the visitor has agreed to the waiting build and the page is being handed to it. */
export let applying = false;
let needed = false;
/** How the build this page runs was replaced, where it was. */
let outdated: 'closed' | 'replaced' | 'missing' | null = null;
const listeners = new Set<() => void>();

const notify = () => {
    for (const listener of listeners) listener();
};

/** Asks the browser whether the server holds a newer build, which it installs where it does. */
const check = () => {
    registration?.update().catch(() => undefined);
};

export const subscribeUpdate = (listener: () => void): (() => void) => {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
};

export const updateState = (): UpdateState => {
    if (outdated) return outdated;
    // A page a newer database refused with no newer worker to hand it to can still reload, which a
    // page no worker serves takes from the network.
    if (needed) return waiting && workers?.controller ? 'needed' : 'reload';
    return waiting ? 'ready' : 'none';
};

/**
 * Marks the build this page runs as replaced, and reloads at once where the page is hidden, since
 * no one is reading it.
 */
const replace = (how: 'closed' | 'replaced') => {
    if (document.visibilityState === 'hidden') {
        page.reload();
        return;
    }
    if (outdated !== 'closed') outdated = how;
    notify();
};

/** Holds the worker that has installed and waits, until it moves on or is replaced. */
const track = (worker: Worker | null) => {
    // A first install has no build to replace, so a worker counts only beside one in charge.
    if (!worker || !workers?.controller) return;
    const settle = () => {
        if (worker.state === 'installed' && waiting !== worker) {
            // A newer worker in the place of one agreed to is offered afresh.
            applying = false;
            waiting = worker;
        } else if (worker.state !== 'installed' && waiting === worker) {
            waiting = null;
            // One that was replaced will never take over, so the next can be agreed to. One that
            // is taking over keeps the page waiting to reload.
            if (worker.state === 'redundant') applying = false;
        }
        notify();
    };
    worker.addEventListener('statechange', settle);
    settle();
};

/** Watches the registration the page holds, and the page's workers, for a newer build. */
export const watchUpdates = (
    found: Registration,
    container: Workers = navigator.serviceWorker
): void => {
    if (!registration)
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible') check();
        });
    registration = found;
    workers = container;
    waiting = null;
    needed = false;
    applying = false;
    // A screen whose file did not load before the worker's registration was found still offers
    // its reload.
    if (outdated !== 'missing') outdated = null;
    // A first visit's worker taking charge is no newer build, so only a change from one in charge
    // is. The page that agreed reloads into it, and any other is told.
    let controlled = Boolean(container.controller);
    container.addEventListener('controllerchange', () => {
        if (applying) page.reload();
        else if (controlled) replace('replaced');
        applying = false;
        controlled = true;
    });
    track(found.waiting);
    track(found.installing);
    found.addEventListener('updatefound', () => {
        track(found.installing);
        notify();
    });
    notify();
};

/**
 * Marks the waiting build as one the page cannot do without, as when the phone's games were saved
 * by it, and asks for it where it has not been found yet.
 */
export const updateNeeded = (): void => {
    if (needed) return;
    needed = true;
    check();
    notify();
};

/**
 * Marks a screen's file as one that did not load with the browser online, as when a newer build
 * took it off the server or the connection let it down, so the page offers a reload.
 */
export const screenMissing = (): void => {
    if (outdated !== null) return;
    outdated = 'missing';
    notify();
};

/** Takes the reload away once a screen has loaded after all, as on the next move. */
export const screenFound = (): void => {
    if (outdated !== 'missing') return;
    outdated = null;
    notify();
};

/** What each waiting worker has been asked, so one is asked once whoever reads its answer. */
const asked = new WeakMap<Worker, Promise<unknown>>();

/**
 * What a waiting worker says of the build it holds, its version and how important it is, over a
 * channel, which needs no connection. A worker that never answers is for whoever asked to give up
 * on. The worker in charge is never asked, since a message starts its half a minute of idle time
 * again, as decision record 8 sets out.
 */
export const askBuild = (worker: Worker): Promise<unknown> => {
    const before = asked.get(worker);
    if (before) return before;
    const answer = new Promise<unknown>((resolve) => {
        const { port1, port2 } = new MessageChannel();
        port1.onmessage = ({ data }: MessageEvent<unknown>) => {
            port1.close();
            resolve(data);
        };
        worker.postMessage('version', { transfer: [port2] });
    });
    asked.set(worker, answer);
    return answer;
};

/**
 * The longest the worker in charge has to answer before the waiting one is asked anyway, in
 * milliseconds. Well past what a slow phone takes to start a worker, since asking while it still
 * starts is what makes the waiting one wait.
 */
const ANSWER_WAIT = 10_000;

/**
 * Hands the page to the waiting worker, and reloads it once that worker has taken over.
 *
 * Chrome holds a stopped worker half started once a pointer is on a link, and a worker asked to
 * replace one held so waits five minutes. A file the worker in charge answers from its cache has
 * it running first, so it is replaced at once, but for a rare wait that decision record 8 sets
 * out. One that does not answer is not waited on for long.
 */
export const applyUpdate = (): void => {
    if (!waiting || applying) return;
    applying = true;
    notify();
    const next = waiting;
    const ask = () => {
        next.postMessage('take over');
    };
    fetch('/favicon.svg', { signal: AbortSignal.timeout(ANSWER_WAIT) }).then(ask, ask);
};

hearNewer((how) => {
    if (how === 'refused') updateNeeded();
    else replace('closed');
});
