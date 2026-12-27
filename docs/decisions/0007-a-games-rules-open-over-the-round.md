# 7. A game's rules open over the round

**Status:** accepted

## Context

A table with a question in the middle of a round looks for the rules, reads one section and goes
back to the round. Most of a round is saved as it is entered, but not all of it. The round's screen
alone holds a count of Wizard's out of range, the step from the hand to the tricks, a Skyjo total
begun as a lone minus, the last message's Undo and the place on the page, so taking the screen down
loses them.

The rules of each game are already written once, for its page on the website, with the published
numbers. A game can be started with another target score, or with one of Wizard's options for the
bids, and the published words are then wrong about the game being played.

## Options

**Link to the rules page.** Nothing to build, and the page is right for a visitor choosing a game.
It leaves the round's screen, which loses what only the screen holds, and it says the published
numbers whatever the game was started with.

**Give the rules an address under the game's.** A link would open the rules over the game, and Back
would close them with no history of our own. The address picks the screen, so the round would be
taken down as the rules opened unless the router kept one screen under another, for one panel. The
address could also be loaded by itself, which needs a page for a panel with no round behind it.

**Open a panel over the round.** design-kit's side panel is a modal dialog, so the round stays on
the page behind it, untouched. The panel takes the history's one entry on itself, since a phone's
Back would otherwise leave the game.

## Decision

**A "Rules" button at the end of the bar opens the game's rules in a panel over the round.** The
round's screen draws it into the frame's bar while the game has a round to enter, a saved round
being changed included.

- **One copy of the words.** Each game's words stay in the file of its page on the website, as a
  function of the options the game is played by. The page asks for the published ones and the panel
  for the saved game's, and `apps/web/src/website/RulesSections.tsx` draws both, each at its own
  heading level. A line at the top of the panel names each option that differs from the published
  rules.
- **One entry in the history.** Opening adds an entry with the same address and a mark in its state.
  A Back off the mark closes the panel, and closing the panel any other way goes back off the mark,
  so no later Back does nothing. A mark arrived at with the panel closed, by Forward or after a
  reload, is left the same way. The router takes no notice of a Back or Forward that leaves the
  address as it was.
- **Links to sections stay inside.** A press on one moves focus and the panel's scroll, and leaves
  the address and the history alone, since Back would otherwise step through every section read.
- **Two files, loaded as the game opens.** The panel is one, with design-kit's dialog script, and
  the game's words are the other. The button is drawn once the panel's file is in, so a press always
  has a panel to open, and a panel opened before its words says they are loading.
- **A failure stays inside the panel.** Words that did not load are said there, with Try again, and
  the round behind is left alone. No reload is offered, since a reload would lose what the panel was
  built to keep.

## Consequences

- No page's first load carries the panel, the words or the dialog script. The game's screen grows by
  the loader and the place in the bar alone.
- Where the panel's own file does not load, the bar has no Rules button until the game's screen is
  opened again. The worker holds the file after one visit, so this needs a first visit cut off part
  way or a browser with no worker.
- The page's own frame comes with a game's words, since they share a file. It is fetched after the
  round is drawn, and only once.
- The words are written to read right on the page and in the panel, so a sentence true only of
  someone choosing a game goes with the page's own options.
- A game's scores and a finished game have no Rules button.

## How it is tested

- `apps/web/src/website/played-words.test.tsx` holds the words, for every target score and each of
  Wizard's options, to what the scoring package does with them.
- `apps/web/e2e/rules-in-play.spec.ts` closes the panel each way over a round with a count out of
  range and one with a card tapped in, and holds the round, focus, the address and the history to
  what they were. It holds the panel to opening with the connection off, to its words on their way
  and to its words not loading.
- `apps/web/src/navigation.test.tsx` holds the router to taking no notice of a Back that leaves the
  address as it was.
- `apps/web/scripts/own-files.test.ts` and `apps/web/e2e/build.spec.ts` hold the panel, its dialog
  and the words to no page's first load, and the panel to a budget of its own.
