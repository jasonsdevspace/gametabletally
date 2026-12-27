import { GameRules } from './GameRules.js';
import { playersOf } from './games.js';
import {
    ChosenTarget,
    gameOf,
    playedTo,
    targetOf,
    TargetOption,
    Terms,
    type WordsOf,
} from './RulesSections.js';

/** Skyjo's rules, in the app's own words, for the total a game is played to. */

const GAME = gameOf('skyjo');
const TARGET = targetOf(GAME);

export const skyjoWords: WordsOf = (played) => {
    const total = playedTo(TARGET, played);
    return {
        lead: (
            <>
                Swap high cards for low ones before the round ends. Play rounds until someone has{' '}
                {total} points, and then the lowest total wins.
            </>
        ),
        setup: (
            <>
                <p>
                    Every card is a number, from −2 to 12, and you want your cards to add up to as
                    little as you can.
                </p>
                <ul>
                    <li>{playersOf(GAME)}.</li>
                    <li>
                        Shuffle the cards and deal 12 to each player, face down. Lay yours out in
                        four columns of three without looking at them.
                    </li>
                    <li>
                        Turn one card face up to start the discard pile. The rest, face down, are
                        the draw pile.
                    </li>
                    <li>
                        Everyone turns any two of their own cards face up. The player whose two add
                        up to the most goes first. In later rounds, whoever ended the round before
                        goes first.
                    </li>
                </ul>
            </>
        ),
        turn: (
            <>
                <p>
                    On your turn, take the top card of the discard pile or the draw pile. When you
                    are done, play goes to the left.
                </p>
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
                    In a swap, the new card goes face up in the old card&apos;s place, and the old
                    card goes on the discard pile. If the old card is face down, you cannot look at
                    it before you swap.
                </p>
            </>
        ),
        part: {
            id: 'columns',
            title: 'Matching columns',
            first: (
                <p>
                    When all three cards in a column are face up and the same number, put the whole
                    column on the discard pile. It no longer counts. If a swap made the match, the
                    card you swapped out goes on the pile first, and the column on top of it.
                </p>
            ),
        },
        roundEnd: {
            first: (
                <p>
                    The first player to have every card face up ends the round. Everyone else takes
                    one more turn, and then all the cards are turned face up. Discard any column
                    that matches now too.
                </p>
            ),
        },
        scoring: (
            <>
                <p>
                    Add up the cards you have left. That is your score for the round, and it can be
                    below zero.
                </p>
                <p>
                    Ending the round is a risk. If anyone else has the same score as the player who
                    ended it, or a lower one, the score of the player who ended the round is
                    doubled. A score of zero or less is never doubled.
                </p>
                <p>
                    For example, you end the round with 8 points. If another player has 8 or fewer,
                    you score 16.
                </p>
            </>
        ),
        gameEnd: (
            <>
                <p>
                    If anyone has {total} points or more at the end of a round, the game is over.
                    The lowest total wins.
                </p>
                <p>
                    The published rules do not say what happens in a tie. The app shares the win
                    between everyone tied for the lowest total.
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
                question: 'Can I still discard a matching column on the last turn?',
                answer: 'Yes. You also discard one that matches when the last cards are turned face up for scoring.',
            },
            {
                question: 'Do I have to keep the card I draw?',
                answer: 'Not from the draw pile. You can discard it and turn one of your own cards up. A card from the discard pile has to be swapped in.',
            },
        ],
        options: <TargetOption target={TARGET} />,
        chosen: <ChosenTarget target={TARGET} played={played} />,
        publisher: (
            <>
                The publisher, Magilano, has{' '}
                <a href="https://magilano.com/en/products/skyjo">its own Skyjo page</a>.
            </>
        ),
    };
};

export const SkyjoRules = () => <GameRules game="skyjo" wordsOf={skyjoWords} />;
