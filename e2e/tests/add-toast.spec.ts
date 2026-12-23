import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { addItemByTyping, createList, itemRow, openListView, registerAccount } from './helpers';

// [D-373] The add's toast on a phone, by finger: its way into the new item,
// and what a tap does while it fades.
test.use({ viewport: { width: 390, height: 760 }, hasTouch: true });

const addField = (page: Page) => page.getByRole('combobox', { name: 'Artikel hinzufügen' });
const itemSheet = (page: Page) => page.getByRole('dialog', { name: 'Artikel bearbeiten' });
const toastFor = (page: Page, item: string) =>
	page.locator('[data-sonner-toast]', { hasText: `„${item}“` });

async function middleOf(target: Locator): Promise<number> {
	const box = (await target.boundingBox())!;
	return box.x + box.width / 2;
}

/** Watches what a tap on the toast's Undo meets once the toast fades, which is
 *  over in 200ms: read in the page, on the toast's own change. Watching has
 *  begun when this resolves; the result reads what it met. */
async function watchFade(toast: Locator): Promise<() => Promise<string>> {
	const met = await toast.evaluateHandle((el) => {
		const seen = { what: '' };
		new MutationObserver(() => {
			if (seen.what || el.dataset.removed !== 'true') return;
			// Where the button is now: the toast was still sliding in before.
			const box = el.querySelector('[data-button]:not([data-cancel])')!.getBoundingClientRect();
			const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
			if (hit?.closest('[data-button]')) seen.what = 'its button';
			else seen.what = hit && el.contains(hit) ? 'the toast' : 'what lies below';
		}).observe(el, { attributes: true, attributeFilter: ['data-removed'] });
		return seen;
	});
	return () => met.evaluate((seen) => seen.what);
}

test('Edit in the add’s toast opens the new item, whose note is kept', async ({ page }) => {
	await registerAccount(page, 'Edda');
	await createList(page, 'Notizen');
	await openListView(page);
	await addItemByTyping(page, 'Brot');

	const toast = toastFor(page, 'Brot');
	await expect(toast.getByRole('button', { name: 'Rückgängig' })).toBeVisible();
	// In the middle of the page, which a classic scrollbar's gutter narrows.
	const [centre, column] = [await middleOf(toast), await middleOf(page.getByTestId('app-shell'))];
	expect(Math.abs(centre - column)).toBeLessThan(2);
	await toast.getByRole('button', { name: 'Bearbeiten' }).tap();
	await expect(itemSheet(page)).toBeVisible();
	await itemSheet(page).getByRole('textbox', { name: 'Notiz' }).fill('geschnitten');
	await page.keyboard.press('Escape');
	await expect(itemSheet(page)).toBeHidden();
	await expect(itemRow(page, 'Brot')).toContainText('geschnitten');
});

test('a second tap on Undo does nothing, and typing on frees what the toast covers', async ({
	page
}) => {
	await registerAccount(page, 'Doppel');
	await createList(page, 'Lang');
	await openListView(page);

	await addItemByTyping(page, 'Zucker');
	const undone = toastFor(page, 'Zucker');
	const undo = undone.getByRole('button', { name: 'Rückgängig' });
	await expect(undo).toBeVisible();
	const secondTap = await watchFade(undone);
	await undo.tap();
	await expect.poll(secondTap).toBe('the toast');
	await expect(itemRow(page, 'Zucker')).toHaveCount(0);

	await addItemByTyping(page, 'Senf');
	const typedOver = toastFor(page, 'Senf');
	await expect(typedOver).toBeVisible();
	const nextTap = await watchFade(typedOver);
	await addField(page).fill('Mil');
	await expect.poll(nextTap).toBe('what lies below');
});
