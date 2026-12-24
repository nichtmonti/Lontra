// A sheet and a confirmation opened over it are both bits-ui dialogs
// ([D-348]): the confirmation keeps Escape, taps and focus to itself, and
// both animate.
import { expect, test, type Locator, type Page } from './fixtures';
import {
	addItemByTyping,
	createList,
	itemRow,
	openListMenu,
	openListView,
	registerAccount,
	settled,
	showInviteLink
} from './helpers';

/** The share sheet, with a live link to reset. */
async function openShareSheet(page: Page, who: string): Promise<Locator> {
	await registerAccount(page, who);
	await createList(page, 'Stapel');
	await openListMenu(page);
	await page.getByRole('button', { name: 'Teilen & Mitglieder' }).click();
	// By its element: under the confirmation it leaves the accessibility tree.
	const sheet = page.locator('[data-slot="sheet-content"]', {
		has: page.locator('[data-dialog-title]', { hasText: 'Teilen & Mitglieder' })
	});
	await expect(sheet).toBeVisible();
	await showInviteLink(page);
	return sheet;
}

test('a confirmation over the sheet keeps Escape, taps and focus', async ({ page }) => {
	const sheet = await openShareSheet(page, 'Stack');

	await page.getByRole('button', { name: 'Neuer Link' }).click();
	const confirm = page.getByRole('alertdialog');
	await expect(confirm).toBeVisible();

	// Focus is in the confirmation, and Tab keeps it there.
	const focusInConfirm = () =>
		page.evaluate(() => !!document.activeElement?.closest('[role="alertdialog"]'));
	await expect.poll(focusInConfirm).toBe(true);
	for (let i = 0; i < 4; i++) {
		await page.keyboard.press('Tab');
		expect(await focusInConfirm()).toBe(true);
	}

	// A tap on the confirmation's own text closes nothing.
	await confirm.getByRole('heading').first().click();
	await expect(confirm).toBeVisible();
	await expect(sheet).toBeVisible();

	// Escape closes the confirmation only, then the sheet.
	await page.keyboard.press('Escape');
	await expect(confirm).toBeHidden();
	await expect(sheet).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(sheet).toBeHidden();
});

// bits-ui marks a dialog's state as data-state; parts keyed on data-open
// never animated at all. A confirmation stays mounted while it animates out,
// so it shows what it asked until it has left.
test('a confirmation, a sheet and their scrims animate in and out', async ({ page }) => {
	const sheet = await openShareSheet(page, 'Motion');
	// What runs on a part as it mounts or changes state, read off the element
	// as bits-ui reads it: an `animationstart` right after an `animationend`
	// on the same element is not always dispatched.
	await page.evaluate(() => {
		const w = window as unknown as { started: string[] };
		w.started = [];
		const note = (el: Element) => {
			const slot = (el as HTMLElement).dataset.slot;
			if (!slot) return;
			for (const a of el.getAnimations()) {
				w.started.push(`${slot} ${(a as CSSAnimation).animationName}`);
			}
		};
		new MutationObserver((records) => {
			for (const r of records) {
				if (r.type === 'attributes') note(r.target as Element);
				for (const n of Array.from(r.addedNodes)) {
					if (!(n instanceof Element)) continue;
					note(n);
					n.querySelectorAll('[data-slot]').forEach(note);
				}
			}
		}).observe(document.body, {
			subtree: true,
			childList: true,
			attributes: true,
			attributeFilter: ['data-state']
		});
	});
	const started = () => page.evaluate(() => (window as unknown as { started: string[] }).started);

	await page.getByRole('button', { name: 'Neuer Link' }).click();
	await expect
		.poll(started)
		.toEqual(expect.arrayContaining(['alert-dialog-content enter', 'alert-dialog-overlay enter']));
	// Closed once it has opened: closed mid-entrance, bits-ui drops it at once.
	await page
		.getByRole('alertdialog')
		.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished.catch(() => {}))));
	await page.keyboard.press('Escape');
	await expect
		.poll(started)
		.toEqual(expect.arrayContaining(['alert-dialog-content exit', 'alert-dialog-overlay exit']));
	await expect(page.getByRole('alertdialog')).toBeHidden();

	await page.keyboard.press('Escape');
	await expect
		.poll(started)
		.toEqual(expect.arrayContaining(['sheet-content exit', 'dialog-overlay exit']));
	await expect(sheet).toBeHidden();
});

// [D-372] Taps on or beside an open layer, by finger.
test.describe('stray taps', () => {
	test.use({ viewport: { width: 390, height: 760 }, hasTouch: true });

	const name = (page: Page, item: string) => itemRow(page, item).locator('.row-name');
	const itemSheet = (page: Page) => page.getByRole('dialog', { name: 'Artikel bearbeiten' });

	/** The middle of `target`, for a tap that goes to whatever lies on top there. */
	async function middle(target: Locator): Promise<[number, number]> {
		const box = (await target.boundingBox())!;
		return [box.x + box.width / 2, box.y + box.height / 2];
	}

	async function listWith(page: Page, who: string, items: string[]): Promise<void> {
		await registerAccount(page, who);
		await createList(page, 'Stapel');
		await openListView(page);
		for (const item of items) await addItemByTyping(page, item);
	}

	async function removeBySheet(page: Page, item: string): Promise<Locator> {
		await name(page, item).tap();
		await itemSheet(page)
			.getByRole('button', { name: /entfernen/i })
			.tap();
		await expect(itemSheet(page)).toBeHidden();
		const toast = page.locator('[data-sonner-toast]', { hasText: `„${item}“ entfernt` });
		await expect(toast).toBeVisible();
		return toast.getByRole('button', { name: 'Rückgängig', includeHidden: true });
	}

	test('the toast’s Undo works over an open sheet and beside a dialog, and closes neither', async ({
		page
	}) => {
		await listWith(page, 'Undine', ['Apfel', 'Brot']);

		let undo = await removeBySheet(page, 'Apfel');
		await name(page, 'Brot').tap();
		await expect(itemSheet(page)).toBeVisible();
		await settled(itemSheet(page));
		const aisle = page.getByTestId('detail-category');
		const before = (await aisle.textContent())!;
		await page.touchscreen.tap(...(await middle(undo)));
		await expect(name(page, 'Apfel')).toBeVisible();
		await expect(itemSheet(page)).toBeVisible();
		await expect(aisle).toHaveText(before);
		await page.keyboard.press('Escape');
		await expect(itemSheet(page)).toBeHidden();

		undo = await removeBySheet(page, 'Apfel');
		await page.getByTestId('list-menu').tap();
		await settled(page.locator('[data-slot="sheet-content"][data-state="open"]'));
		await page.getByRole('button', { name: 'Umbenennen' }).tap();
		const rename = page.getByRole('dialog', { name: 'Umbenennen' });
		await expect(rename).toBeVisible();
		// Past the opening's own guard, so this is the toast's.
		// eslint-disable-next-line playwright/no-wait-for-timeout -- a time, not a state, ends it
		await page.waitForTimeout(600);
		await page.touchscreen.tap(...(await middle(undo)));
		await expect(name(page, 'Apfel')).toBeVisible();
		await expect(rename).toBeVisible();
	});

	test('a double tap leaves the sheet or dialog it opened open; a later tap outside closes it', async ({
		page
	}) => {
		await listWith(page, 'Dora', ['Apfel']);

		const doubleTap = async (target: Locator) => {
			const at = await middle(target);
			// The second is sent on time, not once the page is done with the first:
			// on a busy machine that made it a later tap, which does close.
			await Promise.all([
				page.touchscreen.tap(...at),
				// eslint-disable-next-line playwright/no-wait-for-timeout -- the gap between a finger's two taps
				page.waitForTimeout(120).then(() => page.touchscreen.tap(...at))
			]);
			// eslint-disable-next-line playwright/no-wait-for-timeout -- the absence below needs its window ([D-342])
			await page.waitForTimeout(700);
		};

		await doubleTap(name(page, 'Apfel'));
		await expect(itemSheet(page)).toHaveAttribute('data-state', 'open');
		await page.touchscreen.tap(195, 20);
		await expect(itemSheet(page)).toBeHidden();

		await page.getByTestId('list-menu').tap();
		const row = page.getByRole('button', { name: 'Umbenennen' });
		await expect(row).toBeVisible();
		await settled(page.locator('[data-slot="sheet-content"]'));
		await doubleTap(row);
		const rename = page.getByRole('dialog', { name: 'Umbenennen' });
		await expect(rename).toHaveAttribute('data-state', 'open');
		await page.touchscreen.tap(195, 20);
		await expect(rename).toBeHidden();
	});
});
