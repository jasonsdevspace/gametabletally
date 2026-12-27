import { attachDialog } from '@jasonsdevspace/design-kit/controls';
import { Button, StatusProvider, useStatus } from '@jasonsdevspace/design-kit/react';
import {
    type MouseEvent,
    Suspense,
    use,
    useCallback,
    useEffect,
    useLayoutEffect,
    useRef,
    useState,
} from 'react';
import { createPortal } from 'react-dom';

import { isPlainClick } from '../navigation.js';
import type { SavedGame } from '../store/format.js';
import { gameOf, RulesContents, RulesSections } from '../website/RulesSections.js';
import { attachBack } from './back-closes.js';
import { Contained } from './contained.js';
import { type Entered, isEntered, RULES } from './entries.js';
import { Failure } from './failure.js';
import { BarAction } from './frame-places.js';
import { changedFromPublished } from './options.js';

/*
 * The rules of the game in play, in a panel over the round, from a button at the end of the bar.
 * The round is never taken down, so what the screen alone holds, such as a count out of range, is
 * there when the panel closes. The words are the website's page's own, told the options this game
 * was started with. They are fetched as the game opens, and a panel opened before they are in, or
 * whose file did not load, says so in their place.
 */

const TITLE = 'rules-title';
const OPTIONS_TITLE = "This game's options";

/**
 * Follows a link to a section within the panel: focus moves to the section's heading, so the
 * keyboard goes on from there, and the heading to the top of the panel. The address and the history
 * stay as they were, since a phone's Back would otherwise step through every section read.
 */
const toSection = (event: MouseEvent<HTMLElement>): void => {
    const { target } = event;
    const link = target instanceof Element ? target.closest('a[href^="#"]') : null;
    if (link === null || !isPlainClick(event)) return;
    const heading = document.getElementById(link.getAttribute('href')?.slice(1) ?? '');
    if (heading === null) return;
    event.preventDefault();
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
    heading.scrollIntoView({ block: 'start' });
};

/** The words once their file is in, which the boundary around them waits for. */
const Words = ({
    id,
    saved,
    onDrawn,
}: {
    readonly id: Entered;
    readonly saved: SavedGame;
    readonly onDrawn: () => void;
}) => {
    const words = use(RULES[id].load())(saved.options);
    useLayoutEffect(onDrawn, [onDrawn]);
    return (
        <div className="dk-sections gtt-rules" onClick={toSection}>
            <section>
                <RulesContents words={words} label="Jump to" optionsTitle={OPTIONS_TITLE} />
            </section>
            <RulesSections
                words={words}
                level={3}
                optionsTitle={OPTIONS_TITLE}
                options={words.chosen}
            />
        </div>
    );
};

/** What shows while the words are on their way. */
const Waiting = ({ onWait }: { readonly onWait: () => void }) => {
    useLayoutEffect(onWait, [onWait]);
    return (
        <div aria-busy="true">
            <p className="dk-loading">Loading the rules.</p>
        </div>
    );
};

/** What shows where the words did not load, over the round, which stays as it was. */
const Failed = ({
    offline,
    onDrawn,
    onTryAgain,
}: {
    readonly offline: boolean;
    readonly onDrawn: () => void;
    readonly onTryAgain: () => void;
}) => {
    useLayoutEffect(onDrawn, [onDrawn]);
    return (
        <Failure
            words={`The rules could not be shown.${offline ? ' They need a connection the first time.' : ''}`}
            onTryAgain={onTryAgain}
            focus={TITLE}
        />
    );
};

/**
 * The words, or what holds their place. Focus stays on the panel's title through all of it, so a
 * wait that outlasts design-kit's loading delay is said on the panel's own status line, and so is
 * its end. The page's line is behind the panel, where nothing is heard.
 */
const Body = ({ id, saved }: { readonly id: Entered; readonly saved: SavedGame }) => {
    const say = useStatus();
    const waited = useRef(false);
    const wait = useCallback(() => {
        say(
            () => {
                waited.current = true;
                return 'Loading the rules.';
            },
            { settle: 400 }
        );
    }, [say]);
    const drawn = useCallback(() => {
        // Said by the same part, so these words take the place of a wait not yet said.
        say(() => (waited.current ? 'The rules are ready.' : null));
    }, [say]);
    // A failure is an alert of its own, so a wait not yet said is let go.
    const failed = useCallback(() => {
        say(() => null);
    }, [say]);
    return (
        <Contained
            failed={(again, offline) => (
                <Failed offline={offline} onDrawn={failed} onTryAgain={again} />
            )}
        >
            <Suspense fallback={<Waiting onWait={wait} />}>
                <Words id={id} saved={saved} onDrawn={drawn} />
            </Suspense>
        </Contained>
    );
};

const Panel = ({ id, saved }: { readonly id: Entered; readonly saved: SavedGame }) => {
    const { name } = gameOf(id);
    const dialog = useRef<HTMLDialogElement>(null);
    const show = useRef<((event: MouseEvent) => void) | null>(null);
    const [open, setOpen] = useState(false);
    useEffect(() => {
        const element = dialog.current;
        if (!element) return undefined;
        const attached = new AbortController();
        const { signal } = attached;
        const openOver = attachDialog(element, { signal });
        const mark = attachBack(element, signal);
        show.current = (event) => {
            // Handed the press, since Safari gives a pressed button no focus to go back to.
            openOver(event);
            mark();
        };
        return () => {
            attached.abort();
        };
    }, []);
    return (
        <>
            <BarAction>
                <Button
                    text
                    aria-haspopup="dialog"
                    onClick={(event) => {
                        show.current?.(event);
                        setOpen(true);
                    }}
                >
                    Rules
                </Button>
            </BarAction>
            {createPortal(
                <dialog
                    ref={dialog}
                    className="dk-dialog dk-dialog-side-end dk-dialog-app"
                    aria-labelledby={TITLE}
                    onClose={(event) => {
                        // Told a moment after the close, by when it may be open again.
                        setOpen(event.currentTarget.open);
                    }}
                >
                    <h2 className="dk-dialog-title" id={TITLE} tabIndex={-1}>
                        {name} rules
                    </h2>
                    <form className="dk-close" method="dialog">
                        <Button type="submit" text quiet value="close" />
                    </form>
                    {/* Drawn as the panel opens, so each opening starts at the top. */}
                    {open
                        ? changedFromPublished(saved).map((words) => (
                              <p key={words} className="dk-note">
                                  {words}
                              </p>
                          ))
                        : null}
                    <StatusProvider>{open ? <Body id={id} saved={saved} /> : null}</StatusProvider>
                    <form className="dk-dialog-actions" method="dialog">
                        <Button type="submit" value="back">
                            Back to game
                        </Button>
                    </form>
                </dialog>,
                document.body
            )}
        </>
    );
};

/** The button and its panel, for a game whose rules this phone holds. */
export const RulesPanel = ({ saved }: { readonly saved: SavedGame }) =>
    isEntered(saved.game) ? <Panel id={saved.game} saved={saved} /> : null;
