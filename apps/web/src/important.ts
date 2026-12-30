/**
 * How important this build is, as a whole number that only ever goes up. A phone is offered an
 * update at once where the waiting build's number is higher than its own, and otherwise no sooner
 * than a week after the last. Every later build carries the number, so an ordinary one released a
 * day after an important one is offered at once too, to a phone that has neither.
 *
 * Raise it by one for a security fix, for a fix to lost or wrong scores, and for a change to the
 * shape games are saved in, since the older build refuses a file the newer one saved. A raise that
 * was forgotten goes out by itself, and a change that is taken back leaves its raise in place.
 */
export const IMPORTANT = 0;
