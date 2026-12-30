# 9. A tab replaces only the copy of a game it read

**Status:** accepted

## Context

A game can be open in two tabs, or in a tab and the installed app. Both work over one database on
the phone, as [record 2](0002-games-are-saved-as-entered.md) sets out, except on an iPhone, where
the installed app keeps games of its own. Each tab reads a game when a screen opens, holds it, and
saves the whole of it after every entry.

A save asked nothing about what was stored by then. A tab holding an older copy put that copy back
over everything saved since, so rounds saved in one tab were gone after a single tap in the other. A
game discarded in one came back the same way. Undo alone looked at the stored copy first, and it
looked in a transaction of its own, before the one that saved.

## Options

**The later change wins,** as it does when a file is merged. The older tab's tap is always the later
change, so this is the fault itself.

**Read the game again when the page is shown, and nothing more.** It is a few lines. Two windows
side by side are never hidden and shown, and an entry can land between the read and the save.

**Tell the other tabs of each save, over a BroadcastChannel.** The tabs would keep in step as it
happens. A message can arrive after a tap, so the save would need the same check, and the messages
would be more code for the same safety.

**Let one tab hold a game, with the Web Locks API.** A tab left open in the background would keep
the game from the one in use, so it needs a way to take over and words for it. A lock held only for
the save does what a transaction already does.

**Put the refused entry into the newer copy.** Nothing entered is lost where the turn is still the
same and the newer copy holds nothing for that player. Where the turn has moved on, the entry is
written for another player, and where the copy holds a hand already, nothing says which is right.

**Merge the two copies round by round.** Both can hold a different hand for the same player in the
same round, and nothing says which is right.

**Keep a version number in the saved game.** It tells two copies apart whatever the clock does. It
changes the saved shape, the backup file and every reader of them, and the time of each change is
saved already.

**Check, in the transaction that saves, that the stored copy is the one this tab read.** Another tab
can save nothing between the check and the save. The entry made in the older tab is lost, and has to
be said to be.

## Decision

**A tab replaces only the copy of a game it last read or wrote. Where another copy is stored,
nothing is written, the tab takes the stored copy, and the visitor is told that the press did not go
through.**

- **Every save and every removal names the copy it replaces,** by the time that copy was changed, or
  none for a game not saved before. The store reads, compares and writes in one transaction. The
  times are compared for being the same and never for being later.
- **A save is always timed later than the copy it replaces,** by a thousandth of a second where the
  clock has not moved or has gone back, so two copies never carry the same time.
- **A refusal is not a failure.** A save that failed, as on a full phone, leaves the change on the
  screen to save again. One refused for a newer copy can never be saved, so it is let go, and the
  Undo on offer for that game goes with it.
- **A change is tied to the copy it was pressed over.** One still waiting its turn when a newer copy
  is taken is let go, so a hand meant for one player is never saved for the next. A press that makes
  two changes, such as the last entry of a round, stops where the first was refused.
- **The game is read again when the app comes back to the front,** on the round, the scores and the
  recap. A game no other tab has changed keeps the very record it had, so nothing is drawn or said
  and focus stays.
- **The round takes no press for a second after a newer copy lands,** and a press ignored starts the
  second again, as on the start screen after a discard. Someone tapping three cards for one player
  would otherwise have the first refused and the next two kept for another. The same holds where the
  copy came by the read, since a tap on its way was meant for the round as it was.
- **A press ignored for that second is said to have come to nothing,** in the words of a refused
  change, once for the run of presses and not where those words still show. A card that did not
  light is seen, but a digit dropped from a total is not, and 12 is kept as 2. A press ignored while
  an Undo is under way says nothing.
- **A refused change is said in the app's toast,** which moves no keys and stays as the next card
  is tapped. It has no Try again, which could not work. A game that is gone is said once on the
  status line, and by the screen where that is about the one game. On the start screen its row goes.
- **What moved on in the other tab is said on the status line,** since the screen that changed is
  not heard: that the game is over, whose turn is next, or the round of Wizard and what it waits on.
- **Focus moves only where the control that held it has left the page,** and then to the main
  region, with the page kept where it is scrolled to. On the start screen it goes to the game now in
  its place, where one is left. Skyjo's own move between a total and who ended the round stays.

## Consequences

- One entry is lost, and said to be, each time a tab that has fallen behind is used.
- Two tabs in view do not keep in step. The older one shows the newer game at its next entry, or
  when it is next shown.
- What the older tab holds on the round's screen alone, such as a count out of range or a Skyjo
  total begun as a lone minus, goes as a newer copy lands. Where the copy came by the read, nothing
  says so.
- A tap within a second of a newer copy landing does nothing but say so. Only what changes the game
  or moves the round on is held back. Links, the rules and the way to open the list of players to
  skip still work.
- Every save reads the stored copy first, and whatever saves a game has to name what it replaces.
  One that forgets does not compile.
- A tab still running the build before this one saves over a newer copy until it is updated too.
- Restoring a file does not change. It already compares and writes in one transaction, and a tab
  open on a game it replaced is refused at its next entry.
- The database and the model that the app's frame shares are in a file apart from the screens about
  a game, so the new game screen no longer loads those screens' code. That made room for this under
  the budgets as they were.

## How it is tested

- `apps/web/src/store/store.test.ts` holds a save and a removal over another copy to writing nothing
  and giving that copy, and two saves made at once over one copy to one being written.
- `apps/web/src/play/play.test.ts` runs two models over one database. Every kind of change in the
  older leaves the newer rounds and takes them, a discarded game does not come back, and an entry
  pressed during a read is saved for no one. It holds a save in the same thousandth of a second as
  another tab's read to being told apart. One tab alone is never refused, through failed saves,
  reads, retries, discards and Undos in many orders.
- `apps/web/src/app/GameScreen.test.tsx`, `skyjo-round.test.tsx` and `wizard-round.test.tsx` hold
  each game's round to showing the stored copy, to keeping no press in the second after it lands and
  to saying nothing more after a refusal. An unlock with one tab changes nothing on the page.
  `two-tabs.test.tsx` holds the start screen, the scores, the recap and Try again to the same.
- `apps/web/e2e/two-tabs.spec.ts` opens one game in two tabs of a browser, saves rounds in the first
  and taps cards in the second. It checks focus and scrolling as the button pressed goes, the rules
  left open over a round that ends elsewhere, and Skyjo's move of focus.
- A page that Back shows again is tested by the event the browser sends it, since Chromium keeps no
  page under Playwright. A tab beside the installed app is not tested, nor any browser but Chromium.
