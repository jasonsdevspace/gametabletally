import { useCallback, useRef } from 'react';

import type { Play } from '../play/play.js';
import { refusalOf } from '../store/store.js';
import { useTell } from './frame-places.js';

/**
 * Lets a change to a saved round go, and resolves to whether it did. Where it could not, the
 * frame's toast says so, since the round and its Cancel look as they did, and the next press takes
 * those words away. A second press while one runs is let go.
 */
export const useLetGo = (play: Play): ((id: string) => Promise<boolean>) => {
    const tell = useTell();
    const running = useRef(false);
    return useCallback(
        async (id: string) => {
            if (running.current) return false;
            running.current = true;
            tell('');
            try {
                await play.dropDraft(id);
                return true;
            } catch (error: unknown) {
                tell(refusalOf(error) ?? 'The change could not be let go. Try again.');
                return false;
            } finally {
                running.current = false;
            }
        },
        [play, tell]
    );
};
