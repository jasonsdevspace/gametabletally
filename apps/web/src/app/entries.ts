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

/**
 * The longest a game that is read waits for its round's files, in milliseconds. Past this the
 * loading state shows, and React then holds it for about 300 ms, so a file that just misses is
 * drawn later than with no wait. Kept short for that, and still ample for files the phone holds.
 */
const FILE_WAIT = 100;

/**
 * Waits for the files a game's round and its rules are drawn with, so a game opened by its address
 * draws them at once where the phone holds the app. A slower file is left to the round's own
 * loading state, and one that fails to the words the screen has for it.
 */
export const gameFiles = async (game: string): Promise<void> => {
    if (!isEntered(game)) return;
    fetchGameAhead(game);
    await Promise.race([
        Promise.all([ENTRIES[game].load(), RULES_PANEL.load()]).catch(() => undefined),
        new Promise((resolve) => setTimeout(resolve, FILE_WAIT)),
    ]);
};
