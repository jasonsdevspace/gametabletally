import { GAMES } from '@gametabletally/scoring';
import { act, render, screen, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { App } from './App.js';
import { navigate } from './navigation.js';
import { hrefOf, ROUTES, rulesOf } from './routes.js';
import { loadEveryScreen } from './screens.js';
import { listenForInstall } from './website/install-prompt.js';
import { NOT_AFFILIATED } from './website/Website.js';

// Every screen's code is in before the tests draw, as it is on a page the app has taken over.
beforeAll(loadEveryScreen);

afterEach(() => {
    window.history.pushState(null, '', '/');
    // The browser's offer is held for the whole page, so each test starts with none.
    listenForInstall();
});

describe('the app', () => {
    it('names every game the scoring package knows on the start, each on its tile, in its order', () => {
        render(<App />);
        const games = within(screen.getByRole('list', { name: 'The games it scores' }));
        expect(
            games.getAllByRole('listitem').map((tile) => tile.querySelector('h3')?.textContent)
        ).toEqual(GAMES.map((game) => game.name));
    });

    it.each(ROUTES.map((route) => [route.path, route.title] as const))(
        'draws %s with one top heading, its own',
        (path, title) => {
            window.history.pushState(null, '', path);
            render(<App />);
            expect(screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual([
                title,
            ]);
        }
    );

    it('draws the not-found page for an address that is not one: its words, the two ways on, then the cards and their caption', () => {
        window.history.pushState(null, '', '/no-such-page/');
        render(<App />);
        const main = screen.getByRole('main');
        const drawing = within(main).getByRole('img', {
            name: 'Three numbered cards in blue, green and gold that read 4, 0, 4',
        });
        const [app, start, ...others] = within(main).getAllByRole('link');
        expect(others).toEqual([]);
        expect(app).toHaveAttribute('href', '/play/');
        expect(start).toHaveAttribute('href', '/');
        // Each piece in the order the markup holds it, with the drawing by its name.
        const pieces = [...main.querySelectorAll('p:not(:has(a)), h1, a, svg, figcaption')];
        expect(
            pieces.map((piece) =>
                piece === drawing ? drawing.getAttribute('aria-label') : piece.textContent
            )
        ).toEqual([
            'Error 404',
            'Page not found',
            'The page might have moved, or the link might have a typo in it.',
            'Open the app',
            'Back to the start',
            'Three numbered cards in blue, green and gold that read 4, 0, 4',
            "This page wasn't in the deck.",
        ]);
    });

    it("keeps the app's frame and its toast as the visitor moves between screens for keeping score", () => {
        window.history.pushState(null, '', hrefOf('play'));
        render(<App />);
        const toast = document.querySelector('.dk-toast');
        expect(toast).not.toBeNull();
        act(() => {
            navigate(hrefOf('history'));
        });
        expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('History');
        // The same toast, so one that offers Undo is still there after the move.
        expect(document.querySelector('.dk-toast')).toBe(toast);
    });

    it('moves to another screen with no reload, sets its title and focus, and Back returns', async () => {
        window.history.pushState(null, '', '/no-such-page/');
        render(<App />);
        act(() => {
            screen.getByRole('link', { name: 'Back to the start' }).click();
        });
        expect(window.location.pathname).toBe('/');
        expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(ROUTES[0].title);
        expect(document.title).toBe('Game Table Tally');
        act(() => {
            navigate(hrefOf('about'));
        });
        expect(document.activeElement?.id).toBe('main');
        expect(document.title).toBe('About, Game Table Tally');
        await act(async () => {
            window.history.back();
            await new Promise((done) => {
                window.addEventListener('popstate', done, { once: true });
            });
        });
        expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(ROUTES[0].title);
    });

    it('shows the error page in place of a screen that throws, with a way to the start', async () => {
        const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        vi.resetModules();
        vi.doMock('./screens.js', async (real) => {
            const screens = await real<typeof import('./screens.js')>();
            return {
                ...screens,
                Screen: () => {
                    throw new Error('A screen failed.');
                },
            };
        });
        const { App: Failing } = await import('./App.js');
        render(<Failing />);
        expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Something went wrong');
        expect(document.title).toBe('Something went wrong, Game Table Tally');
        expect(screen.getByRole('banner')).toBeInTheDocument();
        expect(screen.getByRole('contentinfo')).toBeInTheDocument();
        // Its header's links load their page afresh, so the app takes no click over there.
        let taken = true;
        const watch = (event: MouseEvent) => {
            taken = event.defaultPrevented;
            event.preventDefault();
        };
        window.addEventListener('click', watch);
        act(() => {
            within(screen.getByRole('banner')).getByRole('link', { name: 'Install' }).click();
        });
        window.removeEventListener('click', watch);
        expect(taken).toBe(false);
        expect(window.location.pathname).toBe('/');
        expect(screen.getByRole('link', { name: 'Back to the start' })).toHaveAttribute(
            'href',
            '/'
        );
        vi.doUnmock('./screens.js');
        quiet.mockRestore();
    });
});

describe("the website's pages", () => {
    const at = (path: string) => {
        window.history.pushState(null, '', path);
        render(<App />);
    };

    it.each([
        ['/', null, null],
        ['/install/', 'Install', 'page'],
        ['/about/', null, null],
        ['/rules/', 'Rules', 'page'],
        // A game's page is in the Rules section, and is not the page the link leads to.
        ...GAMES.map(({ id }) => [rulesOf(id), 'Rules', 'true'] as const),
    ] as const)(
        'draws %s in the header with all three links, the current one marked',
        (path, current, marked) => {
            at(path);
            const nav = within(
                within(screen.getByRole('banner')).getByRole('navigation', { name: 'Site' })
            );
            const links = nav.getAllByRole('link');
            expect(links.map((link) => link.textContent)).toEqual([
                'Rules',
                'Install',
                'Open the app',
            ]);
            expect(
                links
                    .filter((link) => link.hasAttribute('aria-current'))
                    .map((link) => [link.textContent, link.getAttribute('aria-current')])
            ).toEqual(current === null ? [] : [[current, marked]]);
        }
    );

    it.each([
        '/',
        '/install/',
        '/about/',
        '/rules/',
        ...GAMES.map(({ id }) => rulesOf(id)),
        '/no-such-page/',
    ])("draws %s as the app's own site, with no portfolio strip or link", (path) => {
        at(path);
        expect(document.querySelector('.dk-strip')).toBeNull();
        const hosts = screen
            .getAllByRole('link')
            .map((link) => new URL(link.getAttribute('href') ?? '', window.location.href).hostname);
        expect(
            hosts.filter(
                (host) => host === 'jasonsdevspace.com' || host.endsWith('.jasonsdevspace.com')
            )
        ).toEqual([]);
        const footer = within(screen.getByRole('contentinfo'));
        expect(footer.getByRole('link', { name: 'About the app' })).toHaveAttribute(
            'href',
            '/about/'
        );
        // Marked as the page itself on the about page alone.
        const about = footer.getByRole('link', { name: 'About the app' });
        expect(about.getAttribute('aria-current')).toBe(path === '/about/' ? 'page' : null);
        expect(screen.getByRole('contentinfo')).toHaveTextContent(NOT_AFFILIATED);
    });

    it('says on the about page who made the app, with a link to his GitHub profile', () => {
        at('/about/');
        const maker = within(screen.getByRole('region', { name: 'Who made it' }));
        expect(maker.getByRole('link', { name: 'his GitHub profile' })).toHaveAttribute(
            'href',
            'https://github.com/jasonsdevspace'
        );
    });

    it.each(['/', '/about/'])('carries the not affiliated line on %s', (path) => {
        at(path);
        expect(document.body.textContent).toContain(NOT_AFFILIATED);
        expect(NOT_AFFILIATED).toBe(
            'Game Table Tally is not affiliated with the publishers of Flip 7, Skyjo or Wizard.'
        );
    });

    it('points the first visit to opening the app and to installing it', () => {
        at('/');
        const main = within(screen.getByRole('main'));
        expect(main.getAllByRole('link', { name: 'Open the app' })[0]).toHaveAttribute(
            'href',
            hrefOf('play')
        );
        expect(main.getByRole('link', { name: 'Install the app' })).toHaveAttribute(
            'href',
            hrefOf('install')
        );
    });

    it('gives the steps for an iPhone and for an Android phone, and no button until the browser offers', () => {
        at('/install/');
        for (const name of ['On an iPhone or iPad', 'On an Android phone']) {
            const section = screen.getByRole('region', { name });
            expect(within(section).getAllByRole('listitem').length).toBeGreaterThan(1);
        }
        expect(screen.queryByRole('button', { name: 'Install the app' })).toBeNull();
        expect(
            within(screen.getByRole('main')).getByRole('link', { name: 'Open the app' })
        ).toHaveAttribute('href', hrefOf('play'));
    });

    it("offers the browser's own prompt on the install page once the browser makes one", () => {
        at('/install/');
        const event = new Event('beforeinstallprompt', { cancelable: true });
        Object.assign(event, {
            prompt: () => Promise.resolve(),
            userChoice: Promise.resolve({ outcome: 'dismissed' }),
        });
        act(() => {
            window.dispatchEvent(event);
        });
        expect(screen.getByRole('button', { name: 'Install the app' })).toBeVisible();
    });

    it('says before the iPhone steps that the app starts empty, and how to bring the games over', () => {
        at('/install/');
        const iphone = screen.getByRole('region', { name: 'On an iPhone or iPad' });
        const note = within(iphone).getByText(/^The installed app starts empty/);
        for (const words of ['Save to a file', 'Restore from a file'])
            expect(note).toHaveTextContent(words);
        expect(
            note.compareDocumentPosition(within(iphone).getByRole('list')) &
                Node.DOCUMENT_POSITION_FOLLOWING
        ).toBeTruthy();
    });

    it('says beside the backup when Safari might clear the games', () => {
        at('/settings/');
        expect(screen.getByRole('region', { name: 'Your games' })).toHaveTextContent(
            'Safari, and any browser on an iPhone or iPad, might clear them after you use it for 7 days without using this site. An app on the home screen is exempt.'
        );
    });

    it('says on the about page what is counted, that games and players are never sent, and how to delete them', () => {
        at('/about/');
        const privacy = screen.getByRole('region', { name: 'Privacy' }).textContent;
        for (const words of [
            'never sends your games or your players anywhere',
            'each game started',
            'each game finished',
            'each install',
            "the game's name",
            'the page open when it is sent and the site you came from',
            'country, region and city',
            'the operating system',
            'sets no cookies',
            'how long',
            'how far it was scrolled',
            'Global Privacy Control',
            'The theme you choose',
            'saved on the phone',
            'Delete this game',
            'Discard',
            'Save to a file',
            "Clearing the site's data",
            'the counts waiting to be sent',
            'the pages saved',
            'cannot be undone',
            'GitHub Pages',
            'In effect since',
        ])
            expect(privacy).toContain(words);
    });

    it('holds the theme switch on the settings page, shown once the page runs', () => {
        at('/settings/');
        const group = screen.getByRole('radiogroup', { name: 'Theme' });
        expect(
            within(group)
                .getAllByRole('radio')
                .map((radio) => radio.getAttribute('value'))
        ).toEqual(['system', 'light', 'dark']);
        expect(group.closest('[hidden]')).toBeNull();
    });

    it.each(['about', 'install'] as const)(
        'leads from the %s page to the settings, which hold the backup and the theme',
        (name) => {
            at(hrefOf(name));
            const main = within(screen.getByRole('main'));
            expect(main.getByRole('link', { name: /^Settings/ })).toHaveAttribute(
                'href',
                hrefOf('settings')
            );
            expect(main.queryByRole('radiogroup', { name: 'Theme' })).toBeNull();
            expect(main.queryByRole('region', { name: 'Your games' })).toBeNull();
        }
    );

    it('draws the not-found page in the website header and footer', () => {
        at('/no-such-page/');
        expect(screen.getByRole('banner')).toBeInTheDocument();
        expect(screen.getByRole('contentinfo')).toBeInTheDocument();
    });
});
