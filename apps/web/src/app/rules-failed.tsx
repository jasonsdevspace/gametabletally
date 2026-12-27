import { Button, useBusy } from '@jasonsdevspace/design-kit/react';
import { useEffect, useRef, useState } from 'react';

import { forgetFailedLoads } from '../loader.js';
import { RULES_PANEL } from './entries.js';
import { BarAction } from './frame-places.js';

/*
 * A game's rules that did not load: what the app says of it, the same in the panel for its words
 * and over the round for the panel's own file, and the button that fetches that file again. They
 * share a file, which the panel and the game's screen both load.
 */

/** What the app says where a game's rules did not load. */
export const rulesNotShown = (offline: boolean): string =>
    `The rules could not be shown.${offline ? ' They need a connection the first time.' : ''}`;

/**
 * The Rules button where the file of its panel did not load. It says nothing until it is pressed,
 * since no one had asked for the rules yet, and a press fetches the file again. One that fails
 * again is told in the frame's toast, and the button keeps its focus.
 */
export const RulesAgain = ({
    tell,
    onLoaded,
}: {
    /** Shows words in the frame's toast, or puts back what was there for empty ones. */
    readonly tell: (words: string) => void;
    /** Draws the panel's own button in this one's place, with the panel open. */
    readonly onLoaded: () => void;
}) => {
    const button = useBusy<HTMLButtonElement>();
    const [fetching, setFetching] = useState(false);
    const shown = useRef(false);
    // Whether the toast was told of a failure, so words of its own are taken back only then.
    const told = useRef(false);
    useEffect(() => {
        shown.current = true;
        return () => {
            shown.current = false;
        };
    }, []);
    const fetchAgain = async () => {
        setFetching(true);
        try {
            await RULES_PANEL.load();
        } catch {
            forgetFailedLoads();
            // Left meanwhile, the game has no one waiting for its rules.
            if (!shown.current) return;
            setFetching(false);
            told.current = true;
            tell(rulesNotShown(!navigator.onLine));
            return;
        }
        if (!shown.current) return;
        if (told.current) tell('');
        onLoaded();
    };
    return (
        <BarAction>
            <Button
                ref={button}
                text
                aria-haspopup="dialog"
                busy={fetching ? 'Loading the rules.' : false}
                onClick={() => void fetchAgain()}
            >
                Rules
            </Button>
        </BarAction>
    );
};
