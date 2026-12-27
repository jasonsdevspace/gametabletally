import { attachContents } from '@jasonsdevspace/design-kit/controls';

import { Link } from '../navigation.js';
import { hrefOf, newGameOf, type RulesGame } from '../routes.js';
import { GameTile } from './GameTile.js';
import { gameOf, RulesContents, RulesSections, type WordsOf } from './RulesSections.js';
import { Website } from './Website.js';

/**
 * A game's rules page, the same for every game: one line on how the game goes, the links to its
 * sections, the sections, a way to start a game and where the publisher's own words are. It says
 * the published rules, and the sections are the ones the panel over a game in play draws.
 */

// Outside the component, since React would detach and attach the list again for a new function.
const attached = (nav: HTMLElement | null) => (nav ? attachContents(nav) : undefined);

const OPTIONS_TITLE = 'Options in the app';

export const GameRules = ({
    game: id,
    wordsOf,
}: {
    readonly game: RulesGame;
    readonly wordsOf: WordsOf;
}) => {
    const game = gameOf(id);
    // With no option given, which is the published rules.
    const words = wordsOf({}, 'choosing');
    return (
        <Website current={`rules-${id}`}>
            <div className="dk-page">
                <nav className="dk-breadcrumb" aria-label="Breadcrumb">
                    <ol role="list">
                        <li>
                            <Link href={hrefOf('rules')}>All rules</Link>
                        </li>
                    </ol>
                </nav>
                <h1 className="gtt-page-title">{game.name} rules</h1>
                <p className="dk-lead dk-muted">{words.lead}</p>
                {/* Beside the text on a wide screen and above it on a phone. */}
                <RulesContents
                    words={words}
                    label="On this page"
                    optionsTitle={OPTIONS_TITLE}
                    id="contents"
                    tabIndex={-1}
                    ref={attached}
                />
                <RulesSections
                    words={words}
                    level={2}
                    optionsTitle={OPTIONS_TITLE}
                    options={
                        <>
                            {words.options}
                            <ul
                                className="dk-rows dk-rows-tiles dk-rows-columns gtt-games"
                                role="list"
                            >
                                <li>
                                    <GameTile
                                        game={game}
                                        href={newGameOf(id)}
                                        title={`Start a new game of ${game.name}`}
                                    />
                                </li>
                            </ul>
                        </>
                    }
                />
                <p className="dk-note">This page is in our own words. {words.publisher}</p>
            </div>
        </Website>
    );
};
