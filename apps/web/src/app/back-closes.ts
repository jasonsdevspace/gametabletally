/**
 * Back closes a dialog opened over the screen, as people expect of a phone's Back button and an
 * iPhone's swipe, rather than leaving the screen under it. Opening one adds an entry to the history
 * with the same address and a mark in its state, and a Back off the mark closes the dialog. Closed
 * any other way, the dialog goes back off the mark itself, so no later Back does nothing. A mark
 * arrived at with the dialog closed, as after a reload or by Forward, is left the same way.
 */

const marked = (): boolean => {
    const state: unknown = window.history.state;
    return typeof state === 'object' && state !== null && 'over' in state;
};

/** Whether the app has asked to go back off a mark, and the browser has yet to. */
let leaving = false;

const leave = (): void => {
    if (leaving || !marked()) return;
    leaving = true;
    // Added after the listener of the dialog that asked, so that one still reads who asked.
    window.addEventListener(
        'popstate',
        () => {
            leaving = false;
        },
        { once: true }
    );
    window.history.back();
};

const mark = (): void => {
    if (!marked()) window.history.pushState({ over: true }, '');
};

/** Has Back close a dialog until the signal aborts, and returns what marks it as opened. */
export const attachBack = (dialog: HTMLDialogElement, signal: AbortSignal): (() => void) => {
    window.addEventListener(
        'popstate',
        () => {
            if (marked()) {
                if (!dialog.open) leave();
            } else if (dialog.open) {
                // Opened again before the way back from the last close had landed.
                if (leaving) mark();
                else dialog.close();
            }
        },
        { signal }
    );
    dialog.addEventListener('close', leave, { signal });
    // A dialog taken off the page while it is open closes with no event of its own.
    signal.addEventListener('abort', leave, { once: true });
    // A mark left by a reload, once the listener above is there to keep a dialog opened meanwhile.
    leave();
    return mark;
};
