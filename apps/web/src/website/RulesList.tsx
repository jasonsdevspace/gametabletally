import { GAMES } from '@gametabletally/scoring';

import { rulesOf } from '../routes.js';
import { cardOf } from './games.js';
import { GameTile } from './GameTile.js';
import { Website } from './Website.js';

/** The rules of every game the app scores, a tile for each that leads to the game's own page. */
export const RulesList = () => (
    <Website current="rules">
        <div className="dk-page">
            <h1 className="gtt-page-title">Rules</h1>
            <p className="dk-lead dk-muted">
                How to set up, play and score each game, in plain words.
            </p>
            <ul className="dk-rows dk-rows-tiles dk-rows-columns gtt-games" role="list">
                {GAMES.map((game) => (
                    <li key={game.id}>
                        <GameTile
                            game={game}
                            href={rulesOf(game.id)}
                            title={game.name}
                            line={cardOf(game.id).line}
                        />
                    </li>
                ))}
            </ul>
            <p className="dk-note">
                Each page is in our own words and links to the publisher&apos;s own site.
            </p>
        </div>
    </Website>
);
