import { useCallback, useState } from 'react';

import { isMoved, type Play } from '../play/play.js';
import { refusalOf } from '../store/store.js';
import { useTell } from './frame-places.js';
import { useSummary } from './summary.js';

/**
 * The models with a discard running, so a second discard of any of their games is let go. Each
 * model is the frame's, shared by every screen in it, so the guard lasts as long as the model and
 * no longer.
 */
const discardsRunning = new WeakSet<Play>();

/**
 * Discards a game at once, or deletes a finished one, with the frame's toast offering Undo, as the
 * app does in place of asking first, and resolves to whether it did, beside the id of the game
 * being taken away, or null. Where it could not, the toast says why, ahead of an Undo it still
 * offers, and of a game changed in another tab the frame has said so already. The game is named by
 * its name, and by the day it was played where that is given, and the same words say it is back
 * once Undo puts it back. A tap while an Undo or any discard of the
 * model's is under way is ignored, so a discard of another game never runs beside one, and the
 * button that discards is design-kit's busy button while its discard runs, so a double tap
 * discards once.
 */
export const useDiscard = (
    play: Play,
    /** What the words call it: a game in play is discarded, and a finished one deleted. */
    done: 'discarded' | 'deleted' = 'discarded'
): readonly [(id: string, gameName: string, day?: string) => Promise<boolean>, string | null] => {
    const summary = useSummary(play);
    const tell = useTell();
    const [discarding, setDiscarding] = useState<string | null>(null);
    const discard = useCallback(
        async (id: string, gameName: string, day?: string) => {
            if (discardsRunning.has(play) || summary.ignoring()) return false;
            discardsRunning.add(play);
            setDiscarding(id);
            tell('');
            try {
                await summary.holdUndo(() => play.discard(id));
            } catch (error: unknown) {
                if (!isMoved(error))
                    tell(refusalOf(error) ?? `The game could not be ${done}. Try again.`);
                return false;
            } finally {
                discardsRunning.delete(play);
                setDiscarding(null);
            }
            const game = `The game of ${gameName}${day === undefined ? '' : ` from ${day}`}`;
            summary.offer(`${game} is ${done}.`, `${game} is back.`);
            return true;
        },
        [play, summary, tell, done]
    );
    return [discard, discarding] as const;
};
