import { THEME_KEY } from '@jasonsdevspace/design-kit/theme';
import type { Locator } from '@playwright/test';

import { RULES_FILES, RULES_PANEL_FILE } from '../src/own-files.js';
import { changingRoundOf, hrefOf } from '../src/routes.js';
import type { SavedGame, SavedPlayer } from '../src/store/format.js';
import { scriptHolding } from './built.js';
import {
    audit,
    buildGame,
    doubleTheText,
    expect,
    fontsReady,
    type Page,
    seed,
    splitWords,
    test,
} from './support.js';

/*
 * A game's rules over the round: whatever closes the panel, the round is as it was, with what only
 * the screen held, and focus is on the button. The panel's one entry in the history is Back's way
 * to close it and leaves nothing behind, its links to sections add none, it opens with the
 * connection off, and one whose words are on their way or did not load says so inside itself.
 */

const IDS = ['ann', 'ben', 'cat'];

const PLAYERS = ['Ann', 'Ben', 'Cat'].map((name): SavedPlayer => ({
    id: name.toLowerCase(),
    name,
    added: '2026-11-01T10:00:00Z',
    removed: false,
}));

type Kind = keyof typeof RULES_FILES;
type Build = NonNullable<Parameters<typeof buildGame>[1]>;

const newGame = (kind: Kind, build?: Build, options: SavedGame['options'] = {}) =>
    buildGame({ id: 'g-1', game: kind, rules: 1, options, players: IDS }, build);

/** Saves whole rounds of Wizard, in which every bid is nothing and Ann takes every trick. */
const wizardRounds =
    (count: number): Build =>
    async (model) => {
        for (let round = 1; round <= count; round += 1) {
            await model.enterAll(
                'g-1',
                IDS.map((player) => ({ step: { part: 'bid', player }, value: 0 }))
            );
            await model.saveRound(
                'g-1',
                undefined,
                IDS.map((player, at) => ({
                    step: { part: 'tricks', player },
                    value: at === 0 ? round : 0,
                }))
            );
        }
    };

const rules = (page: Page) => page.getByRole('banner').getByRole('button', { name: 'Rules' });
/** The panel, by the name its title gives it. */
const panel = (page: Page) => page.getByRole('dialog', { name: / rules$/ });
const title = (page: Page) => panel(page).getByRole('heading', { level: 2 });
const dock = (page: Page) => page.getByRole('region', { name: 'Actions' });

const NOT_SHOWN = 'The rules could not be shown.';
const NEEDS_CONNECTION =
    'They need a connection the first time they open. Connect, then try again.';
/** What the toast says of the panel's own file, which has no Try again button beside it. */
const PRESS_AGAIN = `${NOT_SHOWN} Press Rules to try again.`;

const ready = (page: Page) => expect(page.locator('html')).toHaveAttribute('data-ready', 'true');

/** Saves a game on the phone and opens it from the start screen, as a table goes on with one. */
const openGame = async (page: Page, game: SavedGame) => {
    await page.goto('/');
    await seed(page, [game], PLAYERS);
    await page.goto(hrefOf('play'));
    await ready(page);
    await page.getByRole('link', { name: /^Continue the game/ }).click();
    await expect(rules(page)).toBeVisible();
};

const openRules = async (page: Page) => {
    await rules(page).click();
    await expect(title(page)).toBeFocused();
    await expect(panel(page).getByRole('navigation', { name: 'Jump to' })).toBeVisible();
    // A tap beside a panel still moving into place closes nothing, by design-kit's own rule.
    await expect.poll(() => panel(page).evaluate((one) => one.getAnimations().length)).toBe(0);
};

/** Waits until the panel is closed with nothing of it left in the history. */
const closed = async (page: Page) => {
    await expect(panel(page)).toBeHidden();
    await expect.poll(() => page.evaluate((): unknown => window.history.state)).toBeNull();
};

/** Every way to close the panel. */
const WAYS: Readonly<Record<string, (page: Page) => Promise<unknown>>> = {
    Close: (page) => panel(page).getByRole('button', { name: 'Close' }).click(),
    'Back to the game': (page) =>
        panel(page).getByRole('button', { name: 'Back to the game' }).click(),
    Escape: (page) => page.keyboard.press('Escape'),
    'a tap beside the panel': (page) => page.mouse.click(4, 300),
    Back: (page) => page.goBack(),
};

/** What only the screen holds in a round, set up in it, and the parts of the page that show it. */
const HELD: readonly {
    readonly kind: Kind;
    readonly what: string;
    readonly enter: (page: Page) => Promise<void>;
    readonly held: (page: Page) => Promise<void>;
}[] = [
    {
        kind: 'wizard',
        what: 'a count of tricks out of range',
        enter: async (page) => {
            await dock(page).getByRole('button', { name: 'Save the bids' }).click();
            await dock(page).getByRole('button', { name: 'Enter the tricks' }).click();
            await page.locator('#tricks-ann').fill('7');
            await page.locator('#tricks-ann').press('Tab');
        },
        held: async (page) => {
            await expect(page.locator('#tricks-ann')).toHaveValue('7');
            await expect(page.locator('#tricks-ann-range')).toBeVisible();
        },
    },
    {
        kind: 'skyjo',
        what: 'a card tapped in',
        enter: async (page) => {
            await page.getByRole('tab', { name: 'Add it up for me' }).click();
            await page
                .getByRole('toolbar', { name: 'Cards', exact: true })
                .getByRole('button', { name: '12' })
                .click();
        },
        held: async (page) => {
            await expect(page.getByRole('tab', { name: 'Add it up for me' })).toHaveAttribute(
                'aria-selected',
                'true'
            );
            await expect(
                page.getByRole('toolbar', { name: 'Cards tapped in, 12 in all' })
            ).toBeVisible();
        },
    },
];

for (const { kind, what, enter, held } of HELD)
    test(`keeps a round of ${kind} with ${what}, however the rules are closed`, async ({
        page,
    }) => {
        await openGame(page, await newGame(kind));
        await enter(page);
        const body = page.locator('#main');
        // The very element, so a round drawn afresh with the same words is caught.
        await body
            .locator(':scope > *')
            .first()
            .evaluate((round) => {
                round.setAttribute('data-kept', '');
            });
        await body.evaluate((main) => {
            main.scrollTop = 20;
        });
        const scrolled = await body.evaluate((main) => main.scrollTop);
        const address = page.url();
        for (const [way, close] of Object.entries(WAYS))
            await test.step(way, async () => {
                await openRules(page);
                await close(page);
                await closed(page);
                await expect(rules(page)).toBeFocused();
                await held(page);
                await expect(page.locator('[data-kept]')).toHaveCount(1);
                expect(await body.evaluate((main) => main.scrollTop)).toBe(scrolled);
                expect(page.url()).toBe(address);
            });
    });

test('keeps the words until the panel is out of sight, and when it is opened again first', async ({
    page,
}) => {
    // The panel moves only for a visitor who has not asked for less motion, as these tests do.
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await openGame(page, await newGame('skyjo'));
    await openRules(page);
    // The motion is held where it starts, so nothing rests on how fast the test runs.
    const closing = () =>
        panel(page).evaluate(async (one: HTMLDialogElement) => {
            const told = new Promise((resolve) => {
                one.addEventListener('close', resolve, { once: true });
            });
            one.close();
            const motions = one.getAnimations();
            for (const motion of motions) motion.pause();
            await told;
            await new Promise((resolve) => setTimeout(resolve, 100));
            return motions.length;
        });
    const letGo = () =>
        page.locator('dialog.dk-dialog-side-end').evaluate((one) => {
            for (const motion of one.getAnimations()) motion.finish();
        });
    const words = page.locator('dialog .gtt-rules');

    expect(await closing(), 'the panel moves as it closes').toBeGreaterThan(0);
    await expect(words).toHaveCount(1);
    await letGo();
    await expect(words).toHaveCount(0);
    await closed(page);

    await openRules(page);
    await closing();
    await rules(page).click();
    await letGo();
    await expect(title(page)).toBeFocused();
    await expect(words).toHaveCount(1);
});

test('leaves a waiting Undo working once the rules are closed', async ({ page }) => {
    await openGame(page, await newGame('skyjo'));
    await page
        .getByRole('toolbar', { name: 'Number pad' })
        .getByRole('button', { name: '5', exact: true })
        .click();
    await dock(page).getByRole('button', { name: 'Next: Ben' }).click();
    await expect(page.locator('.gtt-score-name')).toHaveText('Ben');
    await openRules(page);
    await page.keyboard.press('Escape');
    await closed(page);
    await page.locator('.dk-toast').getByRole('button', { name: 'Undo' }).click();
    await expect(page.locator('.gtt-score-name')).toHaveText('Ann');
});

for (const { kind, from, link, to } of [
    { kind: 'skyjo', from: 'the list', link: 'Scoring', to: 'Scoring' },
    { kind: 'flip-7', from: 'the words', link: 'Action cards', to: 'Action cards' },
] as const)
    test(`a link in ${from} of the rules of ${kind} moves within the panel alone, and the next Tab goes on from there`, async ({
        page,
    }) => {
        await openGame(page, await newGame(kind));
        await openRules(page);
        const address = page.url();
        const entries = await page.evaluate(() => window.history.length);
        const list = panel(page).getByRole('navigation', { name: 'Jump to' });
        // The words' own link has the name of one in the list, and comes after it.
        const links = panel(page).getByRole('link', { name: link, exact: true });
        await (from === 'the list' ? list.getByRole('link', { name: link }) : links.last()).press(
            'Enter'
        );
        const heading = panel(page).getByRole('heading', { name: to, exact: true });
        await expect(heading).toBeFocused();
        const top = async (one: Locator) => (await one.boundingBox())?.y ?? NaN;
        const [at, edge, size] = [
            await top(heading),
            await top(panel(page)),
            (await panel(page).boundingBox())?.height ?? NaN,
        ];
        expect(at).toBeGreaterThan(edge);
        expect(at).toBeLessThan(edge + size / 4);
        expect(page.url()).toBe(address);
        expect(await page.evaluate(() => window.history.length)).toBe(entries);
        await page.keyboard.press('Tab');
        await expect(panel(page).getByRole('button', { name: 'Back to the game' })).toBeFocused();
        // The one entry the panel added is still the next Back's.
        await page.goBack();
        await closed(page);
        expect(page.url()).toBe(address);
    });

for (const [way, leave] of Object.entries({
    'the panel is closed': async (page: Page) => {
        await page.keyboard.press('Escape');
    },
    'the panel is closed and Forward pressed': async (page: Page) => {
        await page.keyboard.press('Escape');
        await closed(page);
        // Past Forward's own arrival at the mark, which the app then leaves.
        await page.evaluate(
            () =>
                new Promise<void>((done) => {
                    window.addEventListener(
                        'popstate',
                        () => {
                            done();
                        },
                        { once: true }
                    );
                    window.history.forward();
                })
        );
    },
    'the page is loaded again under the panel': async (page: Page) => {
        await page.reload();
        await ready(page);
        await expect(rules(page)).toBeVisible();
    },
}))
    test(`one Back leaves the game once ${way}`, async ({ page }) => {
        await openGame(page, await newGame('skyjo'));
        await openRules(page);
        await leave(page);
        await closed(page);
        await expect(page).toHaveURL(hrefOf('game', 'g-1'));
        await page.goBack();
        await expect(page).toHaveURL(hrefOf('play'));
    });

test('keeps the panel open where Rules is pressed before a leftover mark is left', async ({
    page,
}) => {
    await openGame(page, await newGame('skyjo'));
    await openRules(page);
    // The press lands once the page has asked to go back off the mark, and before it has gone.
    await page.addInitScript(() => {
        const back = window.history.back.bind(window.history);
        window.history.back = () => {
            window.history.back = back;
            window.addEventListener('popstate', () => {
                document.documentElement.dataset['landed'] = '';
            });
            back();
            queueMicrotask(() => {
                document.querySelector<HTMLElement>('header [aria-haspopup="dialog"]')?.click();
            });
        };
    });
    const entries = await page.evaluate(() => window.history.length);
    await page.reload();
    await ready(page);
    await expect(page.locator('html')).toHaveAttribute('data-landed');
    await expect(panel(page)).toBeVisible();
    await expect(title(page)).toBeFocused();
    expect(await page.evaluate((): unknown => window.history.state)).toEqual({ over: true });
    expect(await page.evaluate(() => window.history.length)).toBe(entries);
    await page.goBack();
    await closed(page);
    await expect(page).toHaveURL(hrefOf('game', 'g-1'));
    await expect(rules(page)).toBeFocused();
});

test.describe('with the worker', () => {
    test.use({ serviceWorkers: 'allow' });

    test('opens the rules with the connection off after one visit', async ({ page, context }) => {
        await page.goto('/');
        await seed(page, [await newGame('wizard')], PLAYERS);
        await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
        await context.setOffline(true);
        await page.goto(hrefOf('game', 'g-1'));
        await openRules(page);
        await expect(
            panel(page).getByRole('heading', { name: 'Wizards and Jesters' })
        ).toBeVisible();
    });
});

/** The address of the built script holding a source file. */
const scriptOf = (source: string): string => {
    const path = scriptHolding(source);
    if (!path) throw new Error(`No built script holds ${source}.`);
    return path;
};

/** Everything the panel's own status line says from now on, in order. */
const heardIn = async (page: Page) => {
    await page.locator('dialog [role="log"]').evaluate((line) => {
        const said: string[] = [];
        new MutationObserver((changes) => {
            for (const { addedNodes } of changes)
                for (const node of addedNodes) said.push(node.textContent ?? '');
        }).observe(line, { childList: true });
        Object.assign(window, { saidInPanel: said });
    });
    return () => page.evaluate((): unknown => Reflect.get(window, 'saidInPanel'));
};

test('opens at once while the words are on their way, and says so, with focus kept on its title', async ({
    page,
}) => {
    let release = (): void => undefined;
    const held = new Promise<void>((resolve) => {
        release = resolve;
    });
    await page.route(`**${scriptOf(RULES_FILES.skyjo)}`, async (route) => {
        await held;
        await route.continue();
    });
    await openGame(page, await newGame('skyjo'));
    const heard = await heardIn(page);
    await rules(page).click();
    await expect(title(page)).toBeFocused();
    await expect(title(page)).toHaveText('Skyjo rules');
    await expect(panel(page).locator('.dk-loading')).toBeVisible();
    await expect(panel(page).getByRole('button', { name: 'Close' })).toBeVisible();
    await expect(panel(page).getByRole('button', { name: 'Back to the game' })).toBeVisible();
    await expect.poll(heard).toEqual(['Loading the rules.']);
    await audit(page);
    release();
    await expect(panel(page).getByRole('heading', { name: 'Setting up' })).toBeVisible();
    await expect.poll(heard).toEqual(['Loading the rules.', 'The rules are ready.']);
    await expect(title(page)).toBeFocused();
});

for (const { state, offline } of [
    { state: 'online', offline: false },
    { state: 'with no connection', offline: true },
])
    test(`says inside the panel that the words did not load ${state}, keeps the round, and brings them on Try again`, async ({
        page,
        context,
    }) => {
        let refusing = true;
        await page.route(`**${scriptOf(RULES_FILES.skyjo)}`, async (route) => {
            if (refusing) await route.abort();
            else await route.continue();
        });
        await openGame(page, await newGame('skyjo'));
        const minus = page
            .getByRole('toolbar', { name: 'Number pad' })
            .getByRole('button', { name: 'Minus' });
        await minus.click();
        await context.setOffline(offline);
        await rules(page).click();
        const alert = panel(page).getByRole('alert');
        await expect(alert).toContainText(NOT_SHOWN);
        await expect(alert.getByText(NEEDS_CONNECTION)).toHaveCount(offline ? 1 : 0);
        await expect(title(page)).toBeFocused();
        await audit(page);
        refusing = false;
        await context.setOffline(false);
        await panel(page).getByRole('button', { name: 'Try again' }).click();
        await expect(panel(page).getByRole('heading', { name: 'Setting up' })).toBeVisible();
        await expect(title(page)).toBeFocused();
        await page.keyboard.press('Escape');
        await closed(page);
        // The lone minus, which no saved game holds, and no reload offered over the round.
        await expect(minus).toHaveAttribute('aria-pressed', 'true');
        await expect(page.locator('.dk-toast[data-shown]')).toHaveCount(0);
    });

/** Opens a game of Skyjo whose panel's file did not load, and loads once it is let. */
const openWithNoPanel = async (page: Page) => {
    const panelFile = { asked: 0, loads: false, wait: Promise.resolve() };
    await page.route(`**${scriptOf(RULES_PANEL_FILE)}`, async (route) => {
        panelFile.asked += 1;
        await panelFile.wait;
        if (panelFile.loads) await route.continue();
        else await route.abort();
    });
    await openGame(page, await newGame('skyjo'));
    return panelFile;
};

/** Taps a lone minus, which only the screen holds, and returns what holds the round to it. */
const tapMinus = async (page: Page) => {
    const minus = page
        .getByRole('toolbar', { name: 'Number pad' })
        .getByRole('button', { name: 'Minus' });
    await minus.click();
    return () => expect(minus).toHaveAttribute('aria-pressed', 'true');
};

const toast = (page: Page) => page.locator('.dk-toast[data-shown]');

test("opens the rules from one press where the panel's own file did not load at first", async ({
    page,
}) => {
    const panelFile = await openWithNoPanel(page);
    const kept = await tapMinus(page);
    // No one has asked for the rules yet, so nothing is said of them. Read once and not waited for,
    // since a toast with no action leaves by itself.
    expect(await page.getByText(NOT_SHOWN).count()).toBe(0);
    expect(await toast(page).count()).toBe(0);
    panelFile.loads = true;
    await rules(page).click();
    await expect(title(page)).toBeFocused();
    await expect(panel(page).getByRole('heading', { name: 'Setting up' })).toBeVisible();
    await page.keyboard.press('Escape');
    await closed(page);
    await expect(rules(page)).toBeFocused();
    await kept();
    // From then on the button is the panel's own.
    await openRules(page);
    await page.goBack();
    await closed(page);
    await expect(rules(page)).toBeFocused();
});

for (const { state, offline } of [
    { state: 'online', offline: false },
    { state: 'with no connection', offline: true },
])
    test(`says over the round that the panel's own file did not load again ${state}, and keeps the button`, async ({
        page,
        context,
    }) => {
        const panelFile = await openWithNoPanel(page);
        const kept = await tapMinus(page);
        await context.setOffline(offline);
        // By the keyboard, since Safari gives a button pressed with a pointer no focus to keep.
        await rules(page).press('Enter');
        const message = toast(page).locator('.dk-toast-message');
        await expect(message).toHaveText(
            offline ? `${NOT_SHOWN} ${NEEDS_CONNECTION}` : PRESS_AGAIN
        );
        await expect(rules(page)).toBeFocused();
        await kept();
        await audit(page);
        panelFile.loads = true;
        await context.setOffline(false);
        await rules(page).click();
        await expect(title(page)).toBeFocused();
    });

test('asks for the panel once however often Rules is pressed while it is on its way', async ({
    page,
}) => {
    const panelFile = await openWithNoPanel(page);
    const { asked } = panelFile;
    let release = (): void => undefined;
    panelFile.wait = new Promise<void>((resolve) => {
        release = resolve;
    });
    await rules(page).click();
    // The second press lands on a button that says it is off, which a click would wait out.
    await rules(page).click({ force: true });
    await expect(rules(page)).toHaveAttribute('aria-disabled', 'true');
    // Counts each message as it is shown, since the second would read the same as the first.
    await page.locator('.dk-toast').evaluate((one) => {
        one.dataset['told'] = '0';
        new MutationObserver((changes) => {
            if (changes.some(({ addedNodes }) => addedNodes.length > 0))
                one.dataset['told'] = String(Number(one.dataset['told']) + 1);
        }).observe(one.querySelector('.dk-toast-message') ?? one, {
            childList: true,
            characterData: true,
            subtree: true,
        });
    });
    release();
    await expect(toast(page)).toContainText(NOT_SHOWN);
    expect(panelFile.asked).toBe(asked + 1);
    await expect(page.locator('.dk-toast')).toHaveAttribute('data-told', '1');
});

/** Enters 5 for Ann, whose summary then waits in the toast with its Undo. */
const enterAnn = async (page: Page) => {
    await page
        .getByRole('toolbar', { name: 'Number pad' })
        .getByRole('button', { name: '5', exact: true })
        .click();
    await dock(page).getByRole('button', { name: 'Next: Ben' }).click();
    await expect(page.locator('.gtt-score-name')).toHaveText('Ben');
    await expect(toast(page)).toContainText("Ann's entry is in: 5.");
};

test('keeps a waiting Undo beside the words that the rules did not load', async ({ page }) => {
    const panelFile = await openWithNoPanel(page);
    await enterAnn(page);
    const message = toast(page).locator('.dk-toast-message');
    const undo = toast(page).getByRole('button', { name: 'Undo' });
    const summary = (await message.textContent()) ?? '';
    for (const press of ['the first', 'the second'])
        await test.step(press, async () => {
            await rules(page).press('Enter');
            await expect(message).toHaveText(`${PRESS_AGAIN} ${summary}`);
            await expect(undo).toBeVisible();
            await expect(rules(page)).toBeFocused();
        });
    // Once the rules do load, the summary is as it was.
    panelFile.loads = true;
    await rules(page).click();
    await expect(title(page)).toBeFocused();
    await page.keyboard.press('Escape');
    await closed(page);
    await expect(message).toHaveText(summary);
    await undo.click();
    await expect(page.locator('.gtt-score-name')).toHaveText('Ann');
});

test('takes the words away with the button they name, and leaves the Undo beside them', async ({
    page,
}) => {
    await openWithNoPanel(page);
    await enterAnn(page);
    const message = toast(page).locator('.dk-toast-message');
    const summary = (await message.textContent()) ?? '';
    await rules(page).click();
    await expect(message).toHaveText(`${PRESS_AGAIN} ${summary}`);
    await page.getByRole('link', { name: 'History' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'History' })).toBeVisible();
    await expect(message).toHaveText(summary);
    await expect(toast(page).getByRole('button', { name: 'Undo' })).toBeVisible();
});

test('takes the words and the summary beside them away together as the next entry begins', async ({
    page,
}) => {
    await openWithNoPanel(page);
    await enterAnn(page);
    await rules(page).click();
    await expect(toast(page)).toContainText(PRESS_AGAIN);
    await tapMinus(page);
    await expect(toast(page)).toHaveCount(0);
});

for (const [way, close] of Object.entries({
    Close: (page: Page) => toast(page).getByRole('button', { name: 'Close' }).click(),
    Escape: (page: Page) => toast(page).getByRole('button', { name: 'Undo' }).press('Escape'),
}))
    test(`never brings back a summary closed by ${way} as the rules fail and then load`, async ({
        page,
    }) => {
        const panelFile = await openWithNoPanel(page);
        await enterAnn(page);
        await close(page);
        await expect(toast(page)).toHaveCount(0);
        await rules(page).click();
        await expect(toast(page).locator('.dk-toast-message')).toHaveText(PRESS_AGAIN);
        await expect(toast(page).getByRole('button', { name: 'Undo' })).toHaveCount(0);
        panelFile.loads = true;
        await rules(page).click();
        await expect(title(page)).toBeFocused();
        // What it said is no longer so, and nothing takes its place.
        expect(await toast(page).count()).toBe(0);
    });

test('keeps the Reload offer beside the words that the rules did not load, and no old summary', async ({
    page,
}) => {
    const panelFile = await openWithNoPanel(page);
    await enterAnn(page);
    // A newer build upgrades the database, so the page closes its own and offers a reload.
    await page.evaluate(async () => {
        for (const { name, version } of await indexedDB.databases())
            if (name !== undefined) indexedDB.open(name, (version ?? 0) + 1);
    });
    const message = toast(page).locator('.dk-toast-message');
    const offer = 'The app was updated in another tab. Reload this page to keep scoring.';
    await expect(message).toHaveText(offer);
    await rules(page).click();
    await expect(message).toHaveText(`${PRESS_AGAIN} ${offer}`);
    const reload = toast(page).getByRole('button', { name: 'Reload' });
    await expect(reload).toBeVisible();
    panelFile.loads = true;
    await rules(page).click();
    await expect(title(page)).toBeFocused();
    await expect(message).toHaveText(offer);
    await page.keyboard.press('Escape');
    await closed(page);
    await expect(reload).toBeVisible();
});

for (const theme of ['light', 'dark'] as const)
    test(`passes the audit with the rules open over the round, ${theme}`, async ({ page }) => {
        await page.addInitScript(
            ([key, value]) => {
                localStorage.setItem(key, value);
            },
            [THEME_KEY, theme] as const
        );
        await openGame(page, await newGame('wizard', undefined, { canadian: true }));
        await openRules(page);
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
        await expect(panel(page).locator('.dk-note').first()).toHaveText(
            'This game is played with the Canadian rule. The published rules play without it.'
        );
        await audit(page);
    });

for (const width of [320, 360, 390])
    test(`breaks no word of a title and scrolls nothing sideways at ${String(width)} wide with twice the text`, async ({
        page,
    }) => {
        await page.setViewportSize({ width, height: 640 });
        await page.goto('/');
        await seed(
            page,
            [
                await newGame('wizard', async (model) => {
                    await wizardRounds(12)(model);
                    await model.reopen('g-1', 11);
                }),
            ],
            PLAYERS
        );
        await page.goto(changingRoundOf('g-1', 11));
        await expect(rules(page)).toBeVisible();
        const bar = page.getByRole('heading', { level: 1 });
        await expect(bar).toHaveText('Changing round 12');
        await doubleTheText(page, rules(page), 'width');
        expect(await splitWords(bar)).toEqual([]);
        await openRules(page);
        await fontsReady(page);
        expect(await splitWords(title(page))).toEqual([]);
        for (const heading of await panel(page).getByRole('heading', { level: 3 }).all())
            expect(await splitWords(heading)).toEqual([]);
        const over = (element: Element) => element.scrollWidth - element.clientWidth;
        expect(await panel(page).evaluate(over)).toBe(0);
        expect(await page.locator('html').evaluate(over)).toBe(0);
    });
