import { moveFocus } from '@jasonsdevspace/design-kit/controls';
import { Button, Callout, useBusy, useStatus } from '@jasonsdevspace/design-kit/react';
import { useState } from 'react';

import type { GameInPlay, Play } from '../play/play.js';
import { REPLACED } from '../store/store.js';
import type { Summary } from './summary.js';

/*
 * That a game could not be saved on this phone, as design-kit's danger callout, read as it comes.
 * The game is held as it was changed, so Try again saves that and nothing is entered twice. A
 * finished game's screen says it whole. A round says it in the dock's own row, in two words with
 * the rest read out, since there it is in view and moves no key a finger is on its way to. Where
 * only a reload would help, a round says it whole too, above that row.
 */

interface Unsaved {
    readonly play: Play;
    readonly game: GameInPlay;
    readonly summary: Summary;
}

/**
 * Whether saving again can help a refused save. Once a newer build has closed the database only a
 * reload does, as the words say.
 */
export const canSaveAgain = ({ error }: GameInPlay): boolean =>
    error !== null && error !== REPLACED;

/**
 * Saves the game as it is held. Where that fails again for the same reason the button stays and
 * keeps focus, and the status line says so, since an alert whose words have not changed is not read
 * twice. Where the save works, or only a reload would help, the button goes, so focus moves to the
 * screen's main region, which its title names, with the screen kept where it is scrolled to.
 */
export const TryAgain = ({
    play,
    game,
    summary,
    tall = false,
}: Unsaved & { readonly tall?: boolean }) => {
    const say = useStatus();
    const button = useBusy<HTMLButtonElement>();
    const [saving, setSaving] = useState(false);
    const { error, saved, taken } = game;
    const again = async () => {
        // A press while one runs is let go by the busy button.
        if (summary.ignoring()) return;
        summary.clear();
        setSaving(true);
        try {
            await play.retry(saved.id);
        } finally {
            setSaving(false);
        }
        const kept = play.snapshot().games.find((one) => one.saved.id === saved.id);
        // Another tab's copy stands there, or the game is gone, so nothing here was saved.
        if (kept?.taken !== taken) return;
        const why = kept.error;
        if (why === null) say('The game is saved.');
        // A new reason is read as the alert's words change.
        if (why !== null && why === error) say(why);
        else moveFocus('main', { preventScroll: true });
    };
    return (
        <Button
            ref={button}
            tall={tall}
            busy={saving ? 'Saving the game.' : false}
            onClick={() => void again()}
        >
            Try again
        </Button>
    );
};

/** The whole of why a game is not saved, with Try again where that can help. */
export const Unsaved = (props: Unsaved) => {
    const { error } = props.game;
    if (error === null) return null;
    return (
        <Callout
            tone="danger"
            live="alert"
            actions={canSaveAgain(props.game) ? <TryAgain {...props} /> : undefined}
        >
            {error}
        </Callout>
    );
};

/** That a round is not saved, short enough for the dock's row, with why read out after it. */
export const NotSaved = ({ error }: { readonly error: string }) => (
    <Callout tone="danger" live="alert">
        Not saved<span className="dk-visually-hidden">. {error}</span>
    </Callout>
);
