// The shop tiles' widths ([D-377]). A row is six columns wide and a tile takes
// the narrowest step its text fits on one line: a third, a half, two thirds or
// the whole row. Rows are filled in the list's own order and stretched to their
// full width, so edges line up and no row ends in a hole. A wide screen sets
// whole aisles side by side, as cards about a phone wide ([D-378]), and the A–Z
// grid's rows, as lanes.

export const LANE_COLUMNS = 6;
const STEPS = [2, 3, 4, LANE_COLUMNS] as const;
/** The narrowest a lane gets beside another; under twice this there is one. */
const MIN_LANE_REM = 20;

/** The narrowest card; under two of them the aisles span the shop. */
const MIN_CARD_REM = 21.25;
/** Between the cards and around them, and a card's own inline padding, both
 *  .aisle-cards' and .shop-grid's in shop-layout.css. */
const CARD_GAP_REM = 1;
const GRID_PAD_REM = 0.625;

/** The type sizes a tile is set in, as canvas `font` strings. */
export interface TileFonts {
	name: string;
	note: string;
	quantity: string;
}

export interface TileText {
	name: string;
	note: string;
	quantity: string;
	/** What the tile leads with, both its door. */
	lead: 'photo' | 'info' | null;
}

/** What a lead adds, in rem: its box and margins in shop-tile.css. */
const LEAD_REM = { photo: 2.5, info: 1.4375 } as const;

/** How many lanes fit `width`, both in px. */
export function lanesFor(width: number, gap: number, rem: number): number {
	return Math.max(1, Math.floor((width + gap) / (MIN_LANE_REM * rem + gap)));
}

/** How many columns of aisle cards fit a shop whose grid is `width` wide
 *  inside its padding, and the width a card leaves its labels, in px. */
export function cardsFor(width: number, rem: number): { columns: number; lane: number } {
	const gap = CARD_GAP_REM * rem;
	const pads = 2 * GRID_PAD_REM * rem;
	const inner = width + pads - 2 * gap;
	const columns = Math.floor((inner + gap) / (MIN_CARD_REM * rem + gap));
	if (columns < 2) return { columns: 1, lane: width };
	return { columns, lane: (inner - gap * (columns - 1)) / columns - pads - 2 };
}

/** A card's height beyond its rows of labels, counted in such rows. */
const CARD_HEAD_ROWS = 1.4;

/** The column of each aisle: the shortest so far, in the list's order. One that
 *  has its place in `before` keeps it, so nothing changes columns mid-shop. */
export function placeAisles(
	aisles: readonly { id: string; rows: number }[],
	columns: number,
	before: ReadonlyMap<string, number>
): Map<string, number> {
	const placed = new Map(before);
	const heights = Array<number>(columns).fill(0);
	const put = (column: number, rows: number) => (heights[column] += rows + CARD_HEAD_ROWS);
	for (const { id, rows } of aisles) {
		const column = before.get(id);
		if (column !== undefined) put(column, rows);
	}
	for (const { id, rows } of aisles) {
		if (placed.has(id)) continue;
		const column = heights.indexOf(Math.min(...heights));
		placed.set(id, column);
		put(column, rows);
	}
	return placed;
}

/** The width a tile needs to show its text on one line, in px. Its parts are
 *  shop-tile.css's: padding, lead, and a quantity of at most half the tile. A
 *  few px off only wraps the name to its second line. */
export function tileNeed(
	text: TileText,
	fonts: TileFonts,
	rem: number,
	measure: (text: string, font: string) => number
): number {
	const chrome = 1.375 * rem + 2 + (text.lead ? LEAD_REM[text.lead] * rem : 0);
	const words = Math.max(measure(text.name, fonts.name), measure(text.note, fonts.note));
	const quantity = measure(text.quantity, fonts.quantity);
	const line = quantity ? Math.max(words + 0.5 * rem + quantity, 2 * quantity) : words;
	return chrome + line * 1.02 + 1;
}

/** Each tile's columns, for tiles needing `needs` px in a lane `lane` px wide. */
export function snapSpans(needs: readonly number[], lane: number, gap: number): number[] {
	const column = (lane - gap * (LANE_COLUMNS - 1)) / LANE_COLUMNS;
	const spans: number[] = [];
	let row: number[] = [];
	let used = 0;
	const endRow = () => {
		spans.push(...stretch(row));
		row = [];
		used = 0;
	};
	for (const need of needs) {
		const step = STEPS.find((s) => need <= column * s + gap * (s - 1)) ?? LANE_COLUMNS;
		if (used + step > LANE_COLUMNS) endRow();
		row.push(step);
		used += step;
		if (used === LANE_COLUMNS) endRow();
	}
	endRow();
	return spans;
}

/** A row's steps, widened to fill it: a lone tile takes it all, two take their
 *  halves unless one of them needs two thirds. */
function stretch(row: number[]): number[] {
	if (row.length === 1) return [LANE_COLUMNS];
	if (row.length !== 2) return row;
	const [a, b] = row;
	return a === 4 ? [4, 2] : b === 4 ? [2, 4] : [3, 3];
}

let canvas: CanvasRenderingContext2D | null | undefined;

/** `text`'s width on one line, in px, without laying anything out; 0 where
 *  there is no canvas (the component tests). */
export function textWidth(text: string, font: string): number {
	if (!text) return 0;
	canvas ??= document.createElement('canvas').getContext('2d');
	if (!canvas) return 0;
	canvas.font = font;
	return canvas.measureText(text).width;
}
