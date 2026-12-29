import { type Game, type GameOption, GAMES, type NumberOption } from '@gametabletally/scoring';
import type { ComponentProps, ReactNode } from 'react';

import { listOf } from '../joined-names.js';
import type { RulesGame } from '../routes.js';

/**
 * A game's rules as they are drawn wherever they are read: the links to the sections, and the
 * sections in the order a table needs them, the same for every game. The website's page and the
 * panel over a game in play both draw from here, each at its own heading level, so there is one
 * copy of the words to keep right. Nothing here imports the website's layout, so the panel's own
 * file does without it. The file of a game's words draws the page too, and brings the layout with
 * it. A game gives only its own words, and reads its players, its target scores and its options'
 * names from the scoring package, so a change to one there reaches both.
 */

/** The game the words are about, as the scoring package lists it. */
export const gameOf = (id: RulesGame): Game => {
    const game = GAMES.find((one) => one.id === id);
    if (!game) throw new Error(`The scoring package has no game named ${id}.`);
    return game;
};

/** An option the words name, as the scoring package declares it. */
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

/**
 * What a game is played by, each option's value by its id, as a saved game holds them. An option it
 * leaves out is played by the published rule, so an empty object is the published rules, as the
 * scoring package reads one.
 */
export type Played = Readonly<Record<string, unknown>>;

/** The total a game is played to, by its options. */
export const playedTo = (target: NumberOption, played: Played): number => {
    const value = played[target.id];
    return typeof value === 'number' ? value : target.default;
};

/** What the website says of a game whose one option is the total it is played to. */
export const TargetOption = ({ target }: { readonly target: NumberOption }) => (
    <p>
        This page follows the published rules, which play to {target.default}. For a shorter or
        longer game, change the target score to{' '}
        {listOf(target.values.filter((value) => value !== target.default).map(String), 'or')} when
        you start.
    </p>
);

/** What a game in play says of the total it was started with. */
export const ChosenTarget = ({
    target,
    played,
}: {
    readonly target: NumberOption;
    readonly played: Played;
}) => {
    const total = playedTo(target, played);
    return (
        <p>
            {total === target.default
                ? `This game plays to ${String(total)}, as the published rules do.`
                : `This game was started with a target score of ${String(total)}. The published rules play to ${String(target.default)}.`}
        </p>
    );
};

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

/** What a part under a heading of its own says: its first paragraph, and what follows it. */
interface PartWords {
    readonly first: ReactNode;
    readonly more?: ReactNode;
}

/** What a game's rules say, in the game's own words. */
export interface GameWords {
    /** One line on how the game goes and who wins, which the website's page opens with. */
    readonly lead: ReactNode;
    readonly setup: ReactNode;
    readonly turn: ReactNode;
    /** The part of a turn that has a link of its own in the list of sections. */
    readonly part: PartWords & { readonly id: string; readonly title: string };
    readonly roundEnd: PartWords;
    readonly scoring: ReactNode;
    readonly gameEnd: ReactNode;
    readonly questions: readonly { readonly question: string; readonly answer: string }[];
    /** The options a table can pick, for a visitor yet to start a game. */
    readonly options: ReactNode;
    /** The options the game was started with, for a table playing it. */
    readonly chosen: ReactNode;
    /** Where the publisher's own words are, after the line that says these are the app's. */
    readonly publisher: ReactNode;
}

/** Who reads the words: someone choosing a game, on its page, or a table with one in play. */
export type Reader = 'choosing' | 'playing';

/**
 * A game's words for the options it is played by, so no number or answer in them is another's, and
 * for who reads them, so a table in the middle of a game is not told how to start one.
 */
export type WordsOf = (played: Played, reader: Reader) => GameWords;

/**
 * A link to a section of the rules it is in. It is a plain link, since the app's own `Link` opens
 * its address at the top of the page.
 */
const ToSection = ({ id, children }: { readonly id: string; readonly children: ReactNode }) => (
    <a href={`#${id}`}>{children}</a>
);

/** The links to the sections, named by the label given, and the last by its section's title. */
export const RulesContents = ({
    words: { part },
    label,
    optionsTitle,
    ...nav
}: ComponentProps<'nav'> & {
    readonly words: GameWords;
    readonly label: string;
    readonly optionsTitle: string;
}) => (
    <nav {...nav} className="dk-contents" aria-labelledby="contents-name">
        <div className="dk-contents-list">
            <p className="dk-eyebrow" id="contents-name">
                {label}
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
                    <ToSection id="app">{optionsTitle}</ToSection>
                </li>
            </ul>
        </div>
    </nav>
);

/**
 * A part of a section under a heading of its own. Under the panel's sections the heading and its
 * first paragraph are a pair, held closer than the parts are to each other.
 */
const Part = ({
    level,
    id,
    title,
    words: { first, more },
}: {
    readonly level: 2 | 3;
    readonly id?: string;
    readonly title: string;
    readonly words: PartWords;
}) =>
    level === 2 ? (
        <>
            <h3 id={id}>{title}</h3>
            {first}
            {more}
        </>
    ) : (
        <>
            <div className="dk-stack dk-stack-pair">
                <h4 id={id}>{title}</h4>
                {first}
            </div>
            {more}
        </>
    );

/** The sections of a game's rules, each headed at the level given, and its parts one below. */
export const RulesSections = ({
    words,
    level,
    optionsTitle,
    options,
}: {
    readonly words: GameWords;
    /** The level of a section's heading, one under the title the rules are read beneath. */
    readonly level: 2 | 3;
    readonly optionsTitle: string;
    /** What the last section holds. */
    readonly options: ReactNode;
}) => {
    const Heading = level === 2 ? 'h2' : 'h3';
    return (
        <>
            <section>
                <Heading id="setup">Setting up</Heading>
                {words.setup}
            </section>
            <section>
                <Heading id="turn">A turn</Heading>
                {words.turn}
                <Part
                    level={level}
                    id={words.part.id}
                    title={words.part.title}
                    words={words.part}
                />
                <Part level={level} title="Ending the round" words={words.roundEnd} />
            </section>
            <section>
                <Heading id="scoring">Scoring</Heading>
                {words.scoring}
            </section>
            <section>
                <Heading id="end">Ending the game</Heading>
                {words.gameEnd}
            </section>
            <section>
                <Heading id="questions">Common questions</Heading>
                {words.questions.map(({ question, answer }) => (
                    <Part
                        key={question}
                        level={level}
                        title={question}
                        words={{ first: <p>{answer}</p> }}
                    />
                ))}
            </section>
            <section>
                <Heading id="app">{optionsTitle}</Heading>
                {options}
            </section>
        </>
    );
};
