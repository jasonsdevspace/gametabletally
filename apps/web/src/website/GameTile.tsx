import type { Game } from '@gametabletally/scoring';

import { Link } from '../navigation.js';
import { playersOf } from './games.js';

/**
 * A game's tile that leads somewhere, on the game's own ground: its title, a line about it where
 * one is given, and how many play.
 */
export const GameTile = ({
    game,
    href,
    title,
    line = '',
}: {
    readonly game: Game;
    readonly href: string;
    readonly title: string;
    readonly line?: string;
}) => (
    <Link className="dk-row gtt-ground" data-game={game.id} href={href}>
        <span className="dk-row-text">
            <span className="dk-row-title">{title}</span>
            <span className="dk-visually-hidden">,</span>{' '}
            {line === '' ? null : (
                <>
                    <span className="dk-row-detail">{line}</span>{' '}
                </>
            )}
            <span className="dk-row-detail">{playersOf(game)}</span>
        </span>
        <span className="dk-row-sign" aria-hidden="true">
            ›
        </span>
    </Link>
);
