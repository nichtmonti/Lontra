import { expect, test } from './fixtures';
import { addItemByTyping, createList, openListView, storedMeta, registerAccount } from './helpers';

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

// The first list opened after a long pause settles the view, so one that is
// only under a resting pointer or a scrolling finger must not.
test('a list touched but not opened leaves the view to the one that is', async ({ page }) => {
	await registerAccount(page, 'Nora');
	await createList(page, 'Party');
	await page.getByRole('button', { name: 'Zurück' }).click();
	await createList(page, 'Einkauf');
	await openListView(page);
	await addItemByTyping(page, 'Brot');
	await page.getByRole('button', { name: 'Zurück' }).click();
	const card = page.getByRole('link', { name: 'Einkauf öffnen' });
	await expect(card).toBeVisible();

	const left = Date.now() - 4 * 60 * 60 * 1000;
	await page.evaluate(async (value) => {
		const db = await new Promise<IDBDatabase>((resolve, reject) => {
			const req = indexedDB.open('einkaufsliste_sync');
			req.onsuccess = () => resolve(req.result);
			req.onerror = () => reject(req.error);
		});
		await new Promise<void>((resolve, reject) => {
			const tx = db.transaction('meta', 'readwrite');
			tx.objectStore('meta').put({ key: 'left_at', value });
			tx.oncomplete = () => resolve();
			tx.onerror = () => reject(tx.error);
		});
		db.close();
	}, left);

	await card.hover();
	await card.dispatchEvent('touchstart');
	// eslint-disable-next-line playwright/no-wait-for-timeout -- the absence below needs its window ([D-342])
	await page.waitForTimeout(1000);
	expect(await storedMeta(page, 'left_at')).toBe(left);

	await page.getByRole('link', { name: 'Party öffnen' }).click();
	await expect(page.getByRole('combobox')).toBeVisible();
	await expect.poll(() => storedMeta(page, 'left_at')).toBeNull();
});
