import { GAMES } from '@gametabletally/scoring';

import { rulesOf } from '../src/routes.js';
import { expect, fontsReady, test } from './support.js';

/*
 * The rules pages in a browser: the way from the front page to a game's rules, a link to a section,
 * which brings the section into view and sends the keyboard on from there, and the mark that link
 * takes in the list on a wide screen.
 */

test("reaches a section of a game's rules from the front page by links alone", async ({ page }) => {
    await page.goto('/');
    await page.getByRole('banner').getByRole('link', { name: 'Rules', exact: true }).click();
    await expect(page).toHaveURL('/rules/');
    await page
        .getByRole('main')
        .getByRole('link', { name: /^Skyjo/ })
        .click();
    await expect(page).toHaveURL('/rules/skyjo/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Skyjo rules');
    await page
        .getByRole('navigation', { name: 'On this page' })
        .getByRole('link', { name: 'Scoring' })
        .click();
    await expect(page).toHaveURL('/rules/skyjo/#scoring');
    await expect(page.getByRole('heading', { name: 'Scoring', exact: true })).toBeInViewport();
    await page.goBack();
    await page.getByRole('link', { name: 'All rules' }).click();
    await expect(page).toHaveURL('/rules/');
});

for (const { id, name } of GAMES)
    test(`a link to a section of ${name}'s rules brings it into view, and the next Tab goes on from there`, async ({
        page,
    }) => {
        await page.goto(rulesOf(id));
        await expect(page.locator('html')).toHaveAttribute('data-ready', 'true');
        await fontsReady(page);
        const link = page
            .getByRole('navigation', { name: 'On this page' })
            .getByRole('link', { name: 'Common questions' });
        const heading = page.getByRole('heading', { name: 'Common questions' });
        await expect(heading).not.toBeInViewport();
        await link.focus();
        await page.keyboard.press('Enter');
        await expect(heading).toBeInViewport({ ratio: 0.9 });
        await page.keyboard.press('Tab');
        // The first link after the section's heading, past the rest of the list of sections.
        const next = page
            .getByRole('main')
            .getByRole('link', { name: `Start a new game of ${name}` });
        await expect(next).toBeFocused();
        await expect(next).toBeInViewport({ ratio: 1 });
    });

test('marks the section a link leads to in the list beside the text on a wide screen', async ({
    page,
}) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(rulesOf('flip-7'));
    await expect(page.locator('html')).toHaveAttribute('data-ready', 'true');
    const link = page
        .getByRole('navigation', { name: 'On this page' })
        .getByRole('link', { name: 'Scoring' });
    await expect(link).not.toHaveAttribute('aria-current');
    await link.click();
    await expect(link).toHaveAttribute('aria-current', 'location');
});
