/**
 * Every address the app has: the one list the prerender, the sitemap, the screens, the links and
 * the tests all read, so an address added here is built, listed or not, and checked. Its screen has
 * a loader in `screens.tsx`, a file named in `own-files.ts` and a budget in the browser tests, as
 * the README's guide to adding a screen sets out.
 *
 * Each address is an exact path ending in a slash, so GitHub Pages serves its prerendered page
 * and never its not-found page. A page about one thing, a game or a player, takes its id in the
 * query, as `/recap/?id=`, since a path holding the id could not be prerendered and a name can
 * change while an id never does.
 */

/**
 * What an address is: one of the website's pages, which read the same for anyone, or one of the
 * app's own screens, which draw from what a visitor saved on their phone, so a search engine only
 * ever sees them empty. The sitemap lists the website's pages, and the app's screens ask not to be
 * indexed.
 */
export type RouteKind = 'website' | 'app';

export interface Route {
    /** What the app calls the screen. */
    readonly name: string;
    /** The exact path, ending in a slash. */
    readonly path: `/${string}`;
    /** The screen's top heading, and the first part of the page's title. */
    readonly title: string;
    /** Whether the screen is about one thing, named by `?id=` in the address. */
    readonly byId: boolean;
    /** Whether the address is one of the website's pages or one of the app's own screens. */
    readonly kind: RouteKind;
}

export const ROUTES = [
    { name: 'start', path: '/', title: 'Game Table Tally', byId: false, kind: 'website' },
    { name: 'about', path: '/about/', title: 'About', byId: false, kind: 'website' },
    { name: 'install', path: '/install/', title: 'Install the app', byId: false, kind: 'website' },
    { name: 'rules', path: '/rules/', title: 'Rules', byId: false, kind: 'website' },
    {
        name: 'rules-flip-7',
        path: '/rules/flip-7/',
        title: 'Flip 7 rules',
        byId: false,
        kind: 'website',
    },
    {
        name: 'rules-skyjo',
        path: '/rules/skyjo/',
        title: 'Skyjo rules',
        byId: false,
        kind: 'website',
    },
    {
        name: 'rules-wizard',
        path: '/rules/wizard/',
        title: 'Wizard rules',
        byId: false,
        kind: 'website',
    },
    { name: 'play', path: '/play/', title: 'Play', byId: false, kind: 'app' },
    { name: 'new', path: '/new/', title: 'New game', byId: false, kind: 'app' },
    { name: 'game', path: '/game/', title: 'Game in play', byId: true, kind: 'app' },
    { name: 'scores', path: '/scores/', title: 'Scores', byId: true, kind: 'app' },
    { name: 'recap', path: '/recap/', title: 'Recap', byId: true, kind: 'app' },
    { name: 'history', path: '/history/', title: 'History', byId: false, kind: 'app' },
    { name: 'players', path: '/players/', title: 'Players', byId: false, kind: 'app' },
    { name: 'player', path: '/player/', title: 'Player', byId: true, kind: 'app' },
    { name: 'settings', path: '/settings/', title: 'Settings', byId: false, kind: 'app' },
] as const satisfies readonly Route[];

export type RouteName = (typeof ROUTES)[number]['name'];

/** The id of each game with a rules page, as the scoring package lists it. */
export type RulesGame = {
    [Name in RouteName]: Name extends `rules-${infer Game}` ? Game : never;
}[RouteName];

/** The page GitHub Pages serves for an address that is not one, with a 404 status. */
export const NOT_FOUND_FILE = '404.html';

/** That page's top heading, and the first part of its title. */
export const NOT_FOUND_TITLE = 'Page not found';

/**
 * The route at a path, or null when the path is not an address of the app. A page's own file,
 * `/about/index.html`, is served for its address too, so it is read as the address.
 */
export const routeAt = (path: string): Route | null => {
    const address = path.replace(/\/index\.html$/, '/');
    return ROUTES.find((route) => route.path === address) ?? null;
};

/** The address of a screen, with the id of the thing it is about where it takes one. */
export const hrefOf = (name: RouteName, id?: string): string => {
    const route = ROUTES.find((one) => one.name === name);
    if (!route) throw new Error(`The app has no screen named ${name}.`);
    if (!route.byId) return route.path;
    if (id === undefined)
        throw new Error(`The ${name} screen is about one thing, named by its id.`);
    return `${route.path}?${new URLSearchParams({ id }).toString()}`;
};

/** The title of a page: its heading, then the app's name, or the name alone for the start. */
export const titleOf = (heading: string): string =>
    heading === ROUTES[0].title ? heading : `${heading}, Game Table Tally`;

/** The pages a round is opened from to change it, which it goes back to once saved or let go. */
export type ChangedFrom = 'scores' | 'recap';

/**
 * The round's screen for a saved round opened again to change it, which names the round in its
 * address, so the bar and the page's title name it from the moment the screen arrives, and the
 * page it was opened from, which it goes back to.
 */
export const changingRoundOf = (id: string, index: number, from: ChangedFrom = 'scores'): string =>
    `${hrefOf('game', id)}&${new URLSearchParams({
        round: String(index + 1),
        ...(from === 'scores' ? {} : { from }),
    }).toString()}`;

/** A game's scores or recap, arrived at from one of its rounds, whose heading takes focus there. */
export const atRound = (id: string, index: number, page: ChangedFrom = 'scores'): string =>
    `${hrefOf(page, id)}&${new URLSearchParams({ round: String(index + 1) }).toString()}`;

/**
 * A finished game's recap as the history opens it, which names the history in its address, so the
 * tab bar marks the history and a delete goes back to it.
 */
export const recapFromHistory = (id: string): string =>
    `${hrefOf('recap', id)}&${new URLSearchParams({ from: 'history' }).toString()}`;

/** Whether a screen's address says it was opened from the history. */
export const fromHistory = (search: string): boolean =>
    new URLSearchParams(search).get('from') === 'history';

/** The page a round being changed was opened from, as its address names it. */
export const changedFrom = (search: string): ChangedFrom =>
    new URLSearchParams(search).get('from') === 'recap' ? 'recap' : 'scores';

/** The round a screen's address names, from 1, or null where it names none. */
export const roundIn = (search: string): number | null => {
    const round = Number(new URLSearchParams(search).get('round'));
    return Number.isSafeInteger(round) && round > 0 ? round : null;
};

/** A screen's title at its address: a round being changed names the round, as the bar says it. */
export const titleAt = (route: Route, search: string): string => {
    const round = roundIn(search);
    return route.name === 'game' && round !== null
        ? `Changing round ${String(round)}`
        : route.title;
};

/** Where starting a game of one kind leads: the new game screen, with the game picked. */
export const newGameOf = (game: string): string =>
    `${hrefOf('new')}?${new URLSearchParams({ game }).toString()}`;

/** The address of a game's rules, by the game's id. */
export const rulesOf = (game: string): string => {
    const route = ROUTES.find(({ name }) => name === `rules-${game}`);
    if (!route) throw new Error(`The website has no rules page for ${game}.`);
    return route.path;
};

/** Whether a page's address is under another's, as a game's rules are under the list of them. */
export const isUnder = (name: RouteName, section: RouteName): boolean => {
    const pathOf = (one: RouteName) => ROUTES.find((route) => route.name === one)?.path ?? '';
    return name !== section && pathOf(name).startsWith(pathOf(section));
};

/** The top-level places the tab bar reaches. */
export type Section = 'play' | 'history' | 'players';

/** The name of each of the app's own screens. */
export type AppRouteName = Extract<(typeof ROUTES)[number], { kind: 'app' }>['name'];

/** The section each of the app's own screens sits under, which its tab marks. Settings has none. */
export const SECTION_OF: Readonly<Record<string, Section>> = {
    play: 'play',
    new: 'play',
    game: 'play',
    scores: 'play',
    recap: 'play',
    history: 'history',
    players: 'players',
    player: 'players',
} satisfies Record<Exclude<AppRouteName, 'settings'>, Section>;

/** Whether an address is one of the app's, drawn in the app's frame, rather than the website's. */
export const inApp = (route: Route | null): boolean => route?.kind === 'app';
