import { afterEach, expect, it } from 'vitest';

import { navigate, usePlace } from '../navigation.js';
import { useKeptPlace } from './frame-places.js';
import { act, fireEvent, render, screen } from './render.testing.js';

/*
 * A screen reached by Back, put where it was left once it is drawn. The browser tests hold it over
 * real lists, and this the moment before a list is read, which is too short to scroll in there.
 */

const Screen = ({ drawn }: { readonly drawn: boolean }) => {
    useKeptPlace(drawn);
    return null;
};

const Page = ({ drawn }: { readonly drawn: boolean }) => {
    const { path } = usePlace();
    return (
        <main id="main">
            <Screen key={path} drawn={drawn} />
        </main>
    );
};

const scrollTo = (place: number) => {
    const main = screen.getByRole('main');
    main.scrollTop = place;
    fireEvent.scroll(main);
};

/** Goes back to an address, as the browser does, with the frame at its top as a move leaves it. */
const backTo = (address: string) => {
    window.history.replaceState(null, '', address);
    screen.getByRole('main').scrollTop = 0;
    act(() => {
        window.dispatchEvent(new PopStateEvent('popstate'));
    });
};

afterEach(() => {
    window.history.replaceState(null, '', '/');
});

it.each([
    ['puts a screen back where it was left once it is drawn', 0, 300],
    ['leaves someone who has scrolled since they came back where they are', 40, 40],
])('%s', async (_, scrolled, place) => {
    window.history.replaceState(null, '', '/history/');
    const { rerender } = render(<Page drawn />);
    scrollTo(300);
    act(() => {
        navigate('/play/');
    });
    rerender(<Page drawn={false} />);
    backTo('/history/');
    if (scrolled > 0) scrollTo(scrolled);
    rerender(<Page drawn />);
    await act(() => Promise.resolve());
    expect(screen.getByRole('main').scrollTop).toBe(place);
});
