import type { PlausibleConfig, PlausibleEventOptions } from '@plausible-analytics/tracker';
import { IDBFactory, IDBObjectStore } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
    countEvent,
    counts,
    countVisits,
    DATABASE,
    DOMAIN,
    MOST_KEPT,
    pathsOnly,
    stopCounting,
} from './analytics.js';
import { navigate } from './navigation.js';

/*
 * Page views and the three events counted on the live address only, by path alone, with the game's
 * name the only thing an event carries, events made with no connection kept and sent later, and
 * never in the way of the app.
 */

const live = { hostname: DOMAIN };

/** A tracker that records what it was started with and each page view it was asked to send. */
const tracker = () => {
    const init = vi.fn<(config: PlausibleConfig) => void>();
    const track = vi.fn<(name: string, options: PlausibleEventOptions) => void>();
    return { init, track, load: () => Promise.resolve({ init, track }) };
};

/**
 * A tracker over a connection the test turns off and on, which records each event that gets
 * through by its name and what it carries, and answers each send as Plausible, a lost connection
 * or a blocker would. The browser says it is offline only while the connection is lost, not while
 * a blocker refuses the sends, and a send can be held unanswered, as one is while a page closes.
 */
const network = () => {
    const sent: { name: string; props: unknown }[] = [];
    let connected = true;
    let online = true;
    let holding = false;
    let late: (() => void)[] | null = null;
    vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online);
    const track = vi.fn((name: string, options: PlausibleEventOptions) => {
        if (holding) return;
        if (connected && name !== 'pageview') sent.push({ name, props: options.props });
        const result = connected ? { status: 202 } : { error: new TypeError('Failed to fetch') };
        const reply = () => options.callback?.(result);
        if (late === null) reply();
        else late.push(reply);
    });
    return {
        sent,
        track,
        load: () => Promise.resolve({ init: vi.fn(), track }),
        lose: () => {
            connected = false;
            online = false;
        },
        /** Refuses every send while the browser is still online, as a blocker does. */
        block: () => {
            connected = false;
        },
        /** Leaves every send unanswered, as a page that closes leaves the one on its way. */
        hold: () => {
            holding = true;
        },
        /** Holds each answer back until `answer`, as a slow connection does. */
        slow: () => {
            late = [];
        },
        /** Gives every answer held back, each as it would have been when its send was made. */
        answer: () => {
            const replies = late ?? [];
            late = null;
            for (const reply of replies) reply();
        },
        /** Gets the connection back without the browser firing its event. */
        recover: () => {
            connected = true;
            online = true;
        },
        /** Gets the connection back, as the browser says when it does. */
        reconnect: () => {
            connected = true;
            online = true;
            window.dispatchEvent(new Event('online'));
        },
    };
};

/** Whether Plausible's own script has started, which it refuses to do twice. */
let scriptStarted = false;

/** Whether the phone holds the database the events wait in. */
const hasDatabase = async (): Promise<boolean> =>
    (await indexedDB.databases()).some(({ name }) => name === DATABASE);

/** The events kept on the phone, oldest first, each by its name and its game's name. */
const kept = async (): Promise<unknown[]> => {
    if (!(await hasDatabase())) return [];
    return new Promise((resolve, reject) => {
        const opening = indexedDB.open(DATABASE);
        opening.onerror = () => {
            reject(opening.error ?? new Error('The counts could not be read.'));
        };
        opening.onsuccess = () => {
            const database = opening.result;
            if (!database.objectStoreNames.contains('kept')) {
                database.close();
                resolve([]);
                return;
            }
            const all = database.transaction('kept').objectStore('kept').getAll();
            all.onsuccess = () => {
                database.close();
                resolve(
                    all.result.map((entry: { n?: unknown; g?: unknown }) =>
                        entry.g === undefined ? [entry.n] : [entry.n, entry.g]
                    )
                );
            };
        };
    });
};

/** Lets every send under way finish, so a test can check what was not sent. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

/** Puts entries in the list on the phone as they are, as a change made to it there would. */
const putOnThePhone = (entries: readonly unknown[]): Promise<void> =>
    new Promise((resolve, reject) => {
        const opening = indexedDB.open(DATABASE);
        opening.onerror = () => {
            reject(opening.error ?? new Error('The counts could not be opened.'));
        };
        opening.onsuccess = () => {
            const database = opening.result;
            const writing = database.transaction('kept', 'readwrite');
            for (const entry of entries) writing.objectStore('kept').add(entry);
            writing.oncomplete = () => {
                database.close();
                resolve();
            };
        };
    });

// Each test has a browser database of its own, as a fresh phone does.
beforeEach(() => {
    vi.stubGlobal('indexedDB', new IDBFactory());
});

afterEach(() => {
    stopCounting();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    window.history.replaceState(null, '', '/');
});

describe('where a visit counts', () => {
    it('counts on the live address and nowhere else', () => {
        expect(counts(live, {})).toBe(true);
        for (const hostname of ['localhost', '127.0.0.1', 'www.gametabletally.com', 'example.com'])
            expect(counts({ hostname }, {})).toBe(false);
    });

    it('counts nothing for a visitor whose browser sends Global Privacy Control', () => {
        expect(counts(live, { globalPrivacyControl: true })).toBe(false);
        expect(counts(live, { globalPrivacyControl: false })).toBe(true);
    });
});

describe('starting the count', () => {
    it('starts the tracker for the domain on the live address, counting the page it is on', async () => {
        const { init, track, load } = tracker();
        expect(await countVisits(live, {}, load)).toBe(true);
        expect(init).toHaveBeenCalledWith({
            domain: 'gametabletally.com',
            transformRequest: init.mock.calls[0]?.[0].transformRequest,
            autoCapturePageviews: false,
            bindToWindow: false,
            logging: false,
        });
        expect(track.mock.calls.map(([name, options]) => [name, Object.keys(options)])).toEqual([
            ['pageview', ['callback']],
        ]);
        // What it sends has its address cut to the path while the visit counts, and is refused after.
        const { transformRequest } = init.mock.calls[0]?.[0] ?? {};
        const payload = {
            n: 'pageview',
            u: `https://${DOMAIN}/game/?id=g-1`,
            d: DOMAIN,
            r: null,
            v: 37,
        };
        expect(transformRequest?.(payload)).toEqual(pathsOnly(payload));
        stopCounting();
        expect(transformRequest?.(payload)).toBeNull();
    });

    it('never loads the tracker where a visit does not count', async () => {
        const load = vi.fn();
        expect(await countVisits({ hostname: 'localhost' }, {}, load)).toBe(false);
        expect(await countVisits(live, { globalPrivacyControl: true }, load)).toBe(false);
        expect(load).not.toHaveBeenCalled();
    });

    it('leaves the app as it was when the tracker is blocked or cannot start', async () => {
        expect(await countVisits(live, {}, () => Promise.reject(new Error('blocked')))).toBe(false);
        const init = () => {
            throw new Error('no fetch');
        };
        expect(await countVisits(live, {}, () => Promise.resolve({ init, track: vi.fn() }))).toBe(
            false
        );
    });
});

describe('counting moves between screens', () => {
    it('counts a move that adds to the history and one that replaces the address alike', async () => {
        const { track, load } = tracker();
        await countVisits(live, {}, load);
        navigate('/new/');
        navigate('/game/?id=g-1', { replace: true });
        expect(track).toHaveBeenCalledTimes(3);
    });

    it('counts a move that changes only the query once, since it is sent as the same page', async () => {
        const { track, load } = tracker();
        await countVisits(live, {}, load);
        navigate('/game/?id=g-1');
        navigate('/game/?id=g-1&round=2', { replace: true });
        expect(track).toHaveBeenCalledTimes(2);
    });

    it('counts Back and Forward', async () => {
        const { track, load } = tracker();
        await countVisits(live, {}, load);
        window.history.pushState(null, '', '/about/');
        window.dispatchEvent(new PopStateEvent('popstate'));
        expect(track).toHaveBeenCalledTimes(2);
    });

    it('counts the page a visit is on once counting starts, after a move made before then', async () => {
        const { track, load } = tracker();
        navigate('/play/');
        expect(await countVisits(live, {}, load)).toBe(true);
        expect(track.mock.calls.map(([name]) => name)).toEqual(['pageview']);
    });
});

describe('what a page view sends', () => {
    it("sends a game's page without its id, and the page before it as its site alone", () => {
        const sent = pathsOnly({
            n: 'pageview',
            u: 'https://gametabletally.com/recap/?id=7d1e#standings',
            d: DOMAIN,
            r: 'https://gametabletally.com/game/?id=7d1e&round=2',
        });
        expect(sent).toEqual({
            n: 'pageview',
            u: 'https://gametabletally.com/recap/',
            d: DOMAIN,
            r: 'https://gametabletally.com/',
        });
        expect(JSON.stringify(sent)).not.toContain('7d1e');
    });

    it("reads a page's own file as its address", () => {
        const sent = pathsOnly({
            n: 'pageview',
            u: 'https://gametabletally.com/about/index.html',
            d: DOMAIN,
            r: 'https://gametabletally.com/play/index.html',
        });
        expect(sent).toMatchObject({
            u: 'https://gametabletally.com/about/',
            r: 'https://gametabletally.com/',
        });
    });

    it('sends any other path of the app as the not-found page, so nothing typed into it is sent', () => {
        const sent = pathsOnly({
            n: 'pageview',
            u: 'https://gametabletally.com/player/Alice',
            d: DOMAIN,
            r: 'https://gametabletally.com/game/7d1e/',
        });
        expect(sent).toMatchObject({
            u: 'https://gametabletally.com/404.html',
            r: 'https://gametabletally.com/',
        });
    });

    it('sends a page elsewhere as its site alone, so a name in its address is never sent', () => {
        const from = (r: string) =>
            pathsOnly({ n: 'pageview', u: 'https://gametabletally.com/', d: DOMAIN, r })?.r;
        expect(from('https://example.com/users/alice?q=flip#top')).toBe('https://example.com/');
        expect(from('https://alice@example.com/')).toBe('https://example.com/');
        expect(from('android-app://com.google.android.gm/alice?account=me')).toBe(
            'android-app://com.google.android.gm/'
        );
        expect(from('about:alice')).toBeNull();
        expect(from('not an address')).toBeNull();
    });

    it('sends nothing for a page whose address cannot be read', () => {
        expect(pathsOnly({ n: 'pageview', u: 'nowhere', d: DOMAIN, r: null })).toBeNull();
    });
});

describe('the events counted', () => {
    it("counts a game started and a game finished with the game's name", async () => {
        const { sent, load } = network();
        await countVisits(live, {}, load);
        countEvent('Game started', 'flip-7', live, {});
        countEvent('Game finished', 'skyjo', live, {});
        await vi.waitFor(() => {
            expect(sent).toEqual([
                { name: 'Game started', props: { game: 'Flip 7' } },
                { name: 'Game finished', props: { game: 'Skyjo' } },
            ]);
        });
        expect(await kept()).toEqual([]);
    });

    it('counts an install with nothing beside it', async () => {
        const { sent, load } = network();
        await countVisits(live, {}, load);
        countEvent('Install', undefined, live, {});
        await vi.waitFor(() => {
            expect(sent).toEqual([{ name: 'Install', props: undefined }]);
        });
    });

    it('counts nothing for a game the app does not know, so nothing typed is ever sent', async () => {
        const { sent, load } = network();
        // Made before counting starts, so what is counted waits on the phone, where it can be read.
        countEvent('Game started', 'Alice', live, {});
        countEvent('Game started', 'skyjo', live, {});
        // Events are kept in the order they are made, so one kept for Alice would be first.
        await vi.waitFor(async () => {
            expect(await kept()).toEqual([['Game started', 'Skyjo']]);
        });
        await countVisits(live, {}, load);
        await vi.waitFor(() => {
            expect(sent).toEqual([{ name: 'Game started', props: { game: 'Skyjo' } }]);
        });
    });

    it('keeps nothing and sends nothing where a visit does not count', async () => {
        const { sent, load } = network();
        await countVisits(live, {}, load);
        countEvent('Game started', 'flip-7', { hostname: 'localhost' }, {});
        countEvent('Install', undefined, live, { globalPrivacyControl: true });
        await settle();
        expect(sent).toEqual([]);
        expect(await kept()).toEqual([]);
    });

    it('leaves no database on the phone from a visit that does not count', async () => {
        expect(await countVisits({ hostname: 'localhost' }, {}, network().load)).toBe(false);
        countEvent('Install', undefined, { hostname: 'localhost' }, {});
        await settle();
        expect(await hasDatabase()).toBe(false);
    });

    it('forgets the events kept once the browser sends Global Privacy Control', async () => {
        countEvent('Install', undefined, live, {});
        await vi.waitFor(async () => {
            expect(await kept()).toEqual([['Install']]);
        });
        countEvent('Install', undefined, live, { globalPrivacyControl: true });
        await vi.waitFor(async () => {
            expect(await hasDatabase()).toBe(false);
        });
        countEvent('Install', undefined, live, {});
        await vi.waitFor(async () => {
            expect(await kept()).toEqual([['Install']]);
        });
        expect(await countVisits(live, { globalPrivacyControl: true }, network().load)).toBe(false);
        await vi.waitFor(async () => {
            expect(await hasDatabase()).toBe(false);
        });
    });

    it('sends an event where the browser will not open the database', async () => {
        vi.stubGlobal('indexedDB', {
            open: () => {
                throw new DOMException('The database is not allowed.', 'SecurityError');
            },
        });
        const { sent, load } = network();
        await countVisits(live, {}, load);
        countEvent('Game started', 'wizard', live, {});
        await vi.waitFor(() => {
            expect(sent).toEqual([{ name: 'Game started', props: { game: 'Wizard' } }]);
        });
    });
});

describe('the list on the phone', () => {
    it('sends an event the database refuses to keep, as on a full phone, rather than lose it', async () => {
        const { sent, load } = network();
        await countVisits(live, {}, load);
        await settle();
        vi.spyOn(IDBObjectStore.prototype, 'add').mockImplementation(() => {
            throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
        });
        countEvent('Game started', 'wizard', live, {});
        await vi.waitFor(() => {
            expect(sent).toEqual([{ name: 'Game started', props: { game: 'Wizard' } }]);
        });
    });

    it('stops counting on the page once the browser sends Global Privacy Control, and keeps nothing', async () => {
        const { sent, load, lose, reconnect } = network();
        await countVisits(live, {}, load);
        lose();
        countEvent('Install', undefined, live, {});
        await vi.waitFor(async () => {
            expect(await kept()).toEqual([['Install']]);
        });
        countEvent('Install', undefined, live, { globalPrivacyControl: true });
        await vi.waitFor(async () => {
            expect(await hasDatabase()).toBe(false);
        });
        reconnect();
        navigate('/play/');
        await settle();
        expect(await hasDatabase()).toBe(false);
        expect(sent).toEqual([]);
    });

    it.each([
        [
            'a move to another screen',
            () => {
                navigate('/play/');
            },
        ],
        [
            'the connection coming back',
            () => {
                window.dispatchEvent(new Event('online'));
            },
        ],
    ])(
        'counts nothing at %s once Global Privacy Control is turned on, and keeps nothing',
        async (_, happens) => {
            const { sent, load, lose, recover } = network();
            const browser = { globalPrivacyControl: false };
            await countVisits(live, browser, load);
            await settle();
            const before = [...sent];
            lose();
            countEvent('Install', undefined, live, browser);
            await vi.waitFor(async () => {
                expect(await kept()).toEqual([['Install']]);
            });
            // The first try to send it has failed and put it back before the connection returns.
            await settle();
            recover();
            browser.globalPrivacyControl = true;
            happens();
            await vi.waitFor(async () => {
                expect(await hasDatabase()).toBe(false);
            });
            await settle();
            expect(sent).toEqual(before);
        }
    );

    it.each([
        ['a move to another screen', 1],
        ['the page being shown again', 0],
        ['a return from another window', 0],
    ])(
        "stops Plausible's own script at %s once Global Privacy Control is turned on",
        async (how, more) => {
            let now = Date.parse('2026-11-14T19:00:00Z');
            let visible = true;
            vi.spyOn(Date, 'now').mockImplementation(() => now);
            vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() =>
                visible ? 'visible' : 'hidden'
            );
            vi.spyOn(document, 'hasFocus').mockImplementation(() => visible);
            const post = vi.fn((_: string, _init: { readonly body: string }) =>
                Promise.resolve({ status: 202 })
            );
            vi.stubGlobal('fetch', post);
            vi.stubGlobal(
                'ResizeObserver',
                class {
                    observe = () => undefined;
                }
            );
            /** The page in view for 10 seconds, then out of it, and in view again. */
            const lookAway = () => {
                now += 10_000;
                for (const next of [false, true]) {
                    visible = next;
                    document.dispatchEvent(new Event('visibilitychange'));
                }
            };
            const browser = { globalPrivacyControl: false };
            // The real script, which takes a test's address for one it never counts unless told,
            // and starts once for the life of a page.
            const script = await import('@plausible-analytics/tracker');
            await countVisits(live, browser, () =>
                Promise.resolve({
                    track: script.track,
                    init: (config) => {
                        if (!scriptStarted) script.init({ ...config, captureOnLocalhost: true });
                        scriptStarted = true;
                    },
                })
            );
            lookAway();
            expect(post.mock.calls.map(([, { body }]) => /"n":"(\w+)"/.exec(body)?.[1])).toEqual([
                'pageview',
                'engagement',
            ]);

            browser.globalPrivacyControl = true;
            if (how === 'a move to another screen') {
                now += 10_000;
                navigate('/play/');
            } else if (how === 'the page being shown again')
                document.dispatchEvent(new Event('visibilitychange'));
            else window.dispatchEvent(new Event('focus'));
            lookAway();
            now += 10_000;
            window.dispatchEvent(new Event('blur'));
            navigate('/history/');
            lookAway();
            // The time in view before a move is sent the once, and nothing after.
            expect(post).toHaveBeenCalledTimes(2 + more);
        }
    );

    it('lets another page delete the database, and opens it again for the next event', async () => {
        const { load, lose } = network();
        await countVisits(live, {}, load);
        lose();
        countEvent('Install', undefined, live, {});
        await vi.waitFor(async () => {
            expect(await kept()).toEqual([['Install']]);
        });
        const blocked = vi.fn();
        await new Promise<void>((resolve, reject) => {
            const deleting = indexedDB.deleteDatabase(DATABASE);
            deleting.onblocked = blocked;
            deleting.onsuccess = () => {
                resolve();
            };
            deleting.onerror = () => {
                reject(deleting.error ?? new Error('The counts were not deleted.'));
            };
        });
        expect(blocked).not.toHaveBeenCalled();
        expect(await hasDatabase()).toBe(false);
        countEvent('Game finished', 'skyjo', live, {});
        await vi.waitFor(async () => {
            expect(await kept()).toEqual([['Game finished', 'Skyjo']]);
        });
    });
});

describe('events made with no connection', () => {
    it('are kept on the phone and sent when the connection returns', async () => {
        const { sent, load, lose, reconnect } = network();
        await countVisits(live, {}, load);
        lose();
        countEvent('Game started', 'wizard', live, {});
        countEvent('Game finished', 'wizard', live, {});
        await vi.waitFor(async () => {
            expect(await kept()).toEqual([
                ['Game started', 'Wizard'],
                ['Game finished', 'Wizard'],
            ]);
        });
        expect(sent).toEqual([]);
        reconnect();
        await vi.waitFor(() => {
            expect(sent).toEqual([
                { name: 'Game started', props: { game: 'Wizard' } },
                { name: 'Game finished', props: { game: 'Wizard' } },
            ]);
        });
        expect(await kept()).toEqual([]);
    });

    it('are sent once a page view gets through, where the browser never fired its event', async () => {
        const { sent, load, lose, recover } = network();
        await countVisits(live, {}, load);
        lose();
        countEvent('Install', undefined, live, {});
        await vi.waitFor(async () => {
            expect(await kept()).toEqual([['Install']]);
        });
        recover();
        navigate('/play/');
        await vi.waitFor(() => {
            expect(sent).toEqual([{ name: 'Install', props: undefined }]);
        });
        expect(await kept()).toEqual([]);
    });

    it('are sent by the next visit, made before the tracker starts', async () => {
        countEvent('Game started', 'skyjo', live, {});
        await vi.waitFor(async () => {
            expect(await kept()).toEqual([['Game started', 'Skyjo']]);
        });
        stopCounting();
        const { sent, load } = network();
        await countVisits(live, {}, load);
        await vi.waitFor(() => {
            expect(sent).toEqual([{ name: 'Game started', props: { game: 'Skyjo' } }]);
        });
    });

    it('are kept up to the limit, and past it the newest are dropped', async () => {
        const { sent, load, lose, reconnect } = network();
        await countVisits(live, {}, load);
        lose();
        for (let at = 0; at < MOST_KEPT; at += 1) countEvent('Game started', 'flip-7', live, {});
        countEvent('Game finished', 'flip-7', live, {});
        countEvent('Install', undefined, live, {});
        await vi.waitFor(async () => {
            expect(await kept()).toHaveLength(MOST_KEPT);
        });
        reconnect();
        await vi.waitFor(() => {
            expect(sent).toHaveLength(MOST_KEPT);
        });
        expect(sent.every(({ name }) => name === 'Game started')).toBe(true);
    });

    it('are kept when a send made with no connection fails only once the connection is back', async () => {
        const { sent, track, load, lose, slow, answer, reconnect } = network();
        await countVisits(live, {}, load);
        await settle();
        lose();
        slow();
        countEvent('Install', undefined, live, {});
        // The send is on its way with no connection when the connection returns.
        await vi.waitFor(() => {
            expect(track).toHaveBeenCalledWith('Install', expect.anything());
        });
        reconnect();
        answer();
        await vi.waitFor(() => {
            expect(sent).toEqual([{ name: 'Install', props: undefined }]);
        });
        expect(await kept()).toEqual([]);
    });

    it('are kept when a send made with no connection fails once the browser says it is online, before it fires its event', async () => {
        const { sent, track, load, lose, slow, answer, recover, reconnect } = network();
        await countVisits(live, {}, load);
        await settle();
        lose();
        slow();
        countEvent('Install', undefined, live, {});
        await vi.waitFor(() => {
            expect(track).toHaveBeenCalledWith('Install', expect.anything());
        });
        // The browser says it is online as soon as the connection returns, and fires its event a
        // moment later, so the failure of the send made with no connection can arrive in between.
        recover();
        answer();
        await vi.waitFor(async () => {
            expect(await kept()).toEqual([['Install']]);
        });
        reconnect();
        await vi.waitFor(() => {
            expect(sent).toEqual([{ name: 'Install', props: undefined }]);
        });
        expect(await kept()).toEqual([]);
    });

    it('are sent when the browser fires its event straight after a send made with no connection fails', async () => {
        const { sent, track, load, lose, slow, answer, recover, reconnect } = network();
        await countVisits(live, {}, load);
        await settle();
        lose();
        slow();
        countEvent('Install', undefined, live, {});
        await vi.waitFor(() => {
            expect(track).toHaveBeenCalledWith('Install', expect.anything());
        });
        // The failure arrives once the browser says it is online, and its event follows at once,
        // while the event is still being put back on the list.
        recover();
        answer();
        reconnect();
        await vi.waitFor(() => {
            expect(sent).toEqual([{ name: 'Install', props: undefined }]);
        });
        expect(await kept()).toEqual([]);
    });

    it('are dropped once a blocker refuses them with the connection back, though kept while it was gone', async () => {
        const { sent, track, load, lose, slow, answer, reconnect, block } = network();
        await countVisits(live, {}, load);
        await settle();
        lose();
        slow();
        countEvent('Install', undefined, live, {});
        await vi.waitFor(() => {
            expect(track).toHaveBeenCalledWith('Install', expect.anything());
        });
        reconnect();
        block();
        answer();
        await vi.waitFor(() => {
            expect(track.mock.calls.filter(([name]) => name === 'Install')).toHaveLength(2);
        });
        await settle();
        expect(await kept()).toEqual([]);
        expect(sent).toEqual([]);
    });

    it('are dropped when a send fails while the browser is online, as a blocker makes it', async () => {
        const { sent, track, load, block, recover } = network();
        await countVisits(live, {}, load);
        block();
        countEvent('Game finished', 'skyjo', live, {});
        await vi.waitFor(() => {
            expect(track).toHaveBeenCalledWith('Game finished', expect.anything());
        });
        await settle();
        expect(await kept()).toEqual([]);
        recover();
        navigate('/play/');
        await settle();
        expect(sent).toEqual([]);
    });

    it('are not sent again by the next visit once one is on its way as the page closes', async () => {
        const first = network();
        await countVisits(live, {}, first.load);
        first.hold();
        countEvent('Install', undefined, live, {});
        // The send is on its way, unanswered, when the page closes.
        await vi.waitFor(() => {
            expect(first.track).toHaveBeenCalledWith('Install', expect.anything());
        });
        stopCounting();
        const next = network();
        await countVisits(live, {}, next.load);
        navigate('/play/');
        await settle();
        expect(next.sent).toEqual([]);
        expect(await kept()).toEqual([]);
    });

    it('are sent only where each is one of the three events, with a game the app knows, whatever the list on the phone holds', async () => {
        countEvent('Install', undefined, live, {});
        await vi.waitFor(async () => {
            expect(await kept()).toEqual([['Install']]);
        });
        stopCounting();
        await putOnThePhone([
            { n: 'Game started', g: 'Alice' },
            { n: 'Score', g: 229 },
            { n: 'Install', g: 'g-7d1e' },
            'Game started',
            ['Game finished', 'Wizard'],
            { n: 'Game finished', g: 'Wizard' },
        ]);
        const { sent, load } = network();
        await countVisits(live, {}, load);
        await vi.waitFor(() => {
            expect(sent).toEqual([
                { name: 'Install', props: undefined },
                { name: 'Game finished', props: { game: 'Wizard' } },
            ]);
        });
        expect(await kept()).toEqual([]);
    });
});
