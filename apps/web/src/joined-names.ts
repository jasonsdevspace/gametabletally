/** Names in a list joined by a word, as "Flip 7, Skyjo or Wizard". */
export const listOf = (names: readonly string[], word: 'and' | 'or'): string =>
    names.length <= 1
        ? (names[0] ?? '')
        : `${names.slice(0, -1).join(', ')} ${word} ${names.at(-1) ?? ''}`;
