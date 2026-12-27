import { Button, useBusy } from '@jasonsdevspace/design-kit/react';
import { useEffect, useRef, useState } from 'react';

import { forgetFailedLoads } from '../loader.js';
import { RULES_PANEL } from './entries.js';
import { BarAction, useTell } from './frame-places.js';

/*
 * A game's rules that did not load: what the app says of it, the same in the panel for its words
 * and over the round for the panel's own file, and the button that fetches that file again. They
 * share a file, which the panel and the game's screen both load.
 */

/**
 * What the app says where a game's rules did not load: with no connection, that they need one, and
 * with one, what to do next where no button beside the words says it.
 */
export const rulesNotShown = (offline: boolean, next = ''): string =>
    `The rules could not be shown.${offline ? ' They need a connection the first time they open. Connect, then try again.' : next}`;

/**
 * The Rules button where the file of its panel did not load. It says nothing until it is pressed,
 * since no one had asked for the rules yet, and a press fetches the file again. One that fails
 * again is told in the frame's toast, and the button keeps its focus.
 */
export const RulesAgain = ({
    onLoaded,
}: {
    /** Draws the panel's own button in this one's place, with the panel open. */
    readonly onLoaded: () => void;
}) => {
    const tell = useTell();
    const button = useBusy<HTMLButtonElement>();
    const [fetching, setFetching] = useState(false);
    const shown = useRef(false);
    useEffect(() => {
        shown.current = true;
        return () => {
            shown.current = false;
            // The words name this button, so they go with it, whether the rules loaded or the
            // player left.
            tell('');
        };
    }, [tell]);
    const fetchAgain = async () => {
        setFetching(true);
        try {
            await RULES_PANEL.load();
        } catch {
            forgetFailedLoads();
            // Left meanwhile, the game has no one waiting for its rules.
            if (!shown.current) return;
            setFetching(false);
            tell(rulesNotShown(!navigator.onLine, ' Press Rules to try again.'));
            return;
        }
        if (shown.current) onLoaded();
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
