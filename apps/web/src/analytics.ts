import { GAMES } from '@gametabletally/scoring';
import type * as Tracker from '@plausible-analytics/tracker';
import type { PlausibleEventOptions, PlausibleRequestPayload } from '@plausible-analytics/tracker';

import { NOT_FOUND_FILE, routeAt } from './routes.js';

/**
 * Counts page views with Plausible, on the live address only, so the dev server, the browser tests
 * and the Lighthouse audits are never counted. No cookie is set, and a visitor whose browser sends
 * Global Privacy Control is not counted at all.
 *
 * A page is sent by its address alone, with no query and no fragment, so the id of a game or a
 * player never reaches Plausible, and a path that is no address of the app is sent as the not-found
 * page, so nothing typed into one is sent either. The page the visitor came from is sent as its
 * site alone, since the rest of an address elsewhere can hold a name. The first page is counted
 * once the page has loaded, and every move after it is counted by the app's own move between
 * screens and by Back and Forward, so a move that replaces the address counts as one that adds to
 * it. The tracker is loaded only once a visit is to be counted, and a tracker that cannot load or
 * start, or a request a blocker stops, leaves the app as it was.
 *
 * Beside page views, three events are counted and no others: a game started and a game finished,
 * each with the game's name from the app's own list, and an install. The tracker adds the page open
 * as an event is sent and the site the visitor came from, cut the same way. An event is kept on the
 * phone until it is sent, and taken off the list as it is sent, so it is never sent twice. One made
 * or failing while the browser says it is offline, or after the connection went or came back while
 * it was on its way, goes back on the list and is sent once the connection returns. One that fails
 * with the browser online throughout, as a blocker makes it, is dropped, so the list never holds
 * what can never be sent.
 *
 * The list is kept in a small database of its own on the phone, apart from the games, where every
 * change is one transaction, so two open pages counting at once never undo each other's events.
 * Where the browser cannot open the database, the list is kept in memory until the page closes. It
 * is the only thing counting stores on the phone, and it is deleted where a visit does not count.
 */

/** The site in Plausible, and the only address whose visits are counted. */
export const DOMAIN = 'gametabletally.com';

/** An address as a URL, or nothing when it is no address at all. */
const parsed = (address: string): URL | undefined => {
    try {
        return new URL(address);
    } catch {
        return undefined;
    }
};

/**
 * The page as it is sent, or nothing when it is no address. It is cut to the address of its screen,
 * with a page's own file read as its address and any other path as the not-found page.
 */
const sentAs = (address: string): string | null => {
    const url = parsed(address);
    if (!url) return null;
    return `${url.origin}${routeAt(url.pathname)?.path ?? `/${NOT_FOUND_FILE}`}`;
};

/**
 * The site an address is on, or nothing when it names none. An app on a phone gives an address of
 * another kind, with the app's name in place of the site's.
 */
const siteOf = (address: string): string | null => {
    const url = parsed(address);
    return url?.host ? `${url.protocol}//${url.host}/` : null;
};

/**
 * What is sent for a page view, with the page cut to its screen and the page the visitor came from
 * to its site, or nothing when the page's address cannot be read. It never throws, since the
 * tracker calls it from its own listeners.
 */
export const pathsOnly = (payload: PlausibleRequestPayload): PlausibleRequestPayload | null => {
    const page = sentAs(payload.u);
    if (page === null) return null;
    return { ...payload, u: page, r: payload.r ? siteOf(payload.r) : null };
};

/** Whether a visit is counted: on the live address, from a browser that allows it. */
export const counts = (where: Pick<Location, 'hostname'>, browser: object): boolean =>
    where.hostname === DOMAIN &&
    !('globalPrivacyControl' in browser && browser.globalPrivacyControl === true);

/** The events counted beside page views. */
export type Counted = 'Game started' | 'Game finished' | 'Install';

/** An event as it is kept: its name, and for a game the game's name. */
interface Kept {
    readonly n: Counted;
    readonly g?: string;
}

/** The database the events wait in, on the phone, apart from the games. */
export const DATABASE = 'gametabletally-counts';

/** The store in it, each event under a key that keeps them in the order they were made. */
const STORE = 'kept';

/**
 * The most events kept. Past it a new event is dropped, so those kept stay as they were made, and
 * a phone with no connection for a long time keeps a short list.
 */
export const MOST_KEPT = 50;

/** How long a send may go unanswered before it is given up, so sending never stops for good. */
const SEND_LIMIT_MS = 10_000;

/**
 * Whether an entry read back is an event the app makes: an install alone, or a game's event with
 * the name of a game the app knows, so an entry changed on the phone sends nothing else.
 */
const isKept = (entry: unknown): entry is Kept => {
    if (typeof entry !== 'object' || entry === null || !('n' in entry)) return false;
    const game = 'g' in entry ? entry.g : undefined;
    if (entry.n === 'Install') return game === undefined;
    return (
        (entry.n === 'Game started' || entry.n === 'Game finished') &&
        GAMES.some(({ name }) => name === game)
    );
};

/** An event taken from the list to send, with the key it goes back under should it fail. */
interface Taken {
    readonly key: IDBValidKey;
    readonly event: Kept;
}

/** The list of events waiting to be sent, each change made at once across every open page. */
interface List {
    /** Adds an event, unless the list holds the most it keeps. */
    readonly add: (event: Kept) => Promise<void>;
    /** Takes the oldest event off the list, or nothing where none waits. */
    readonly take: () => Promise<Taken | null>;
    /** Puts an event back at the head of the list. */
    readonly putBack: (taken: Taken) => Promise<void>;
}

/** A transaction's work, resolved once the transaction has completed. */
const inStore = <T>(
    database: IDBDatabase,
    work: (store: IDBObjectStore, done: (value: T) => void) => void
): Promise<T> =>
    new Promise<T>((resolve, reject) => {
        const transaction = database.transaction(STORE, 'readwrite');
        let value: T;
        work(transaction.objectStore(STORE), (result) => {
            value = result;
        });
        transaction.oncomplete = () => {
            resolve(value);
        };
        transaction.onerror = () => {
            reject(transaction.error ?? new Error('The counts were not changed.'));
        };
        transaction.onabort = () => {
            reject(transaction.error ?? new Error('The counts were not changed.'));
        };
    });

/**
 * The list kept in the database. Each change is one transaction, so two pages never undo each
 * other's, and the list never holds more than its limit.
 */
const storedList = (database: IDBDatabase): List => ({
    add: (event) =>
        inStore<undefined>(database, (store, done) => {
            const counted = store.count();
            counted.onsuccess = () => {
                if (counted.result < MOST_KEPT) store.add(event);
                done(undefined);
            };
        }),
    take: () =>
        inStore<Taken | null>(database, (store, done) => {
            done(null);
            const cursor = store.openCursor();
            cursor.onsuccess = () => {
                const at = cursor.result;
                if (!at) return;
                const event: unknown = at.value;
                at.delete();
                // An entry changed on the phone is let go, and the next one taken in its place.
                if (isKept(event)) done({ key: at.primaryKey, event });
                else at.continue();
            };
        }),
    // Where another page filled the list while the event was out, the newest is dropped for it.
    putBack: ({ key, event }) =>
        inStore<undefined>(database, (store, done) => {
            done(undefined);
            const counted = store.count();
            counted.onsuccess = () => {
                if (counted.result < MOST_KEPT) {
                    store.put(event, key);
                    return;
                }
                const newest = store.openCursor(null, 'prev');
                newest.onsuccess = () => {
                    newest.result?.delete();
                    store.put(event, key);
                };
            };
        }),
});

/** The list kept in memory, where the database cannot keep it, until the page closes. */
const memoryList = (): List => {
    let next = 0;
    const events: Taken[] = [];
    return {
        add: (event) => {
            if (events.length < MOST_KEPT) events.push({ key: (next += 1), event });
            return Promise.resolve();
        },
        take: () => Promise.resolve(events.shift() ?? null),
        putBack: (taken) => {
            events.unshift(taken);
            if (events.length > MOST_KEPT) events.pop();
            return Promise.resolve();
        },
    };
};

/** Opens the database. The first page to open it makes its store. */
const openDatabase = (): Promise<IDBDatabase> =>
    new Promise((resolve, reject) => {
        const opening = indexedDB.open(DATABASE, 1);
        opening.onupgradeneeded = () => {
            opening.result.createObjectStore(STORE, { autoIncrement: true });
        };
        opening.onsuccess = () => {
            const database = opening.result;
            if (!database.objectStoreNames.contains(STORE)) {
                database.close();
                reject(new Error('The counts have no store.'));
                return;
            }
            resolve(database);
        };
        opening.onerror = () => {
            reject(opening.error ?? new Error('The counts could not be opened.'));
        };
    });

/** The list, once opened, which every change waits for. */
let list: Promise<List> | null = null;

/** The connection the list holds, closed where a visit no longer counts. */
let connection: IDBDatabase | null = null;

/** Counts each time the list is let go, so an open that finishes after that is closed again. */
let opens = 0;

/**
 * The list of events waiting, in the database where the browser opens it and in memory where it
 * cannot.
 */
const theList = (): Promise<List> => {
    if (list) return list;
    const mine = (opens += 1);
    list = openDatabase().then(
        (database) => {
            // An open that finishes once the list was let go closes again, and leaves the list as
            // it now stands.
            if (mine !== opens) {
                database.close();
                return memoryList();
            }
            connection = database;
            // A page deleting or upgrading the database closes this connection, and the next change
            // opens it again.
            database.onversionchange = () => {
                database.close();
                if (connection !== database) return;
                connection = null;
                list = null;
                opens += 1;
            };
            return storedList(database);
        },
        () => memoryList()
    );
    return list;
};

/** Lets the list go, closing its connection, so the next change opens it again. */
const letGo = (): void => {
    connection?.close();
    connection = null;
    list = null;
    opens += 1;
};

/**
 * Keeps the list in memory for the rest of the page's life, holding the events given, where a change
 * to the database failed, so an event is still sent rather than lost.
 */
const toMemory = async (events: readonly Kept[]): Promise<List> => {
    letGo();
    const fallback = memoryList();
    for (const event of events) await fallback.add(event);
    list = Promise.resolve(fallback);
    return fallback;
};

/** Whether a visit still counts, as the browser says now, once counting has started. */
let wanted = (): boolean => false;

/**
 * Forgets every event kept, where a visit no longer counts, and stops counting on the page, so
 * nothing counting kept stays on the phone. The tracker may send the time in view once more.
 */
const forget = (): void => {
    const tell = count;
    stopSending();
    // The tracker goes on sending how long its page was in view each time the page is hidden. A
    // page view it is refused is the one thing that stops it, once it has sent what it holds.
    tell?.();
    letGo();
    try {
        indexedDB.deleteDatabase(DATABASE);
    } catch {
        // The browser keeps no database.
    }
};

/**
 * Whether counting has to stop, as where Global Privacy Control is turned on while the page is
 * open, and forgets everything kept where it does.
 */
const unwanted = (): boolean => {
    if (wanted()) return false;
    forget();
    return true;
};

/** Whether a send reached Plausible, or was let go by the tracker, rather than lost on the way. */
const done = (result: Parameters<NonNullable<PlausibleEventOptions['callback']>>[0]): boolean =>
    !(result && 'error' in result);

/**
 * What became of a send: it got through, or failed with the connection gone or changing while it
 * was on its way, so it is kept, or failed with the browser online throughout, so it is dropped.
 */
type Outcome = 'through' | 'offline' | 'online';

/** How many times the browser has said the connection went or came back. */
let changes = 0;

/** Counts a change of connection. */
const changed = (): void => {
    changes += 1;
};

/**
 * Starts watching a send, and gives what became of it should it fail. One made or failing while the
 * browser is offline, or after the connection went or came back while it was on its way, is kept,
 * so a send made with no connection whose failure arrives once the connection is back is kept too.
 * That holds even where the failure arrives once the browser says it is online but before it fires
 * its event, as it can since the browser changes what it says first. Only one refused with the
 * browser online throughout, as a blocker refuses it, is dropped.
 */
const watch = (): (() => Outcome) => {
    const before = changes;
    const madeOffline = !navigator.onLine;
    return () => (madeOffline || !navigator.onLine || changes !== before ? 'offline' : 'online');
};

/** Sends an event, and resolves to what became of it, once counting has started. */
let send: ((event: Kept) => Promise<Outcome>) | null = null;

/** Whether this page is sending, so it runs one round of sending at a time. */
let sending = false;

/** Whether an event was counted during a round, so another round follows it. */
let again = false;

/**
 * Sends the events waiting, each page the events it takes, oldest first. Each is taken off the list
 * before it is sent, in one change, so a page that closes with a send on its way, or another page
 * sending at the same time, never sends it again. One that fails with the connection gone or changing while it was on its way
 * is put back at the head of the list, to send when the connection returns. One that fails with the
 * browser online throughout, as a blocker makes it, is dropped, so the list never holds events that
 * can never be sent.
 */
const sendKept = (): void => {
    if (send === null || typeof window.fetch !== 'function' || unwanted()) return;
    if (sending) {
        again = true;
        return;
    }
    const sendOne = send;
    sending = true;
    const round = async () => {
        let waiting = await theList();
        for (;;) {
            if (unwanted()) return;
            const taken = await waiting.take().catch(async () => {
                // The database failed under the page, so the rest of its life keeps them in memory.
                waiting = await toMemory([]);
                return null;
            });
            if (taken === null) return;
            if ((await sendOne(taken.event)) !== 'offline') continue;
            await waiting.putBack(taken).catch(async () => {
                waiting = await toMemory([taken.event]);
            });
            return;
        }
    };
    void round()
        .catch(() => undefined)
        .finally(() => {
            sending = false;
            if (!again) return;
            again = false;
            sendKept();
        });
};

/**
 * Counts an event where a visit counts, for a game by the id of the game in the app's list, and
 * sends it, or keeps it to send later. Where a visit does not count, any events kept are
 * forgotten.
 */
export const countEvent = (
    name: Counted,
    game?: string,
    where: Pick<Location, 'hostname'> = location,
    browser: object = navigator
): void => {
    if (!counts(where, browser)) {
        forget();
        return;
    }
    const named = GAMES.find(({ id }) => id === game)?.name;
    if (game !== undefined && named === undefined) return;
    const event: Kept = named === undefined ? { n: name } : { n: name, g: named };
    void theList()
        .then((waiting) => waiting.add(event))
        // A write the database refuses, as on a full phone, keeps the event in memory instead.
        .catch(() => toMemory([event]))
        .then(sendKept)
        .catch(() => undefined);
};

/** Sends a page view for the address as it is, once counting has started. */
let count: (() => void) | null = null;

/** The address last counted, so a move that changes only the query is not counted again. */
let last: string | null = null;

/** Counts the page the app has just moved to, where counting has started. */
export const countMove = (): void => {
    if (count === null || unwanted()) return;
    const page = sentAs(location.href);
    if (page === last) return;
    last = page;
    count();
};

/** Starts counting where a visit counts, counting the page it is on, and says whether it did. */
export const countVisits = async (
    where: Pick<Location, 'hostname'> = location,
    browser: object = navigator,
    load: () => Promise<Pick<typeof Tracker, 'init' | 'track'>> = () =>
        import('@plausible-analytics/tracker')
): Promise<boolean> => {
    if (!counts(where, browser)) {
        forget();
        return false;
    }
    try {
        const { init, track } = await load();
        init({
            domain: DOMAIN,
            transformRequest: (payload) => (wanted() ? pathsOnly(payload) : null),
            // The app counts its own moves, those that replace the address among them, which the
            // tracker's own count of pushed addresses would miss.
            autoCapturePageviews: false,
            // The tracker would otherwise set window.plausible and warn in the console.
            bindToWindow: false,
            logging: false,
        });
        wanted = () => counts(where, browser);
        // A page view that gets through says the connection is back, where the browser never
        // said it was gone.
        count = () => {
            track('pageview', {
                callback: (result) => {
                    if (done(result)) sendKept();
                },
            });
        };
        send = ({ n, g }) =>
            new Promise<Outcome>((sent) => {
                const failed = watch();
                const late = setTimeout(() => {
                    sent(failed());
                }, SEND_LIMIT_MS);
                track(n, {
                    ...(g === undefined ? {} : { props: { game: g } }),
                    callback: (result) => {
                        clearTimeout(late);
                        sent(done(result) ? 'through' : failed());
                    },
                });
            });
        // The setting is changed somewhere else in the browser, so it is asked for on the way back
        // from another tab, or from another window beside this one.
        document.addEventListener('visibilitychange', unwanted);
        window.addEventListener('focus', unwanted);
        window.addEventListener('popstate', countMove);
        window.addEventListener('online', sendKept);
        window.addEventListener('online', changed);
        window.addEventListener('offline', changed);
        countMove();
        sendKept();
        return true;
    } catch {
        // A tracker a blocker stopped, or a browser without what it needs, counts nothing.
        return false;
    }
};

/** Stops the app's own counting on the page. The tracker's is stopped by `forget`. */
const stopSending = (): void => {
    wanted = () => false;
    count = null;
    send = null;
    last = null;
    document.removeEventListener('visibilitychange', unwanted);
    window.removeEventListener('focus', unwanted);
    window.removeEventListener('popstate', countMove);
    window.removeEventListener('online', sendKept);
    window.removeEventListener('online', changed);
    window.removeEventListener('offline', changed);
};

/** Forgets that counting started, for the tests. */
export const stopCounting = (): void => {
    stopSending();
    sending = false;
    again = false;
    changes = 0;
    letGo();
};
