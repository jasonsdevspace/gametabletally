import { expect, it } from 'vitest';

import { listOf, playersInShort } from './joined-names.js';

it('joins names with commas and the last by its word', () => {
    expect(listOf(['Flip 7', 'Skyjo', 'Wizard'], 'or')).toBe('Flip 7, Skyjo or Wizard');
    expect(listOf(['Flip 7', 'Skyjo'], 'and')).toBe('Flip 7 and Skyjo');
    expect(listOf(['Flip 7'], 'and')).toBe('Flip 7');
    expect(listOf([], 'and')).toBe('');
});

it('names up to 8 players, and the first 3 of more with how many others there were', () => {
    const names = ['Ann', 'Ben', 'Cat', 'Dan', 'Eve', 'Fay', 'Gus', 'Hal', 'Ivy'];
    expect(playersInShort(names.slice(0, 8))).toBe('Ann, Ben, Cat, Dan, Eve, Fay, Gus and Hal');
    expect(playersInShort(names)).toBe('Ann, Ben, Cat and 6 others');
});
