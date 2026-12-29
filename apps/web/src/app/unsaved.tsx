import { moveFocus } from '@jasonsdevspace/design-kit/controls';
import { Button, Callout, useBusy, useStatus } from '@jasonsdevspace/design-kit/react';
import { useState } from 'react';

import { type GameInPlay, type Play, REPLACED } from '../play/play.js';
import type { Summary } from './summary.js';

/*
 * That a game could not be saved on this phone, as design-kit's danger callout, read as it comes.
 * The game is held as it was changed, so Try again saves that and nothing is entered twice. The
 * callout stays where the save fails again, so its button keeps focus until a save works, and only
 * then does focus go to the screen's main region, which its title names. An alert whose words have
 * not changed is not read twice, so the status line says a second failure.
 */
export const Unsaved = ({
    play,
    game,
    summary,
}: {
    readonly play: Play;
    readonly game: GameInPlay;
    readonly summary: Summary;
}) => {
    const say = useStatus();
    const button = useBusy<HTMLButtonElement>();
    const [saving, setSaving] = useState(false);
    const { error, saved } = game;
    if (error === null) return null;
    const again = async () => {
        // A press while one runs is let go by the busy button.
        if (summary.undoing()) return;
        summary.clear();
        setSaving(true);
        try {
            await play.retry(saved.id);
        } finally {
            setSaving(false);
        }
        const now = play.snapshot().games.find((one) => one.saved.id === saved.id);
        const why = now?.error ?? null;
        if (why === null) {
            // A copy saved since in another tab is newer, and is what the screen shows now.
            say(
                now?.saved.changed === saved.changed
                    ? 'The game is saved.'
                    : 'The game changed in another tab, so it is shown as it was saved there. The changes that could not be saved here are gone.'
            );
            moveFocus('main');
        } else if (why === error) say(why);
    };
    return (
        <Callout
            tone="danger"
            live="alert"
            // Once a newer build has closed the database only a reload helps, as the words say.
            actions={
                error === REPLACED ? undefined : (
                    <Button
                        ref={button}
                        busy={saving ? 'Saving the game.' : false}
                        onClick={() => void again()}
                    >
                        Try again
                    </Button>
                )
            }
        >
            {error}
        </Callout>
    );
};
