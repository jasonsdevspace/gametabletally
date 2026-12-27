import { type Game, type GameOption, GAMES, type NumberOption } from '@gametabletally/scoring';
import { attachContents } from '@jasonsdevspace/design-kit/controls';
import type { ReactNode } from 'react';

import { Link } from '../navigation.js';
import { hrefOf, newGameOf, type RulesGame } from '../routes.js';
import { listOf } from './games.js';
import { GameTile } from './GameTile.js';
import { Website } from './Website.js';

/**
 * A game's rules page, the same for every game: one line on how the game goes, the links to its
 * sections, and the sections in the order a table needs them. A game gives only its own words, and
 * reads its players, its target scores and its options' names from the scoring package, so a change
 * to one there reaches the page.
 */

/** The game a page is about, as the scoring package lists it. */
export const gameOf = (id: RulesGame): Game => {
    const game = GAMES.find((one) => one.id === id);
    if (!game) throw new Error(`The scoring package has no game named ${id}.`);
    return game;
};

/** An option a page names, as the scoring package declares it. */
export const optionOf = (game: Game, id: string): GameOption => {
    const option = game.options.find((one) => one.id === id);
    if (!option) throw new Error(`${game.name} has no option named ${id}.`);
    return option;
};

/** The total that ends a game, with the others a table can pick. */
export const targetOf = (game: Game): NumberOption => {
    const option = optionOf(game, 'target-score');
    if (option.kind !== 'number') throw new Error(`${game.name}'s target score is not a number.`);
    return option;
};

/** The words for a game whose one option is the total it is played to. */
export const TargetOption = ({ target }: { readonly target: NumberOption }) => (
    <p>
        This page follows the published rules, which play to {target.default}. For a shorter or
        longer game, change the target score to{' '}
        {listOf(target.values.filter((value) => value !== target.default).map(String), 'or')} when
        you start.
    </p>
);

/** Terms, each with what it means. */
export const Terms = ({
    terms,
}: {
    readonly terms: readonly (readonly [term: string, meaning: string])[];
}) => (
    <dl className="dk-terms">
        {terms.map(([term, meaning]) => (
            <div key={term}>
                <dt>{term}</dt>
                <dd>{meaning}</dd>
            </div>
        ))}
    </dl>
);

/** What a game's page says, in the game's own words. */
export interface GameWords {
    /** One line on how the game goes and who wins. */
    readonly lead: ReactNode;
    readonly setup: ReactNode;
    readonly turn: ReactNode;
    /** The part of a turn that has a link of its own in the list of sections. */
    readonly part: { readonly id: string; readonly title: string; readonly words: ReactNode };
    readonly roundEnd: ReactNode;
    readonly scoring: ReactNode;
    readonly gameEnd: ReactNode;
    readonly questions: readonly { readonly question: string; readonly answer: string }[];
    readonly options: ReactNode;
    /** Where the publisher's own words are, after the line that says these are the app's. */
    readonly publisher: ReactNode;
}

// Outside the component, since React would detach and attach the list again for a new function.
const attached = (nav: HTMLElement | null) => (nav ? attachContents(nav) : undefined);

/**
 * A link to a section of the page it is on. It is a plain link, since the app's own `Link` opens
 * its address at the top of the page.
 */
const ToSection = ({ id, children }: { readonly id: string; readonly children: ReactNode }) => (
    <a href={`#${id}`}>{children}</a>
);

/** The links to the page's sections, beside the text on a wide screen and above it on a phone. */
const Contents = ({ part }: { readonly part: GameWords['part'] }) => (
    <nav
        className="dk-contents"
        id="contents"
        tabIndex={-1}
        aria-labelledby="contents-name"
        ref={attached}
    >
        <div className="dk-contents-list">
            <p className="dk-eyebrow" id="contents-name">
                On this page
            </p>
            <ul role="list">
                <li>
                    <ToSection id="setup">Setting up</ToSection>
                </li>
                <li>
                    <ToSection id="turn">A turn</ToSection>
                    <ul role="list">
                        <li>
                            <ToSection id={part.id}>{part.title}</ToSection>
                        </li>
                    </ul>
                </li>
                <li>
                    <ToSection id="scoring">Scoring</ToSection>
                </li>
                <li>
                    <ToSection id="end">Ending the game</ToSection>
                </li>
                <li>
                    <ToSection id="questions">Common questions</ToSection>
                </li>
                <li>
                    <ToSection id="app">Options in the app</ToSection>
                </li>
            </ul>
        </div>
    </nav>
);

export const GameRules = ({
    game: id,
    words,
}: {
    readonly game: RulesGame;
    readonly words: GameWords;
}) => {
    const game = gameOf(id);
    const { part } = words;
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
                <Contents part={part} />
                <section>
                    <h2 id="setup">Setting up</h2>
                    {words.setup}
                </section>
                <section>
                    <h2 id="turn">A turn</h2>
                    {words.turn}
                    <h3 id={part.id}>{part.title}</h3>
                    {part.words}
                    <h3>Ending the round</h3>
                    {words.roundEnd}
                </section>
                <section>
                    <h2 id="scoring">Scoring</h2>
                    {words.scoring}
                </section>
                <section>
                    <h2 id="end">Ending the game</h2>
                    {words.gameEnd}
                </section>
                <section>
                    <h2 id="questions">Common questions</h2>
                    {words.questions.flatMap(({ question, answer }) => [
                        <h3 key={question}>{question}</h3>,
                        <p key={`${question} answer`}>{answer}</p>,
                    ])}
                </section>
                <section>
                    <h2 id="app">Options in the app</h2>
                    {words.options}
                    <ul className="dk-rows dk-rows-tiles dk-rows-columns gtt-games" role="list">
                        <li>
                            <GameTile
                                game={game}
                                href={newGameOf(id)}
                                title={`Start a new game of ${game.name}`}
                            />
                        </li>
                    </ul>
                </section>
                <p className="dk-note">This page is in our own words. {words.publisher}</p>
            </div>
        </Website>
    );
};
