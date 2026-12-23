import { expect, test } from './fixtures';
import { addItemByTyping, createList, openListView, registerAccount } from './helpers';

// [D-374] The way from editing a list to checking it off, on a phone.
test.use({ viewport: { width: 390, height: 760 }, hasTouch: true });

test('„Einkaufen gehen“ leads from the rows to the tiles', async ({ page }) => {
	await registerAccount(page, 'Nora');
	await createList(page, 'Neu');
	await openListView(page);
	await expect(page.getByRole('button', { name: 'Einkaufen gehen' })).toBeHidden();
	await addItemByTyping(page, 'Brot');

	await page.getByRole('button', { name: 'Einkaufen gehen' }).tap();
	const shop = page.locator('.shop-view');
	await expect(shop).toBeFocused();
	await expect(shop.getByRole('button', { name: 'Brot, abhaken' })).toBeVisible();
});

test('the message stands in the middle of a wide window too', async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 });
	await registerAccount(page, 'Nora');
	await createList(page, 'Neu');
	await openListView(page);
	await addItemByTyping(page, 'Brot');
	const toast = page.locator('[data-sonner-toast]');
	await expect(toast).toBeVisible();
	const off = await toast.evaluate((el) => {
		const box = el.getBoundingClientRect();
		const list = el.parentElement!.getBoundingClientRect();
		return Math.abs(box.left + box.width / 2 - (list.left + list.width / 2));
	});
	expect(off).toBeLessThan(1);
});
