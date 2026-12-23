import { expect, test } from './fixtures';
import {
	addItemByTyping,
	createList,
	openListView,
	openShopView,
	registerAccount
} from './helpers';

// [D-377] A ticked item keeps its place; a finished aisle says where it goes,
// counts down and folds away, or stays when told to. On the narrowest phone,
// where its header has the least room.
test.use({ viewport: { width: 360, height: 760 }, hasTouch: true });

test('a finished aisle counts down, can be kept, and goes to „Erledigt“', async ({ page }) => {
	await registerAccount(page, 'Runa');
	await createList(page, 'Markt');
	await openListView(page);
	for (const name of ['Milch', 'Butter', 'Brot']) await addItemByTyping(page, name);
	await openShopView(page);

	const aisle = page.locator('.aisle').filter({ hasText: 'Butter' });
	const head = aisle.locator('.cat-head');
	const done = page.getByTestId('done-row');
	const height = (await head.boundingBox())!.height;

	await aisle.getByRole('button', { name: 'Milch, abhaken' }).tap();
	await expect(aisle.getByRole('button', { name: 'Milch, wieder auf die Liste' })).toBeVisible();
	await aisle.getByRole('button', { name: 'Butter, abhaken' }).tap();
	const keep = aisle.getByRole('button', { name: /^Nicht ausblenden/ });
	await expect(keep).toBeVisible();
	await expect(head).toContainText('Geht zu „Erledigt“');
	// The header changes its words, not its size: nothing under it moves.
	expect((await head.boundingBox())!.height).toBe(height);
	expect(await head.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
	await expect(done).toHaveCount(0);

	// Kept, it stays past the countdown.
	await keep.tap();
	await expect(aisle.getByRole('button', { name: /^Ausblenden/ })).toBeVisible();
	// eslint-disable-next-line playwright/no-wait-for-timeout -- the absence below needs its window ([D-342])
	await page.waitForTimeout(6000);
	await expect(done).toHaveCount(0);

	// Put back and ticked again, they finish it anew, and this time it goes. In
	// turn, since a second tap on one spot at once is a slip ([D-213]).
	await aisle.getByRole('button', { name: 'Milch, wieder auf die Liste' }).tap();
	await aisle.getByRole('button', { name: 'Butter, wieder auf die Liste' }).tap();
	await aisle.getByRole('button', { name: 'Milch, abhaken' }).tap();
	await aisle.getByRole('button', { name: 'Butter, abhaken' }).tap();
	await expect(done).toHaveCount(2);
	await expect(aisle).toHaveCount(0);
	await expect(page.getByRole('button', { name: 'Brot, abhaken' })).toBeVisible();
});
