<p><a href="https://gametabletally.com/"><picture>
<source media="(prefers-color-scheme: dark)" srcset=".github/readme/mark-dark.svg">
<img src=".github/readme/mark-light.svg" alt="Game Table Tally's site" width="48" height="48">
</picture></a></p>

# Game Table Tally

**A scorekeeper for the game table that adds up each round by the game's own rules.**

It keeps score for card games people already own: Flip 7, Skyjo and Wizard. One phone is passed
around, each player's round goes in with a few taps, and the app keeps the running totals and says
who is ahead. It is free at [gametabletally.com](https://gametabletally.com), installs from there
to a phone's home screen, and works with no connection after the first visit. Games and players are
saved on the phone. It is built on my design system,
[design-kit](https://github.com/jasonsdevspace/design-kit).

**[Open the app](https://gametabletally.com/play/)** ·
[Read how it was built](https://jasonsdevspace.com/projects/gametabletally/) ·
[Read how a game is scored](packages/scoring/README.md)

<p><a href="https://gametabletally.com/play/"><picture>
<source media="(prefers-color-scheme: dark)" srcset=".github/readme/round-dark.png">
<img src=".github/readme/round-light.png" alt="Game Table Tally on a phone, scoring a player's round of Flip 7 from the cards they hold" width="280">
</picture></a></p>

## Why I built it

My friends and I play these games together, and we kept score with pen and paper, adding up each
round by hand. An app that knew each game's rules and did the adding felt like the better way, so I
built one for me and my friends to use, and for anyone else who keeps score at a table. Every score
is worked out from the whole history of the game rather than added to a running total, so any round
can be changed afterward and the totals still come out right. These are what it promises.

- **Each game is scored by its own rules.** In Skyjo the player who ends a round has their score
  doubled when it is above zero and another player holds as little or less. In Wizard a bid met
  exactly scores twenty and ten for each trick taken, and a bid missed loses ten for each trick over
  or under.
- **A game fits the night it is played.** A game is kept from its first round to its recap, with a
  player skipped for a round, a game left to finish later, and a saved round changed afterward. For
  Skyjo you type the sum of a hand, or tap in its cards and the app adds them up. A round of Wizard
  takes every bid on one screen, shows the bids and who deals through the hand, and is saved once
  the tricks add up to the cards dealt.
- **The rules are one press from the round.** A game in play opens its own rules in a panel over the
  round, with the target score and the options it was started with, and the round is as it was once
  the panel closes.
- **It works with no connection.** After one visit every address opens with the connection off.
- **Your games stay on your phone.** They leave it only in a file you save yourself, which another
  phone or browser can restore from.

## A path through the app

- **[New game](https://gametabletally.com/new/)** is where a game starts. Choose Flip 7, Skyjo or
  Wizard and add the players in the order they sit.
- **[Play](https://gametabletally.com/play/)** is the app's start screen, with the game in play once
  one has begun, and the tab bar to History and Players.
- **[Rules](https://gametabletally.com/rules/)** says how to set up, play and score each game, with
  a page for each.
- **[Settings](https://gametabletally.com/settings/)** saves your games to a file or restores them
  from one, shows the app's version, and switches between light and dark.
- **[About](https://gametabletally.com/about/)** says how the app works and what it counts.
- **[Install the app](https://gametabletally.com/install/)** walks through putting it on the home
  screen of an iPhone or an Android phone.

The games it scores:

| Game   | Players   | What the app does                                                                 |
| ------ | --------- | --------------------------------------------------------------------------------- |
| Flip 7 | 3 or more | Adds up the cards a player holds, with a bust and the modifier cards              |
| Skyjo  | 2 to 8    | Takes a typed sum or adds up the cards, and doubles the ender's score by the rule |
| Wizard | 3 to 6    | Takes every bid on one screen, then the tricks, saved once they add up            |

## What the live site counts

The live address counts page views with [Plausible](https://plausible.io/), with no cookie and no
count for a browser that sends Global Privacy Control. A page is sent by its path alone, so the id
of a game or a player never reaches Plausible. No other address, a local build or a test among them,
is counted. Beside page views it counts a game started and a game finished, each with the
game's name, and an install where the browser reports one. Each count also holds the page open
when it is sent and the site the visitor came from, and never which page of that site.

The rest of this page is for engineers.

## The gotchas, and the test behind each

- Each game is scored by its published rules, Skyjo's doubling and Wizard's bids among them. Held to
  the cases in [`packages/scoring/cases`](packages/scoring/cases) by
  [`cases.test.ts`](packages/scoring/src/cases.test.ts).
- Each game's rules page scores as the app does. Its worked example, its target scores, the names of
  its options and what it says of a tie are held to the scoring package by
  [`rules.test.tsx`](apps/web/src/website/rules.test.tsx).
- The rules opened over a round say the numbers that game was started with. Every target score and
  each of Wizard's options is held to the scoring package by
  [`played-words.test.tsx`](apps/web/src/website/played-words.test.tsx).
- Reading the rules never costs a round. However the panel is closed, a phone's Back included, what
  was entered and not yet saved is still there. Tested in
  [`rules-in-play.spec.ts`](apps/web/e2e/rules-in-play.spec.ts).
- A change to a saved round moves every total after it, and Undo puts it back. Tested in
  [`edit-round.spec.ts`](apps/web/e2e/edit-round.spec.ts).
- No total is saved, so a saved game and its score cannot disagree. Tested in
  [`play.test.ts`](apps/web/src/play/play.test.ts).
- A game goes on under the version of the rules it was started with. Tested in
  [`play.test.ts`](apps/web/src/play/play.test.ts).
- After one visit, every address opens with the connection off. Tested in
  [`offline.spec.ts`](apps/web/e2e/offline.spec.ts).
- A backup restores in another browser, and a merge is saved whole or not at all. Tested in
  [`backup.spec.ts`](apps/web/e2e/backup.spec.ts) and
  [`store.test.ts`](apps/web/src/store/store.test.ts).
- What is counted never carries a player's name, a score or a game's id. Tested in
  [`analytics.spec.ts`](apps/web/e2e/analytics.spec.ts).

## How counting works

<details>
<summary>What is sent, what waits offline and when it is dropped</summary>

With each page, Plausible also notes how long it stayed open and how far it was scrolled, and works
out the country, region and city, the browser, the operating system and the kind of device from the
request without keeping the connection's address. A game is counted as finished once while the app
is open, since a saved game does not say whether it was over before, so one put back in play and
ended again after the app is opened afresh is counted again. An event is taken off its list as it is
sent, so it is never sent twice. One made with no connection is kept in a small database of its own
on the phone, up to a limit past which new ones are dropped, and sent once the connection returns,
while one that fails with the browser online, as a blocker makes it, is dropped. Every change to
that list is one transaction, so two open pages counting at once never undo each other's events. It
is the only thing counting stores on the phone, and it is deleted where a visit does not count.
Where Global Privacy Control is turned on while a page is open, counting stops at the next return to
the page, or before anything more is counted. As it stops, Plausible's script may send once more how
long the page it had already counted was open.
Marking the events as goals in Plausible is done by hand in its dashboard.

</details>

## Dev setup

How to contribute is in [CONTRIBUTING.md](.github/CONTRIBUTING.md), and how to report a security
issue is in [SECURITY.md](.github/SECURITY.md).

You need [Node.js 24](https://nodejs.org/) and Git. The version is in `.nvmrc`, so `nvm use` picks
it.

```bash
git clone https://github.com/jasonsdevspace/gametabletally.git
cd gametabletally
npm ci
npm run prepare
npm run verify
```

`npm run prepare` sets up two hooks, one that lints and formats the staged files and one that holds
each commit message to the house style. It runs by name, since the `.npmrc` turns npm's install
scripts off and npm skips `prepare` with them.

`npm run verify` runs what CI runs on every pull request: the type check, the lint rules, the
formatting, a prose check, a check that everything names the Node version in `.nvmrc`, a check that
npm runs no install scripts, the tests, the build, and the scoring cases run against the built
script in a runtime that is not Node.

To work on the app:

```bash
npm run dev
```

That serves the app with its changes as they are saved.

### Adding a screen

Each screen's code loads when the screen is first opened, as
[record 4](docs/decisions/0004-screens-load-on-demand.md) sets out. A new screen:

1. Is a module of its own under `apps/web/src/app`, or `apps/web/src/website` for a page of the
   website.
2. Has its address in `apps/web/src/routes.ts`, and is named by its route in
   `apps/web/src/own-files.ts`.
3. Is loaded by `import()` in `apps/web/src/screens.tsx`.
4. Is given a budget in `apps/web/e2e/build.spec.ts`.
5. Is never imported directly, which a test holds.

### Adding a game

A game is its scoring rules, a way to enter its round and a page of its rules. The page is a screen
of the website, added as above. A new game:

1. Has its scoring rules in a file of its own in `packages/scoring/src`, as `skyjo.ts` is, listed in
   `RULES` in `score.ts` beside it and in `index.test.ts`, which holds what each game says of
   itself. What the app reads of them, such as the type of an entry, is exported from `index.ts`. A
   new reason to refuse an entry goes in `types.ts`, in `problems.test.ts` and in the table in the
   [scoring package's README](packages/scoring/README.md).
2. Has its cases in `packages/scoring/cases`, in a folder named by the game's id and a file named by
   the version of its rules, such as `skyjo/1.json`, and its options in `packages/scoring/options`
   in the same way. `cases.test.ts` and `options.test.ts` in `packages/scoring/src` list them.
3. Has its answers written to `packages/scoring/released` by
   `npm run pin-cases -w @gametabletally/scoring`, and listed in `released.test.ts` beside its
   cases.
4. Has the steps of its round in `apps/web/src/play/steps.ts`, and their order in
   [docs/saved-games.md](docs/saved-games.md). A step of a new kind also goes in
   `apps/web/src/store/format.ts`, and has its words in `apps/web/src/app/in-play.ts` and, where it
   belongs to no player, in `nextLabel` in `apps/web/src/app/round.tsx`.
5. Has its round entry in a file of its own in `apps/web/src/app`, as `skyjo-round.tsx` is, loaded
   in `ENTRIES` in `apps/web/src/app/entries.ts` and named in `ENTRY_FILES` in
   `apps/web/src/own-files.ts`.
6. Is chosen by `screenOf` and drawn by `RoundFor` in `apps/web/src/app/GameScreen.tsx`.
   `every-game.test.tsx` beside it starts every game, and fails for one whose round it cannot find.
7. Has a route for its rules named `rules-` and the game's id, whose path is `/rules/`, the id and a
   slash, and whose title is the game's name and "rules". The address goes in the two lists in
   `apps/web/src/crawlers.test.ts`.
8. Has a module for that page, which exports the game's words, as a function of the options a game
   is played by, and gives them to `apps/web/src/website/GameRules.tsx`. `RulesSections.tsx` beside
   it sets them under the same headings as every other game's, on the page and in the panel over a
   round. The module reads the players, the target score and the options' names from the scoring
   package, as `SkyjoRules.tsx` and `WizardRules.tsx` do, and a test fails where the page lacks
   them.
9. Has a test of its worked example and of what its page says of a tie in
   `apps/web/src/website/rules.test.tsx`.
10. Has its words loaded for the panel in `RULES` in `apps/web/src/app/entries.ts` and named in
    `RULES_FILES` in `apps/web/src/own-files.ts`. `played-words.test.tsx` takes them in its `WORDS`,
    and a way to score the game up to its target in `overAt`, and then holds them for every target
    score.
11. Has a budget for its round entry in `apps/web/e2e/build.spec.ts`, beside the one for its page of
    rules, a place in the list of games in `apps/web/e2e/split.spec.ts`, and a browser test in
    `apps/web/e2e` that plays it.
12. Has its line and its mark in `CARDS` in `apps/web/src/website/games.ts`, the ground of its tile
    in `apps/web/src/styles/app.css`, and its name in the not affiliated line that
    `apps/web/src/App.test.tsx` holds.
13. Is named in the description in `apps/web/public/manifest.webmanifest`, in this README's opening,
    its path through the app, its table of games and its trademarks, and in the
    [scoring package's README](packages/scoring/README.md), which has a section on each game's
    rules.

### The mark and the look

The app's mark is drawn from one source, `apps/web/src/mark.ts`, which the header reads and
`npm run icons` draws the favicon, every install icon and this README's marks from. A new mark is a
change to that file and a run of `npm run icons`, and a test fails where the icons were not drawn
again.

The app is drawn from
[`@jasonsdevspace/design-kit`](https://www.npmjs.com/package/@jasonsdevspace/design-kit) with
design-kit's colors as they are. `apps/web/src/styles/app.css` lays the app's typeface, the lip
under a key, the grounds of the games and the colors of the cards drawn on the not-found page over
design-kit, `apps/web/src/styles/website.css` lays out the website's pages and sets their display
serif, and `apps/web/src/styles/screens.css` lays out what the screens for keeping score hold inside
design-kit's app frame and tab bar.

<details>
<summary>What CI checks on every pull request, and how a merge is deployed</summary>

Two more checks run in CI beside `verify`, each building the app first:

```bash
npx playwright install chromium
npm run e2e
npm run lighthouse
```

`npm run e2e` runs the browser tests on a desktop and a phone profile, against the built files
served as GitHub Pages serves them. They play each game through to its recap, open every address
with the connection off, restore a backup in a second browser, and audit the pages with axe. CI
splits them into two jobs that run side by side.

Service workers are blocked in every browser test but those of the worker, so no other test reads a
cached page. `npm run lighthouse` holds every page to a hundred for accessibility, and to ninety for
performance, a good largest paint and layout shift, and a budget for the style and the script its
first load carries, with one script budget for the website's pages and another for the app's,
served over HTTP/2 as GitHub Pages serves them, with a certificate made for the run.

A merge to main is built and deployed to GitHub Pages at gametabletally.com once every check has
passed, and a merge that fails one is not deployed.

A phone is offered an ordinary update no sooner than a week after its last update or the last offer
closed. For a change that should not wait, raise the number in `apps/web/src/important.ts` by one in
the same pull request, and a phone whose build has a lower number is offered it at once. Raise it
for:

- a security fix to what runs on the phone
- a fix for lost games or players, or for lost or wrong scores
- a fix for anything the app sends or keeps that the Privacy section does not say
- a change to the shape games are saved in, since an older build refuses a file saved by the newer
  one
- a fix for a fault that leaves someone unable to start, score or open a game, with no way around it
  in the app, including taking back a release that caused one, since the phones that took the fault
  have only just begun their week

A new game or a new version of a game's rules is ordinary. The number only ever goes up. Set it to
one more than main holds when the pull request merges, since two that raise it to the same number
count as one. A revert that takes back a raise does the same. A raise that was forgotten goes in a
pull request of its own.
[Decision record 8](docs/decisions/0008-a-newer-version-is-offered.md) says why.

Pull requests are squashed, so a pull request's title becomes the commit on main, and CI holds the
title and the body to the same check the commit hook runs.

</details>

## Project layout

<details>
<summary>What each folder holds</summary>

- `packages/scoring/` is `@gametabletally/scoring`, the games' scoring rules with no dependencies.
  Its [README](packages/scoring/README.md) says how a game is scored and how the rules are held to
  cases.
- `apps/web/` is the app, which reads the scoring package from its source, so nothing needs
  building first.
    - `src/` holds the screens, the website's pages, the saved-game store, the counting, the styles
      and the mark. Players and games are kept on the phone in the shape
      [docs/saved-games.md](docs/saved-games.md) describes, and the settings page saves them to a
      file in that shape and restores from one. The addresses are one list in `src/routes.ts`, and
      the build writes each as a page drawn ahead of time, so every address reads with no script,
      with `404.html` for any other path, as GitHub Pages serves it. Each address is marked as one
      of the website's pages or one of the app's own screens, and the build writes a `sitemap.xml`
      of the website's pages and a `robots.txt` naming it, while each of the app's screens asks not
      to be indexed, since a search engine sees it empty.
    - `worker/` builds the service worker, which caches every file of the build on the first visit
      and answers every page from that cache after, so the app opens with no connection. A newer
      build's worker installs and waits for the visitor to take it.
    - `public/` holds the manifest the app installs from, the icons and the typefaces.
    - `e2e/` holds the browser tests, and `scripts/` the scripts that draw the icons, read the app's
      version from the repository's history, write the pages ahead of time, list what the worker
      caches, serve the build and run the audit.
- `docs/` holds the decision records, the shape of a saved game and the checks made by hand.
- `scripts/` holds the shared file that lists the files each test reads, and the tests that read the
  whole repository: the source condition, the workflows and the boundary between the packages. The
  prose check and the commit message check come from the `@jasonsdevspace/prose-check` package, run
  as `npm run prose` and by the commit hook. The Node version check and the install check come from
  the `@jasonsdevspace/repo-check` package, run as `npm run node-check` and `npm run installs`. The
  lint, format and TypeScript settings come from the `@jasonsdevspace/config` package, and
  `eslint.config.js` adds only the rules that name this repository's folders.
- `.github/` holds the contributing guide, the security policy, the issue and pull request
  templates, the README's mark, drawn by `npm run icons`, and its picture of a round, taken by hand
  from the live app, in `readme/`, and the workflows.

</details>

## Decisions

The choices with a real alternative, each with the option rejected and what it costs, are indexed in
[docs/decisions](docs/decisions/README.md):

1. [Scoring runs on the phone, and a server only checks it](docs/decisions/0001-scoring-runs-on-the-phone.md)
2. [Games are saved as they were entered, in IndexedDB](docs/decisions/0002-games-are-saved-as-entered.md)
3. [Rule options belong to the scoring package, and the published rule is the default](docs/decisions/0003-rule-options-belong-to-the-scoring-package.md)
4. [Screens load on demand](docs/decisions/0004-screens-load-on-demand.md)
5. [Every change to how a game scores is a new version of its rule set](docs/decisions/0005-every-change-to-scoring-is-a-new-version.md)
6. [A press says its value, and the round says what it means once the presses rest](docs/decisions/0006-a-press-says-its-value.md)
7. [A game's rules open over the round](docs/decisions/0007-a-games-rules-open-over-the-round.md)
8. [A newer version is offered, and never forced](docs/decisions/0008-a-newer-version-is-offered.md)
9. [A tab replaces only the copy of a game it read](docs/decisions/0009-a-tab-replaces-only-the-copy-it-read.md)

## Names and trademarks

Game Table Tally is not affiliated with, endorsed by or sponsored by the publishers of the games it
keeps score for. Flip 7, Skyjo and Wizard are trademarks of their owners and are named only to say
which games the app can score and how each is played. It holds none of their artwork, cards or rule
books.

## License

The code is under the [MIT License](LICENSE). The app's typefaces, DM Sans and Instrument Serif,
are each under the SIL Open Font License, with
[DM Sans's license](apps/web/public/fonts/dm-sans-OFL.txt) and
[Instrument Serif's license](apps/web/public/fonts/instrument-serif-OFL.txt) beside them. The name
Game Table Tally, its logo and the gametabletally.com domain are not covered by these licenses, and
all rights to them are reserved.
