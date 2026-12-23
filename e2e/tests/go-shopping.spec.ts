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
