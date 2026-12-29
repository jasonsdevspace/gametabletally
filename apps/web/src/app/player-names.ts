/** A player's name, or words that stand for one this phone no longer holds. */
export const nameIn = (names: ReadonlyMap<string, string>, player: string): string =>
    names.get(player) ?? 'Another player';
