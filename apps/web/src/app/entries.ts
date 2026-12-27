import { loader } from '../loader.js';
import { fetchScreen } from '../screens.js';

/**
 * Each game's round entry, a file of its own loaded for a game of that kind alone, since a table
 * plays one game at a time: Flip 7's cards, Skyjo's pad and Wizard's bids.
 */
export const ENTRIES = {
    'flip-7': loader(() => import('./flip7-round.js')),
    skyjo: loader(() => import('./skyjo-round.js')),
    wizard: loader(() => import('./wizard-round.js')),
};

/** The panel that opens a game's rules over the round, the same for every game. */
export const RULES_PANEL = loader(() => import('./RulesPanel.js'));

/**
 * Each game's rules, in the words of its page on the website, loaded for a game of that kind alone.
 * They are apart from the panel, so a panel whose words did not load still opens and says so.
 */
export const RULES = {
    'flip-7': loader(() => import('../website/Flip7Rules.js').then((m) => m.flip7Words)),
    skyjo: loader(() => import('../website/SkyjoRules.js').then((m) => m.skyjoWords)),
    wizard: loader(() => import('../website/WizardRules.js').then((m) => m.wizardWords)),
};

/** The games this phone can enter a round of. */
export type Entered = keyof typeof ENTRIES;

/** Whether this phone can enter a round of a game, and so holds its rules. */
export const isEntered = (game: string): game is Entered => Object.hasOwn(ENTRIES, game);

/**
 * Fetches what a game moves between as it is opened: the game's screen, its round entry, the
 * scores and its rules, so a move or a look at the rules during the game never waits on the
 * network.
 */
export const fetchGameAhead = (game: string): void => {
    fetchScreen('game');
    fetchScreen('scores');
    if (!isEntered(game)) return;
    ENTRIES[game].prefetch();
    RULES_PANEL.prefetch();
    RULES[game].prefetch();
};
