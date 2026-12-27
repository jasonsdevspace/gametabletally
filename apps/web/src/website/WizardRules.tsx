import { wizardRounds } from '@gametabletally/scoring';

import { gameOf, GameRules, type GameWords, optionOf, Terms } from './GameRules.js';
import { listOf, playersOf } from './games.js';

/** Wizard's rules, in the app's own words. */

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

const WORDS: GameWords = {
    lead: 'Say how many tricks you will take, then take exactly that many. After the last round, the highest total wins.',
    setup: (
        <>
            <p>
                There are 60 cards: four suits, numbered 1 to 13, four Wizards and four Jesters.
                Some decks run from two up to ace instead of 1 to 13.
            </p>
            <ul>
                <li>{playersOf(GAME)}.</li>
                <li>
                    Each player draws a card, and the highest deals first. The deal then passes to
                    the left each round.
                </li>
                <li>
                    Shuffle all the cards every round. Deal one card each in the first round, two in
                    the second, and one more every round after that.
                </li>
                <li>Turn up the next card. Its suit is trump, which beats the other suits.</li>
                <li>
                    If the card turned up is a Jester, there is no trump. If it is a Wizard, the
                    dealer looks at their cards and picks the trump suit.
                </li>
                <li>In the last round every card is dealt, so there is no trump.</li>
            </ul>
        </>
    ),
    turn: (
        <>
            <p>A trick is one card from each player, and the best card wins it.</p>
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
                        'Go around to the left. If you have the suit that was led, you have to play it, or a Wizard or a Jester. If you do not have it, play anything.',
                    ],
                    [
                        'Win the trick',
                        'The first Wizard wins. With no Wizard, the highest trump wins. With no trump either, the highest card of the suit led wins.',
                    ],
                ]}
            />
        </>
    ),
    part: {
        id: 'special',
        title: 'Wizards and Jesters',
        words: (
            <>
                <p>You can play either at any time, even when you have the suit that was led.</p>
                <Terms
                    terms={[
                        [
                            'A Wizard leads',
                            'It wins the trick, and everyone else can play anything.',
                        ],
                        [
                            'A Jester leads',
                            'The next card that is not a Jester sets the suit. If that card is a Wizard, the Wizard wins and everyone after it can play anything.',
                        ],
                        [
                            'Only Jesters',
                            'The first Jester wins the trick. Otherwise a Jester always loses.',
                        ],
                    ]}
                />
            </>
        ),
    },
    roundEnd: <p>A round ends when every card has been played.</p>,
    scoring: (
        <>
            <p>Compare the tricks you took with your bid:</p>
            <ol>
                <li>If they match, score 20, and 10 more for each trick you took.</li>
                <li>If they do not, lose 10 for each trick over or under.</li>
            </ol>
            <p>
                For example, a bid of 3 that takes 3 tricks scores 50. The same bid taking 1 trick
                or 5 loses 20.
            </p>
        </>
    ),
    gameEnd: (
        <>
            <p>
                The game ends after the round that deals out every card. That is {LENGTHS}. The
                highest total wins.
            </p>
            <p>The app shares the win between everyone tied for the highest total.</p>
        </>
    ),
    questions: [
        {
            question: 'Can I play a Wizard when I have the suit that was led?',
            answer: 'Yes. A Wizard or a Jester can be played at any time.',
        },
        {
            question: 'Do the bids have to add up to the number of tricks?',
            answer: 'No. They can add up to more, fewer or the same. Two options in the app change that.',
        },
        {
            question: 'What if a Wizard is turned up for trump?',
            answer: 'The dealer picks the trump suit after looking at their cards and before anyone bids. They cannot pick no trump.',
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
                start a game you can turn on one of two others:
            </p>
            <Terms
                terms={[
                    [
                        optionOf(GAME, 'plus-minus-one').name,
                        "A variant from Amigo, Wizard's German publisher. The bids can never add up to the number of tricks, so at least one player misses.",
                    ],
                    [
                        `The ${optionOf(GAME, 'canadian').name}`,
                        'An optional rule from U.S. Games Systems. If the dealer has the highest total alone, their bid cannot make the bids add up to the number of tricks. A bid of 0 is always allowed.',
                    ],
                ]}
            />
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

export const WizardRules = () => <GameRules game="wizard" words={WORDS} />;
