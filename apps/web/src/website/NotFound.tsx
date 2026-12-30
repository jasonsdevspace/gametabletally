import type { ReactNode } from 'react';

import { Link } from '../navigation.js';
import { hrefOf, NOT_FOUND_TITLE } from '../routes.js';
import { Website } from './Website.js';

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
const LostCards = () => (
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
 * The page for an address that is not one, in the website's frame. The words and the ways on come
 * before the drawing, so a phone shows both buttons without scrolling. The app is the first of
 * them, since its start screen lists the games in play, each one press from its round.
 */
export const NotFound = () => (
    <Website>
        <div className="dk-band">
            <div className="dk-band-hero">
                <div className="dk-stack">
                    <p className="dk-eyebrow">Error 404</p>
                    <h1 className="gtt-page-title">{NOT_FOUND_TITLE}</h1>
                    <p className="dk-lead dk-muted">
                        The page might have moved, or the link might have a typo in it.
                    </p>
                    <p className="dk-actions">
                        <Link
                            className="dk-button dk-button-accent dk-button-large"
                            href={hrefOf('play')}
                        >
                            Open the app
                        </Link>
                        <Link className="dk-button dk-button-large" href={hrefOf('start')}>
                            Back to the start
                        </Link>
                    </p>
                </div>
                <figure className="dk-stack">
                    <LostCards />
                    <figcaption className="dk-note">This page wasn&apos;t in the deck.</figcaption>
                </figure>
            </div>
        </div>
    </Website>
);
