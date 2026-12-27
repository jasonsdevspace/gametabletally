import { act, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';

import { movedHere, usePlace } from './navigation.js';

/*
 * Back and Forward, told apart: one that changes the address is a move, and one that leaves it as
 * it was, off the entry a panel over the screen added, is not, so no screen takes it for an
 * arrival.
 */

afterEach(() => {
    window.history.replaceState(null, '', '/');
});

const Shown = () => {
    const { path, search } = usePlace();
    return <p>{`${path}${search}`}</p>;
};

const traverse = () => {
    act(() => {
        window.dispatchEvent(new PopStateEvent('popstate'));
    });
};

it('takes Back for a move only where it changes the address', () => {
    window.history.replaceState(null, '', '/game/?id=g-1');
    render(<Shown />);
    window.history.replaceState({ over: true }, '');
    traverse();
    expect(movedHere()).toBe(false);
    window.history.replaceState(null, '', '/play/');
    traverse();
    expect(movedHere()).toBe(true);
    expect(screen.getByText('/play/')).toBeTruthy();
});
