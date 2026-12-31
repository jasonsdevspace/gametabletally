/**
 * How important this build is, as a whole number that only ever goes up. A phone is offered an
 * update at once where the waiting build's number is higher than its own, and otherwise no sooner
 * than a week after its last update or the last offer closed. Every later build carries the number,
 * so an ordinary one released a day after an important one is offered at once too, to a phone that
 * has neither.
 *
 * Raise it for a security fix to what runs on the phone, a fix for lost games or players or for
 * lost or wrong scores, a fix for anything the app sends or keeps that the Privacy section does not
 * say, a change to the shape games are saved in, since the older build refuses a file the newer one
 * saved, or a fix for a fault that leaves someone unable to start, score or open a game, with no
 * way around it in the app, including taking back a release that caused one. A new game or a new
 * version of a game's rules is ordinary.
 *
 * Set it to one more than main holds when the pull request merges, since two that raise it to the
 * same number count as one. A revert that takes back a raise does the same. A raise that was
 * forgotten goes out by itself.
 */
export const IMPORTANT = 0;
