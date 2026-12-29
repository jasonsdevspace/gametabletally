import { Toast } from '@jasonsdevspace/design-kit/react';
import { expect, it, vi } from 'vitest';

import { render, screen, waitFor } from './render.testing.js';
import { attachToldToast } from './told-toast.js';

const RELOAD = 'Reload this page to keep scoring.';

it.each([
    ['ahead of a message that says something else', 'It was not saved.'],
    ['once where the message says the same', RELOAD],
])('says words told %s, and keeps its button', async (_, words) => {
    let toast: ReturnType<typeof attachToldToast> | undefined;
    render(
        <Toast
            ref={(element) => {
                if (element) toast = attachToldToast(element, new AbortController().signal);
            }}
        />
    );
    toast?.show(RELOAD, { label: 'Reload', onAction: vi.fn() });
    toast?.tell(words);
    const button = await screen.findByRole('button', { name: 'Reload' });
    const shown = button.closest('[data-shown]');
    await waitFor(() => {
        expect(shown).toHaveTextContent(words);
    });
    const said = Array.from(shown?.querySelectorAll('*') ?? [])
        .filter((one) => one.children.length === 0)
        .map((one) => one.textContent);
    expect(said).toContain(words === RELOAD ? RELOAD : `${words} ${RELOAD}`);
});
