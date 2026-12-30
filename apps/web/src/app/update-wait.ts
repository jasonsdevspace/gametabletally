/*
 * How long an ordinary update waits before it is offered: a week from the later of the last update
 * and the last offer the visitor closed. The phone keeps one note, of the build that ran last and
 * when the wait began with a space between, which is never sent anywhere.
 */

/** Where the note is kept in the browser's storage for the site. */
export const KEPT_UNDER = 'gametabletally-update';

/** The wait, in milliseconds. */
export const WAIT = 7 * 24 * 60 * 60 * 1000;

/** The start of this build's note, with the version the build writes into each page. */
const buildNow = (): string => `${document.documentElement.dataset['build'] ?? ''} `;

/** The note as it is kept, or nothing where there is none or the browser will not give it. */
const note = (): string => {
    try {
        return localStorage.getItem(KEPT_UNDER) ?? '';
    } catch {
        return '';
    }
};

/**
 * Starts the week from now, as an offer is closed, and says whether the browser kept it. One that
 * keeps nothing has no wait, so an update is offered as soon as it is found.
 */
export const startWait = (): boolean => {
    try {
        localStorage.setItem(KEPT_UNDER, `${buildNow()}${String(Date.now())}`);
        return true;
    } catch {
        return false;
    }
};

/**
 * Starts the week where another build ran last, or none did, as the app opens, which covers an
 * update taken by closing every page of the app as well as one agreed to.
 */
export const noteBuild = (): void => {
    if (!note().startsWith(buildNow())) startWait();
};

/**
 * Whether an ordinary update is still to wait. A date that is missing, unreadable or in the future
 * holds nothing back, so a fault or a phone's changed clock never hides an update.
 */
export const isWaiting = (): boolean => {
    const gone = Date.now() - Number(note().split(' ')[1]);
    return gone >= 0 && gone < WAIT;
};
