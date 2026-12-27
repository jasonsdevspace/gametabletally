import { FLIP_7_BONUS } from '@gametabletally/scoring';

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

/** Flip 7's rules, in the app's own words, for the total a game is played to. */

const GAME = gameOf('flip-7');
const TARGET = targetOf(GAME);
const { points: BONUS } = FLIP_7_BONUS;

export const flip7Words: WordsOf = (played) => {
    const total = playedTo(TARGET, played);
    return {
        lead: (
            <>
                Turn over cards for points, and stop before a number repeats. Play rounds until
                someone has {total} points, and then the highest total wins.
            </>
        ),
        setup: (
            <>
                <p>
                    Number cards, 0 to 12, are your points. Plus cards, +2 to +10, and the x2 card
                    raise your score. <a href="#cards">Action cards</a> are Freeze, Flip Three and
                    Second Chance.
                </p>
                <ul>
                    <li>{playersOf(GAME)}. With more than 18, use two decks.</li>
                    <li>Shuffle all the cards and choose a dealer.</li>
                    <li>
                        The dealer gives everyone one card, face up. If someone gets an action card,
                        stop and play it, then go on dealing.
                    </li>
                </ul>
            </>
        ),
        turn: (
            <>
                <p>
                    The dealer goes around the table, asking each player still in the round to hit
                    or stay. A hit is one card, and then it is the next player&apos;s turn. Keep
                    going around until the round ends.
                </p>
                <Terms
                    terms={[
                        [
                            'Hit',
                            'Take one more card, face up. If it is a number you already have, you bust.',
                        ],
                        [
                            'Stay',
                            'Stop taking cards and keep your points. You need at least one card in front of you to stay.',
                        ],
                        [
                            'Bust',
                            'You are out of the round and score nothing for it. Your total from earlier rounds is safe.',
                        ],
                    ]}
                />
            </>
        ),
        part: {
            id: 'cards',
            title: 'Action cards',
            first: (
                <p>
                    When you get a Freeze or a Flip Three, in the deal or on a hit, give it to any
                    player still in the round. You can choose yourself, and you must if you are the
                    only one left.
                </p>
            ),
            more: (
                <Terms
                    terms={[
                        [
                            'Freeze',
                            'The player you choose keeps their points, and their round is over.',
                        ],
                        [
                            'Flip Three',
                            'The player you choose takes three cards, one at a time. They stop early if they bust or reach seven different numbers.',
                        ],
                        [
                            'Second Chance',
                            'Keep it in front of you. If you turn over a number you already have, discard that number and this card, and you are still in the round.',
                        ],
                    ]}
                />
            ),
        },
        roundEnd: {
            first: (
                <p>
                    A round ends when everyone has bust, stayed or been frozen, or as soon as one
                    player has seven different numbers.
                </p>
            ),
            more: (
                <p>
                    For the next round, set the used cards aside and pass the deck to the player on
                    the dealer&apos;s left, who deals. Shuffle the used cards back in only when the
                    deck runs out.
                </p>
            ),
        },
        scoring: (
            <>
                <p>A bust scores nothing. Add up every other hand in this order:</p>
                <ol>
                    <li>Add up your number cards.</li>
                    <li>If you have the x2 card, double that.</li>
                    <li>Add any plus cards.</li>
                    <li>Add {BONUS} if you have seven different numbers.</li>
                </ol>
                <p>
                    Only the number cards are doubled. For example, 1, 4, 6, 8, 9, 11 and 12 add up
                    to 51. An x2 makes it 102, a +4 makes it 106, and the {BONUS} makes it 121.
                </p>
            </>
        ),
        gameEnd: (
            <>
                <p>
                    If anyone has {total} points or more at the end of a round, the game is over.
                    The highest total wins, even if someone else reached {total} first.
                </p>
                <p>If the top total is tied, play another round.</p>
            </>
        ),
        questions: [
            {
                question: `Does x2 double the ${String(BONUS)} points or the plus cards?`,
                answer: 'No. It doubles the number cards alone.',
            },
            {
                question: 'What if I get a second Second Chance?',
                answer: 'Give it to another player still in the round who does not have one. If there is no one, discard it.',
            },
            {
                question: 'What if Flip Three turns over another action card?',
                answer: 'Keep a Second Chance, and it can save you during the same three cards. Set a Freeze or another Flip Three aside until all three cards are out, then play it if you did not bust.',
            },
            {
                question: 'Does 0 count toward the seven numbers?',
                answer: 'Yes. It adds no points, but it is still a number.',
            },
        ],
        options: <TargetOption target={TARGET} />,
        chosen: <ChosenTarget target={TARGET} played={played} />,
        publisher: (
            <>
                The publisher, The Op Games, has{' '}
                <a href="https://theop.games/pages/flip-7">the official Flip 7 rules</a>.
            </>
        ),
    };
};

export const Flip7Rules = () => <GameRules game="flip-7" wordsOf={flip7Words} />;
