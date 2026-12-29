import { type Game, GAMES } from '@gametabletally/scoring';
import { IDBFactory } from 'fake-indexeddb';
import { expect, it } from 'vitest';

import { openPlay } from '../play/play.js';
import { emptyRound, stepsOf } from '../play/steps.js';
import type { SavedStep } from '../store/format.js';
import { openStore } from '../store/store.js';
import { AppFrame } from './AppFrame.js';
import { GameScreen } from './GameScreen.js';
import { render, screen, within } from './render.testing.js';

/*
 * Every game the scoring package holds can be entered on this phone. A game is left out as easily
 * from the steps of a round, the round entries or the game screen's choice, which are lists apart,
 * so each game is started and its screen drawn, and the round is looked for there.
 */

/** Each kind of control a round is entered with. */
const CONTROLS = ['button', 'textbox', 'spinbutton', 'radio', 'checkbox'] as const;

/** The players of a game at its smallest table. */
const seated = (count: number): string[] =>
    Array.from({ length: count }, (_, seat) => `player-${String(seat + 1)}`);

/** The game screen over a game just started, moved on to the step given. */
const draw = async ({ id, rules, minPlayers }: Game, step?: SavedStep) => {
    const factory = new IDBFactory();
    const store = await openStore(factory);
    const players = seated(minPlayers);
    for (const player of players)
        await store.savePlayer({
            id: player,
            name: player,
            added: '2026-11-01T10:00:00Z',
            removed: false,
        });
    const play = openPlay(store, () => '2026-11-14T10:00:00Z');
    await play.start({ id: 'g-1', game: id, rules, options: {}, players });
    if (step) await play.goTo('g-1', step);
    store.close();

    window.history.replaceState(null, '', '/game/?id=g-1');
    render(
        <AppFrame screen="game" title="Game in play">
            <GameScreen
                open={() => openStore(factory)}
                now={() => new Date('2026-11-15T09:00:00Z')}
            />
        </AppFrame>
    );
};

it.each(GAMES)('starts $name and finds its round to enter', async (game) => {
    await draw(game);

    // The round's keys sit in a named part of the screen, and the button that moves the round on in
    // the dock. A game that cannot be entered has neither, only the ways out and a link. The
    // round's file is loaded here for the first time, so it is given longer than a draw takes.
    const parts = await within(screen.getByRole('main')).findAllByRole(
        'region',
        {},
        { timeout: 5000 }
    );
    const live = parts
        .flatMap((part) => CONTROLS.flatMap((role) => within(part).queryAllByRole(role)))
        .filter((control) => !control.matches(':disabled, [aria-disabled="true"]'));
    expect(live).not.toEqual([]);
    const dock = screen.getByRole('region', { name: 'Actions' });
    expect(within(dock).getByRole('button')).toBeVisible();
});

/** Each game's steps after its first that ask for something new, such as who ended the round. */
const LATER = GAMES.flatMap((game) => {
    const steps = stepsOf(game.id, seated(game.minPlayers), emptyRound());
    return steps
        .filter(({ part }, at) => at > 0 && steps.findIndex((one) => one.part === part) === at)
        .map((step) => ({ game, step, name: game.name, part: step.part }));
});

it.each(LATER)('finds the $part step of $name to enter', async ({ game, step }) => {
    await draw(game, step);
    // A step with no screen leaves only a link in the dock.
    const dock = await screen.findByRole('region', { name: 'Actions' }, { timeout: 5000 });
    expect(await within(dock).findByRole('button')).toBeVisible();
});
