import { wizardRounds } from '@gametabletally/scoring';

import { listOf } from '../joined-names.js';
import { GameRules } from './GameRules.js';
import { playersOf } from './games.js';
import {
    gameOf,
    optionOf,
    type Played,
    type Reader,
    Terms,
    type WordsOf,
} from './RulesSections.js';

/** Wizard's rules, in the app's own words, for the options a game is played with. */

const GAME = gameOf('wizard');

/** How long a game lasts for each number of players: "20 rounds with 3 players, 15 with 4". */
const LENGTHS = listOf(
    Array.from(
        { length: (GAME.maxPlayers ?? GAME.minPlayers) - GAME.minPlayers + 1 },
        (_, more) => {
            const players = GAME.minPlayers + more;
            const rounds = String(wizardRounds(players));
            return more === 0
                ? `${rounds} rounds with ${String(players)} players`
                : `${rounds} with ${String(players)}`;
        }
    ),
    'and'
);

/** The two options that rule on the bids, never on together, each by its name and what it does. */
const PLUS_MINUS_ONE = optionOf(GAME, 'plus-minus-one');
const CANADIAN = optionOf(GAME, 'canadian');
const BID_OPTIONS = [
    {
        id: PLUS_MINUS_ONE.id,
        term: [
            PLUS_MINUS_ONE.name,
            "A variant from Amigo, Wizard's German publisher. The bids can never add up to the number of tricks, so at least one player misses.",
        ],
    },
    {
        id: CANADIAN.id,
        term: [
            `The ${CANADIAN.name}`,
            "An optional rule from U.S. Games Systems. If the dealer's total score is higher than everyone else's, their bid cannot make the bids add up to the number of tricks. A bid of 0 is always allowed.",
        ],
    },
] as const;

/** Whether the bids have to add up to the number of tricks, by the option that rules on them. */
const bidsAnswer = (played: Played, reader: Reader): string => {
    if (played[PLUS_MINUS_ONE.id] === true)
        return 'No, and in this game they never can. They have to add up to more or fewer.';
    if (played[CANADIAN.id] === true)
        return 'No. They can add up to more, fewer or the same. In this game there is one limit, on the dealer, who bids last. While the dealer has a higher total score than everyone else, they cannot bid the number that makes the bids add up to the number of tricks. A bid of 0 is always allowed.';
    const answer = 'No. They can add up to more, fewer or the same.';
    return reader === 'choosing'
        ? `${answer} Two options in the app can stop them from adding up to exactly that number.`
        : answer;
};

export const wizardWords: WordsOf = (played, reader) => {
    const on = BID_OPTIONS.filter(({ id }) => played[id] === true);
    return {
        lead: 'A trick is one card from each player, and the best card wins it. Say how many tricks you will take, then take exactly that many. After the last round, the highest total wins.',
        setup: (
            <>
                <p>
                    There are 60 cards. Most are in four suits, which are four sets numbered 1 to
                    13. The rest are four Wizards, the best cards, and four Jesters, the worst. Some
                    decks run from two up to ace instead of 1 to 13.
                </p>
                <ul>
                    <li>{playersOf(GAME)}.</li>
                    <li>
                        Each player draws a card, and the highest deals first. The deal then passes
                        to the left each round.
                        {reader === 'choosing'
                            ? ' When you add the players to the app, start with the first dealer and go to the left.'
                            : null}
                    </li>
                    <li>
                        Shuffle all the cards every round. Deal one card each in the first round,
                        two in the second, and one more every round after that.
                    </li>
                    <li>
                        Turn up the next card. Its suit is trump for the round, and any trump card
                        beats any card of the other three suits.
                    </li>
                    <li>
                        If the card turned up is a Jester, there is no trump. If it is a Wizard, the
                        dealer looks at their cards and picks the trump suit.
                    </li>
                    <li>
                        In the last round every card is dealt, so there is none to turn up and no
                        trump.
                    </li>
                </ul>
            </>
        ),
        turn: (
            <>
                <p>
                    Everyone bids once, before any card is played. Then you play one trick for each
                    card you were dealt. A trick is one card from each player, and the best card
                    wins it.
                </p>
                <Terms
                    terms={[
                        [
                            'Bid',
                            "Starting on the dealer's left, everyone says how many tricks they will take. The dealer bids last.",
                        ],
                        [
                            'Lead',
                            "The player on the dealer's left plays any card to start the first trick. Whoever wins a trick leads the next.",
                        ],
                        [
                            'Follow',
                            "Play goes to the left, one card each. The first card's suit is the suit led. If you have a card of that suit, you have to play one, or a Wizard or a Jester. If you have none, play anything.",
                        ],
                        [
                            'Win the trick',
                            'The first Wizard played wins. With no Wizard, the highest trump wins. With no trump either, the highest card of the suit led wins.',
                        ],
                    ]}
                />
            </>
        ),
        part: {
            id: 'special',
            title: 'Wizards and Jesters',
            first: (
                <p>You can play either on any of your turns, even when you have the suit led.</p>
            ),
            more: (
                <Terms
                    terms={[
                        [
                            'A Wizard leads',
                            'It wins the trick, and everyone else can play anything.',
                        ],
                        [
                            'A Jester leads',
                            'The next card that is not a Jester sets the suit to follow. If that card is a Wizard, the Wizard wins and everyone after it can play anything.',
                        ],
                        [
                            'Only Jesters',
                            'The first Jester wins the trick. Otherwise a Jester always loses.',
                        ],
                    ]}
                />
            ),
        },
        roundEnd: { first: <p>A round ends when every card has been played.</p> },
        scoring: (
            <>
                <p>Compare the tricks you took with your bid:</p>
                <ul>
                    <li>If they match, score 20, and 10 more for each trick you took.</li>
                    <li>If they do not, lose 10 for each trick over or under your bid.</li>
                </ul>
                <p>
                    For example, a bid of 3 that takes 3 tricks scores 50. If you bid 3 and take 1
                    trick or 5, you lose 20.
                </p>
            </>
        ),
        gameEnd: (
            <>
                <p>
                    The game ends after the round that deals out every card. That is {LENGTHS}. The
                    highest total wins.
                </p>
                <p>
                    To settle a tie, U.S. Games Systems has the tied players play one more round of
                    ten cards each. The app does not score that round. It shares the win between
                    everyone tied for the highest total.
                </p>
            </>
        ),
        questions: [
            {
                question: 'Can I play a Wizard when I have the suit led?',
                answer: 'Yes. You can play a Wizard or a Jester on any of your turns.',
            },
            {
                question: 'Do the bids have to add up to the number of tricks?',
                answer: bidsAnswer(played, reader),
            },
            {
                question: 'What if a Wizard is turned up for trump?',
                answer: 'The dealer picks the trump suit after looking at their cards and before anyone bids. They have to pick a suit.',
            },
            {
                question: 'What if two Wizards are played?',
                answer: 'The first one wins the trick.',
            },
        ],
        options: (
            <>
                <p>
                    This page follows the published rules, which let anyone bid any number. When you
                    start a game you can turn on one of these options, but not both:
                </p>
                <Terms terms={BID_OPTIONS.map(({ term }) => term)} />
            </>
        ),
        chosen:
            on.length === 0 ? (
                <p>This game follows the published rules, which let anyone bid any number.</p>
            ) : (
                <>
                    <p>This game is played with one change to the published rules:</p>
                    <Terms terms={on.map(({ term }) => term)} />
                </>
            ),
        publisher: (
            <>
                U.S. Games Systems, which publishes Wizard in the United States, has{' '}
                <a href="https://www.usgamesinc.com/Wizard-FAQ.html">
                    the official Wizard questions and answers
                </a>
                .
            </>
        ),
    };
};

export const WizardRules = () => <GameRules game="wizard" wordsOf={wizardWords} />;
