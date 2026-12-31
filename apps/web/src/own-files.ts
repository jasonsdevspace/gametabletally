/**
 * The source files that load on demand: every screen, by its route's name, each game's round entry,
 * the panel of a game's rules and the app's frame. The prerender has each page fetch
 * its own, and the tests hold the loaders to this list and each screen and entry to a file of its
 * own, which the bundler gives each one loaded by `import()`. Paths are from the app's folder, as
 * the build names its files. Only the build and the tests read it, so no visitor is sent it.
 */
export const SCREEN_FILES = {
    start: 'src/website/Start.tsx',
    about: 'src/website/About.tsx',
    install: 'src/website/Install.tsx',
    rules: 'src/website/RulesList.tsx',
    'rules-flip-7': 'src/website/Flip7Rules.tsx',
    'rules-skyjo': 'src/website/SkyjoRules.tsx',
    'rules-wizard': 'src/website/WizardRules.tsx',
    play: 'src/app/PlayStart.tsx',
    new: 'src/app/NewGame.tsx',
    game: 'src/app/GameScreen.tsx',
    scores: 'src/app/ScoresScreen.tsx',
    recap: 'src/app/RecapScreen.tsx',
    history: 'src/app/HistoryScreen.tsx',
    players: 'src/app/PlayersList.tsx',
    player: 'src/app/PlayerPage.tsx',
    settings: 'src/app/SettingsScreen.tsx',
} as const;

/** The page for an address that is not one, which no route names. */
export const NOT_FOUND_SCREEN_FILE = 'src/website/NotFound.tsx';

/** Each game's round entry, loaded for a game of that kind alone. */
export const ENTRY_FILES = {
    'flip-7': 'src/app/flip7-round.tsx',
    skyjo: 'src/app/skyjo-round.tsx',
    wizard: 'src/app/wizard-round.tsx',
} as const;

/**
 * The panel of a game's rules, fetched with the game's round entry, which the start screen and the
 * new game's screen fetch before a game opens.
 */
export const RULES_PANEL_FILE = 'src/app/RulesPanel.tsx';

/**
 * The words of each game's rules, which the panel loads for a game of that kind alone. They are the
 * files of the website's pages, so the page and the panel hold one copy.
 */
export const RULES_FILES = {
    'flip-7': SCREEN_FILES['rules-flip-7'],
    skyjo: SCREEN_FILES['rules-skyjo'],
    wizard: SCREEN_FILES['rules-wizard'],
} as const;

/** The app's frame, loaded with the app's first screen. */
export const FRAME_FILE = 'src/app/AppFrame.tsx';

/** Every file built on its own. */
export const OWN_FILES: readonly string[] = [
    ...Object.values(SCREEN_FILES),
    NOT_FOUND_SCREEN_FILE,
    ...Object.values(ENTRY_FILES),
    RULES_PANEL_FILE,
];
