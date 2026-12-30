import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { page } from '../update.js';
import { AppFrame } from './AppFrame.js';
import { act, appLine, render, screen, within } from './render.testing.js';
import { SettingsScreen, Version } from './SettingsScreen.js';
import { CHECK_WAIT, NAME_WAIT } from './update-check.js';
import { StandInWorker, watched } from './workers.testing.js';

/*
 * The settings screen: the parts it holds, and each state of the app's version over stand-ins for
 * the browser's workers. The tests' own build is version 2026.1.2.
 */

const NEWEST = 'You have the newest version.';
const DOWNLOADING = 'A newer version is downloading.';
const READY = 'A newer version is ready.';
const FAILED = 'The app could not get a newer version. Check your connection and try again.';

const inVersion = () => within(screen.getByRole('region', { name: 'App version' }));
const checkButton = () => inVersion().getByRole('button', { name: 'Check for updates' });
const update = () => inVersion().queryByRole('button', { name: 'Update' });

/** Lets every promise and every timer due within a time go by. */
const pass = (time = 0) => act(() => vi.advanceTimersByTimeAsync(time));

const pressCheck = async () => {
    act(() => {
        checkButton().click();
    });
    await pass();
};

/** Every message the status line gives from now on, in order. */
const listening = () => {
    const heard: string[] = [];
    const watch = new MutationObserver((changes) => {
        for (const { addedNodes } of changes)
            for (const node of addedNodes) heard.push(node.textContent ?? '');
    });
    watch.observe(appLine(), { childList: true, subtree: true });
    return async () => {
        await pass(NAME_WAIT);
        return heard.splice(0).filter((words) => words !== '');
    };
};

/** A worker that answers a page's question with the version given. */
const workerOf = (state: ServiceWorkerState, release?: unknown) => {
    const worker = new StandInWorker(state);
    if (release !== undefined)
        worker.postMessage.mockImplementation(
            (_message: unknown, options?: StructuredSerializeOptions) => {
                const [port] = options?.transfer ?? [];
                if (port instanceof MessagePort) port.postMessage({ release });
            }
        );
    return worker;
};

/** A channel that carries a message in the same turn, so a test on a set clock need not wait. */
class Port extends EventTarget {
    other: Port | null = null;
    onmessage: ((event: { data: unknown }) => void) | null = null;
    postMessage(data: unknown): void {
        void Promise.resolve().then(() => this.other?.onmessage?.({ data }));
    }
    close(): void {
        if (this.other) this.other.other = null;
    }
}

class Channel {
    readonly port1 = new Port();
    readonly port2 = new Port();
    constructor() {
        this.port1.other = this.port2;
        this.port2.other = this.port1;
    }
}

describe('the settings screen', () => {
    it('holds the theme, the version and the games, in that order, then the way to About', () => {
        render(<SettingsScreen />);
        expect(screen.getAllByRole('heading').map((heading) => heading.textContent)).toEqual([
            'Light and dark',
            'App version',
            'Your games',
        ]);
        expect(
            within(screen.getByRole('radiogroup', { name: 'Theme' }))
                .getAllByRole('radio')
                .map((radio) => radio.getAttribute('value'))
        ).toEqual(['system', 'light', 'dark']);
        expect(screen.getByRole('link')).toHaveAccessibleName(
            'About the app, How it works, privacy and who made it'
        );
    });
});

describe("the app's version", () => {
    beforeEach(() => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
        vi.stubGlobal('MessagePort', Port);
        vi.stubGlobal('MessageChannel', Channel);
        vi.spyOn(page, 'reload').mockImplementation(() => undefined);
    });

    afterEach(async () => {
        // jsdom draws no frame until the one it last asked for has run, on the clock it asked.
        await act(() => vi.runAllTimersAsync());
        vi.useRealTimers();
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it('says the version and nothing of a newer one as the page opens with none', async () => {
        watched(null);
        render(<Version />);
        const heard = listening();
        expect(inVersion().getByText('You have version 2026.1.2.')).toBeVisible();
        expect(checkButton()).toBeVisible();
        expect(update()).toBeNull();
        expect(await heard()).toEqual([]);
    });

    it('names a version already waiting as the page opens, with Update, and says nothing', async () => {
        const worker = workerOf('installed', '2026.1.9');
        watched(worker);
        render(<Version />);
        const heard = listening();
        // Update never waits on the version's number.
        expect(update()).toBeVisible();
        await pass();
        expect(inVersion().getByText('Version 2026.1.9 is ready.')).toBeVisible();
        expect(await heard()).toEqual([]);
    });

    it.each([
        ['gives no answer', undefined],
        ['gives the version the page runs', '2026.1.2'],
        ['gives something that is no version', 7],
    ])('names no version where the waiting one %s', async (_case, release) => {
        watched(workerOf('installed', release));
        render(<Version />);
        await pass(NAME_WAIT);
        expect(inVersion().getByText(READY)).toBeVisible();
        expect(update()).toBeVisible();
    });

    it('says this is the newest version once for each check that finds nothing', async () => {
        const { registration } = watched(null);
        render(<Version />);
        const heard = listening();
        await pressCheck();
        expect(inVersion().getByText(NEWEST)).toBeVisible();
        expect(await heard()).toEqual([NEWEST]);
        await pressCheck();
        expect(await heard()).toEqual([NEWEST]);
        expect(registration.update).toHaveBeenCalledTimes(2);
    });

    it.each(['before', 'after'] as const)(
        'says a version is downloading and then ready, once each, where the browser answers %s the download',
        async (answers) => {
            const { registration } = watched(null);
            let answered: () => void = () => undefined;
            if (answers === 'after')
                registration.update.mockReturnValue(
                    new Promise((resolve) => {
                        answered = resolve;
                    })
                );
            render(<Version />);
            const heard = listening();
            const worker = workerOf('installing', '2026.1.9');
            act(() => {
                checkButton().click();
                registration.found(worker);
            });
            await pass();
            expect(inVersion().getByText(DOWNLOADING)).toBeVisible();
            expect(update()).toBeNull();
            expect(await heard()).toEqual([DOWNLOADING]);
            act(() => {
                registration.installing = null;
                worker.become('installed');
                answered();
            });
            await pass();
            expect(inVersion().getByText('Version 2026.1.9 is ready.')).toBeVisible();
            expect(await heard()).toEqual(['Version 2026.1.9 is ready.']);
            // The answer to a check long over takes nothing back.
            await pass(CHECK_WAIT);
            expect(update()).toBeVisible();
            expect(await heard()).toEqual([]);
        }
    );

    it('says the app could not get a version whose download fails', async () => {
        const { registration } = watched(null);
        render(<Version />);
        const heard = listening();
        const worker = workerOf('installing');
        act(() => {
            checkButton().click();
            registration.found(worker);
        });
        await heard();
        act(() => {
            registration.installing = null;
            worker.become('redundant');
        });
        expect(inVersion().getByText(FAILED)).toBeVisible();
        expect(await heard()).toEqual([FAILED]);
    });

    it('says so once where the check fails, and where it has no answer in ten seconds', async () => {
        const { registration } = watched(null);
        render(<Version />);
        const heard = listening();
        registration.update.mockRejectedValueOnce(new TypeError('no connection'));
        await pressCheck();
        expect(inVersion().getByText(FAILED)).toBeVisible();
        expect(await heard()).toEqual([FAILED]);

        let late: () => void = () => undefined;
        registration.update.mockReturnValueOnce(
            new Promise((resolve) => {
                late = resolve;
            })
        );
        await pressCheck();
        expect(checkButton()).toHaveAttribute('aria-disabled', 'true');
        expect(inVersion().queryByText(FAILED)).toBeNull();
        await pass(CHECK_WAIT);
        expect(inVersion().getByText(FAILED)).toBeVisible();
        expect(checkButton()).not.toHaveAttribute('aria-disabled', 'true');
        late();
        await pass();
        expect(inVersion().getByText(FAILED)).toBeVisible();
    });

    it('keeps a waiting version in view through a check, one that fails too, and says it again', async () => {
        const { registration } = watched(workerOf('installed', '2026.1.9'));
        render(<Version />);
        await pass();
        const heard = listening();
        let fail: (why: Error) => void = () => undefined;
        registration.update.mockReturnValueOnce(
            new Promise((_resolve, reject) => {
                fail = reject;
            })
        );
        await pressCheck();
        expect(update()).toBeVisible();
        fail(new TypeError('no connection'));
        await pass();
        expect(update()).toBeVisible();
        expect(inVersion().queryByText(FAILED)).toBeNull();
        expect(await heard()).toEqual(['Version 2026.1.9 is ready.']);
    });

    it('shows a download already under way as the page opens, and says nothing of it', async () => {
        const { registration } = watched(null);
        registration.found(workerOf('installing'));
        render(<Version />);
        const heard = listening();
        expect(inVersion().getByText(DOWNLOADING)).toBeVisible();
        expect(await heard()).toEqual([]);
    });

    it("takes a first visit's own worker for no newer version", async () => {
        const { registration, workers } = watched(null, null);
        registration.found(workerOf('installing'));
        expect(workers.controller).toBeNull();
        render(<Version />);
        expect(inVersion().queryByText(DOWNLOADING)).toBeNull();
        await pressCheck();
        expect(inVersion().getByText(NEWEST)).toBeVisible();
    });

    it('hands the page to the version once, and is still busy on a second visit', async () => {
        vi.stubGlobal(
            'fetch',
            vi.fn(() => Promise.resolve(new Response('')))
        );
        const worker = workerOf('installed', '2026.1.9');
        const { registration } = watched(worker);
        const first = render(<Version />);
        await pass();
        act(() => {
            update()?.click();
        });
        await pass();
        expect(worker.postMessage).toHaveBeenLastCalledWith('take over');
        expect(update()).toHaveAttribute('aria-disabled', 'true');
        first.unmount();
        render(<Version />);
        expect(update()).toHaveAttribute('aria-disabled', 'true');
        // A newer version in its place has not been agreed to.
        const newer = workerOf('installing', '2026.1.10');
        act(() => {
            registration.found(newer);
            worker.become('redundant');
            newer.become('installed');
        });
        await pass();
        expect(inVersion().getByText('Version 2026.1.10 is ready.')).toBeVisible();
        expect(update()).not.toHaveAttribute('aria-disabled', 'true');
    });

    it('says a page another tab updated was, with Reload, and leaves saying it to the toast', async () => {
        const { workers } = watched(null);
        render(
            <AppFrame screen="settings" title="Settings">
                <Version />
            </AppFrame>
        );
        const heard = listening();
        act(() => {
            workers.handOver();
        });
        const words = 'The app was updated in another tab. Reload this page to keep scoring.';
        expect(inVersion().getByText(words)).toBeVisible();
        act(() => {
            inVersion().getByRole('button', { name: 'Reload' }).click();
        });
        expect(page.reload).toHaveBeenCalledTimes(1);
        expect(await heard()).toEqual([]);
        // A check pressed there is still answered.
        await pressCheck();
        expect(await heard()).toEqual([words]);
    });

    it('never shows the answer to an old check again once a newer version has moved on', async () => {
        const { registration, workers } = watched(null);
        render(<Version />);
        await pressCheck();
        expect(inVersion().getByText(NEWEST)).toBeVisible();
        const worker = workerOf('installing', '2026.1.9');
        act(() => {
            registration.found(worker);
        });
        act(() => {
            registration.installing = null;
            worker.become('installed');
        });
        await pass();
        expect(update()).toBeVisible();
        // Another tab takes it, and it leaves its wait a moment before it takes charge.
        act(() => {
            worker.become('activating');
        });
        expect(inVersion().queryByText(NEWEST)).toBeNull();
        act(() => {
            workers.handOver();
        });
        expect(inVersion().getByRole('button', { name: 'Reload' })).toBeVisible();
    });
});
