import { expect, test } from './fixtures';
import {
	addItemByTyping,
	createList,
	openListView,
	openShopView,
	registerAccount,
	reloadInPage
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

// [D-381] An item out of stock keeps its aisle; what was ticked beside it goes
// with the next tick elsewhere, unseen: the tile tapped stays where it is, in a
// browser that anchors the scroll position and in one that does not.
for (const anchors of [true, false]) {
	test(`ticked items beside a missing one go once out of sight, scroll anchoring ${anchors ? 'on' : 'off'}`, async ({
		page
	}) => {
		await page.setViewportSize({ width: 360, height: 420 });
		// As in WebKit, where nothing is anchored.
		if (!anchors)
			await page.addInitScript(() => {
				addEventListener('DOMContentLoaded', () => {
					document.documentElement.style.setProperty('overflow-anchor', 'none');
				});
			});
		await registerAccount(page, 'Runa');
		await createList(page, 'Markt');
		await openListView(page);
		const fruit = ['Apfel', 'Banane', 'Birne', 'Orange', 'Kiwi', 'Mango'];
		const rest = ['Brot', 'Milch', 'Butter', 'Reis', 'Nudeln', 'Zahnpasta', 'Shampoo'];
		for (const name of [...fruit, ...rest]) await addItemByTyping(page, name);
		await openShopView(page);

		const aisle = page.locator('.aisle').filter({ hasText: 'Mango' });
		for (const name of fruit.slice(0, 5))
			await aisle.getByRole('button', { name: `${name}, abhaken` }).tap();
		await expect(aisle.getByRole('button', { name: /wieder auf die Liste$/ })).toHaveCount(5);

		const next = page.getByRole('button', { name: 'Shampoo, abhaken' });
		await next.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
		await expect(aisle).not.toBeInViewport();
		await next.evaluate((el) => {
			const at = el.getBoundingClientRect().top;
			const seen = { off: 0, frames: 0 };
			Object.assign(window, { seen });
			const look = () => {
				seen.off = Math.max(seen.off, Math.abs(el.getBoundingClientRect().top - at));
				seen.frames++;
				requestAnimationFrame(look);
			};
			requestAnimationFrame(look);
		});
		// Where a tap does not take the focus (Safari), it was on a tile that goes.
		await aisle
			.getByRole('button', { name: 'Kiwi, wieder auf die Liste' })
			.evaluate((el: HTMLElement) => {
				el.focus({ preventScroll: true });
				addEventListener('mousedown', (event) => event.preventDefault(), { once: true });
			});
		await next.tap();
		await expect(aisle.getByRole('button', { name: /wieder auf die Liste$/ })).toHaveCount(0);
		await expect(page.locator(':focus')).toHaveAccessibleName(/^Shampoo/);
		await expect(aisle.getByRole('button', { name: 'Mango, abhaken' })).toHaveCount(1);
		await expect(page.getByTestId('done-row')).toHaveCount(5);
		await expect(page.getByRole('button', { name: 'Shampoo, wieder auf die Liste' })).toBeVisible();
		// Watched for longer than a tile's slide.
		const frames = () =>
			page.evaluate(() => (window as unknown as { seen: { off: number; frames: number } }).seen);
		const { frames: from } = await frames();
		await expect.poll(async () => (await frames()).frames - from).toBeGreaterThan(30);
		expect((await frames()).off).toBeLessThan(1);
	});
}

// [D-377] The top of a finished aisle is often scrolled out by its last tick.
// What follows closes up to the bar and not past it, for a finger, for a
// keyboard and with motion off, in a browser that anchors the scroll position
// and in one that does not.
for (const [how, anchors] of [
	['a finger', true],
	['a finger', false],
	['a keyboard', false],
	['reduced motion', false]
] as const) {
	test(`the aisle after a finished one stays in sight, with ${how}, scroll anchoring ${anchors ? 'on' : 'off'}`, async ({
		page
	}) => {
		await page.setViewportSize({ width: 360, height: 420 });
		if (how === 'reduced motion') await page.emulateMedia({ reducedMotion: 'reduce' });
		if (!anchors)
			await page.addInitScript(() => {
				addEventListener('DOMContentLoaded', () => {
					document.documentElement.style.setProperty('overflow-anchor', 'none');
				});
			});
		await registerAccount(page, 'Runa');
		await createList(page, 'Markt');
		await openListView(page);
		const fruit = ['Apfel', 'Banane', 'Birne', 'Orange', 'Kiwi', 'Mango', 'Ananas', 'Traube'];
		const rest = ['Brot', 'Milch', 'Butter', 'Reis', 'Nudeln', 'Zahnpasta', 'Shampoo'];
		for (const name of [...fruit, 'Zitrone', 'Gurke', 'Tomate', 'Zwiebel', ...rest])
			await addItemByTyping(page, name);
		await openShopView(page);

		const aisle = page.locator('.aisle').filter({ hasText: 'Mango' });
		const open = aisle.getByRole('button', { name: /, abhaken$/ });
		for (let left = 11; left > 0; left--) {
			await open.first().tap();
			await expect(open).toHaveCount(left);
		}
		await open.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
		expect((await aisle.boundingBox())!.y).toBeLessThan(0);
		const bread = page.getByRole('button', { name: 'Brot, abhaken' });
		if (how === 'a keyboard') {
			await page.keyboard.press('Tab');
			await open.focus();
			await page.keyboard.press('Enter');
		} else await open.tap();

		await expect(aisle).toHaveCount(0, { timeout: 15_000 });
		await expect(bread).toBeFocused();
		await expect(bread).toBeInViewport({ ratio: 1 });
		// And not under the header held at the top.
		const covered = await bread.evaluate((el) => {
			const { x, y, width, height } = el.getBoundingClientRect();
			return document.elementFromPoint(x + width / 2, y + height / 2) !== el;
		});
		expect(covered).toBe(false);
	});
}

// A tile that slides refuses taps while it does ([D-213]), so a tile is drawn once
// its width is known, never drawn and then moved. After a reload the items are
// there before the shop is, the case that drew them first.
test('the shop opens with its tiles in place', async ({ page }) => {
	await page.addInitScript(() => {
		new MutationObserver((changes) => {
			if (changes.some(({ target }) => (target as Element).matches('.tile-wrap')))
				document.documentElement.dataset.tileResized = '';
		}).observe(document, { subtree: true, attributes: true, attributeFilter: ['style'] });
	});
	await registerAccount(page, 'Runa');
	await createList(page, 'Markt');
	await openListView(page);
	for (const name of ['Milch', 'Butter']) await addItemByTyping(page, name);
	await openShopView(page);
	await reloadInPage(page);

	const top = async (name: string) =>
		(await page.getByRole('button', { name: `${name}, abhaken` }).boundingBox())!.y;
	await expect.poll(async () => (await top('Milch')) - (await top('Butter'))).toBe(0);
	await expect(page.locator('html')).not.toHaveAttribute('data-tile-resized');
});

// [D-378] On a wide window the aisles stand side by side. One that folds away
// moves the cards under it and no others.
test.describe('on a laptop', () => {
	test.use({ viewport: { width: 1280, height: 800 }, hasTouch: false });

	test('a finished aisle leaves the other columns where they are', async ({ page }) => {
		await registerAccount(page, 'Runa');
		await createList(page, 'Markt');
		await openListView(page);
		for (const name of ['Banane', 'Brot', 'Milch', 'Reis']) await addItemByTyping(page, name);
		await openShopView(page);

		const aisles = page.locator('.aisle');
		await expect(aisles).toHaveCount(4);
		const box = async (name: string) => (await aisles.filter({ hasText: name }).boundingBox())!;
		const [banana, bread, milk, rice] = [
			await box('Banane'),
			await box('Brot'),
			await box('Milch'),
			await box('Reis')
		];
		expect(bread.y).toBe(banana.y);
		expect(milk.y).toBe(banana.y);
		expect(bread.x).toBeGreaterThanOrEqual(banana.x + banana.width);
		expect(milk.x).toBeGreaterThanOrEqual(bread.x + bread.width);
		// The fourth starts the next round, under the first.
		expect(rice.x).toBe(banana.x);
		expect(rice.y).toBeGreaterThanOrEqual(banana.y + banana.height);

		await page.getByRole('button', { name: 'Banane, abhaken' }).click();
		await expect(aisles).toHaveCount(3);
		// Its column closes up; the others have not moved.
		await expect.poll(async () => (await box('Reis')).y).toBe(banana.y);
		expect((await box('Reis')).x).toBe(banana.x);
		expect(await box('Brot')).toEqual(bread);
		expect(await box('Milch')).toEqual(milk);
	});

	// [D-377] The focus of an aisle that leaves goes to the next, which may be at
	// the top of another column: a keyboard sees it there.
	test('the focus a leaving aisle hands on is on the screen', async ({ page }) => {
		await page.setViewportSize({ width: 1280, height: 300 });
		await registerAccount(page, 'Runa');
		await createList(page, 'Markt');
		await openListView(page);
		// A first aisle tall enough for the page to scroll.
		const fruit = ['Apfel', 'Banane', 'Birne', 'Orange', 'Kiwi', 'Mango', 'Ananas', 'Traube'];
		for (const name of [...fruit, 'Brot', 'Milch', 'Reis']) await addItemByTyping(page, name);
		await openShopView(page);

		const rice = page.getByRole('button', { name: 'Reis, abhaken' });
		const milk = page.getByRole('button', { name: 'Milch, abhaken' });
		// Under the bread, so the last of its column; the next is the third column's first.
		await page.keyboard.press('Tab');
		await rice.focus();
		await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
		await expect(milk).not.toBeInViewport();
		await page.keyboard.press('Enter');
		await expect(milk).toBeFocused({ timeout: 15_000 });
		await expect(milk).toBeInViewport({ ratio: 1 });
		// And not under the bar at the top.
		const covered = await milk.evaluate((el) => {
			const { x, y, width, height } = el.getBoundingClientRect();
			return document.elementFromPoint(x + width / 2, y + height / 2) !== el;
		});
		expect(covered).toBe(false);
	});

	test('an aisle told to stay still does after the window changes its columns', async ({
		page
	}) => {
		await registerAccount(page, 'Runa');
		await createList(page, 'Markt');
		await openListView(page);
		for (const name of ['Banane', 'Brot']) await addItemByTyping(page, name);
		await openShopView(page);

		await page.getByRole('button', { name: 'Banane, abhaken' }).click();
		await page.getByRole('button', { name: /^Nicht ausblenden/ }).click();
		await page.setViewportSize({ width: 768, height: 1024 });
		await expect(page.locator('.aisle-column')).toHaveCount(2);
		await expect(page.locator('.aisle')).toHaveCount(2);
		await expect(page.getByRole('button', { name: /^Ausblenden/ })).toBeVisible();
	});
});
