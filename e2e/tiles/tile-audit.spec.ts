import { expect, test, type Page } from '@playwright/test';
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
const DENSITIES = ['tiles', 'list'] as const;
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
			const door = wrap.querySelector('button.tile-lead');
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
			// A name on one line, a row's or one with a note, is cut by its width only: an emoji's
			// line box may stand taller than the line with every glyph drawn.
			const note = tile.querySelector('.tile-note');
			const row = tile.dataset.shape === 'row';
			const cut =
				(!row && !note && name.scrollHeight > name.clientHeight + 1) ||
				name.scrollWidth > name.clientWidth + 1 ||
				(note !== null && note.scrollWidth > note.clientWidth + 1) ||
				(qty !== null && qty.scrollWidth > qty.clientWidth + 1);
			if (cut && !tile.hasAttribute('data-door')) issues.push('text cut without a door');
			if (issues.length)
				findings.push(
					`${wrap.dataset.item} (${tile.dataset.shape}${door ? '+door' : ''}): ${issues.join(', ')}`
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
						'data-shape',
						density === 'list' ? 'row' : 'label'
					);
					await settle(sharedPage);
					for (const f of await audit(sharedPage)) findings.push(`${scale}% ${width}px  ${f}`);
				}
			expect(findings, findings.join('\n')).toEqual([]);
		});

// Labels snap to shared widths ([D-377]): every row is full, edge to edge, and
// every label is one height, so nothing is ragged whatever the texts.
for (const width of [...WIDTHS, 768])
	test(`labels fill their rows at one height, ${width}px`, async () => {
		for (const scale of SCALES) {
			const current = await openGallery(sharedPage, {
				content: 'stress',
				view: 'shop',
				density: 'tiles',
				order: 'az',
				width,
				scale
			});
			const shop = current.locator('.frame[data-view="shop"]');
			await expect(shop).toHaveCSS('width', `${width}px`);
			await settle(sharedPage);
			const { heights, ragged } = await shop.locator('.shop-grid').evaluate((grid) => {
				const boxes = [...grid.querySelectorAll('.tile')].map((el) => el.getBoundingClientRect());
				const rows = new Map<number, DOMRect[]>();
				for (const box of boxes) {
					const top = Math.round(box.top);
					rows.set(top, [...(rows.get(top) ?? []), box]);
				}
				const style = getComputedStyle(grid);
				const inner = grid.getBoundingClientRect();
				const left = inner.left + parseFloat(style.paddingLeft);
				const right = inner.right - parseFloat(style.paddingRight);
				// The last row of several lanes may leave a lane empty, never part of one.
				const lanes = style.gridTemplateColumns.split(' ').length / 6;
				const lane = (right - left + 6) / lanes;
				const ends = [...rows.values()].map((row) => ({
					start: Math.min(...row.map((b) => b.left)) - left,
					end: Math.max(...row.map((b) => b.right)) - left + 6
				}));
				return {
					heights: [...new Set(boxes.map((b) => Math.round(b.height)))],
					ragged: ends.filter(({ start, end }, i) => {
						const full = i < ends.length - 1 ? lanes : Math.round(end / lane);
						return Math.abs(start) > 1 || Math.abs(end - full * lane) > 1;
					})
				};
			});
			expect(heights, `${scale}%`).toHaveLength(1);
			expect(ragged, `${scale}%`).toEqual([]);
		}
	});
