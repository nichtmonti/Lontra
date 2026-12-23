import { chromium, expect, test, type Locator, type Page } from './fixtures';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { DEVICE } from '../devices';
import { aimCamera, installCamera } from './camera';
import {
	addItemByTyping,
	createList,
	FAKE_BARCODE,
	openListView,
	openShopView,
	registerAccount,
	shareListWith,
	showInviteLink,
	stubBarcodeLookup
} from './helpers';

// Layout contract regression gate.
//
// THE CONTRACT (the centered column, docs/internals/design.md 4.1):
//   1. The centered app column (.app-shell) has the SAME width regardless of
//      locale, viewport height, or page. A classic viewport scrollbar appears
//      only when content crosses the viewport height (German more often than
//      English) and steals ~15px from the column; `scrollbar-gutter: stable`
//      reserves that space up front. The spec forces scrollbars on (headless
//      Chromium hides them by default) and uses an 800px-wide viewport — below
//      --app-max (1376px) + scrollbar width — so a scrollbar appearing would
//      actually change the column's size. The assertion decomposes into the
//      rule (scrollbar-gutter: stable computed) plus scrolling-state width
//      equality.
//   2. No horizontal overflow: document.scrollingElement.scrollWidth ===
//      clientWidth on every page.
//   3. An open Sheet has nothing that scrolls inside it: a
//      nested overflow-y container scrolls independently of the sheet and
//      breaks the single-scroller model the sheet's focus trap assumes.
//
// E2E_DIAG=1 makes the width test print every sample with console.table,
// attach them as width-samples.json, and screenshot the settings screen in
// both locales to test-results/layout-invariants/. Off by default: nothing
// asserts on them.

const DIAG = !!process.env.E2E_DIAG;
const SHOT_DIR = path.join('test-results', 'layout-invariants');

interface Sample {
	locale: 'de' | 'en';
	route: string;
	height: number;
	innerWidth: number;
	clientWidth: number;
	shellWidth: number;
	scrollWidth: number;
	scrollbarPx: number;
	gutter: string;
}

/** The five numbers that describe the column at one moment. */
async function measure(page: Page): Promise<Omit<Sample, 'locale' | 'route' | 'height'>> {
	return page.evaluate(() => ({
		innerWidth: window.innerWidth,
		clientWidth: document.documentElement.clientWidth,
		shellWidth: document.querySelector('.app-shell')!.getBoundingClientRect().width,
		scrollWidth: document.scrollingElement!.scrollWidth,
		scrollbarPx: window.innerWidth - document.documentElement.clientWidth,
		gutter: getComputedStyle(document.documentElement).scrollbarGutter
	}));
}

// Chromium only: it launches its own Chromium to show scrollbars, so in the
// Firefox project it would run the same check again.
test(
	'the app column width is invariant across locales, pages and viewport heights',
	{
		tag: '@chromium'
	},
	async () => {
		// Headless Chromium hides scrollbars by default (Playwright adds
		// --hide-scrollbars), which erases the exact mechanism this spec exists to
		// catch: the classic scrollbar stealing layout width when it appears. Force
		// them back on. (The second test in this file keeps the normal fixture —
		// overflow counting does not care whether scrollbars are painted.)
		const browser = await chromium.launch({ ignoreDefaultArgs: ['--hide-scrollbars'] });
		try {
			// 18 full app boots (3 heights × 3 pages × 2 locales) — the
			// same budget visual-gate.spec.ts needs for its screen walk.
			test.setTimeout(120_000);
			if (DIAG) mkdirSync(SHOT_DIR, { recursive: true });

			const context = await browser.newContext({
				locale: 'de-DE',
				viewport: { width: 800, height: 640 }
			});
			const page = await context.newPage();

			await registerAccount(page, 'Layoutde');
			const listUrl = await createList(page, 'Layoutprobe');

			const samples: Sample[] = [];
			// Viewport width 800: BELOW --app-max (1376px) + a classic scrollbar (~15px),
			// so the shell is not width-capped and the scrollbar's appearance actually
			// changes the column size (800 vs ~785px). At desktop widths the shell is
			// capped either way and only shifts — which is the same defect's visible
			// symptom, but not measurable as width.
			const heights = [640, 900, 1200];
			const routes = [listUrl, '/', '/settings'];

			async function collect(locale: 'de' | 'en'): Promise<void> {
				for (const height of heights) {
					await page.setViewportSize({ width: 800, height });
					for (const route of routes) {
						await page.goto(route);
						// The shell pads the body bottom and uses min-block-size: 100dvh;
						// measure only once the route itself has rendered: the shell is
						// there before it, and a loading placeholder is no layout.
						if (route === listUrl) {
							await expect(
								page.getByRole('button', { name: 'Layoutprobe', exact: true })
							).toBeVisible();
						} else if (route === '/') {
							await expect(page.getByRole('link', { name: /Layoutprobe/ })).toBeVisible();
						}
						await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
						// Settings is this sweep's page that scrolls, at 640px; since
						// [D-269] it is short enough that it does so only once its last
						// group and foot have rendered.
						if (route === '/settings') await expect(page.getByTestId('app-version')).toBeVisible();
						samples.push({ locale, route, height, ...(await measure(page)) });
					}
				}
			}

			// German first: the context above is created with locale 'de-DE'.
			await collect('de');

			// Flip to English from settings and wait for the remount: the app re-keys
			// the whole subtree on a locale switch ({#key $localePref} in
			// +layout.svelte), so the English settings heading is the remount-complete
			// signal.
			await page.goto('/settings');
			await page.getByTestId('settings-locale').getByRole('radio', { name: 'English' }).click();
			await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
			await collect('en');

			if (DIAG) {
				console.table(samples);
				await test.info().attach('width-samples.json', {
					body: JSON.stringify(samples, null, 2),
					contentType: 'application/json'
				});
				// The settings screen in both locales at height 900 — a scrollbar-width
				// delta shows in the column edge.
				await page.setViewportSize({ width: 800, height: 900 });
				await page.goto('/settings');
				await expect(page.locator('.app-shell')).toBeVisible();
				await page.screenshot({ path: path.join(SHOT_DIR, 'settings-en.png'), fullPage: true });
				await page.getByTestId('settings-locale').getByRole('radio', { name: 'Deutsch' }).click();
				await expect(page.getByRole('heading', { level: 1, name: 'Einstellungen' })).toBeVisible();
				await expect(page.locator('.app-shell')).toBeVisible();
				await page.screenshot({ path: path.join(SHOT_DIR, 'settings-de.png'), fullPage: true });
			}

			// WHY the width-invariance contract is asserted this way: headless
			// Chromium's shell does not reserve the root gutter consistently across
			// navigations — with `scrollbar-gutter: stable` computed on every page,
			// documentElement.clientWidth can flip between 800 and 785 between loads
			// while the shell keeps the width it laid out with. A cross-sample width
			// equality over non-scrolling pages therefore flaps in this environment
			// even with the rule in place. The computed rule plus scrolling-state
			// consistency is the non-flaky form of the gate here.

			// CONTRACT 1: the fix is installed. Computed style is the one thing this
			// headless environment reports consistently (see the comment above for why
			// the LAYOUT-level reservation is not asserted here).
			for (const s of samples) {
				expect(
					s.gutter,
					`scrollbar-gutter: stable must be in effect (${s.route}, ${s.locale}, h=${s.height})`
				).toBe('stable');
			}

			// CONTRACT 2: no horizontal overflow — scrollWidth may be SMALLER than
			// clientWidth (a centered column narrower than the viewport is fine), it
			// must never be larger.
			for (const s of samples) {
				expect(
					s.scrollWidth,
					`no horizontal overflow on ${s.route} (${s.locale}, h=${s.height})`
				).toBeLessThanOrEqual(s.clientWidth);
			}

			// CONTRACT 3: every sample where a classic scrollbar is actually present
			// (scrollbarPx > 0 → the content scrolled) must lay the column out at the
			// SAME width. This pins the scrollbar-state consistency without depending
			// on the flaky reservation.
			const scrolling = samples.filter((s) => s.scrollbarPx > 0);
			expect(scrolling.length, 'the sweep must include scrolling samples').toBeGreaterThan(0);
			const scrollWidths = new Set(scrolling.map((s) => Math.round(s.shellWidth)));
			expect(
				scrollWidths.size,
				`scrolling pages must share one column width — got ${[...scrollWidths].join(', ')}px`
			).toBe(1);
		} finally {
			await browser.close();
		}
	}
);

test('the item detail sheet fits a phone without scrolling', async ({ page }) => {
	// An iPhone 17 in portrait. The sheet is compact on purpose: name and
	// quantity share a row, the labels ride as placeholders, and the aisles are
	// an icon grid. So every field and every seeded aisle is on screen at once.
	await page.setViewportSize(DEVICE.iphone17.viewport);
	await registerAccount(page, 'Layoutde');
	await createList(page, 'Layoutprobe');
	await openListView(page);
	await addItemByTyping(page, 'LayoutMilch');

	// Open the detail sheet the keyboard way (a11y-manual.spec.ts): focus the
	// add bar, Tab until a row name button has focus, then Enter.
	await page.getByRole('combobox', { name: 'Artikel hinzufügen' }).focus();
	let focused = '';
	for (let i = 0; i < 30; i++) {
		await page.keyboard.press('Tab');
		focused = await page.evaluate(() => {
			const el = document.activeElement;
			return el ? `${el.tagName}.${el.className}` : '';
		});
		if (focused.includes('row-name')) break;
	}
	expect(focused, 'Tab should reach a row name button').toContain('row-name');
	await page.keyboard.press('Enter');

	const sheet = page.locator('[data-slot="sheet-content"]');
	await expect(sheet).toBeVisible();
	await expect(sheet.getByRole('radio')).toHaveCount(21);

	// Nothing inside the open sheet scrolls: no nested overflow-y container
	// scrolling on its own, apart from the sheet, and no scrolling .sheet-body
	// either. Only elements that can actually scroll count (overflow-y
	// auto/scroll AND overflowing content).
	const scrollables = await sheet.evaluate((el) => {
		const els = Array.from(el.querySelectorAll<HTMLElement>('*')).filter((e) => {
			const s = getComputedStyle(e);
			return (
				(s.overflowY === 'auto' || s.overflowY === 'scroll') && e.scrollHeight > e.clientHeight
			);
		});
		return els.map((e) => `${e.tagName}.${String(e.className).split(' ').join('.')}`);
	});
	expect(scrollables, 'every field and every aisle must be visible without scrolling').toEqual([]);

	await page.keyboard.press('Escape');
	await expect(sheet).toHaveCount(0);
});

test('typing into a sheet field scrolled out of view brings back the whole field', async ({
	page
}) => {
	// A 360px Android phone's screen above its keyboard, where the item sheet
	// scrolls. The browser scrolls back only to the caret's line; the field's
	// edge and focus ring must come too.
	const phone = DEVICE.galaxyS26;
	await page.setViewportSize({
		width: phone.browser.width,
		height: phone.browser.height - phone.keyboardHeight
	});
	await registerAccount(page, 'Layoutreveal');
	await createList(page, 'Layoutprobe');
	await openListView(page);
	await addItemByTyping(page, 'LayoutMilch');
	await page.locator('[data-testid="row"] .row-name').first().click();
	const sheet = page.getByRole('dialog', { name: 'Artikel bearbeiten' });
	const body = sheet.locator('.sheet-body');
	const field = sheet.locator('#detail-name');
	await field.focus();
	await page.keyboard.press('End');
	await body.evaluate((el) => {
		el.scrollTop = el.scrollHeight;
	});
	const scrolledAway = await body.evaluate((el) => el.scrollTop);
	expect(scrolledAway, 'the sheet scrolls on this phone').toBeGreaterThan(0);

	await page.keyboard.type('x');
	await expect(field).toHaveValue(/x$/);
	const gap = await body.evaluate((el) => {
		const port = el.getBoundingClientRect().top + el.clientTop;
		const ring = 4; // outline 2px, offset 2px (app.css :focus-visible)
		return document.activeElement!.getBoundingClientRect().top - ring - port;
	});
	expect(gap, 'the focused field and its ring show below the sheet head').toBeGreaterThanOrEqual(0);
});

test('name, quantity and note keep their sizes in both views ([D-275], [D-377])', async ({
	page
}) => {
	await registerAccount(page, 'Densite');
	await createList(page, 'Rasterprobe');
	await openListView(page);
	await addItemByTyping(page, 'Spülmaschinentabs Classic');
	await page
		.getByTestId('row')
		.first()
		.getByRole('button', { name: 'Spülmaschinentabs Classic', exact: true })
		.click();
	await page.getByPlaceholder('z. B. nur Marke X').fill('die grossen');
	// The sheet has no Save button — closing it flushes the draft
	// (commit-on-close). The flush is fire-and-forget, so wait for the
	// note to land where the list row shows it before moving on.
	await page.keyboard.press('Escape');
	await expect(page.getByTestId('row').filter({ hasText: 'die grossen' })).toBeVisible();
	await page.getByTestId('row').first().getByRole('button', { name: 'Menge hinzufügen' }).click();
	await page.keyboard.type('1 Packung');
	await page.keyboard.press('Enter');

	// Only wide planning rows raise the two smaller tiers ([D-275]).
	const row = page.getByTestId('row').first();
	await page.setViewportSize(DEVICE.galaxyS26.viewport);
	await expect(row.locator('.qty-set')).toHaveCSS('font-size', '13.5px');
	await expect(row.getByText('die grossen')).toHaveCSS('font-size', '12px');
	await page.setViewportSize(DEVICE.ipadMiniPortrait.viewport);
	await expect(row.locator('.qty-set')).toHaveCSS('font-size', '14px');
	await expect(row.getByText('die grossen')).toHaveCSS('font-size', '13px');

	await openShopView(page);
	const shopTile = page.getByTestId('tile');
	await expect(shopTile.locator('.tile-name')).toHaveCSS('font-size', '16px');
	await expect(shopTile.locator('.qty')).toHaveCSS('font-size', '17px');
	await expect(shopTile.locator('.tile-note')).toHaveCSS('font-size', '12px');
});

test('the list density renders check-off rows with the note back [D-83, D-313]', async ({
	page
}) => {
	// Unlike the token assertions above, the row SHAPE is markup chosen from
	// the pref store (ShopView's one derived), so this drives the REAL control
	// — the sort menu's „Anzeige" choice ([D-271]) — not the root attribute.
	await registerAccount(page, 'Liste');
	await createList(page, 'Listenprobe');
	await openListView(page);
	await addItemByTyping(page, 'Spülmaschinentabs Classic');
	await page
		.getByTestId('row')
		.first()
		.getByRole('button', { name: 'Spülmaschinentabs Classic', exact: true })
		.click();
	await page.getByPlaceholder('z. B. nur Marke X').fill('die grossen');
	// Esc closes + flushes; the row carrying the note is
	// the signal that the commit landed.
	await page.keyboard.press('Escape');
	await expect(page.getByTestId('row').filter({ hasText: 'die grossen' })).toBeVisible();
	await openShopView(page);

	await page.getByTestId('item-sort').click();
	// Choosing closes the menu.
	await page.getByRole('menuitemradio', { name: 'Liste' }).click();

	const read = () =>
		page.evaluate(() => {
			const tile = document.querySelector<HTMLElement>('[data-testid="tile"]');
			if (!tile) throw new Error('no tile rendered');
			const name = tile.querySelector<HTMLElement>('.tile-name');
			const note = tile.querySelector<HTMLElement>('.tile-note');
			const grid = tile.closest<HTMLElement>('.grid');
			if (!name || !grid) throw new Error('tile structure missing');
			return {
				rowShape: tile.classList.contains('row'),
				// The row shape keeps the note on its single line.
				noteDisplayed: note ? getComputedStyle(note).display !== 'none' : false,
				nameSingleLine: getComputedStyle(name).whiteSpace === 'nowrap',
				// One full-width column, with no aisle grids.
				columns: getComputedStyle(grid).gridTemplateColumns.split(' ').length
			};
		});

	await expect(async () => {
		const state = await read();
		expect(state.rowShape).toBe(true);
		expect(state.noteDisplayed).toBe(true);
		expect(state.nameSingleLine).toBe(true);
		expect(state.columns).toBe(1);
		// toPass ignores the expect timeout and defaults to none: without one, a
		// failure surfaced only as the test's own timeout.
	}).toPass({ timeout: 30_000 });
});

/** Waits until a sheet's slide-in has finished, so its box is where it rests. */
async function settled(sheet: Locator): Promise<void> {
	await sheet.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
}

/** The darkest channel value in a strip of the page: a drawn rule is darker
 *  than the sheet's surface around it. */
async function darkest(page: Page, clip: { x: number; y: number; width: number; height: number }) {
	const { data } = await sharp(await page.screenshot({ clip }))
		.raw()
		.toBuffer({ resolveWithObject: true });
	return Math.min(...data);
}

// A tablet (iPadOS's regular width and height, [D-359]) gets the iPad's
// layout: sheets are cards, the home's actions a row, the list's view tabs
// centred. A phone held landscape is as wide but not as tall, and keeps the
// phone's.
test('an iPad mini held landscape lays out as a tablet, a phone held landscape as a phone', async ({
	page
}) => {
	await page.setViewportSize(DEVICE.ipadMiniLandscape.viewport);
	await registerAccount(page, 'Layoutipad');
	await createList(page, 'Layoutprobe');

	// The view tabs: a phone's tab width each, centred on the bar.
	const toggle = page.getByTestId('view-toggle');
	const bar = (await toggle.boundingBox())!;
	const shop = (await page.getByTestId('view-toggle-shop').boundingBox())!;
	const list = (await page.getByTestId('view-toggle-list').boundingBox())!;
	expect(shop.width).toBeLessThanOrEqual(176.5);
	expect(Math.abs(shop.x - bar.x - (bar.x + bar.width - list.x - list.width))).toBeLessThan(1);

	// The share sheet: a 540px card, centred across the column, its top at
	// --sheet-top (10dvh). The column, not the viewport: Chromium reserves the scrollbar gutter
	// (`scrollbar-gutter: stable`) even with its scrollbars hidden, and the
	// card and the column share what is left.
	const column = async () => (await page.locator('.app-shell').boundingBox())!;
	await page.getByTestId('list-menu').click();
	await page.getByRole('button', { name: 'Teilen & Mitglieder' }).click();
	// By its name: the list's ⋮ is a sheet too, on its way out.
	const sheet = page.getByRole('dialog', { name: 'Teilen & Mitglieder' });
	await expect(sheet).toBeVisible();
	await settled(sheet);
	const card = (await sheet.boundingBox())!;
	expect(card.width).toBe(540);
	const shell = await column();
	expect(Math.abs(card.x + card.width / 2 - (shell.x + shell.width / 2))).toBeLessThan(1);
	expect(Math.abs(card.y - 74.4)).toBeLessThan(1);

	// The roster's rule ends where the sheet's content does (its ✕), not in
	// the slack the flush rows reach into: the strip right of the content
	// edge is surface, the strip left of it is rule.
	const roster = (await sheet.locator('.roster').boundingBox())!;
	const edge = Math.round(card.x + card.width - 16);
	const ruleY = Math.floor(roster.y + roster.height - 1);
	const inside = await darkest(page, { x: edge - 6, y: ruleY, width: 6, height: 1 });
	const outside = await darkest(page, { x: edge, y: ruleY, width: 6, height: 1 });
	const surface = await darkest(page, { x: edge, y: ruleY - 4, width: 6, height: 1 });
	expect(inside, 'the rule is drawn up to the content edge').toBeLessThan(surface);
	expect(outside, 'and not past it').toBe(surface);

	// Its content changing height moves nothing above it: a new link, then
	// the QR, each grow the card, and the switch stays under the finger that
	// pressed it.
	await showInviteLink(page);
	const mode = sheet.getByTestId('share-mode');
	const switchAt = (await mode.boundingBox())!.y;
	await mode.getByRole('tab', { name: 'QR' }).click();
	await expect(sheet.getByTestId('qr')).toBeVisible();
	const grown = (await sheet.boundingBox())!;
	expect(grown.height, 'the premise: the QR changes the height').not.toBe(card.height);
	expect(grown.y).toBe(card.y);
	expect((await mode.boundingBox())!.y).toBe(switchAt);
	await page.keyboard.press('Escape');
	await expect(sheet).toBeHidden();

	// The home's actions: one row.
	await page.goto('/');
	const actions = page
		.getByRole('button')
		.filter({ hasText: /^(Neue Liste|Mit Einladung beitreten|Liste importieren)$/ });
	await expect(actions).toHaveCount(3);
	const tops = await actions.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().top));
	expect(new Set(tops).size, 'the three actions share a row').toBe(1);

	// Safari on an iPad mini held landscape, under its tab, tab-bar and
	// favourites bars, still counts as a tablet.
	await page.setViewportSize(DEVICE.ipadMiniLandscape.browser);
	const short = await actions.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().top));
	expect(new Set(short).size, 'a short iPad keeps the row').toBe(1);

	// At 125% a quarter turn gives the three actions room for equal
	// columns again. The covering link sits inside the card border.
	const initialSize = await page.locator('html').getAttribute('data-display-size');
	for (const [device, size, rows] of [
		[DEVICE.ipadMiniPortrait, '100', 1],
		[DEVICE.ipadMiniPortrait, '125', 3],
		[DEVICE.ipadMiniLandscape, '125', 1],
		[DEVICE.ipadMiniPortrait, '150', 3]
	] as const) {
		await page.setViewportSize(device.viewport);
		await page.evaluate((value) => (document.documentElement.dataset.displaySize = value), size);
		const link = (await page.getByRole('link', { name: /Layoutprobe/ }).boundingBox())!;
		const boxes = await actions.evaluateAll((els) =>
			els.map((el) => {
				const { top, left, right, width } = el.getBoundingClientRect();
				return { top, left, right, width };
			})
		);
		expect(new Set(boxes.map((box) => box.top)).size).toBe(rows);
		expect(Math.abs(boxes[0].left - link.x)).toBeLessThan(2);
		expect(Math.abs(boxes[2].right - link.x - link.width)).toBeLessThan(2);
		for (const box of boxes) {
			expect(Math.abs(box.width - boxes[0].width)).toBeLessThan(1);
			if (rows === 3) expect(box.width).toBeGreaterThanOrEqual(link.width);
		}
	}
	await page.evaluate((value) => {
		if (value === null) delete document.documentElement.dataset.displaySize;
		else document.documentElement.dataset.displaySize = value;
	}, initialSize);

	// A phone held landscape: the actions stacked, the sheet on the foot.
	await page.setViewportSize({ width: 932, height: 430 });
	const stacked = await actions.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().top));
	expect(new Set(stacked).size, 'the three actions stack').toBe(3);
	await page.getByRole('link', { name: /Layoutprobe/ }).click();
	await page.getByTestId('list-menu').click();
	await page.getByRole('button', { name: 'Teilen & Mitglieder' }).click();
	await expect(sheet).toBeVisible();
	await settled(sheet);
	const foot = (await sheet.boundingBox())!;
	expect(foot.width).toBe((await column()).width);
	expect(Math.abs(foot.y + foot.height - 430)).toBeLessThan(1);
});

// A dialog is --dialog-max wide wherever the screen leaves it 16px a side
// ([D-327]), and 16px in from the column's edges where it does not: a window
// between a phone's and a tablet's width, Safari in an iPad's Split View,
// gets a tablet's dialog, not a wider one.
test('a dialog is --dialog-max wide, or 16px in from a narrower column', async ({ page }) => {
	await registerAccount(page, 'Layoutdialog');
	const dialog = page.getByRole('dialog', { name: 'Neue Liste' });
	for (const width of [390, 560, 1133]) {
		await page.setViewportSize({ width, height: 844 });
		const column = (await page.locator('.app-shell').boundingBox())!.width;
		await page.getByRole('button', { name: 'Neue Liste' }).first().click();
		await expect(dialog).toBeVisible();
		await settled(dialog);
		const card = (await dialog.boundingBox())!.width;
		expect(Math.abs(card - Math.min(column - 32, 384)), `at ${width}px`).toBeLessThan(1);
		await page.keyboard.press('Escape');
		await expect(dialog).toBeHidden();
	}
});

// The scanner keeps one size from the camera to the product it found: it is
// centred, so a change in its height would move its ✕ ([D-359]).
test('the scanner keeps its size from the camera to the product found', async ({ page }) => {
	await stubBarcodeLookup(page.context());
	await installCamera(page, FAKE_BARCODE);
	await registerAccount(page, 'Layoutscan');
	await createList(page, 'Layoutprobe');
	await openListView(page);
	await page.getByTestId('scan-trigger').click();
	const scanner = page.getByRole('dialog', { name: 'Barcode scannen' });
	await expect(scanner.locator('video')).toBeVisible();
	await settled(scanner);
	const camera = (await scanner.boundingBox())!;
	await aimCamera(page);
	// Shown for 0.9s before the scanner closes itself.
	await expect(scanner.getByTestId('scan-message')).toHaveText('Testprodukt Sonnencreme');
	expect(await scanner.boundingBox()).toEqual(camera);
});

// The home's cards are one height on a phone ([D-362]): a list with its
// face and its latest change under the name, a long name, and an empty list
// with neither. A card's count is centred with its ⋮.
test('home cards are one height, with the count centred', async ({ page }) => {
	await page.setViewportSize(DEVICE.iphone16e.viewport);
	await registerAccount(page, 'Layoutcards');
	await createList(page, 'Kurz');
	await openListView(page);
	await addItemByTyping(page, 'Milch');
	const long = 'Wocheneinkauf für das ganze lange Wochenende';
	await page.goto('/');
	await createList(page, long);
	await openListView(page);
	await addItemByTyping(page, 'Brot');
	await page.goto('/');
	await createList(page, 'Leer');

	await page.goto('/');
	const card = page.getByRole('link', { name: 'Kurz öffnen' }).locator('..');
	const count = card.locator('.tabular-nums');
	await expect(count).toHaveText('1');
	await expect(card.getByTestId('card-activity')).toBeVisible();
	const height = async (name: string) =>
		(await page.getByRole('link', { name: `${name} öffnen` }).boundingBox())!.height;
	expect(await height('Kurz')).toBe(await height(long));
	expect(await height('Leer')).toBe(await height(long));
	const middle = (box: { y: number; height: number } | null) => box!.y + box!.height / 2;
	const menu = middle(await card.getByRole('button', { name: /^Aktionen für/ }).boundingBox());
	expect(Math.abs(middle(await count.boundingBox()) - menu)).toBeLessThan(1);
});

// A home card presses and hovers for its own link only, not for the ⋮ on it:
// `:active` and `:hover` reach every ancestor of what is pressed.
test('a home card presses for its link, not for its ⋮', async ({ page }) => {
	await registerAccount(page, 'Layoutpress');
	await createList(page, 'Probe');
	await page.goto('/');
	const card = page.getByRole('link', { name: 'Probe öffnen' }).locator('..');
	await expect(card).toBeVisible();
	const menu = card.getByRole('button', { name: /^Aktionen für/ });
	const look = () =>
		card.evaluate((el) => {
			const style = getComputedStyle(el);
			return { scale: style.scale, background: style.backgroundColor };
		});
	// Once a press's transition has run: reading its animations flushes the
	// style, so one a press started is there to wait for.
	const settle = () => settled(card);
	const rest = await look();

	await menu.hover();
	await settle();
	expect(await look(), 'the ⋮ hovered').toEqual(rest);
	await page.mouse.down();
	await settle();
	expect(await look(), 'the ⋮ pressed').toEqual(rest);
	await page.mouse.up();
	await expect(page.getByRole('menu')).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(page.getByRole('menu')).toBeHidden();

	// The premise: the card's own link does press it.
	const box = (await card.boundingBox())!;
	await page.mouse.move(box.x + 40, box.y + box.height / 2);
	await settle();
	expect((await look()).background, 'the link hovered').not.toBe(rest.background);
	await page.mouse.down();
	await settle();
	expect((await look()).scale, 'the link pressed').toBe('0.97');
});

// The QR takes the room left by the four members and the invite controls.
test('the invite QR grows with the space in the share sheet', async ({ page, browser }) => {
	await page.setViewportSize(DEVICE.pixel9a.browser);
	await registerAccount(page, 'Layoutqr');
	await createList(page, 'Probe');
	for (const n of [2, 3, 4]) {
		const other = await (await browser.newContext()).newPage();
		await registerAccount(other, `Layoutqr${n}`);
		await shareListWith(page, other);
		await other.context().close();
	}
	await page.getByTestId('list-menu').click();
	await page.getByRole('button', { name: 'Teilen & Mitglieder' }).click();
	const sheet = page.getByRole('dialog', { name: 'Teilen & Mitglieder' });
	await expect(sheet.getByText('Layoutqr4')).toBeVisible();
	await showInviteLink(page);
	await sheet.getByTestId('share-mode').getByRole('tab', { name: 'QR' }).click();
	const qr = sheet.getByTestId('qr');
	await expect(qr.locator('svg')).toBeVisible();
	await settled(sheet);
	const body = sheet.locator('.sheet-body');
	const overflow = () => body.evaluate((el) => el.scrollHeight - el.clientHeight);
	const pixelSize = (await qr.boundingBox())!;
	expect(pixelSize.width).toBeGreaterThan(144);
	expect(pixelSize.width).toBeLessThan(200);
	expect(pixelSize.height).toBeCloseTo(pixelSize.width, 0);
	expect(await overflow(), 'the Pixel 9a fits all four members and the QR').toBeLessThanOrEqual(1);
	expect((await sheet.boundingBox())!.height).toBeCloseTo(0.8 * DEVICE.pixel9a.browser.height, 0);
	if (DIAG) await page.screenshot({ path: test.info().outputPath('qr-pixel-9a.png') });

	await page.setViewportSize({ width: DEVICE.pixel9a.browser.width, height: 1100 });
	await settled(sheet);
	const tallSize = (await qr.boundingBox())!;
	expect(tallSize.width).toBe(300);
	expect(tallSize.height).toBe(300);
	expect(await overflow()).toBeLessThanOrEqual(1);

	await page.setViewportSize({ width: 320, height: 1100 });
	await settled(sheet);
	const narrowSize = (await qr.boundingBox())!;
	expect(narrowSize.width).toBeLessThan(300);
	expect(narrowSize.height).toBeCloseTo(narrowSize.width, 0);
	expect(await overflow()).toBeLessThanOrEqual(1);

	await page.setViewportSize({ width: DEVICE.pixel9a.browser.width, height: 480 });
	await settled(sheet);
	const shortSize = (await qr.boundingBox())!;
	expect(shortSize.width).toBe(144);
	expect(shortSize.height).toBe(144);
	expect(await overflow(), 'a very short screen can still scroll to the QR').toBeGreaterThan(0);
});
