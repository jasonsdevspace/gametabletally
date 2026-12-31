import { type ReactNode, use } from 'react';

import type { AppFrame } from './app/AppFrame.js';
import { type Loader, loader } from './loader.js';
import { hrefOf, inApp, NOT_FOUND_TITLE, type Route, type RouteName, ROUTES } from './routes.js';
import { Website } from './website/Website.js';

/**
 * The screens, one for each address. The website's pages, the first visit, the install page, the
 * rules and the about page, are drawn in the website's frame. A screen for keeping score is drawn
 * in the app's frame, with its name in the frame's bar as its one top heading, so every address has
 * a heading to prerender and to focus. A screen about one thing reads its id once it is running,
 * never in the prerender, so the prerendered page holds the frame and the heading and never the
 * phone's own data.
 *
 * Each screen's code is a file of its own, loaded the first time the screen is opened, so a page
 * sends only the shell and the screen it shows. The app's frame is loaded with the app's first
 * screen, so the website's pages send none of the app. Every screen is imported here by `import()`
 * alone, which a test holds. The prerender has each page fetch its own code beside the shell, from
 * the files `own-files.ts` names, a list no visitor is sent. Once the service worker serves the
 * page, every screen's code is loaded from the phone, so a move to a screen not yet opened draws at
 * once, with no connection too.
 */

/** What the app's frame takes. */
type FrameProps = Parameters<typeof AppFrame>[0];

/**
 * A screen's code, by its loader, which gives what draws the screen. It draws by calling it, so the
 * screen's component is the module's own, the same on every draw.
 */
type ScreenCode<T = () => ReactNode> = Loader<T>;

/** The app's frame, around every screen for keeping score. */
export const FRAME = loader(() =>
    import('./app/AppFrame.js').then((m) => (props: FrameProps) => <m.AppFrame {...props} />)
);

/** The screen for each address, by the route's name. */
export const SCREENS: Readonly<Record<RouteName, ScreenCode>> = {
    start: loader(() => import('./website/Start.js').then((m) => () => <m.Start />)),
    about: loader(() => import('./website/About.js').then((m) => () => <m.About />)),
    install: loader(() => import('./website/Install.js').then((m) => () => <m.Install />)),
    rules: loader(() => import('./website/RulesList.js').then((m) => () => <m.RulesList />)),
    'rules-flip-7': loader(() =>
        import('./website/Flip7Rules.js').then((m) => () => <m.Flip7Rules />)
    ),
    'rules-skyjo': loader(() =>
        import('./website/SkyjoRules.js').then((m) => () => <m.SkyjoRules />)
    ),
    'rules-wizard': loader(() =>
        import('./website/WizardRules.js').then((m) => () => <m.WizardRules />)
    ),
    play: loader(() => import('./app/PlayStart.js').then((m) => () => <m.PlayStart />)),
    new: loader(() => import('./app/NewGame.js').then((m) => () => <m.NewGame />)),
    game: loader(() => import('./app/GameScreen.js').then((m) => () => <m.GameScreen />)),
    scores: loader(() => import('./app/ScoresScreen.js').then((m) => () => <m.ScoresScreen />)),
    recap: loader(() => import('./app/RecapScreen.js').then((m) => () => <m.RecapScreen />)),
    history: loader(() => import('./app/HistoryScreen.js').then((m) => () => <m.HistoryScreen />)),
    players: loader(() => import('./app/PlayersList.js').then((m) => () => <m.PlayersList />)),
    player: loader(() => import('./app/PlayerPage.js').then((m) => () => <m.PlayerPage />)),
    settings: loader(() =>
        import('./app/SettingsScreen.js').then((m) => () => <m.SettingsScreen />)
    ),
};

/** The screens of the app, those in its frame. */
const APP_SCREENS: readonly RouteName[] = ROUTES.filter(inApp).map(({ name }) => name);

/** Whether a name is a route's, so its screen can be found. */
const isRouteName = (name: string): name is RouteName => Object.hasOwn(SCREENS, name);

/** The page for an address that is not one, which no other page loads. */
const NOT_FOUND = loader(() => import('./website/NotFound.js').then((m) => () => <m.NotFound />));

/**
 * The code an address draws from: the app's frame for a screen of the app, and its screen, or the
 * not-found page for an address that is not one.
 */
const codeAt = (route: Route | null): readonly ScreenCode<unknown>[] =>
    route === null
        ? [NOT_FOUND]
        : [
              ...(inApp(route) ? [FRAME] : []),
              ...(isRouteName(route.name) ? [SCREENS[route.name]] : []),
          ];

/** Loads the code an address draws, so the page's first draw finds it in place. */
export const loadScreen = async (route: Route | null): Promise<void> => {
    await Promise.all(codeAt(route).map((code) => code.load()));
};

/** The code of every page and screen, with the app's frame. */
const EVERY: readonly ScreenCode<unknown>[] = [FRAME, NOT_FOUND, ...Object.values(SCREENS)];

/** Loads every screen's code and the app's frame, as the prerender and the tests draw them all. */
export const loadEveryScreen = async (): Promise<void> => {
    await Promise.all(EVERY.map((code) => code.load()));
};

/** Fetches the code a place draws, the frame's and the screen's together, as a move starts. */
export const fetchAt = (route: Route | null): void => {
    for (const code of codeAt(route)) code.prefetch();
};

/**
 * Fetches every screen's code and the app's frame, once the service worker serves them from the
 * phone, so a move to a screen not yet opened draws at once rather than holding its loading line.
 */
export const warmScreens = (): void => {
    for (const code of EVERY) code.prefetch();
};

/** Fetches a screen's code now, as a screen that leads to it is opened. */
export const fetchScreen = (name: RouteName): void => {
    SCREENS[name].prefetch();
};

/** The app's frame once its code is in, which the boundary around it waits for. */
export const Frame = (props: FrameProps) => use(FRAME.load())(props);

/** Draws a screen once its code is in, which the boundary around it waits for. */
const Loaded = ({ name }: { readonly name: RouteName }) => use(SCREENS[name].load())();

/**
 * What a screen for keeping score holds, inside the app's frame, which the app draws around it,
 * once its code is in.
 */
export const AppScreen = ({ route }: { readonly route: Route }) => {
    const { name } = route;
    return isRouteName(name) && APP_SCREENS.includes(name) ? <Loaded name={name} /> : null;
};

/** A screen for keeping score whose code is on its way, under the frame's bar that names it. */
export const AppScreenLoading = () => (
    <div aria-busy="true">
        <p className="dk-loading">Loading the screen.</p>
    </div>
);

/** The not-found page once its code is in. */
const NotFound = () => use(NOT_FOUND.load())();

/** The website's page at a route, or the not-found page at none, each drawing its own frame. */
export const Screen = ({ route }: { readonly route: Route | null }) => {
    if (route === null) return <NotFound />;
    return isRouteName(route.name) ? <Loaded name={route.name} /> : null;
};

/** A page of the website whose code is on its way, in the website's frame with its title. */
export const ScreenLoading = ({ route }: { readonly route: Route | null }) => (
    <Website current={route && isRouteName(route.name) ? route.name : undefined}>
        <div className="dk-page" aria-busy="true">
            <h1 className="gtt-page-title">{route?.title ?? NOT_FOUND_TITLE}</h1>
            <p className="dk-loading">Loading the page.</p>
        </div>
    </Website>
);

/**
 * What a screen for keeping score that failed shows in the frame's body, and why where its code did
 * not load with no connection. Its way back is a plain link, which loads the start screen afresh,
 * since whatever failed may still be held in memory.
 */
export const ScreenFailed = ({ offline = false }: { readonly offline?: boolean }) => (
    <>
        <p>This screen could not be shown. Your saved games are still on this phone.</p>
        {offline ? (
            <p>It needs a connection the first time it opens. Connect, then try again.</p>
        ) : null}
        <p>
            <a href={hrefOf('play')}>Back to the start screen</a>
        </p>
    </>
);

/**
 * The page for a screen that failed, in the website's frame. Its way back is a plain link, which
 * loads the start afresh, since whatever failed may still be held in memory.
 */
export const ErrorPage = () => (
    <Website reload>
        <div className="dk-page">
            <h1 className="gtt-page-title">Something went wrong</h1>
            <p>
                This page could not be shown. Your saved games are still on this phone. Go back to
                the start and try again.
            </p>
            <p>
                <a href={ROUTES[0].path}>Back to the start</a>
            </p>
        </div>
    </Website>
);
