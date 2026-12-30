import { attachToast, type ShowToast, type ToastAction } from '@jasonsdevspace/design-kit/controls';

import type { Tell } from './frame-places.js';

/** What the toast was last given: a message, the words told ahead of it, and what takes it away. */
interface Given {
    /** Empty where the words were told with nothing else showing. */
    readonly message: string;
    readonly action?: ToastAction | undefined;
    told: string;
    dismiss: () => void;
}

/**
 * The frame's toast, which shows a message as design-kit's does, and can be told words that go
 * ahead of the message it still shows, so a failure never covers a waiting Undo or an offer to
 * reload. Words the message already says are not said twice.
 */
export const attachToldToast = (
    element: HTMLElement,
    signal: AbortSignal
): { readonly show: ShowToast; readonly tell: Tell } => {
    const toast = attachToast(element, { signal });
    let given: Given | null = null;
    const put = (next: Given) => {
        given = next;
        const words = [...new Set([next.told, next.message])]
            .filter((part) => part !== '')
            .join(' ');
        next.dismiss = toast(words, next.action);
    };
    const nothing = (): Given => ({ message: '', told: '', dismiss: () => undefined });
    return {
        show: (message, action) => {
            const next = { ...nothing(), message, action };
            put(next);
            // Read as it is called, since words told ahead of the message show it anew.
            return () => {
                next.dismiss();
            };
        },
        tell: (words, once = false) => {
            // Read from the toast itself, since its Close and Escape tell no one else.
            const waiting = 'shown' in element.dataset ? given : null;
            if (words === '' ? !waiting?.told : once && waiting?.told === words) return false;
            const next = waiting ?? nothing();
            next.told = words;
            if (words === '' && next.message === '') next.dismiss();
            else put(next);
            return true;
        },
    };
};
