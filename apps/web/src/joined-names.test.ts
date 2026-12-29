import { expect, it } from 'vitest';

import { listOf } from './joined-names.js';

it('joins names with commas and the last by its word', () => {
    expect(listOf(['Flip 7', 'Skyjo', 'Wizard'], 'or')).toBe('Flip 7, Skyjo or Wizard');
    expect(listOf(['Flip 7', 'Skyjo'], 'and')).toBe('Flip 7 and Skyjo');
    expect(listOf(['Flip 7'], 'and')).toBe('Flip 7');
    expect(listOf([], 'and')).toBe('');
});
