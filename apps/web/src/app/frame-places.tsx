import type { ShowToast } from '@jasonsdevspace/design-kit/controls';
import { createContext, type ReactNode, useContext, useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';

import { usePlace, wentBack } from '../navigation.js';

/*
 * The frame's places a screen draws into: its one toast, its dock and the end of its bar. They are
 * apart from the frame itself, so a screen that uses them never pulls the frame's code into its own
 * file, and the frame is loaded once, with the app's first screen.
 */

/** What a screen outside the frame is given: a toast that shows nothing. */
export const ToastContext = createContext<ShowToast>(() => () => undefined);

/** The function a screen shows a toast with, in the frame's one place for it. */
export const useToast = (): ShowToast => useContext(ToastContext);

/**
 * Shows words in the frame's toast ahead of any message it still shows, which keeps its button. The
 * next words take the place of the last, and empty ones leave the message as it was. With `once`,
 * words that still show are left alone and not said again. It says whether the toast was given the
 * words.
 */
export type Tell = (words: string, once?: boolean) => boolean;

export const TellContext = createContext<Tell>(() => false);

/** The function a screen tells of a failure with, where a waiting Undo must not be covered. */
export const useTell = (): Tell => useContext(TellContext);

/** Where a screen draws its main button: the frame's dock, and a way to say a screen holds it. */
interface DockPlace {
    readonly element: HTMLElement | null;
    /**
     * Marks the dock as held while a screen's dock is drawn, and returns the function that lets it
     * go.
     */
    readonly hold: () => () => void;
}

export const DockContext = createContext<DockPlace>({ element: null, hold: () => () => undefined });

/**
 * A screen's main button, or two, drawn in the frame's dock under the thumb, which the screen
 * keeps in its own state like anything in its body. The dock is in the frame, so a screen's
 * dock is drawn into it once the frame is on the page, and never in the prerender, where nothing
 * on a screen for keeping score works yet.
 */
export const Dock = ({ children }: { readonly children: ReactNode }) => {
    const { element, hold } = useContext(DockContext);
    useLayoutEffect(hold, [hold]);
    return element ? createPortal(children, element) : null;
};

/**
 * How far down each screen was left, in the frame's body and in the page, by its address, for as
 * long as the app is open.
 */
const places = new Map<string, readonly [body: number, page: number]>();

/**
 * Puts a screen reached by Back or Forward where it was left, once what it lists is drawn, and
 * remembers how far down it is from then on. The browser does so only for a page that scrolls as a
 * whole, and only as the move is made, before a list is read from the phone. The frame's body
 * scrolls in its place, except in a window too short for that, where the page does, so each
 * is put back to its own place. The browser may put the page back by itself a moment later, so the
 * page is never left anywhere else. Where one cannot go as far as it did, as on a phone turned
 * since, the other takes what is left. A list that is shorter than it was ends at its last
 * row.
 */
export const useKeptPlace = (drawn: boolean): void => {
    const { path, search } = usePlace();
    const at = `${path}${search}`;
    useLayoutEffect(() => {
        const main = document.getElementById('main');
        if (!drawn || !main) return undefined;
        const remember = () => {
            places.set(at, [main.scrollTop, window.scrollY]);
        };
        if (wentBack()) {
            const [body, page] = places.get(at) ?? [0, 0];
            // After the frame has made room for the screen's dock, and before anything is painted.
            // Someone who has scrolled the frame since they came back is left where they are.
            queueMicrotask(() => {
                if (main.scrollTop > 0) return;
                main.scrollTop = body;
                window.scrollTo(0, body + page - main.scrollTop);
                main.scrollTop = body + page - window.scrollY;
            });
        } else remember();
        // Heard on the way down, since a scroll inside the page does not bubble.
        window.addEventListener('scroll', remember, true);
        return () => {
            window.removeEventListener('scroll', remember, true);
        };
    }, [drawn, at]);
};

/** The frame's bar, once it is on the page. */
export const BarContext = createContext<HTMLElement | null>(null);

/**
 * A screen's own action at the end of the frame's bar, after the title, for one that needs what
 * the screen has read, such as the game in play. Like the dock, it is never in the prerender.
 */
export const BarAction = ({ children }: { readonly children: ReactNode }) => {
    const bar = useContext(BarContext);
    return bar ? createPortal(children, bar) : null;
};
