import { GAMES } from '@gametabletally/scoring';
import { SkipLink } from '@jasonsdevspace/design-kit/react';
import type { ReactNode } from 'react';

import { listOf } from '../joined-names.js';
import { MARK } from '../mark.js';
import { Link } from '../navigation.js';
import { hrefOf, isUnder, type RouteName } from '../routes.js';

/**
 * The website's frame, around the pages a visitor reads before they keep score: the first visit,
 * the install page, the rules, the about page, and the pages for an address that is not one and for
 * an error. It is design-kit's skip link, the app's own header and the app's own footer, drawn in
 * design-kit's footer style. It names no portfolio, so the site reads as the app's own, and the
 * story of how it was made is told on the portfolio. A screen for keeping score is drawn without
 * it, so play keeps the whole screen.
 */

/** The line that says whose games these are not, built from the games' own names. */
export const NOT_AFFILIATED = `Game Table Tally is not affiliated with the publishers of ${listOf(
    GAMES.map((game) => game.name),
    'or'
)}.`;

/**
 * The header's links, each always in view, with no menu to open. The about page's link is the
 * footer's, since a fourth here takes a third line on a phone.
 */
const LINKS = [
    { name: 'rules', label: 'Rules' },
    { name: 'install', label: 'Install' },
    { name: 'play', label: 'Open the app' },
] as const satisfies readonly { readonly name: RouteName; readonly label: string }[];

/** The app's mark: four tally strokes and the fifth across them, on the accent. */
export const TallyMark = ({
    size,
    className,
}: {
    readonly size: number;
    /** A class to draw it with besides its own, such as the kit's mark in a site's header. */
    readonly className?: string;
}) => (
    <svg
        className={[className, 'gtt-mark'].filter(Boolean).join(' ')}
        width={size}
        height={size}
        viewBox={`0 0 ${String(MARK.box)} ${String(MARK.box)}`}
        aria-hidden="true"
        focusable="false"
    >
        <rect width={MARK.box} height={MARK.box} rx={MARK.corners} />
        <path d={MARK.strokes} strokeWidth={MARK.strokeWidth} />
    </svg>
);

/** The cards' numbers, as outlines of the website's serif. */
const FOUR =
    'M17 0Q15.5 0 15.5-1.1Q15.5-2.2 16.8-2.3L21.1-2.9Q23.2-3.2 23.9-4Q24.5-4.7 24.5-6.6V-19.6Q24.5-21 23.1-21H2.9Q1-21 1-22.7Q1-23.2 1.2-23.8Q1.5-24.3 1.9-25.2L25.9-71Q26.3-72 27.5-72H29.5Q31.3-72 30.4-70.3L6.4-28Q5.7-26.6 7.2-26.6H23.1Q24.5-26.6 24.5-28V-47.6Q24.5-48.5 25.5-49.2L29.2-51.3Q29.9-51.7 30.4-51.5Q30.9-51.2 30.9-50.4V-28Q30.9-26.6 32.3-26.6H36.7Q37.9-26.6 37.9-25.4V-22.2Q37.9-21 36.7-21H32.3Q30.9-21 30.9-19.6V-6.6Q30.9-4.5 31.6-3.8Q32.2-3.1 34.3-2.7L36.6-2.3Q37.9-2 37.9-1.1Q37.9 0 36.4 0Z';
const ZERO =
    'M23 .9Q17.2.9 12.8-4Q8.4-8.9 6-17.3Q3.6-25.7 3.6-36.1Q3.6-46.5 6-54.9Q8.4-63.2 12.8-68.1Q17.2-73 23-73Q28.8-73 33.1-68.1Q37.5-63.2 40-54.9Q42.4-46.5 42.4-36.1Q42.4-25.7 40-17.3Q37.5-8.9 33.1-4Q28.8.9 23 .9ZM23-1.8Q29.3-1.8 32.2-10.3Q35.2-18.8 35.2-36.1Q35.2-53.4 32.2-61.9Q29.3-70.3 23-70.3Q16.7-70.3 13.8-61.9Q10.8-53.4 10.8-36.1Q10.8-18.8 13.8-10.3Q16.7-1.8 23-1.8Z';

/** One card, drawn around its own center: its lip, its face, its number and its symbols. */
const Card = ({
    at,
    suit,
    number,
    left,
    children,
}: {
    /** Where the card lies, and how far it is turned. */
    readonly at: string;
    readonly suit: 'discs' | 'leaves' | 'stars';
    readonly number: string;
    /** The number's left edge, from the card's center. */
    readonly left: number;
    readonly children: ReactNode;
}) => (
    <g transform={at}>
        <rect className="gtt-card-lip" x="-66" y="-91" width="132" height="188" rx="10" />
        <rect
            fill={`var(--gtt-suit-${suit})`}
            stroke="var(--gtt-card-ink)"
            strokeWidth="3"
            x="-64.5"
            y="-92.5"
            width="129"
            height="185"
            rx="9"
        />
        <path d={number} transform={`translate(${String(left)} -4)`} />
        {children}
    </g>
);

/**
 * The not-found page's drawing: three cards that read 4, 0, 4, in the blue, green and gold of the
 * front page's photo. It is drawn in the page's own markup rather than served as a picture, so it
 * is sharp at any size, takes its colors from the style sheets, and adds no file for the service
 * worker to save on every phone. The numbers are outlines, so they need no font. The colors are the
 * card colors app.css holds.
 */
export const LostCards = () => (
    <svg
        viewBox="0 0 464 224"
        role="img"
        aria-label="Three numbered cards in blue, green and gold that read 4, 0, 4"
    >
        <g fill="var(--gtt-card-ink)">
            <Card at="translate(80 118) rotate(-7)" suit="discs" number={FOUR} left={-52}>
                <path d="M26-46a17 17 0 1 0 .1 0zM26 12a17 17 0 1 0 .1 0z" opacity=".6" />
                <path d="M26-17a17 17 0 1 0 .1 0zM26 41a17 17 0 1 0 .1 0z" />
            </Card>
            <Card at="translate(232 98)" suit="leaves" number={ZERO} left={-53}>
                <path d="M27-52q16 20 0 40-16-20 0-40zM30 16q-1-24 24-26 1 25-24 26zM24 16Q25-8 0-10-1 15 24 16zM30 50q-1-24 24-26 1 25-24 26zM24 50Q25 26 0 24-1 49 24 50z" />
                <path stroke="var(--gtt-card-ink)" strokeWidth="2.5" d="M27-14v90" />
            </Card>
            <Card at="translate(384 118) rotate(7)" suit="stars" number={FOUR} left={-52}>
                <path d="M27 -58q3 14 19 17-16 3-19 17-3-14-19-17 16-3 19-17zM27 -24q3 14 19 17-16 3-19 17-3-14-19-17 16-3 19-17zM27 10q3 14 19 17-16 3-19 17-3-14-19-17 16-3 19-17zM27 44q3 14 19 17-16 3-19 17-3-14-19-17 16-3 19-17z" />
            </Card>
        </g>
    </svg>
);

/**
 * How a link is marked, for a screen reader and by more than a color: as the page itself, or as the
 * section the page is in, as the rules are on a game's own page.
 */
const currentIf = (current: RouteName | undefined, name: RouteName) => {
    if (current === undefined) return undefined;
    if (current === name) return 'page' as const;
    return isUnder(current, name) ? ('true' as const) : undefined;
};

/**
 * A page of the website: its frame, its main region, which the skip link lands on, and its one
 * top heading, drawn by the page itself.
 */
export const Website = ({
    current,
    reload = false,
    children,
}: {
    /**
     * The page this is, so a link to it, or to the section it is in, is marked. The not-found page
     * and the error page give none.
     */
    readonly current?: RouteName | undefined;
    /**
     * Whether the header's links load their page afresh, as on the error page, where whatever
     * failed may still be held in memory. Otherwise they move inside the app with no reload.
     */
    readonly reload?: boolean;
    readonly children: ReactNode;
}) => {
    const Way = reload ? 'a' : Link;
    return (
        <div className="dk-footer-page gtt-site">
            <SkipLink target="main" />
            <header className="dk-site-header">
                <Way className="dk-site-brand" href={hrefOf('start')}>
                    <TallyMark size={32} className="dk-site-mark" />
                    Game Table Tally
                </Way>
                <nav aria-label="Site">
                    <ul className="dk-pills" role="list">
                        {LINKS.map(({ name, label }) => (
                            <li key={name}>
                                <Way
                                    className="dk-pill"
                                    href={hrefOf(name)}
                                    aria-current={currentIf(current, name)}
                                >
                                    {label}
                                </Way>
                            </li>
                        ))}
                    </ul>
                </nav>
            </header>
            <main id="main" tabIndex={-1}>
                {children}
            </main>
            <footer className="dk-footer">
                <p>
                    Game Table Tally is a free scorekeeper for the game table.{' '}
                    <Way href={hrefOf('about')} aria-current={currentIf(current, 'about')}>
                        About the app
                    </Way>{' '}
                    says how it works, what it counts and who made it. {NOT_AFFILIATED}
                </p>
            </footer>
        </div>
    );
};
