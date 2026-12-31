import { attachThemeSwitch } from '@jasonsdevspace/design-kit/controls';
import { Button, ThemeSwitch, useBusy } from '@jasonsdevspace/design-kit/react';
import { useEffect, useRef } from 'react';

import { Link } from '../navigation.js';
import { RELEASE } from '../release.js';
import { hrefOf } from '../routes.js';
import { applyUpdate, page } from '../update.js';
import { Backup } from './Backup.js';
import { useKeptPlace } from './frame-places.js';
import { useUpdateCheck, useUpdating } from './update-check.js';

/**
 * The settings: the switch for light and dark, the app's version and a check for a newer one, the
 * games saved on the phone, and the way to the page about the app. The version comes before the
 * games, so Update is in view on a small phone.
 */

const Theme = () => {
    const theme = useRef<HTMLDivElement>(null);
    useEffect(() => (theme.current ? attachThemeSwitch(theme.current) : undefined), []);
    return (
        <section aria-labelledby="look">
            <h2 id="look">Light and dark</h2>
            <div ref={theme}>
                <ThemeSwitch noscript="Turn on JavaScript to switch between light and dark." />
            </div>
        </section>
    );
};

/** Hands the page to the waiting version, busy until the page reloads, on this visit or the next. */
const Update = () => {
    const updating = useUpdating();
    const button = useBusy<HTMLButtonElement>();
    return (
        <Button
            ref={button}
            accent
            busy={updating ? 'Updating the app.' : false}
            onClick={applyUpdate}
        >
            Update
        </Button>
    );
};

/**
 * The version the page runs, and a newer one where there is one. Check for updates stays in one
 * place with its answer under it, and Update comes on a row below, so nothing moves focus and a
 * second tap on the one never lands on the other.
 */
export const Version = () => {
    const { canCheck, checking, check, status, words } = useUpdateCheck();
    const button = useBusy<HTMLButtonElement>();
    return (
        <section aria-labelledby="version">
            <h2 id="version">App version</h2>
            <p>You have version {RELEASE}.</p>
            {canCheck ? (
                <p className="dk-actions">
                    <Button
                        ref={button}
                        busy={checking ? 'Checking for updates.' : false}
                        onClick={check}
                    >
                        Check for updates
                    </Button>
                </p>
            ) : null}
            {words === null ? null : <p>{words}</p>}
            {status === 'ready' ? (
                <p className="dk-actions">
                    <Update />
                </p>
            ) : null}
            {status === 'replaced' ? (
                <p className="dk-actions">
                    <Button accent onClick={page.reload}>
                        Reload
                    </Button>
                </p>
            ) : null}
        </section>
    );
};

export const SettingsScreen = () => {
    useKeptPlace(true);
    return (
        <div className="dk-sections">
            <Theme />
            <Version />
            <Backup />
            <ul className="dk-rows" role="list">
                <li>
                    <Link className="dk-row" href={hrefOf('about')}>
                        <span className="dk-row-text">
                            <span className="dk-row-title">About the app</span>
                            <span className="dk-visually-hidden">,</span>{' '}
                            <span className="dk-row-detail">
                                How it works, privacy and who made it
                            </span>
                        </span>
                        <span className="dk-row-sign" aria-hidden="true">
                            ›
                        </span>
                    </Link>
                </li>
            </ul>
        </div>
    );
};
