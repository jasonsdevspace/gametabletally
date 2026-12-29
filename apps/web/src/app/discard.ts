import { useCallback, useState } from 'react';

import type { Play } from '../play/play.js';
import { refusalOf } from '../store/store.js';
import { useSummary } from './summary.js';

/**
 * The models with a discard running, so a second discard of any of their games is let go. Each
 * model is the frame's, shared by every screen in it, so the guard lasts as long as the model and
 * no longer.
 */
const discardsRunning = new WeakSet<Play>();

/**
 * Discards a game at once, or deletes a finished one, with the frame's toast offering Undo, as the
 * app does in place of asking first, and resolves to whether it did, or to the words that say why
 * not, beside the id of the game being taken away, or null. The game is named by its name, and by
 * the day it was played where that is given, and the same words say it is back once Undo puts it
 * back. A tap while an Undo or any discard of the model's is under way is ignored, so a discard of
 * another game never runs beside one, and the button that discards is design-kit's busy button while
 * its discard runs, so a double tap discards once.
 */
export const useDiscard = (
    play: Play,
    /** What the words call it: a game in play is discarded, and a finished one deleted. */
    done: 'discarded' | 'deleted' = 'discarded'
): readonly [
    (id: string, gameName: string, day?: string) => Promise<true | string | null>,
    string | null,
] => {
    const summary = useSummary(play);
    const [discarding, setDiscarding] = useState<string | null>(null);
    const discard = useCallback(
        async (id: string, gameName: string, day?: string) => {
            if (discardsRunning.has(play) || summary.undoing()) return null;
            discardsRunning.add(play);
            setDiscarding(id);
            summary.clear();
            try {
                await play.discard(id);
            } catch (error: unknown) {
                return refusalOf(error) ?? `The game could not be ${done}. Try again.`;
            } finally {
                discardsRunning.delete(play);
                setDiscarding(null);
            }
            const game = `The game of ${gameName}${day === undefined ? '' : ` from ${day}`}`;
            summary.offer(`${game} is ${done}.`, `${game} is back.`);
            return true as const;
        },
        [play, summary, done]
    );
    return [discard, discarding] as const;
};
