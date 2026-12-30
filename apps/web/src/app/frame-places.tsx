import type { ShowToast } from '@jasonsdevspace/design-kit/controls';
import { createContext, type ReactNode, useContext, useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';

/*
 * The frame's places a screen draws into: its one toast, its dock, the end of its bar and
 * the place of its title. They are apart from the frame itself, so a screen that uses them never
 * pulls the frame's code into its own file, and the frame is loaded once, with the app's first
 * screen.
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

/** Whose turn the bar shows in place of the screen's title. */
export interface Turn {
    readonly name: string;
    /** The round's number, from 1. */
    readonly round: number;
    /** Whether the round is a saved one being changed, which the screen's title already names. */
    readonly changing: boolean;
}

export const TurnContext = createContext<(turn: Turn | null) => void>(() => undefined);

/**
 * Shows whose turn it is in the frame's bar while the screen that calls it is drawn, so the name
 * stays in view as the score header scrolls away. The title comes back as the screen goes.
 */
export const useBarTurn = ({ name, round, changing }: Turn): void => {
    const show = useContext(TurnContext);
    useLayoutEffect(() => {
        show({ name, round, changing });
        return () => {
            show(null);
        };
    }, [show, name, round, changing]);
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
