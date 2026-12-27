import { GAMES } from '@gametabletally/scoring';

import type { SavedGame } from '../store/format.js';
import { named, shownOf } from './options.js';

/** An option as the panel names it, where its name alone reads short in these sentences. */
const AS_A_RULE: Readonly<Record<string, string>> = {
    'plus-minus-one': 'the plus or minus one rule',
};

/**
 * A sentence for each option a game in play was started with that differs from the published rules,
 * with what those rules say. Every number a game offers is the total it is played to. A game saved
 * under a version of its rules this build does not declare says nothing, as in `playedWith`. It is
 * apart from the other words on options, since those load with the new game's screen and only the
 * panel of the rules says this.
 */
export const changedFromPublished = ({
    game,
    rules,
    options,
}: Pick<SavedGame, 'game' | 'rules' | 'options'>): readonly string[] => {
    const declared = GAMES.find(({ id, rules: version }) => id === game && version === rules);
    return (declared ? shownOf(declared) : []).flatMap((option) => {
        const value = options[option.id];
        if (value === option.default) return [];
        if (typeof value === 'number')
            return [
                `This game plays to ${String(value)}. The published rules play to ${String(option.default)}.`,
            ];
        if (typeof value !== 'boolean') return [];
        const rule = AS_A_RULE[option.id] ?? named(option);
        const [ours, theirs] = value ? ['with', 'without'] : ['without', 'with'];
        return [`This game is played ${ours} ${rule}. The published rules play ${theirs} it.`];
    });
};
