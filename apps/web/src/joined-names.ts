/** Names in a list joined by a word, as "Flip 7, Skyjo or Wizard". */
export const listOf = (names: readonly string[], word: 'and' | 'or'): string =>
    names.length <= 1
        ? (names[0] ?? '')
        : `${names.slice(0, -1).join(', ')} ${word} ${names.at(-1) ?? ''}`;

/** The most players a row names in full, which is the most Skyjo takes. */
const NAMED_IN_FULL = 8;

/**
 * The players of a game for a row in a list, all of them up to 8, and past that the first 3 with how
 * many others there were, so one large game does not fill the list or a screen reader's line.
 */
export const playersInShort = (names: readonly string[]): string =>
    names.length <= NAMED_IN_FULL
        ? listOf(names, 'and')
        : `${names.slice(0, 3).join(', ')} and ${String(names.length - 3)} others`;
