import { gameOf, GameRules, type GameWords, targetOf, TargetOption, Terms } from './GameRules.js';
import { playersOf } from './games.js';

/** Skyjo's rules, in the app's own words. */

const GAME = gameOf('skyjo');
const TARGET = targetOf(GAME);

const WORDS: GameWords = {
    lead: (
        <>
            Swap high cards for low ones before the round ends. Play rounds until someone has{' '}
            {TARGET.default} points, and then the lowest total wins.
        </>
    ),
    setup: (
        <>
            <p>Every card is a number, from −2 to 12, and you want to hold as little as you can.</p>
            <ul>
                <li>{playersOf(GAME)}.</li>
                <li>
                    Shuffle the cards and deal 12 to each player, face down. Lay yours out in four
                    columns of three without looking at them.
                </li>
                <li>
                    Turn one card face up to start the discard pile. The rest are the draw pile.
                </li>
                <li>
                    Everyone turns any two of their own cards face up. The player whose two add up
                    to the most goes first. After that, whoever ended a round starts the next one.
                </li>
            </ul>
        </>
    ),
    turn: (
        <>
            <p>Take the top card of either pile, then play goes to the left.</p>
            <Terms
                terms={[
                    [
                        'From the discard pile',
                        'Swap it with one of your cards, face up or face down. You have to use it.',
                    ],
                    [
                        'From the draw pile',
                        'Look at it, then swap it with one of your cards, or discard it and turn one of your face-down cards up.',
                    ],
                ]}
            />
            <p>
                Put the card you swap in face up, and the card it replaces on the discard pile. You
                cannot look at a face-down card before you choose it.
            </p>
        </>
    ),
    part: {
        id: 'columns',
        title: 'Matching columns',
        words: (
            <p>
                When all three cards in a column are face up and the same, put the whole column on
                the discard pile. It no longer counts. If a swap made the match, the card you
                swapped out goes on the pile first, and the column on top of it.
            </p>
        ),
    },
    roundEnd: (
        <p>
            When a player has every card face up, everyone else takes one more turn. Then turn all
            the cards face up. A column that matches now goes too.
        </p>
    ),
    scoring: (
        <>
            <p>
                Add up the cards you have left. That is your score for the round, and it can be
                below zero.
            </p>
            <p>
                The player who ended the round has to have the lowest score alone. If anyone else
                has the same or less, the score of the player who ended the round is doubled. A
                score of zero or less is never doubled.
            </p>
            <p>
                For example, you end the round with 8 points. If another player has 8 or fewer, you
                score 16.
            </p>
        </>
    ),
    gameEnd: (
        <>
            <p>
                If anyone has {TARGET.default} points or more at the end of a round, the game is
                over. The lowest total wins.
            </p>
            <p>
                The published rules do not say what happens in a tie. The app shares the win between
                everyone tied for the lowest total.
            </p>
        </>
    ),
    questions: [
        {
            question: 'Is the score doubled if I tie for the lowest?',
            answer: 'Yes, if you ended the round. You have to be lowest alone.',
        },
        {
            question: 'Is a score below zero doubled?',
            answer: 'No. Zero is not doubled either.',
        },
        {
            question: 'Does a matching column count on the last turn?',
            answer: 'Yes. It also counts when the last cards are turned face up for scoring.',
        },
        {
            question: 'Do I have to keep the card I draw?',
            answer: 'Not from the draw pile. You can discard it and turn one of your own cards up. A card from the discard pile has to be swapped in.',
        },
    ],
    options: <TargetOption target={TARGET} />,
    publisher: (
        <>
            The publisher, Magilano, has{' '}
            <a href="https://magilano.com/en/products/skyjo">its own Skyjo page</a>.
        </>
    ),
};

export const SkyjoRules = () => <GameRules game="skyjo" words={WORDS} />;
