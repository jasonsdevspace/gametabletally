import { vi } from 'vitest';

import { watchUpdates, type Worker } from '../update.js';

/*
 * Stand-ins for the service worker's registration and the workers it holds, so a test says when a
 * newer build is found, downloads, waits and takes over.
 */

/** A worker of a newer build, at the state it has reached, and what the page sends it. */
export class StandInWorker extends EventTarget {
    readonly postMessage = vi.fn<Worker['postMessage']>();

    /** A worker given nothing to say never answers a page that asks about its build. */
    constructor(
        public state: ServiceWorkerState,
        says?: unknown
    ) {
        super();
        if (says !== undefined)
            this.postMessage.mockImplementation(
                (_message: unknown, options?: StructuredSerializeOptions) => {
                    this.answer(says, options);
                }
            );
    }

    /** Answers a page that asked, on the port it sent with its question. */
    answer(says: unknown, options: StructuredSerializeOptions | undefined = this.asked()): void {
        const [port] = options?.transfer ?? [];
        if (port instanceof MessagePort) port.postMessage(says);
    }

    /** What came with the page's question, where it has asked one. */
    private asked(): StructuredSerializeOptions | undefined {
        return this.postMessage.mock.calls.find(([message]) => message === 'version')?.[1];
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
