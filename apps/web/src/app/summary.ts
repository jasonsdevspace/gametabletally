import { useStatus } from '@jasonsdevspace/design-kit/react';
import { useCallback, useMemo, useRef } from 'react';

import { isMoved, type Play } from '../play/play.js';
import { refusalOf } from '../store/store.js';
import { useTell, useToast } from './frame-places.js';
import { useSummaryState } from './games-provider.js';

/*
 * The summary after an entry or a save of a round, in the frame's toast with one Undo, which every
 * screen of the frame shares: the round's screen offers it, and any screen that changes the games
 * takes it away first, so its Undo never reaches past a change it does not describe. Beside it is
 * the way a change to a saved round is let go, which the round and the start screen share.
 */

/**
 * What the screen's summary gives a round: a way to show one, to take it away, and whether a press
 * is ignored, as while its Undo is under way. A summary is offered with the words its Undo says on
 * the screen's status line once it puts the change back, or null where the screen says so itself,
 * as the round's header does.
 */
export interface Summary {
    readonly offer: (words: string, back: string | null) => void;
    readonly clear: () => void;
    readonly ignoring: () => boolean;
    /**
     * Runs a change that takes the summary away only once it is made. Its Undo does nothing
     * meanwhile and stays on offer, since it would take back that change and not its own.
     */
    readonly holdUndo: <Result>(change: () => Promise<Result>) => Promise<Result>;
}

const UNDO_REFUSED =
    'This could not be put back, since the game changed in another tab or the installed app.';
const UNDO_FAILED = 'This could not be put back.';

/**
 * The summary after an entry or a save, in the frame's toast with one Undo, which puts the round
 * back as it stood before the change the summary describes. Its state is the frame's, as the toast
 * and the model of the games are, so it stays as the visitor moves to another screen of the frame,
 * its Undo still works there, and the next entry takes it away wherever it begins. Taking it away
 * forgets its change, so no Undo outlives the words that offer it, and while an Undo is under way
 * the round takes no tap, so none lands in the player it puts back.
 */
export const useSummary = (play: Play): Summary => {
    const show = useToast();
    const say = useStatus();
    const state = useSummaryState();
    const clear = useCallback(() => {
        const dismiss = state.take();
        if (dismiss === null) return;
        dismiss();
        play.dismissUndo();
    }, [play, state]);
    const offer = useCallback(
        (words: string, back: string | null) => {
            const put = (shown: string) => {
                const dismiss = show(shown, {
                    label: 'Undo',
                    onAction: () => {
                        if (state.held()) {
                            put(shown);
                            return;
                        }
                        state.hold(null);
                        state.setUndoing(true);
                        void play
                            .undo()
                            .then(
                                (done) => {
                                    if (!done) show(UNDO_REFUSED);
                                    else if (back !== null) say(back);
                                },
                                () => {
                                    // Undo stays where another press can still put it back.
                                    if (play.snapshot().undo === null) show(UNDO_FAILED);
                                    else put(UNDO_FAILED);
                                }
                            )
                            .finally(() => {
                                state.setUndoing(false);
                            });
                    },
                });
                state.hold(dismiss);
            };
            put(words);
        },
        [play, show, say, state]
    );
    return useMemo(
        () => ({ offer, clear, ignoring: state.ignoring, holdUndo: state.holdUndo }),
        [offer, clear, state]
    );
};

/**
 * Lets a change to a saved round go, and resolves to whether it did. Where it could not, the
 * frame's toast says so, since the round and its Cancel look as they did, and the next press of
 * Cancel takes those words away. Of a game changed in another tab the frame has said so already. A
 * second press while one runs is ignored.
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
                if (!isMoved(error))
                    tell(refusalOf(error) ?? 'The change could not be let go. Try again.');
                return false;
            } finally {
                running.current = false;
            }
        },
        [play, tell]
    );
};
