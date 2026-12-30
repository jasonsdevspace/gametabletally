/**
 * How important this build is, as a whole number that only ever goes up. A phone is offered an
 * update at once where the waiting build's number is higher than its own, and otherwise no sooner
 * than a week after its last update or the last offer closed. Every later build carries the number,
 * so an ordinary one released a day after an important one is offered at once too, to a phone that
 * has neither.
 *
 * Raise it by one for a security fix, for a fix to lost or wrong scores, for a change to the shape
 * games are saved in, since the older build refuses a file the newer one saved, and for whatever
 * mends a fault that stops a game being started, scored or opened, a release taken back included. A
 * raise that was forgotten goes out by itself, and taking a change back never lowers the number.
 */
export const IMPORTANT = 0;
