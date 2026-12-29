import { moveFocus } from '@jasonsdevspace/design-kit/controls';
import { Button, Callout, useBusy, useStatus } from '@jasonsdevspace/design-kit/react';
import { useEffect, useRef, useState } from 'react';

import type { GameInPlay, Play } from '../play/play.js';
import { REPLACED } from '../store/store.js';
import type { Summary } from './summary.js';

/*
 * That a game could not be saved on this phone, as design-kit's danger callout, read as it comes.
 * The game is held as it was changed, so Try again saves that and nothing is entered twice. Where
 * the save fails again for the same reason the button stays and keeps focus, and the status line
 * says so, since an alert whose words have not changed is not read twice. Where the save works, or
 * only a reload would help, the button goes, so focus moves to the screen's main region, which its
 * title names.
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
    // The alert comes at the end of a round's keys, which on a phone is under the dock, so it is
    // brought into view as it comes. Focus stays where it is.
    const place = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (error !== null) place.current?.scrollIntoView({ block: 'nearest' });
    }, [error]);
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
        const why = play.snapshot().games.find((one) => one.saved.id === saved.id)?.error ?? null;
        if (why === null) say('The game is saved.');
        // A new reason is read as the alert's words change.
        if (why === error) say(why);
        else moveFocus('main');
    };
    return (
        <div ref={place}>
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
        </div>
    );
};
