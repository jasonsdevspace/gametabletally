import { GAMES } from '@gametabletally/scoring';
import { IDBFactory } from 'fake-indexeddb';
import { expect, it } from 'vitest';

import { openPlay } from '../play/play.js';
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

it.each(GAMES)('starts $name and finds its round to enter', async ({ id, rules, minPlayers }) => {
    const factory = new IDBFactory();
    const store = await openStore(factory);
    const players = Array.from({ length: minPlayers }, (_, seat) => `player-${String(seat + 1)}`);
    for (const player of players)
        await store.savePlayer({
            id: player,
            name: player,
            added: '2026-11-01T10:00:00Z',
            removed: false,
        });
    const play = openPlay(store, () => '2026-11-14T10:00:00Z');
    await play.start({ id: 'g-1', game: id, rules, options: {}, players });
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
