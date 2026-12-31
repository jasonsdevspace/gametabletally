import type { ShowToast, ToastAction } from '@jasonsdevspace/design-kit/controls';
import { useStatus } from '@jasonsdevspace/design-kit/react';
import { type RefObject, useEffect, useRef, useState, useSyncExternalStore } from 'react';

import { IMPORTANT } from '../important.js';
import { REPLACED } from '../store/store.js';
import {
    applyUpdate,
    askBuild,
    page,
    subscribeUpdate,
    type UpdateState,
    updateState,
    waiting as waitingWorker,
    type Worker,
} from '../update.js';
import { isWaiting, noteBuild, startWait } from './update-wait.js';

const OFFER = 'A new version of the app is ready.';
const RELOAD_ONLY = 'The games on this phone need a newer version of the app.';
const MISSING = 'This screen could not load. Reload this page to keep scoring.';

/** How long a waiting build has to say how important it is, in milliseconds. */
export const ANSWER_WAIT = 10_000;

/** What the toast offers for a state, and where. A state names only what is so of its offer. */
interface Offer {
    readonly words: string;
    /** Whether it is Update, which hands the page to the waiting worker, or Reload. */
    readonly update?: true;
    /** Whether it is made on the round's screen too. */
    readonly anywhere?: true;
    /** Whether it takes the place of any message showing, rather than waiting for it to go. */
    readonly first?: true;
}

const OFFERS: Readonly<Record<UpdateState, Offer | null>> = {
    // Nothing on the page can save once its database is closed, so it says so at once.
    closed: { words: REPLACED, anywhere: true, first: true },
    replaced: { words: REPLACED },
    // A screen that could not load has nothing else to show, so it says so at once, anywhere.
    missing: { words: MISSING, anywhere: true, first: true },
    reload: { words: RELOAD_ONLY, anywhere: true },
    needed: { words: OFFER, update: true, anywhere: true },
    ready: { words: OFFER, update: true },
    none: null,
};

/** An offer the visitor closed or took, the place they were at, and whether it was ordinary. */
interface Hold {
    readonly words: string;
    readonly place: string;
    readonly ordinary: boolean;
}

/** The worker of a newer build that has installed and waits, and none as a page is built. */
const waitingNow = () => waitingWorker;

/**
 * Whether a waiting build is more important than the page's own, by what its worker said. One from
 * before the number was kept says none, which is the lowest. An answer that is no number, or
 * none where it never came, counts as more, so a fault never hides an update.
 */
const isMore = (said: unknown): boolean => {
    if (typeof said !== 'object' || said === null) return true;
    const important = Number('important' in said ? said.important : 0);
    return !(important >= 0 && important <= IMPORTANT);
};

/**
 * Whether the waiting build is more important than the page's own, or null while it has still to
 * say. An answer that comes after the wait is over is taken after all.
 */
const useMoreImportant = (waiting: Worker | null): boolean | null => {
    const [told, setTold] = useState<{ readonly worker: Worker; readonly more: boolean } | null>(
        null
    );
    useEffect(() => {
        if (!waiting) return undefined;
        let listening = true;
        const hear = (said?: unknown) => {
            clearTimeout(timer);
            if (listening) setTold({ worker: waiting, more: isMore(said) });
        };
        const timer = setTimeout(hear, ANSWER_WAIT);
        void askBuild(waiting).then(hear);
        return () => {
            listening = false;
        };
    }, [waiting]);
    return told?.worker === waiting ? told.more : null;
};

/**
 * Whether the offer a state calls for is an ordinary update that has waited its week, rather than
 * one that does not wait, for how important it is or for a page that cannot go on as it is. Null
 * where a waiting build is not offered yet.
 */
const isOrdinary = (state: UpdateState, more: boolean | null): boolean | null => {
    if (state !== 'ready' || more === true) return false;
    return more === null || isWaiting() ? null : true;
};

/**
 * The hold that lasts past the moves given, or none where a closed offer is made again: a notice
 * on the next arrival, and the offer once the page is shown again or a round's screen is left.
 */
const holdAfter = (
    hold: Hold | null,
    moves: { readonly left: boolean; readonly again: boolean; readonly place: string }
): Hold | null =>
    moves.left || moves.again || (hold?.words === REPLACED && hold.place !== moves.place)
        ? null
        : hold;

/**
 * The hold an offer leaves as the visitor closes it. Closing an ordinary one starts its week again,
 * which is hold enough. Only where the browser keeps no date is it held as the others are.
 */
const holdOf = (hold: Hold): Hold | null => (hold.ordinary && startWait() ? null : hold);

/**
 * Whether an offer that was closed or taken holds back the one to make, as one in the same words
 * does, but for an ordinary one before one that does not wait.
 */
const holdsBack = (held: Hold | null, offer: Offer, ordinary: boolean): boolean =>
    held?.words === offer.words && (ordinary || !held.ordinary);

/**
 * What to do with the offer: take it away, leave the toast as it is, or make it. One already on
 * the screen stays there, whatever its week says since.
 */
const stepOf = (
    offer: Offer | null,
    ordinary: boolean | null,
    at: {
        readonly screen: string;
        readonly busy: boolean;
        /** The offer the toast shows, where it shows one. */
        readonly showing: { readonly words: string } | null;
        readonly held: Hold | null;
    }
): 'take away' | 'leave' | 'make' => {
    if (!offer || (!offer.anywhere && at.screen === 'game')) return 'take away';
    // The settings screen has an Update of its own.
    if (offer.update && at.screen === 'settings') return 'take away';
    if (at.showing?.words === offer.words) return 'leave';
    if (ordinary === null) return 'take away';
    if (holdsBack(at.held, offer, ordinary)) return 'leave';
    // Another message showing is waited for, unless the offer must say what it says at once.
    return at.busy && at.showing === null && !offer.first ? 'leave' : 'make';
};

/** The offer's one action: Update, which hands the page to the waiting worker, or Reload. */
const actionOf = (offer: Offer, say: (words: string) => void, take: () => void): ToastAction =>
    offer.update
        ? {
              label: 'Update',
              onAction: () => {
                  take();
                  say('Updating the app.');
                  applyUpdate();
              },
          }
        : { label: 'Reload', onAction: page.reload };

/**
 * Offers a newer build in the frame's toast, with one action. A reload in the middle of a round is
 * the one thing the app must not do to a table, so the offer is never made on the round's screen,
 * and is taken away as the visitor arrives there. It waits while any other message shows, so it
 * never takes the place of one that offers Undo, and a message that takes its place gives it back
 * as it goes. Kept as the visitor moves on while it shows, it is held once they close it, until
 * the page is shown again or they leave a round's screen. The settings screen offers the update
 * itself, so the toast never does there.
 *
 * An ordinary update is offered no sooner than a week after the last update or the last offer
 * closed. One that says it is more important than the build the page runs is offered at once.
 * Closing it starts no week, and holds it until the page is shown again or a round's screen is
 * left.
 *
 * Where a newer build has refused the page the database, the page can do nothing else, so the
 * offer is made on whatever screen is open, as a reload where no newer worker is waiting. A page
 * whose build another tab replaced says so with a Reload, where the offer would be made, or at once
 * on any screen where its database was closed. Closed, that is said again on the next arrival, and
 * the page reloads once it is next hidden, with no one reading it. A page whose screen's file did
 * not load with the browser online says so at once with a Reload, on any screen, until a screen
 * loads after all.
 */
export const useUpdateOffer = ({
    screen,
    search,
    show,
    toast,
    last,
}: {
    /** The open screen's route name. */
    readonly screen: string;
    /** The address's query, which with the screen places the visitor. */
    readonly search: string;
    readonly show: ShowToast;
    /** The toast, which carries data-shown while it shows a message. */
    readonly toast: HTMLElement | null;
    /** The message shown last through the frame's toast. */
    readonly last: RefObject<string | null>;
}): void => {
    const say = useStatus();
    const state = useSyncExternalStore(subscribeUpdate, updateState, (): UpdateState => 'none');
    const waiting = useSyncExternalStore(subscribeUpdate, waitingNow, waitingNow);
    const more = useMoreImportant(waiting);
    const place = `${screen}${search}`;
    // Counts each time a message leaves, and each time the page is shown again, so an offer that
    // waited is made once it may be.
    const [freed, setFreed] = useState(0);
    // The words the toast was given for the offer, while it is the offer's to show.
    const made = useRef<{ readonly words: string; readonly dismiss: () => void } | null>(null);
    // An offer the visitor closed, and where, until it is made again.
    const held = useRef<Hold | null>(null);
    // Whether the offer is an ordinary one now, since a newer build can take its place as it shows.
    const plain = useRef<boolean | null>(null);
    const at = useRef({ place, screen });
    // Whether the page has been shown again since the offer was last weighed.
    const again = useRef(false);
    const replaced = state === 'closed' || state === 'replaced';

    // Before the offer is first weighed, since a build that has just been updated starts its week.
    useEffect(noteBuild, []);

    useEffect(() => {
        const shown = () => {
            if (document.visibilityState === 'visible') {
                again.current = true;
                setFreed((count) => count + 1);
            } else if (replaced) {
                document.removeEventListener('visibilitychange', shown);
                page.reload();
            }
        };
        document.addEventListener('visibilitychange', shown);
        return () => {
            document.removeEventListener('visibilitychange', shown);
        };
    }, [replaced]);

    useEffect(() => {
        if (!toast) return undefined;
        const watch = new MutationObserver(() => {
            if (!('shown' in toast.dataset)) setFreed((count) => count + 1);
        });
        watch.observe(toast, { attributeFilter: ['data-shown'] });
        return () => {
            watch.disconnect();
        };
    }, [toast]);

    useEffect(() => {
        const was = at.current;
        at.current = { place, screen };
        const busy = toast !== null && 'shown' in toast.dataset;
        // The offer while the toast still shows it, as the last message it was given.
        const ours = made.current?.words === last.current ? made.current : null;
        // The visitor closed the offer where it is the last message and has gone.
        if (ours && !busy) {
            made.current = null;
            held.current = holdOf({
                words: ours.words,
                place: was.place,
                ordinary: isOrdinary(state, more) !== false,
            });
        }
        held.current = holdAfter(held.current, {
            left: was.screen === 'game' && screen !== 'game',
            again: again.current,
            place,
        });
        again.current = false;
        const offer = OFFERS[state];
        const showing = busy ? ours : null;
        // Read after a close, which may have started the week again.
        const ordinary = isOrdinary(state, more);
        plain.current = ordinary;
        const step = stepOf(offer, ordinary, { screen, busy, showing, held: held.current });
        if (step === 'take away') {
            made.current = null;
            showing?.dismiss();
        }
        if (step === 'make' && offer) {
            const { words } = offer;
            // Update is no closing of the offer. It is held and starts no week, so an update that
            // stalls is offered again.
            const take = () => {
                made.current = null;
                held.current = { words, place, ordinary: plain.current === true };
            };
            made.current = { words, dismiss: show(words, actionOf(offer, say, take)) };
        }
    }, [state, more, screen, place, freed, toast, show, last, say]);
};
