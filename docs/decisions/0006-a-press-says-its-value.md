# 6. A press says its value, and the round says what it means once the presses rest

**Status:** accepted

## Context

A count in a round of Wizard is set on the kit's stepper, and each press says the new value on the
screen's status line. Some values mean more than the number: under Plus or minus one a bid can
leave the dealer on the one bid they cannot make, and while the tricks are entered each count
changes how many are still to give. A count typed says those words once the typing rests, through
the round's own settle on the status line, with the words read from the round as drawn.

A press said them in its own message instead, through the stepper's `words` option, which the kit
reads as it puts the message on the line, a moment after the press. Two presses on different
steppers inside that moment both read the round as the second left it, so a press on Ann's bid
followed at once by one on Ben's said the bid Ben cannot make twice, once with Ann's value. A test
that read what was on the line at one moment passed or failed by how far apart the presses came.

## Options

**Work out each press's words as it changes the count, and keep them for the press to read.** The
words belong to the press that set them, however soon another comes. The store is a second copy of
the round's state, and it went stale: a press the round refused or held read an older entry, an
entry outlived a change of phase or round, and marking the words said after the round had moved on
let the settle say them again.

**The kit reads the words at the press.** The words would follow the press with nothing kept by the
app. A dealer stepping past the barred bid would hear its sentence on every value passed through,
and the kit's contract, which reads the words once the page has caught up with the press, would
change for one app.

**A press says its value alone, and the round's settle says what it means.** The barred bid and the
tricks still to enter are said by the same settle a typed count already uses, once the presses
rest, with the words read from the round as drawn. Native steppers and React Aria's NumberField say
the value alone too.

## Decision

**A press on a count's stepper says its value alone, and the round says the bid the dealer cannot
make, or the tricks still to enter, once the presses rest.** The round passes the stepper no words,
and keeps no words of its own for a press. Its settle says each sentence once for each time the
round lands on it, and a value only passed through says nothing of it.

## Consequences

- The sentence comes about 0.7 seconds after the last press, the round's settle, where it came with
  the value before.
- A dealer who steps onto the barred bid and off it before the presses rest hears nothing of it,
  and one who leaves it and lands on it again hears it again.
- The words said for a count follow the round as drawn, so a press and a count typed say the same
  thing in the same way.

## How it is tested

- `apps/web/src/app/wizard-round.test.tsx` records every message the status line adds, with the
  page's timers faked: two presses in one moment say each value and then the barred bid once, a
  barred bid only passed through is never said, a barred bid left and landed on again is said
  again, a press on the tricks says its value and then the tricks still to enter, and two presses
  on the tricks in one moment say the tricks still to enter once.
- `apps/web/e2e/options.spec.ts` presses Ann's stepper and Ben's in one task in the browser and
  records what the line adds, which is each value and then the bid Ben cannot make, with no check
  that depends on how long a message stays on the line.
