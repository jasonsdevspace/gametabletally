import { GAMES } from '@gametabletally/scoring';

import { listOf } from '../joined-names.js';
import { Link } from '../navigation.js';
import { hrefOf } from '../routes.js';
import { NOT_AFFILIATED, Website } from './Website.js';

/** The GitHub profile of the app's maker, which the about page links to. */
export const MAKER = 'https://github.com/jasonsdevspace';

/** The app's repository on GitHub, where questions about privacy are asked as issues. */
const SOURCE = 'https://github.com/jasonsdevspace/gametabletally';

/** GitHub's note on what GitHub Pages logs of each visit to a site it serves. */
const PAGES_LOG =
    'https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages#data-collection';

/** GitHub's privacy statement, under which GitHub handles what it logs. */
const GITHUB_PRIVACY =
    'https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement';

/** The history on main of the file that holds the Privacy section's words. */
const HISTORY = `${SOURCE}/commits/main/apps/web/src/website/About.tsx`;

/**
 * What the app is, whose games it names and does not own, the way to its settings, what is counted
 * and what never leaves the phone, how to delete games and clear what the app keeps, who hosts the
 * site and who to ask, and who made it.
 */
export const About = () => {
    const names = GAMES.map((game) => game.name);
    return (
        <Website current="about">
            <div className="dk-page">
                <h1 className="gtt-page-title">About</h1>
                <p className="dk-lead dk-muted">
                    Game Table Tally keeps score at the game table, for free.
                </p>
                <dl className="dk-terms">
                    <div>
                        <dt>What it is</dt>
                        <dd>
                            A free scorekeeper for {listOf(names, 'and')}, made for a phone and
                            working with no connection once it has opened.
                        </dd>
                    </div>
                    <div>
                        <dt>Whose games these are</dt>
                        <dd>
                            {NOT_AFFILIATED} The games are named only so you can find yours and read
                            how it is played. None of their artwork is used here.
                        </dd>
                    </div>
                </dl>
                <section aria-labelledby="how">
                    <h2 id="how">How it works</h2>
                    <p>
                        Pass one phone around the table and tap in each round as it ends. The app
                        adds every round up by the game&apos;s own rules and keeps the totals, so
                        nobody does the sums or argues over a rule.
                    </p>
                    <p>
                        Games are saved on the phone they were played on. Once the app has opened
                        with a connection, it works with none.
                    </p>
                </section>
                <section aria-labelledby="settings">
                    <h2 id="settings">Settings</h2>
                    <p>
                        Open <Link href={hrefOf('settings')}>Settings</Link> to save your games to a
                        file or restore them, choose light or dark, or see the app&apos;s version.
                    </p>
                </section>
                <section aria-labelledby="privacy">
                    <h2 id="privacy">Privacy</h2>
                    <p>
                        The app never sends your games or your players anywhere. Names and scores
                        stay on the phone they were entered on, and leave it only in a file you save
                        yourself.
                    </p>
                    <p>
                        The theme you choose in Settings is saved on the phone too, in the
                        browser&apos;s storage for this site, and is never sent anywhere.
                    </p>
                    <p>
                        The app also keeps a note about updates in the same storage. It holds which
                        version ran last and one date and time: when you first opened the app, last
                        updated it or last closed an offer of an ordinary update, whichever was
                        latest. The app uses the note to wait a week before offering an ordinary
                        update, while an important one, such as a security fix, is offered at once.
                        It never sends the note anywhere.
                    </p>
                    <p>
                        To delete a finished game, open its recap and press Delete this game. To
                        delete a game still going, press Discard beside it on the screen the app
                        opens to.
                    </p>
                    <p>
                        Clearing the site&apos;s data for gametabletally.com in your browser&apos;s
                        settings removes everything the app keeps on the phone: your games, the
                        counts waiting to be sent, the theme, the note about updates and the pages
                        saved so the app works with no connection. It cannot be undone, so press
                        Save to a file in the app&apos;s Settings first if you want to keep them.
                    </p>
                    <p>
                        To see how many people use it, the app counts visits with a service called
                        Plausible. Plausible sets no cookies and does not follow you to other sites.
                    </p>
                    <p>
                        It counts the pages you open, each game started, each game finished and each
                        install. A game started or finished is counted with the game&apos;s name,
                        such as Skyjo. Each count also holds the page open when it is sent and the
                        site you came from, where your browser gives it. No count holds a name, a
                        score or anything that says who you are. With each page, Plausible also
                        notes how long it stayed open and how far it was scrolled, and works out the
                        country, region and city, the browser, the operating system and the kind of
                        device from the request without keeping the connection&apos;s address.
                    </p>
                    <p>
                        With no connection, a game started, a game finished or an install is kept on
                        the phone and sent once the connection is back. If too many are waiting, new
                        ones are dropped. If your browser sends Global Privacy Control, a setting
                        that asks sites not to track you, nothing is counted at all.
                    </p>
                    <p>
                        GitHub Pages serves the site, and GitHub keeps a record of each
                        connection&apos;s address for security, as{' '}
                        <a href={PAGES_LOG}>GitHub&apos;s Pages documentation</a> says, under{' '}
                        <a href={GITHUB_PRIVACY}>GitHub&apos;s privacy statement</a>.
                    </p>
                    <p>
                        <a href={`${SOURCE}/issues`}>Open an issue on GitHub</a> to ask about any of
                        this. You need a free GitHub account to open one.
                    </p>
                    {/* The month moves only when what the section says changes, never for a fix
                        to its wording. */}
                    <p>
                        In effect since <time dateTime="2026-12">December 2026</time>. Every change
                        to this Privacy section is listed in{' '}
                        <a href={HISTORY}>the repository&apos;s history</a>.
                    </p>
                </section>
                <section aria-labelledby="maker">
                    <h2 id="maker">Who made it</h2>
                    <p>
                        Game Table Tally is made by Jason Poteet, who plays these games with his
                        friends and built it so nobody at the table has to keep score on paper. More
                        of his work is on <a href={MAKER}>his GitHub profile</a>.
                    </p>
                </section>
                <p>
                    <Link href={hrefOf('install')}>Install the app</Link> to keep it on your phone.
                </p>
            </div>
        </Website>
    );
};
