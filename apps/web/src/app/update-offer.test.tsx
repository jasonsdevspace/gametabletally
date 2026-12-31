import type { ToastAction } from '@jasonsdevspace/design-kit/controls';
import { IDBFactory } from 'fake-indexeddb';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { IMPORTANT } from '../important.js';
import { FORMAT_VERSION } from '../store/format.js';
import { NEWER_DATABASE, openStore } from '../store/store.js';
import { applyUpdate, askBuild, page, screenFound, screenMissing } from '../update.js';
import { AppFrame } from './AppFrame.js';
import { noWakeLock, setShown } from './awake.testing.js';
import { useToast } from './frame-places.js';
import { act, appLine, render, screen, waitFor } from './render.testing.js';
import { ANSWER_WAIT } from './update-offer.js';
import { KEPT_UNDER, WAIT } from './update-wait.js';
import { StandInWorker, watched } from './workers.testing.js';

/*
 * When the app offers a new version, by the screen that is open, with stand-ins for the service
 * worker's registration and the workers it holds, so a newer build is waiting whenever a test says.
 */

const OFFER = 'A new version of the app is ready.';
const OFFERED = `${OFFER} Update is available.`;
const NOTICE =
    'The app was updated in another tab. Reload this page to keep scoring. Reload is available.';
const RELOAD_ONLY = 'The games on this phone need a newer version of the app. Reload is available.';

/** The toast's own status line, where a shown message is said. */
const toastLine = (): HTMLElement => {
    const line = document.querySelector<HTMLElement>('.dk-app-toast [role="log"]');
    if (!line) throw new Error('The toast is not on the page.');
    return line;
};

/**
 * The message the toast shows this moment, or nothing where it shows none. Its line says a message
 * a moment after it shows, so a check that nothing shows reads the toast itself.
 */
const shownNow = (): string =>
    document.querySelector('.dk-toast[data-shown] .dk-toast-message')?.textContent ?? '';

const press = (name: string) => {
    act(() => {
        screen.getByRole('button', { name }).click();
    });
};

/** A worker of a newer build, which says how important it is as a page asks. */
const newer = (state: ServiceWorkerState = 'installed', important = 0) =>
    new StandInWorker(state, { release: '2026.1.3', important });

/** Waits until the page has heard how important a build is, so an offer it allows has been made. */
const heard = (worker: StandInWorker) =>
    act(async () => {
        await askBuild(worker);
    });

/** How often the page has asked a worker to take over. */
const asksToTakeOver = (worker: StandInWorker): number =>
    worker.postMessage.mock.calls.filter(([message]) => message === 'take over').length;

/** The build the page is of, as the build writes it into the page. */
const BUILD = 'a1b2c3';

/** Has the wait begun some time ago, in the build given, or the page's own. */
const beganAgo = (ago: number, build = BUILD) => {
    localStorage.setItem(KEPT_UNDER, `${build} ${String(Date.now() - ago)}`);
};

/** A screen's button that shows a message in the frame's toast, with an action or none. */
const Saver = ({ words, action }: { readonly words: string; readonly action?: ToastAction }) => {
    const show = useToast();
    return (
        <button type="button" onClick={() => show(words, action)}>
            Save
        </button>
    );
};

const frameAt = (screenName: string, search = '', body: ReactNode = null) => (
    <AppFrame screen={screenName} search={search} title={screenName}>
        {body}
    </AppFrame>
);

/** Opens the database at the next version, as a newer build in another tab does. */
const upgradeIn = (factory: IDBFactory) =>
    new Promise<void>((resolve) => {
        const opening = factory.open('gametabletally', FORMAT_VERSION + 1);
        opening.onsuccess = () => {
            opening.result.close();
            resolve();
        };
    });

let reload: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
    // The week is over, so an ordinary update is offered as it is found.
    document.documentElement.dataset['build'] = BUILD;
    beganAgo(WAIT);
    reload = vi.spyOn(page, 'reload').mockImplementation(() => undefined);
});

afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    noWakeLock();
    localStorage.clear();
    delete document.documentElement.dataset['build'];
});

describe('offering a new version', () => {
    it('offers a waiting version in the toast, and applies it only when the visitor agrees', async () => {
        const worker = newer('installed');
        const { workers } = watched(worker);
        render(frameAt('play'));
        await waitFor(() => {
            expect(toastLine()).toHaveTextContent(OFFERED);
        });
        expect(asksToTakeOver(worker)).toBe(0);
        press('Update');
        await waitFor(() => {
            expect(asksToTakeOver(worker)).toBe(1);
        });
        await waitFor(() => {
            expect(appLine()).toHaveTextContent('Updating the app.');
        });
        // The page reloads once the waiting worker has taken over, and only once.
        expect(reload).not.toHaveBeenCalled();
        workers.handOver();
        workers.handOver();
        expect(reload).toHaveBeenCalledTimes(1);
    });

    it('asks the waiting version once the worker in charge has answered', async () => {
        let answer: (response: Response) => void = () => undefined;
        vi.spyOn(globalThis, 'fetch').mockReturnValue(
            new Promise((resolve) => {
                answer = resolve;
            })
        );
        const worker = newer('installed');
        watched(worker);
        applyUpdate();
        await Promise.resolve();
        expect(asksToTakeOver(worker)).toBe(0);
        answer(new Response());
        await waitFor(() => {
            expect(worker.postMessage).toHaveBeenCalledExactlyOnceWith('take over');
        });
    });

    it('asks the waiting version all the same where the worker in charge never answers', async () => {
        const limit = new AbortController();
        vi.spyOn(AbortSignal, 'timeout').mockReturnValue(limit.signal);
        vi.spyOn(globalThis, 'fetch').mockImplementation(
            (_, init) =>
                new Promise((_resolve, reject) => {
                    init?.signal?.addEventListener('abort', () => {
                        reject(new Error('The wait is over.'));
                    });
                })
        );
        const worker = newer('installed');
        watched(worker);
        applyUpdate();
        await Promise.resolve();
        expect(asksToTakeOver(worker)).toBe(0);
        limit.abort();
        await waitFor(() => {
            expect(worker.postMessage).toHaveBeenCalledExactlyOnceWith('take over');
        });
    });

    it('offers nothing on a first install, which has no older version to replace', () => {
        const { workers } = watched(newer('installed'), null);
        render(frameAt('play'));
        expect(shownNow()).toBe('');
        // The first worker taking charge of the page is no update from another tab either.
        act(() => {
            workers.handOver();
        });
        expect(shownNow()).toBe('');
        expect(reload).not.toHaveBeenCalled();
    });

    it("waits while a round is entered, and offers once the visitor leaves the round's screen", async () => {
        const worker = newer();
        watched(worker);
        const { rerender } = render(frameAt('game', '?id=g-1'));
        await heard(worker);
        expect(shownNow()).toBe('');
        rerender(frameAt('game', '?id=g-1&round=2'));
        expect(shownNow()).toBe('');
        rerender(frameAt('scores', '?id=g-1'));
        await waitFor(() => {
            expect(toastLine()).toHaveTextContent(OFFERED);
        });
    });

    it("takes the offer away on the round's screen, and makes it again once the visitor leaves", async () => {
        const { registration } = watched(null);
        const { rerender } = render(frameAt('recap', '?id=g-1'));
        rerender(frameAt('game', '?id=g-2'));
        const worker = newer('installing');
        act(() => {
            registration.found(worker);
            worker.become('installed');
        });
        await heard(worker);
        expect(shownNow()).toBe('');
        rerender(frameAt('play'));
        await waitFor(() => {
            expect(toastLine()).toHaveTextContent(OFFERED);
        });
        rerender(frameAt('game', '?id=g-2'));
        expect(shownNow()).toBe('');
        expect(screen.queryByRole('button', { name: 'Update' })).toBeNull();
        rerender(frameAt('scores', '?id=g-2'));
        await waitFor(() => {
            expect(toastLine()).toHaveTextContent(OFFERED);
        });
    });

    it('makes no offer on the settings screen, which has an Update of its own, and makes it again after', async () => {
        const { registration } = watched(null);
        const { rerender } = render(frameAt('settings'));
        const worker = newer('installing');
        act(() => {
            registration.found(worker);
            worker.become('installed');
        });
        await heard(worker);
        expect(shownNow()).toBe('');
        rerender(frameAt('play'));
        await waitFor(() => {
            expect(shownNow()).toBe(OFFER);
        });
        rerender(frameAt('settings'));
        await waitFor(() => {
            expect(shownNow()).toBe('');
        });
        rerender(frameAt('history'));
        await waitFor(() => {
            expect(shownNow()).toBe(OFFER);
        });
    });

    it("holds an offer the visitor closed until the page is shown again or a round's screen is left", async () => {
        // An ordinary offer that was closed waits a week, so this one is important.
        watched(newer('installed', IMPORTANT + 1));
        const { rerender } = render(frameAt('play'));
        await waitFor(() => {
            expect(toastLine()).toHaveTextContent(OFFERED);
        });
        press('Close');
        expect(shownNow()).toBe('');
        rerender(frameAt('history'));
        rerender(frameAt('players'));
        expect(shownNow()).toBe('');
        setShown(false);
        setShown(true);
        await waitFor(() => {
            expect(toastLine()).toHaveTextContent(OFFERED);
        });
        expect(reload).not.toHaveBeenCalled();
        // Closed again, it is held until the visitor next leaves a round's screen.
        press('Close');
        rerender(frameAt('history'));
        expect(shownNow()).toBe('');
        rerender(frameAt('game', '?id=g-1'));
        rerender(frameAt('scores', '?id=g-1'));
        await waitFor(() => {
            expect(toastLine()).toHaveTextContent(OFFERED);
        });
    });

    it('keeps one offer shown as the visitor moves between screens that allow it', async () => {
        watched(newer());
        const { rerender } = render(frameAt('play'));
        await waitFor(() => {
            expect(toastLine()).toHaveTextContent(OFFERED);
        });
        const said = toastLine().textContent;
        rerender(frameAt('players'));
        expect(toastLine().textContent).toBe(said);
        expect(screen.getAllByRole('button', { name: 'Update' })).toHaveLength(1);
    });

    it('makes the offer again once a message that took its place goes', async () => {
        watched(newer());
        render(frameAt('players', '', <Saver words="Ann is added." />));
        await waitFor(() => {
            expect(toastLine()).toHaveTextContent(OFFERED);
        });
        press('Save');
        await waitFor(() => {
            expect(toastLine()).toHaveTextContent('Ann is added.');
        });
        press('Close');
        await waitFor(() => {
            expect(toastLine()).toHaveTextContent(OFFERED);
        });
    });

    it('never replaces a toast that carries Undo, and offers once that one goes', async () => {
        const undo = { label: 'Undo', onAction: () => undefined };
        const { rerender } = render(
            frameAt('game', '?id=g-1', <Saver words="Round 3 saved." action={undo} />)
        );
        press('Save');
        const worker = newer('installing');
        const { registration } = watched(null);
        act(() => {
            registration.found(worker);
            worker.become('installed');
        });
        rerender(frameAt('scores', '?id=g-1'));
        await waitFor(() => {
            expect(toastLine()).toHaveTextContent('Round 3 saved. Undo is available.');
        });
        await heard(worker);
        expect(screen.queryByRole('button', { name: 'Update' })).toBeNull();
        press('Close');
        await waitFor(() => {
            expect(toastLine()).toHaveTextContent(OFFERED);
        });
    });

    it('makes the offer again for a newer worker once the one agreed to was replaced', async () => {
        const first = newer('installed');
        const { registration, workers } = watched(first);
        render(frameAt('play'));
        await waitFor(() => {
            expect(toastLine()).toHaveTextContent(OFFERED);
        });
        press('Update');
        const second = newer('installing');
        act(() => {
            first.become('redundant');
            registration.found(second);
            second.become('installed');
        });
        setShown(false);
        setShown(true);
        await waitFor(() => {
            expect(toastLine()).toHaveTextContent(OFFERED);
        });
        press('Update');
        await waitFor(() => {
            expect(asksToTakeOver(second)).toBe(1);
        });
        workers.handOver();
        expect(reload).toHaveBeenCalledTimes(1);
    });
});

describe('the week before an ordinary update is offered', () => {
    const DAY = WAIT / 7;
    const note = () => localStorage.getItem(KEPT_UNDER);

    /** The offer made on Play, by a worker that has said how important it is. */
    const offeredBy = async (worker: StandInWorker) => {
        const view = watched(worker);
        const { rerender } = render(frameAt('play'));
        await waitFor(() => {
            expect(shownNow()).toBe(OFFER);
        });
        return { ...view, rerender };
    };

    /** Closes the offer, and lets the page see that it has gone. */
    const close = async () => {
        press('Close');
        await act(async () => {
            await new Promise((resolve) => setTimeout(resolve, 0));
        });
        expect(shownNow()).toBe('');
    };

    /** The page put away and picked up again. */
    const showAgain = () => {
        act(() => {
            setShown(false);
        });
        act(() => {
            setShown(true);
        });
    };

    it('offers nothing until it is over, and the update once it is', async () => {
        beganAgo(WAIT - DAY);
        const worker = newer();
        watched(worker);
        render(frameAt('play'));
        await heard(worker);
        showAgain();
        expect(shownNow()).toBe('');
        beganAgo(WAIT);
        showAgain();
        expect(shownNow()).toBe(OFFER);
    });

    it('starts as a build other than the last one opens, however it was taken on', async () => {
        beganAgo(WAIT, 'd4e5f6');
        const worker = newer();
        watched(worker);
        render(frameAt('play'));
        await heard(worker);
        showAgain();
        expect(shownNow()).toBe('');
        expect(note()).toMatch(new RegExp(`^${BUILD} `));
    });

    it('starts again as the visitor closes the offer, on every screen', async () => {
        const { rerender } = await offeredBy(newer());
        await close();
        showAgain();
        expect(shownNow()).toBe('');
        rerender(frameAt('game', '?id=g-1'));
        rerender(frameAt('scores', '?id=g-1'));
        expect(shownNow()).toBe('');
        beganAgo(WAIT);
        showAgain();
        expect(shownNow()).toBe(OFFER);
    });

    it('starts again for nothing but a close: not Update, a round, Settings or another message', async () => {
        const worker = newer();
        watched(worker);
        const { rerender } = render(frameAt('play', '', <Saver words="Ann is added." />));
        await waitFor(() => {
            expect(shownNow()).toBe(OFFER);
        });
        const before = note();
        rerender(frameAt('game', '?id=g-1'));
        rerender(frameAt('settings'));
        rerender(frameAt('play', '', <Saver words="Ann is added." />));
        expect(shownNow()).toBe(OFFER);
        press('Save');
        press('Close');
        await waitFor(() => {
            expect(shownNow()).toBe(OFFER);
        });
        press('Update');
        await waitFor(() => {
            expect(asksToTakeOver(worker)).toBe(1);
        });
        expect(note()).toBe(before);
        // One that stalls is offered again as the page is shown again.
        expect(shownNow()).toBe('');
        showAgain();
        expect(shownNow()).toBe(OFFER);
    });

    it('does not hold back a more important update, whose close starts no week', async () => {
        beganAgo(0);
        const before = note();
        await offeredBy(newer('installed', IMPORTANT + 1));
        await close();
        expect(note()).toBe(before);
        showAgain();
        expect(shownNow()).toBe(OFFER);
    });

    it('offers an important update that comes after an ordinary one was closed', async () => {
        const first = newer();
        const { registration } = await offeredBy(first);
        await close();
        const second = newer('installing', IMPORTANT + 1);
        act(() => {
            first.become('redundant');
            registration.found(second);
            second.become('installed');
        });
        await waitFor(() => {
            expect(shownNow()).toBe(OFFER);
        });
    });

    it.each([
        [
            'closed where the browser keeps no date',
            async () => {
                vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
                    throw new Error('refused');
                });
                await close();
            },
        ],
        [
            'agreed to and not yet taken',
            async () => {
                press('Update');
                await waitFor(() => {
                    expect(shownNow()).toBe('');
                });
            },
        ],
    ])('offers an important update that comes after an ordinary one was %s', async (_, leave) => {
        const first = newer();
        const { registration } = await offeredBy(first);
        await leave();
        const second = newer('installing', IMPORTANT + 1);
        act(() => {
            first.become('redundant');
            registration.found(second);
            second.become('installed');
        });
        await waitFor(() => {
            expect(shownNow()).toBe(OFFER);
        });
    });

    it('has the offer on the screen stand for an important update that takes its place', async () => {
        const first = newer();
        const { registration } = await offeredBy(first);
        const before = note();
        const second = newer('installing', IMPORTANT + 1);
        act(() => {
            registration.found(second);
            second.become('installed');
            first.become('redundant');
        });
        await heard(second);
        expect(shownNow()).toBe(OFFER);
        await close();
        expect(note()).toBe(before);
    });

    it('is not offered again as the visitor takes an important update that took its place', async () => {
        const first = newer();
        const { registration } = await offeredBy(first);
        const second = newer('installing', IMPORTANT + 1);
        act(() => {
            registration.found(second);
            second.become('installed');
            first.become('redundant');
        });
        await heard(second);
        press('Update');
        await act(async () => {
            await new Promise((resolve) => setTimeout(resolve, 0));
        });
        expect(shownNow()).toBe('');
    });

    it('asks each waiting worker once, and offers nothing while the answer is awaited', async () => {
        const worker = new StandInWorker('installed');
        watched(worker);
        const { rerender } = render(frameAt('play'));
        showAgain();
        rerender(frameAt('history'));
        expect(shownNow()).toBe('');
        expect(worker.postMessage.mock.calls.map(([message]) => message)).toEqual(['version']);
        worker.answer({ release: '2026.1.3', important: IMPORTANT });
        await waitFor(() => {
            expect(shownNow()).toBe(OFFER);
        });
    });

    it('offers an update whose worker never answers, and takes an answer that comes late', async () => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
        beganAgo(0);
        const worker = new StandInWorker('installed');
        watched(worker);
        const { rerender } = render(frameAt('play'));
        act(() => {
            vi.advanceTimersByTime(ANSWER_WAIT - 1);
        });
        expect(shownNow()).toBe('');
        act(() => {
            vi.advanceTimersByTime(1);
        });
        expect(shownNow()).toBe(OFFER);
        worker.answer({ release: '2026.1.3', important: IMPORTANT });
        await heard(worker);
        // An offer already made stays, and one taken away waits out its week.
        expect(shownNow()).toBe(OFFER);
        rerender(frameAt('game', '?id=g-1'));
        rerender(frameAt('scores', '?id=g-1'));
        expect(shownNow()).toBe('');
    });

    it.each([
        ['nothing', null, true],
        ['a word', 'version', true],
        ['a number below zero', { important: -1 }, true],
        ['no number that can be read', { important: 'very' }, true],
        ['no number, as an older build does', { release: '2026.1.1' }, false],
    ])(
        'reads a worker that says %s so a fault never hides an update',
        async (_what, said, offers) => {
            beganAgo(0);
            const worker = new StandInWorker('installed', said);
            watched(worker);
            render(frameAt('play'));
            await heard(worker);
            expect(shownNow()).toBe(offers ? OFFER : '');
        }
    );

    it('is left out where the browser keeps nothing, and a closed offer is held until the page is shown again', async () => {
        const refuse = () => {
            throw new DOMException('No storage.', 'SecurityError');
        };
        vi.spyOn(Storage.prototype, 'getItem').mockImplementation(refuse);
        vi.spyOn(Storage.prototype, 'setItem').mockImplementation(refuse);
        const { rerender } = await offeredBy(newer());
        press('Close');
        rerender(frameAt('history'));
        expect(shownNow()).toBe('');
        showAgain();
        expect(shownNow()).toBe(OFFER);
    });
});

describe('a page a newer database refuses', () => {
    /** Makes the page's database newer than this build, and has the page try to open it. */
    const refuse = async () => {
        const factory = new IDBFactory();
        await upgradeIn(factory);
        await act(async () => {
            await expect(openStore(factory)).rejects.toThrow(NEWER_DATABASE);
        });
    };

    it("offers the update on any screen, the round's too", async () => {
        // Its week has only begun, which a page that can open no game does not wait for.
        beganAgo(0);
        const worker = newer();
        const { registration } = watched(worker);
        render(frameAt('game', '?id=g-1'));
        await heard(worker);
        expect(shownNow()).toBe('');
        await refuse();
        await waitFor(() => {
            expect(toastLine()).toHaveTextContent(OFFERED);
        });
        // The browser is asked for the newer build, in case it has not found it yet.
        expect(registration.update).toHaveBeenCalled();
    });

    it('offers a reload where no newer worker is waiting', async () => {
        watched(null);
        render(frameAt('game', '?id=g-1'));
        await refuse();
        await waitFor(() => {
            expect(toastLine()).toHaveTextContent(RELOAD_ONLY);
        });
        press('Reload');
        expect(reload).toHaveBeenCalledTimes(1);
    });

    it('offers a reload where no worker is in charge of the page', async () => {
        watched(newer('installed'), null);
        render(frameAt('play'));
        await refuse();
        await waitFor(() => {
            expect(toastLine()).toHaveTextContent(RELOAD_ONLY);
        });
        press('Reload');
        expect(reload).toHaveBeenCalledTimes(1);
    });
});

describe('a page another tab updated', () => {
    it('says so with a Reload, and reloads only once the page is hidden', async () => {
        const { workers } = watched(null);
        render(frameAt('scores', '?id=g-1'));
        act(() => {
            workers.handOver();
        });
        await waitFor(() => {
            expect(toastLine()).toHaveTextContent(NOTICE);
        });
        expect(reload).not.toHaveBeenCalled();
        setShown(false);
        expect(reload).toHaveBeenCalledTimes(1);
    });

    it("waits for the visitor to leave the round's screen, while its store is still open", async () => {
        const { workers } = watched(null);
        const { rerender } = render(frameAt('game', '?id=g-1'));
        act(() => {
            workers.handOver();
        });
        expect(shownNow()).toBe('');
        rerender(frameAt('scores', '?id=g-1'));
        await waitFor(() => {
            expect(toastLine()).toHaveTextContent(NOTICE);
        });
    });

    it('says so again on the next arrival once the visitor closes it', async () => {
        const { workers } = watched(null);
        const { rerender } = render(frameAt('play'));
        act(() => {
            workers.handOver();
        });
        await waitFor(() => {
            expect(toastLine()).toHaveTextContent(NOTICE);
        });
        press('Close');
        rerender(frameAt('play'));
        expect(shownNow()).toBe('');
        rerender(frameAt('history'));
        await waitFor(() => {
            expect(toastLine()).toHaveTextContent(NOTICE);
        });
    });

    it('reloads at once where the page is hidden as it happens', () => {
        const { workers } = watched(null);
        render(frameAt('play'));
        setShown(false);
        act(() => {
            workers.handOver();
        });
        expect(reload).toHaveBeenCalledTimes(1);
    });

    it('says so on any screen once a newer build closes the store, in place of an Undo, and waits for the visitor', async () => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
        watched(null);
        const undo = { label: 'Undo', onAction: () => undefined };
        render(frameAt('game', '?id=g-1', <Saver words="Round 3 saved." action={undo} />));
        press('Save');
        const factory = new IDBFactory();
        const store = await openStore(factory);
        await act(async () => {
            await upgradeIn(factory);
        });
        expect(store.closed()).toBe(true);
        // The toast's line says a message a moment after it shows.
        act(() => {
            vi.advanceTimersByTime(150);
        });
        expect(toastLine()).toHaveTextContent(NOTICE);
        act(() => {
            vi.advanceTimersByTime(4000);
        });
        expect(reload).not.toHaveBeenCalled();
        press('Reload');
        expect(reload).toHaveBeenCalledTimes(1);
    });

    it('reloads once however often the page is hidden after the store closes', async () => {
        watched(null);
        render(frameAt('players'));
        const factory = new IDBFactory();
        await openStore(factory);
        await act(async () => {
            await upgradeIn(factory);
        });
        expect(reload).not.toHaveBeenCalled();
        setShown(false);
        setShown(true);
        setShown(false);
        expect(reload).toHaveBeenCalledTimes(1);
    });
});

describe('a page whose screen did not load', () => {
    const MISSING =
        'This screen could not load. Reload this page to keep scoring. Reload is available.';

    afterEach(() => {
        act(() => {
            screenFound();
        });
    });

    it("offers a reload at once, the round's screen too, and keeps it once the worker is found", async () => {
        // A page left by another test's replaced build starts afresh.
        watched(null);
        render(frameAt('game', '?id=g-1'));
        act(() => {
            screenMissing();
        });
        await waitFor(() => {
            expect(toastLine()).toHaveTextContent(MISSING);
        });
        act(() => {
            watched(null);
        });
        await new Promise((resolve) => setTimeout(resolve, 50));
        expect(toastLine()).toHaveTextContent(MISSING);
    });

    it('takes the reload away once a screen loads after all', async () => {
        watched(null);
        render(frameAt('history'));
        act(() => {
            screenMissing();
        });
        await waitFor(() => {
            expect(toastLine()).toHaveTextContent(MISSING);
        });
        act(() => {
            screenFound();
        });
        await waitFor(() => {
            expect(shownNow()).not.toContain('This screen could not load.');
        });
    });
});
