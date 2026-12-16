import { expect, test, type Page } from '@playwright/test';
import sharp from 'sharp';
import { openGallery } from './gallery';

// The tile audit (§9.1, [D-166]). The design gallery's "Alle Textfälle"
// scenario renders every text case the shop view has to survive — long
// names, notes, long and unbreakable quantities — through the production
// ShopTile. For each item kind × density this walks text scales and column
// widths and measures, in the current-app row of the gallery:
//
//   - the ⓘ door overlapping the name, the note or the quantity;
//   - a VISIBLE line of any of them leaving the tile (a clamped name or an
//     ellipsed note overflows its own box invisibly, so lines are clipped to
//     their element first);
//   - the name squeezed below 24px (at 200% zoom the quantity and door keep
//     their width and the name gets what is left);
//   - a quantity cut without an ellipsis;
//   - a name, note or quantity cut with no ⓘ door to read it whole.
//
// Each of these is a geometry number that goes stale when a neighbouring
// part changes, which is why it runs as its own harness ([D-83]).

const KINDS = ['plain', 'photo', 'scan', 'failed'] as const;
const DENSITIES = ['comfortable', 'compact', 'list'] as const;
const SCALES = [100, 150, 200] as const;
// 320 and 390 are phones; 1376 is the widest supported screen, a 13" iPad
// held landscape ([D-358]) — the most columns the grid ever lays out.
const WIDTHS = [320, 390, 1376] as const;

/** Waits until the tiles have stopped moving: the pop-in animation scales
 *  them (and so their measured boxes), photos decode, and the clamp
 *  observer decides the door a frame later. */
async function settle(page: Page) {
	await page.evaluate(async () => {
		const frame = () => new Promise((r) => requestAnimationFrame(() => r(null)));
		await frame();
		// Finite animations only: a broken photo's placeholder pulses forever.
		const finite = document
			.getAnimations()
			.filter((a) => a.effect?.getComputedTiming().iterations !== Infinity);
		await Promise.all(finite.map((a) => a.finished.catch(() => null)));
		// Visible or eager images only: ShopTile uses loading="lazy", so an
		// off-screen image below the 620px frame fold never starts loading and
		// would otherwise wait out the 1s cap on every photo/failed run.
		const inView = (img: HTMLImageElement) => {
			if (img.loading !== 'lazy') return true;
			const frame = img.closest('.frame');
			if (!frame) return true;
			const f = frame.getBoundingClientRect();
			const r = img.getBoundingClientRect();
			return r.bottom > f.top && r.top < f.bottom && r.right > f.left && r.left < f.right;
		};
		const decoded = Promise.all(
			[...document.images]
				.filter((img) => !img.complete && inView(img))
				.map((img) => img.decode().catch(() => null))
		);
		await Promise.race([decoded, new Promise((r) => setTimeout(r, 1000))]);
		await frame();
		await frame();
	});
}

/** One finding per tile with a problem, in the current-app shop preview. */
function audit(page: Page) {
	return page.evaluate(() => {
		type Box = { left: number; right: number; top: number; bottom: number };
		const panel = document.querySelector('[data-variant="current"] .frame[data-view="shop"]');
		if (!panel) throw new Error('gallery shop preview not rendered');
		const lines = (el: Element): Box[] => {
			const r = document.createRange();
			r.selectNodeContents(el);
			return [...r.getClientRects()].filter((x) => x.width > 0.5);
		};
		// Visible text only: each line clipped to its element's own box.
		const visible = (el: Element | null): Box[] => {
			if (!el) return [];
			const box = el.getBoundingClientRect();
			return lines(el)
				.map((l) => ({
					left: Math.max(l.left, box.left),
					right: Math.min(l.right, box.right),
					top: Math.max(l.top, box.top),
					bottom: Math.min(l.bottom, box.bottom)
				}))
				.filter((l) => l.right > l.left && l.bottom > l.top);
		};
		const hit = (a: Box, b: Box) =>
			a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
		const findings: string[] = [];
		// One grid cell per item, marked with its case id (ShopItems).
		const cells = panel.querySelectorAll<HTMLElement>('.tile-wrap[data-item]');
		if (cells.length === 0) throw new Error('no tiles rendered');
		for (const wrap of cells) {
			const tile = wrap.querySelector<HTMLElement>('.tile')!;
			const t = tile.getBoundingClientRect();
			const name = tile.querySelector('.tile-name')!;
			const qty = tile.querySelector<HTMLElement>('.qty');
			const door = wrap.querySelector('.tile-info svg');
			const parts: Record<string, Box[]> = {
				name: visible(name),
				note: visible(tile.querySelector('.tile-note')),
				qty: qty ? [qty.getBoundingClientRect()] : []
			};
			const issues: string[] = [];
			if (door) {
				const d = door.getBoundingClientRect();
				for (const [part, boxes] of Object.entries(parts))
					if (boxes.some((b) => hit(b, d))) issues.push(`door overlaps ${part}`);
			}
			for (const [part, boxes] of Object.entries(parts))
				if (
					boxes.some(
						(b) =>
							b.right > t.right - 1 ||
							b.left < t.left + 1 ||
							b.bottom > t.bottom - 1 ||
							b.top < t.top + 1
					)
				)
					issues.push(`${part} leaves the tile`);
			const nameWidth = name.getBoundingClientRect().width;
			if (nameWidth < 24) issues.push(`name squeezed to ${Math.round(nameWidth)}px`);
			if (
				qty &&
				qty.scrollWidth > qty.clientWidth + 1 &&
				getComputedStyle(qty).textOverflow !== 'ellipsis'
			)
				issues.push('quantity cut without an ellipsis');
			// The door shows while the tile hides something ([D-83]): any cut
			// text opens it, the quantity's as much as the name's or note's.
			// A row's name is one line, so only its width cuts it: an emoji's
			// line box may stand taller than the line with every glyph drawn.
			const note = tile.querySelector('.tile-note');
			const row = tile.dataset.shape === 'row';
			const cut =
				(!row && name.scrollHeight > name.clientHeight + 1) ||
				name.scrollWidth > name.clientWidth + 1 ||
				(note !== null && note.scrollWidth > note.clientWidth + 1) ||
				(qty !== null && qty.scrollWidth > qty.clientWidth + 1);
			if (cut && !tile.hasAttribute('data-door')) issues.push('text cut without a door');
			if (issues.length)
				findings.push(
					`${wrap.dataset.item} (${tile.dataset.kind}${door ? '+door' : ''}): ${issues.join(', ')}`
				);
		}
		return findings;
	});
}

// One page per browser file: openGallery navigates client-side after the first
// load so Vite does not serve the unbundled module graph 108 times per browser.
let sharedPage: Page;

test.beforeAll(async ({ browser }) => {
	const context = await browser.newContext({ viewport: { width: 1400, height: 1000 } });
	sharedPage = await context.newPage();
});

test.afterAll(async () => {
	await sharedPage.context().close();
});

for (const kind of KINDS)
	for (const density of DENSITIES)
		test(`${kind} tiles, ${density}: nothing overlaps or leaves the tile`, async () => {
			const findings: string[] = [];
			for (const scale of SCALES)
				for (const width of WIDTHS) {
					const current = await openGallery(sharedPage, {
						content: 'stress',
						view: 'shop',
						kind,
						density,
						scale,
						width
					});
					// The URL is the only input: prove it reached the preview.
					const shop = current.locator('.frame[data-view="shop"]');
					await expect(shop).toHaveCSS('width', `${width}px`);
					await expect(shop.locator('.tile').first()).toHaveAttribute(
						'data-kind',
						kind === 'plain' ? 'typed' : 'product'
					);
					await settle(sharedPage);
					for (const f of await audit(sharedPage)) findings.push(`${scale}% ${width}px  ${f}`);
				}
			expect(findings, findings.join('\n')).toEqual([]);
		});

// ---- the photo scrim, as drawn ([D-83], [D-213]) ---------------------------
//
// design-tokens.test.ts checks the scrim's colours give white text 4.5:1 over
// a white photo; these check the gradient lands where the text is, on the
// rendered tile, whatever CSS draws it.

const SCRIM_DENSITIES = ['comfortable', 'compact'] as const;

async function photoTile(density: (typeof SCRIM_DENSITIES)[number], id: string) {
	const current = await openGallery(sharedPage, {
		content: 'photos',
		view: 'shop',
		theme: 'light',
		density,
		width: 390
	});
	const tile = current.locator(`.frame[data-view="shop"] [data-item="${id}"] .tile`);
	await tile.scrollIntoViewIfNeeded();
	await settle(sharedPage);
	// The photo itself, not the dark placeholder a failed one leaves.
	expect(
		await tile
			.locator('img.tile-photo')
			.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0),
		`${density}: the photo loaded`
	).toBe(true);
	return tile;
}

/** WCAG's relative luminance of one 8-bit sRGB pixel. */
function luminance(r: number, g: number, b: number): number {
	const lin = (c: number) => {
		const v = c / 255;
		return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
	};
	return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

for (const density of SCRIM_DENSITIES)
	test(`photo tile, ${density}: the scrim shades the wrapped name and quantity on a white photo`, async () => {
		const tile = await photoTile(density, 'photo-white-wrap');
		await expect(tile.locator('.qty')).toHaveCSS('color', 'rgb(255, 255, 255)');
		const { lines, nameArea, quantityArea } = await tile.evaluate((el) => {
			const textRects = (selector: string) => {
				const range = document.createRange();
				range.selectNodeContents(el.querySelector(selector)!);
				return [...range.getClientRects()].filter((r) => r.width > 0);
			};
			const rects = textRects('.tile-name');
			const tops = [...new Set(rects.map((r) => Math.round(r.top)))];
			const top = Math.min(...rects.map((r) => r.top));
			const first = rects.filter((r) => Math.abs(r.top - top) < 2);
			// The contained photo can leave the placeholder showing at the sides.
			const img = el.querySelector<HTMLImageElement>('img.tile-photo')!;
			const box = img.getBoundingClientRect();
			const fit = Math.min(box.width / img.naturalWidth, box.height / img.naturalHeight);
			const w = img.naturalWidth * fit;
			const h = img.naturalHeight * fit;
			const pic = {
				left: box.left + (box.width - w) / 2,
				right: box.left + (box.width + w) / 2,
				top: box.top + (box.height - h) / 2,
				bottom: box.top + (box.height + h) / 2
			};
			const overPhoto = (text: DOMRect[]) => {
				const x = Math.ceil(Math.max(Math.min(...text.map((r) => r.left)), pic.left) + 1);
				const y = Math.ceil(Math.max(Math.min(...text.map((r) => r.top)), pic.top) + 1);
				const right = Math.floor(Math.min(Math.max(...text.map((r) => r.right)), pic.right) - 1);
				const bottom = Math.floor(Math.min(Math.max(...text.map((r) => r.bottom)), pic.bottom) - 1);
				return { x, y, width: right - x, height: bottom - y };
			};
			return {
				lines: tops.length,
				nameArea: overPhoto(first),
				quantityArea: overPhoto(textRects('.qty'))
			};
		});
		expect(lines, `${density}: the premise, a name that wraps`).toBeGreaterThanOrEqual(2);
		for (const [text, clip] of [
			['name’s top line', nameArea],
			['quantity', quantityArea]
		] as const) {
			expect(clip.width, `${density}: the ${text} crosses the photo`).toBeGreaterThanOrEqual(20);
			expect(
				clip.height,
				`${density}: height of the ${text} over the photo`
			).toBeGreaterThanOrEqual(6);
			// Hide the ink and the name’s shadow, keeping the translucent chip fill.
			const shot = await sharedPage.screenshot({
				clip,
				animations: 'disabled',
				style: `
					.tile > :is(.tile-text, .tile-info) { visibility: hidden !important; }
					.tile > .qty { color: transparent !important; text-shadow: none !important; }
				`
			});
			const { data, info } = await sharp(shot).raw().toBuffer({ resolveWithObject: true });
			let lightest = 0;
			for (let i = 0; i < data.length; i += info.channels)
				lightest = Math.max(lightest, luminance(data[i], data[i + 1], data[i + 2]));
			const ratio = 1.05 / (lightest + 0.05);
			expect(ratio, `${density}: white on the ${text}’s lightest ground`).toBeGreaterThanOrEqual(
				4.5
			);
		}
	});

// A name with nothing under it (no chip, no ⓘ) sits on the foot like any
// other: the scrim is a layer under the text and never sizes its rows.
for (const density of SCRIM_DENSITIES)
	test(`photo tile, ${density}: a lone name sits on the foot`, async () => {
		const tile = await photoTile(density, 'photo-only');
		await expect(tile.locator('.qty, .tile-info'), 'the premise: nothing below').toHaveCount(0);
		const gap = await tile.evaluate((el) => {
			const s = getComputedStyle(el);
			const foot =
				el.getBoundingClientRect().bottom -
				parseFloat(s.borderBottomWidth) -
				parseFloat(s.paddingBottom);
			return foot - el.querySelector('.tile-text')!.getBoundingClientRect().bottom;
		});
		expect(Math.abs(gap), `${density}: the name's foot to the tile's`).toBeLessThanOrEqual(1);
	});
