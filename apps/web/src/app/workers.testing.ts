import { vi } from 'vitest';

import { watchUpdates } from '../update.js';

/*
 * Stand-ins for the service worker's registration and the workers it holds, so a test says when a
 * newer build is found, downloads, waits and takes over.
 */

/** A worker of a newer build, at the state it has reached, and what the page sends it. */
export class StandInWorker extends EventTarget {
    readonly postMessage = vi.fn();

    constructor(public state: ServiceWorkerState) {
        super();
    }

    /** Moves on to a later state, as the browser moves a worker through its install. */
    become(state: ServiceWorkerState): void {
        this.state = state;
        this.dispatchEvent(new Event('statechange'));
    }
}

/** The registration the page holds, with the worker waiting or installing in it. */
export class StandInRegistration extends EventTarget {
    waiting: StandInWorker | null = null;
    installing: StandInWorker | null = null;
    readonly update = vi.fn(() => Promise.resolve());

    /** A newer build found by the browser, starting its install. */
    found(worker: StandInWorker): void {
        this.installing = worker;
        this.dispatchEvent(new Event('updatefound'));
    }
}

/** The page's view of its workers: the one in charge of it, and its change of hands. */
export class StandInWorkers extends EventTarget {
    controller: object | null = {};

    /** Another worker takes charge of the page, as one does when any tab agrees to it. */
    handOver(): void {
        this.controller = {};
        this.dispatchEvent(new Event('controllerchange'));
    }
}

/** A registration and its page's workers, watched as the app watches its own. */
export const watched = (
    waiting: StandInWorker | null = new StandInWorker('installed'),
    controller: object | null = {}
) => {
    const registration = new StandInRegistration();
    const workers = new StandInWorkers();
    workers.controller = controller;
    registration.waiting = waiting;
    watchUpdates(registration, workers);
    return { registration, workers };
};
