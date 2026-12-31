# 8. A newer version is offered, and never forced

**Status:** accepted

## Context

The service worker answers every page of the app from the phone, so a phone goes on opening the
build it holds until a newer one takes its place. The browser installs a newer build's worker beside
the one in charge and keeps it waiting. Something has to say when it takes over.

A worker that takes over takes over every open tab of the app, and deletes the older build's files.
A page still running the older build then has to reload. Every entry is saved as it is made, but the
round's screen holds a little that is not, as [record 7](0007-a-games-rules-open-over-the-round.md)
lists, and a page that reloads by itself takes the round away from a table that is using it.

Chrome adds a difficulty of its own. It stops a worker that has been idle for about half a minute,
and a pointer on a link has it start that worker part of the way and hold it there. A new worker
asked to take over from one held like that waited five minutes.

**Amended when an ordinary update began to wait a week.** Releases can come a day apart, and an
offer that was closed came back the next time the app was shown, so someone who had just updated was
soon asked again. An ordinary offer that is closed now stays away for 7 days. The part of the
decision on [the week between offers](#the-week-between-offers) is new, with what it costs.

## Options

**Take over as soon as the new worker has installed.** Nobody has to agree to anything, and every
phone is on the newest build soon after it is released. The files of the build a page is running are
deleted under it, and the page has to reload at a moment nobody chose.

**Wait until every page of the app is closed.** This is what a browser does when the app says
nothing, and no page is ever replaced while it is open. An app kept open on a phone can stay on an
old build for a long time, with nothing to say a newer one is there.

**Offer the new version, and take over once the visitor agrees.** The visitor picks the moment. The
page has to watch for the waiting worker, ask it to take over, and answer for the other tabs, which
did not agree.

## Decision

**A waiting version is offered in the app's toast with one button, Update, and takes over when the
visitor presses it.**

- **It is not offered on the round's screen.** The offer is taken away as the visitor arrives there
  and made again as they leave. It waits while another message shows, so it never covers an Undo. An
  ordinary offer that is closed waits out [the week between offers](#the-week-between-offers). An
  important one that is closed stays away until the page is shown again or a round's screen is left.
  The one exception is a page whose saved games a newer build has already upgraded. That page can
  open no game, so it is offered the update on any screen, or a reload where no newer worker is
  waiting.
- **The settings page has an Update of its own,** beside the version the app runs, a check for a
  newer one and the number of the one waiting, which its worker gives. The toast never offers Update
  there, and still offers a reload.
- **The page looks for a newer build** each time it is shown again, so a phone picked up the next
  day finds one. A first visit is offered nothing, since it has no older build to replace.
- **A new build installs whole or not at all.** Each page says which build it is of, and the install
  refuses one from another build, as it refuses a missing file. The host can go on giving out the
  pages of the build before for some minutes after a release, and a page saved that way would ask for
  scripts the phone no longer has and look empty. A refused install keeps nothing, the phone stays on
  the build it has, and the browser tries again later.
- **The old worker answers first.** On Update the page asks for a small file the old worker holds,
  and asks the new worker to take over once that request ends. A worker that has just answered is
  running, so it is not held part started. Where no answer has come after ten seconds, the page asks
  all the same.
- **The page that agreed reloads once, when the new worker has taken over,** at the address it was
  on.
- **Another tab is told, and is not reloaded while someone is reading it.** One that is hidden
  reloads at once. One in view says the app was updated in another tab and offers Reload, though not
  on the round's screen unless the newer build has also closed its database, when nothing on the
  page can save. It reloads by itself once it is next hidden.

### The week between offers

- **An ordinary update is offered no sooner than 7 days after the last update or the last offer that
  was closed,** whichever is later. A shorter wait would still ask often while releases are close
  together. A newer build that takes the place of a waiting one starts no wait of its own.
- **The phone keeps the build that ran last and when the wait began,** in the browser's storage for
  the site. The build's version is written into each page, so the app starts the 7 days as it opens
  on another build than the last one, by Update or by closing every page, and as it first opens on a
  phone. After that only closing an ordinary offer starts them again. Pressing Update does not, so
  one that stalls is offered again, and neither does a round's screen or another message taking the
  offer away. The date is never sent anywhere.
- **An important update does not wait.** Each build carries a number that only goes up, and one with
  a higher number than the page's own is offered at once. A yes or no mark would be lost with the
  next ordinary release, to a phone that has neither. It is still offered and never forced, and
  still not on the round's screen. The [README](../../README.md) says when to raise the number.
- **The waiting worker says its number.** The page asks it once, over a channel of its own, and
  offers nothing until it has. One that says nothing in 10 seconds is offered as an important one
  is, so a fault never hides an update. The worker in charge is not asked, since a message starts
  its 30 seconds of idle time again.
- **An update is offered as it is found** where the browser keeps no date, or the date cannot be
  read or is in the future, as after a clock is changed.
- **A page that cannot go on still says so at once,** and the settings page shows a waiting build
  and its Update whatever the wait says.

### A wait that is left alone

Chrome can still make an update wait. The old worker takes a few thousandths of a second to stop. If
something wakes it inside that time, it starts again, Chrome forgets that it was to be replaced, and
the new worker waits until the old one has been idle for 30 seconds. A request to the old worker
starts those 30 seconds again, and the live site makes one each time it counts a page.

It was brought about by pressing Update just under two tenths of a second after a pointer reached a
link that had then left the page, in 9 of 30 tries. Chrome wakes the worker at that moment, as it
expects a page to load. The request that counts a page can do the same where it is sent in the few
thousandths of a second after Update is pressed, as it did in 1 of 22 tries aimed at that moment.
With a link pressed and then Update at an ordinary pace, 12 of 12 updates went through. All of this
was on a computer, in Chromium 159 with no window. Whether a visitor has met the wait is not known.

It is a fault in Chrome, [fixed in December
2026](https://github.com/chromium/chromium/commit/1d9fb2baf7ff). Version 161 is the first with the
fix, and is due on 19 January 2027. The wait ends by itself and every entry saved is kept, so the
page does nothing about it. These ways round it were tried in Chrome 159 and turned down.

- **Ask the new worker again after a few seconds.** Chrome acts only on the first call to
  `skipWaiting()` while it is pending, so the wait went on in 5 of 5 tries, each watched for 12
  seconds.
- **Reload after a time limit.** The wait ended, and in 5 of 5 tries the page came back from the old
  build with the new worker in charge of it.
- **Wait a quarter of a second before asking,** so the wake-up has passed. With a link reached
  before the press on Update, none of 30 tries waited. With one reached just after it, 10 of 20 did.
- **Load a small file in a hidden frame,** which has Chrome try again. It ended the wait in 27 of 28
  tries. In the other the new worker took over and the page then stopped answering, for a cause not
  found. That is worse than the wait.

The request the page makes of the old worker on Update stays once Chrome has the fix. Read from its
source, the fix does not cover a worker held part started.

## Consequences

- Phones stay on older builds longer. Settings has a newer one for anyone who wants it sooner.
- An offer that is ignored and not closed goes on showing each time the app is opened, once the 7
  days are over.
- A number that should have been raised and was not delays a fix by up to 7 days, and by 7 more each
  time the offer is closed.
- The 7 days begin with the update after the one that brings them, since the build a phone already
  has decides when to offer the next.
- A visitor who never presses Update stays on the build they have until every page of the app is
  closed.
- A change to how the page hands over helps from the update after the one that brings it, since
  Update is pressed on the build the phone already has.
- Where the old worker had stopped and no link was followed, waking it first makes the update about
  a second longer, since Chrome pauses before it replaces a running worker.
- The offer goes away as Update is pressed. "Updating the app." is said on the status line, which
  only a screen reader gives, so nothing on the screen says an update is under way. On the settings
  page Update stays, busy, until the page reloads.
- In the rare wait the old build goes on working and saving. The offer can come back, as when the
  page is shown again, and pressing Update then does nothing more. The page reloads when the wait
  ends, whatever screen is open by then, a round's included, which loses what that screen alone
  holds.
- Another tab left on a round's screen reloads once it is hidden, as when the phone locks, though it
  was never told of the update there. That loses what the screen alone holds.
- A visitor's report of an update that did nothing for half a minute, a more ordinary way to bring
  the wait about, or the same wait in Chrome 161 or later would reopen this.

## How it is tested

- `apps/web/src/app/update-offer.test.tsx` holds the offer to the screens it may be made on, to
  waiting for an Undo, to staying closed and to coming back. It holds the new worker to being asked
  only once the old one has answered, or once the time to answer is over, and the page to reloading
  once. It holds a page another tab updated to saying so, and to reloading only when it is hidden or
  the visitor asks.
- `apps/web/src/app/update-wait.test.ts` holds the 7 days to their edges, to what starts them and to
  a browser that keeps nothing. `update-offer.test.tsx` holds what a close, an Update and an
  important build do to them, and a worker that answers late or never.
- `apps/web/e2e/update.spec.ts` updates the built app in Chromium with a game as it was before,
  tells a second tab and reloads it once it is hidden, and updates at once where the old worker had
  stopped and a link was pressed. It also takes a newer build by closing every page, finds the next
  ordinary one not offered, and an important one offered at once.
- `apps/web/worker/answer.test.ts` holds the install to refusing a page of another build, or one that
  names none. `apps/web/e2e/offline.spec.ts` gives an install such a page, finds nothing kept, and
  finds the whole build kept on a later visit.
- `apps/web/src/app/SettingsScreen.test.tsx` holds what the settings page shows and says of each
  state of an update, and `apps/web/e2e/settings.spec.ts` finds a newer build there, names it and
  takes it, in Chromium.
- No test holds the rare wait. Playwright keeps a worker from going idle, so under it the wait does
  not end. The first of those tests follows its link by keyboard, so it does not meet the wait by
  chance.
