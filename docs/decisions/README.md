# Decision records

The decisions in this project that had a real alternative, with the option rejected, what the
choice costs, and the test behind it. Each is written when the decision is made.

1. [Scoring runs on the phone, and a server only checks it](0001-scoring-runs-on-the-phone.md):
   the rules are written once, as a function from data to data, and held to cases any other
   implementation has to pass.
2. [Games are saved as they were entered, in IndexedDB](0002-games-are-saved-as-entered.md): no
   total is saved, so the scores and the games cannot disagree.
3. [Rule options belong to the scoring package, and the published rule is the
   default](0003-rule-options-belong-to-the-scoring-package.md): an option's meaning is fixed
   within a version of a rule set, and an option or a value added stays in it.
4. [Screens load on demand](0004-screens-load-on-demand.md): a page sends the shell and its own
   screen's code, and a new screen adds only its own file.
5. [Every change to how a game scores is a new version of its rule
   set](0005-every-change-to-scoring-is-a-new-version.md): a correction to a wrong rule is a new
   version too, so a version means the same rules on every build, and every released answer is
   pinned.
6. [A press says its value, and the round says what it means once the presses
   rest](0006-a-press-says-its-value.md): the barred bid and the tricks still to enter are said by
   the round's settle, once for each time the round lands on them.
7. [A game's rules open over the round](0007-a-games-rules-open-over-the-round.md): a panel keeps
   the round on the page behind it, and says the numbers the game was started with.
8. [A newer version is offered, and never forced](0008-a-newer-version-is-offered.md): it takes over
   when the visitor presses Update, an ordinary one waits a week to be offered and an important one
   does not, and a rare wait that Chrome can cause is left alone.
9. [A tab replaces only the copy of a game it read](0009-a-tab-replaces-only-the-copy-it-read.md): a
   save over a newer copy writes nothing, and the older tab takes that copy and says its entry was
   not kept.
