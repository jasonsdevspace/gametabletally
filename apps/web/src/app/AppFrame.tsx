import type { ShowToast } from '@jasonsdevspace/design-kit/controls';
import { SkipLink, Toast } from '@jasonsdevspace/design-kit/react';
import { type ReactNode, useCallback, useMemo, useRef, useState } from 'react';

import { Link } from '../navigation.js';
import { fromHistory, hrefOf, type RouteName, type Section, SECTION_OF } from '../routes.js';
import { TallyMark } from '../website/Website.js';
import { AwakeProvider, useAwakeHolder } from './awake.js';
import {
    BarContext,
    DockContext,
    type Tell,
    TellContext,
    ToastContext,
    type Turn,
    TurnContext,
} from './frame-places.js';
import { GamesProvider } from './games-provider.js';
import { Icon } from './icon.js';
import { attachToldToast } from './told-toast.js';
import { useUpdateOffer } from './update-offer.js';

/**
 * The frame every screen for keeping score sits in: the design kit's app frame, with the screen's
 * name in the bar as its one top heading, a body that scrolls, the one place a toast is shown, a
 * dock for a screen's main button where it has one, and the tab bar at the bottom edge, under the
 * thumb.
 */

const TABS = [
    {
        section: 'play',
        label: 'Play',
        icon: (
            <Icon>
                <rect x="4" y="3" width="11" height="15" rx="2" />
                <path d="M18.5 7v11a3 3 0 0 1-3 3H8" />
            </Icon>
        ),
    },
    {
        section: 'history',
        label: 'History',
        icon: (
            <Icon>
                <circle cx="12" cy="12" r="8.5" />
                <path d="M12 7.5V12l3 2" />
            </Icon>
        ),
    },
    {
        section: 'players',
        label: 'Players',
        icon: (
            <Icon>
                <circle cx="9" cy="8.5" r="3.25" />
                <path d="M3 19.5a6 6 0 0 1 12 0" />
                <circle cx="17" cy="8" r="2.5" />
                <path d="M16 13.6a5 5 0 0 1 5 5.9" />
            </Icon>
        ),
    },
] as const satisfies readonly {
    readonly section: Section & RouteName;
    readonly label: string;
    readonly icon: ReactNode;
}[];

/**
 * How a tab marks the place the visitor is in: `page` on the section's own screen, `true` on a
 * screen beneath it, and nothing on another section's. A recap sits under the history where its
 * address says it was opened from there, and under play where a game's end opened it.
 */
export const currentOf = (
    tab: Section,
    screen: string,
    search = ''
): 'page' | 'true' | undefined => {
    if (!Object.hasOwn(SECTION_OF, screen)) return undefined;
    const section = screen === 'recap' && fromHistory(search) ? 'history' : SECTION_OF[screen];
    if (section !== tab) return undefined;
    return screen === tab ? 'page' : 'true';
};

/** The tab bar: each top-level place, the one the visitor is in marked. */
const TabBar = ({ screen, search }: { readonly screen: string; readonly search: string }) => (
    <nav className="dk-app-tabs dk-tabbar" aria-label="Sections">
        <ul>
            {TABS.map(({ section, label, icon }) => (
                <li key={section}>
                    <Link href={hrefOf(section)} aria-current={currentOf(section, screen, search)}>
                        {icon}
                        {label}
                    </Link>
                </li>
            ))}
        </ul>
    </nav>
);

/**
 * The bar's one action, after the title, on a screen whose action needs nothing the screen has
 * read. The game in play draws its own there, through `BarAction`.
 */
const actionOf = (screen: string): ReactNode => {
    switch (screen) {
        case 'play':
            return (
                <Link className="dk-button dk-button-text" href={hrefOf('about')}>
                    About
                </Link>
            );
        case 'player':
            return (
                <Link className="dk-button dk-button-text" href={hrefOf('players')}>
                    All players
                </Link>
            );
        default:
            return null;
    }
};

/**
 * What the bar's heading holds: the screen's title, or, while one player is being scored, their
 * name over the round. The name is for the eye alone. A screen reader still gets the title, which
 * names the main region, so that name stays the same from turn to turn.
 */
const Heading = ({ title, turn }: { readonly title: string; readonly turn: Turn | null }) =>
    turn === null ? (
        title
    ) : (
        <>
            <span className="dk-visually-hidden">{title}</span>
            <span className="gtt-turn" aria-hidden="true">
                <span className="gtt-name">{turn.name}</span>
                <span className="dk-note">
                    {turn.changing ? title : `Round ${String(turn.round)}`}
                </span>
            </span>
        </>
    );

/**
 * The frame, drawn once for every screen for keeping score and kept as the visitor moves between
 * them, so a toast that offers Undo survives a move. Only the body is drawn afresh for each
 * screen.
 */
export const AppFrame = ({
    screen,
    search = '',
    title,
    children,
}: {
    /** The screen's route name, which picks the tab it marks and the bar's action. */
    readonly screen: string;
    /** The address's query, which says where a recap was opened from, for the tab it marks. */
    readonly search?: string;
    /** The screen's title, shown in the bar as its one top heading. */
    readonly title: string;
    readonly children?: ReactNode;
}) => {
    const shown = useRef<ReturnType<typeof attachToldToast> | null>(null);
    const [toast, setToast] = useState<HTMLElement | null>(null);
    // The message the toast was last asked to show, which says whether it still shows the offer.
    const last = useRef<string | null>(null);
    const [dock, setDock] = useState<HTMLElement | null>(null);
    const [bar, setBar] = useState<HTMLElement | null>(null);
    const [turn, setTurn] = useState<Turn | null>(null);
    const [held, setHeld] = useState(0);
    const hold = useCallback(() => {
        setHeld((count) => count + 1);
        return () => {
            setHeld((count) => count - 1);
        };
    }, []);
    const place = useMemo(() => ({ element: dock, hold }), [dock, hold]);

    // Attached as the toast is drawn, before any screen's effect runs, so a screen can show a
    // toast as it arrives, and taken down by its signal as the frame goes, so its message, its
    // timer and its listeners go with it.
    const attach = useCallback((element: HTMLDivElement) => {
        const controller = new AbortController();
        shown.current = attachToldToast(element, controller.signal);
        setToast(element);
        return () => {
            controller.abort();
            shown.current = null;
            setToast(null);
        };
    }, []);

    // Both are the same function for the frame's life, and reach the toast once it is attached.
    const show = useCallback<ShowToast>((message, action) => {
        last.current = message;
        return shown.current?.show(message, action) ?? (() => undefined);
    }, []);
    const tell = useCallback<Tell>((...told) => shown.current?.tell(...told) ?? false, []);
    useUpdateOffer({ screen, search, show, toast, last });
    // The screen stays lit while a screen about a game in play asks for it.
    const awake = useAwakeHolder();
    return (
        <ToastContext.Provider value={show}>
            <TellContext.Provider value={tell}>
                <GamesProvider>
                    <AwakeProvider value={awake}>
                        <DockContext.Provider value={place}>
                            <BarContext.Provider value={bar}>
                                <SkipLink target="main" />
                                <div className="dk-app">
                                    <header ref={setBar} className="dk-app-bar">
                                        <TallyMark size={32} />
                                        <h1 className="dk-app-title" id="screen-title">
                                            <Heading title={title} turn={turn} />
                                        </h1>
                                        {actionOf(screen)}
                                    </header>
                                    {/*
                                     * Named by the bar's heading, so focus arriving here says which
                                     * screen it is.
                                     */}
                                    <main
                                        id="main"
                                        tabIndex={0}
                                        className="dk-app-body"
                                        aria-labelledby="screen-title"
                                    >
                                        <TurnContext.Provider value={setTurn}>
                                            {children}
                                        </TurnContext.Provider>
                                    </main>
                                    <div className="dk-app-toast">
                                        <Toast ref={attach} />
                                    </div>
                                    {/*
                                     * Hidden while no screen holds it, so its row closes and it is
                                     * no landmark.
                                     */}
                                    <section
                                        ref={setDock}
                                        className="dk-app-dock"
                                        aria-label="Actions"
                                        hidden={held === 0}
                                    />
                                    <TabBar screen={screen} search={search} />
                                </div>
                            </BarContext.Provider>
                        </DockContext.Provider>
                    </AwakeProvider>
                </GamesProvider>
            </TellContext.Provider>
        </ToastContext.Provider>
    );
};
