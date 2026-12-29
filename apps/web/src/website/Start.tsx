import { GAMES } from '@gametabletally/scoring';

import { listOf } from '../joined-names.js';
import { Link } from '../navigation.js';
import { hrefOf, ROUTES } from '../routes.js';
import { cardOf, playersOf } from './games.js';
import photoSmall from './images/game-table-440.webp';
import photoLarge from './images/game-table-880.webp';
import { Website } from './Website.js';

/**
 * The first visit: what the app is, the games it scores, and the two ways on, to open it or to
 * install it. A visitor on a laptop who has never heard of it learns it here, and one with the app
 * on their phone finds the way to keep score at the top.
 */

const NAMES = listOf(
    GAMES.map((game) => game.name),
    'or'
);

/** What sets the app apart, each in a line a visitor reads at a glance. */
const POINTS = [
    {
        title: 'One phone for the table',
        text: 'Pass it around the table and tap in each round as you go.',
    },
    {
        title: 'No connection needed',
        text: 'Once it has opened, it works in a cabin, a campsite or a basement.',
    },
    {
        title: 'Nothing to sign up for',
        text: 'No account and no email. Open it and start a game.',
    },
] as const;

export const Start = () => (
    <Website current="start">
        <section className="dk-band gtt-hero">
            <div className="dk-band-hero">
                <div className="dk-stack">
                    <p className="dk-eyebrow">For game night</p>
                    <h1>{ROUTES[0].title}</h1>
                    <p className="gtt-hero-line">Keep the score. Stay in the moment.</p>
                    <p className="dk-lead dk-muted">
                        One phone, passed around the table. Tap in each round, and the app adds it
                        up by the rules of {NAMES}.
                    </p>
                    <p className="dk-actions">
                        <Link
                            className="dk-button dk-button-accent dk-button-large"
                            href={hrefOf('play')}
                        >
                            Open the app
                        </Link>
                        <Link className="dk-button dk-button-large" href={hrefOf('install')}>
                            Install the app
                        </Link>
                    </p>
                    <ul className="dk-note gtt-ticks" role="list">
                        <li>Free</li>
                        <li>No account</li>
                        <li>Made for phones</li>
                    </ul>
                </div>
                <img
                    className="gtt-hero-photo"
                    src={photoLarge}
                    srcSet={`${photoSmall} 440w, ${photoLarge} 880w`}
                    sizes="(min-width: 48rem) min(28rem, 45vw), calc(100vw - 2rem)"
                    width={880}
                    height={1008}
                    alt="Numbered cards in blue, green and gold laid out on a table, with wooden tokens, a score pad and a pencil."
                    fetchPriority="high"
                    decoding="async"
                />
            </div>
        </section>

        <section className="dk-band gtt-band" aria-labelledby="games">
            <p className="dk-eyebrow">Your table, your game</p>
            <h2 id="games">The games it scores</h2>
            <ul
                className="dk-rows dk-rows-tiles dk-rows-columns gtt-games"
                role="list"
                aria-labelledby="games"
            >
                {GAMES.map((game) => {
                    const { line, mark } = cardOf(game.id);
                    return (
                        <li key={game.id}>
                            <div className="dk-row gtt-ground" data-game={game.id}>
                                <span className="dk-row-mark" aria-hidden="true">
                                    <span>{mark}</span>
                                </span>
                                <div className="dk-row-text">
                                    <h3 className="dk-row-title">{game.name}</h3>
                                    {line === '' ? null : <p className="dk-row-detail">{line}</p>}
                                    <p className="dk-row-detail">{playersOf(game)}</p>
                                </div>
                            </div>
                        </li>
                    );
                })}
            </ul>
            <p>
                <Link href={hrefOf('rules')}>Read the rules of each game</Link>
            </p>
        </section>

        <section className="dk-band dk-band-apart gtt-band" aria-labelledby="why">
            <h2 id="why" className="dk-visually-hidden">
                Why it is made this way
            </h2>
            <div className="dk-sections gtt-points">
                {POINTS.map(({ title, text }) => (
                    <section key={title}>
                        <h3>{title}</h3>
                        <p className="dk-muted">{text}</p>
                    </section>
                ))}
            </div>
        </section>

        <section className="dk-band dk-band-split gtt-band" aria-labelledby="another">
            <div className="dk-stack">
                <p className="dk-eyebrow">Another round?</p>
                <h2 id="another">Good company, great games</h2>
            </div>
            <p className="dk-actions">
                <Link className="dk-button dk-button-accent dk-button-large" href={hrefOf('play')}>
                    Open the app
                </Link>
            </p>
        </section>
    </Website>
);
