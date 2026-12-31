import { useStatus } from '@jasonsdevspace/design-kit/react';
import { useState } from 'react';

import { Link } from '../navigation.js';
import { hrefOf } from '../routes.js';
import { openStore, refusalOf, type Store, withStore } from '../store/store.js';
import { Failure } from './failure.js';
import { AddByName, usePlayersRead } from './player-parts.js';
import { byName, dayOf, gamesOf, nameRefusal, newPlayerOf, readPlayers } from './players.js';

/**
 * The players screen: the field to add a player, then every player still offered for a new game, A
 * to Z, each a row that leads to their own page and says when they last played. The field is first
 * so a long list never stands between the visitor and it. A player is renamed and removed on their
 * own page. The players are read once the screen is running, never in the
 * prerender, and again when a removed player is put back from the toast.
 */

export interface PlayersListProps {
    /** Opens the phone's database, which a test opens in memory. */
    readonly open?: () => Promise<Store>;
    /** Makes the id of a new player. */
    readonly newId?: () => string;
    readonly now?: () => Date;
}

const today = () => new Date();
const randomId = () => crypto.randomUUID();

const UNREAD = 'Your players could not be opened in this browser.';

export const PlayersList = ({
    open = openStore,
    newId = randomId,
    now = today,
}: PlayersListProps) => {
    const { read, setRead, unread, tryAgain } = usePlayersRead(open, UNREAD, readPlayers);
    const say = useStatus();
    // Shown under the field too, since the new row can be far down the list, and a message at the
    // foot of the screen would be behind a phone's keyboard.
    const [added, setAdded] = useState('');

    const add = async (typed: string): Promise<string | null> => {
        setAdded('');
        // A name is checked against the saved players, so none is added before they are read.
        if (read === null) return unread || 'Your players are still being read. Try again.';
        const refused = nameRefusal(read.players, typed);
        if (refused !== null) return refused;
        const player = newPlayerOf(read.players, typed, newId(), now());
        try {
            await withStore(open, (store) => store.savePlayer(player));
        } catch (error) {
            return refusalOf(error) ?? 'The player could not be saved. Try again.';
        }
        setRead((before) =>
            before === null
                ? before
                : {
                      ...before,
                      players: [...before.players.filter(({ id }) => id !== player.id), player],
                  }
        );
        const words = `${player.name} added.`;
        setAdded(words);
        say(words);
        return null;
    };

    const listed = read?.players.filter(({ removed }) => !removed).sort(byName) ?? [];
    /** How many games a player has, and when the last of them was started. */
    const detailOf = (id: string): string => {
        const games = gamesOf(read?.played.get(id) ?? 0);
        const last = read?.last.get(id);
        return last === undefined ? games : `${games}, last played ${dayOf(last, now())}`;
    };
    return (
        <>
            <Failure words={unread} onTryAgain={tryAgain} />
            <AddByName onAdd={add} />
            {added === '' ? null : <p className="dk-note">{added}</p>}
            {read === null ? null : listed.length === 0 ? (
                // The way to add a player is in view over it, so it offers no button of its own.
                <div className="dk-empty">
                    <p>
                        No players yet. A player is saved the first time they sit down to a game,
                        and each one is listed here. Enter a new player's name and press Add, or
                        start a game.
                    </p>
                </div>
            ) : (
                <ul className="dk-rows" role="list" aria-label="Players">
                    {listed.map((player) => (
                        <li key={player.id}>
                            <Link className="dk-row" href={hrefOf('player', player.id)}>
                                <span className="dk-row-text">
                                    <span className="dk-row-title">{player.name}</span>
                                    <span className="dk-visually-hidden">,</span>{' '}
                                    <span className="dk-row-detail">{detailOf(player.id)}</span>
                                </span>
                                <span className="dk-row-sign" aria-hidden="true">
                                    ›
                                </span>
                            </Link>
                        </li>
                    ))}
                </ul>
            )}
        </>
    );
};
