import { describe, expect, it } from 'vitest';
import { cardsFor, lanesFor, placeAisles, snapSpans, tileNeed } from './snap';

// A 390px phone's lane: a third is 114px, a half 174, two thirds 234, all 354.
const spans = (...needs: number[]) => snapSpans(needs, 354, 6);

describe('snapSpans ([D-377])', () => {
	it.each([
		['three short tiles share a row', [100, 110, 90], [2, 2, 2]],
		['two halves', [150, 170], [3, 3]],
		['two thirds beside a third', [200, 100], [4, 2]],
		['a third beside two thirds', [100, 200], [2, 4]],
		['a long one takes the row', [300, 100, 100], [6, 3, 3]],
		['one wider than the row takes it too', [900], [6]],
		['a lone tile fills its row', [90], [6]],
		['a lone last tile fills its row', [150, 150, 90], [3, 3, 6]],
		['a tile that does not fit starts the next row', [150, 200, 100], [6, 4, 2]],
		['nothing', [], []]
	])('%s', (_, needs, expected) => {
		expect(spans(...needs)).toEqual(expected);
	});

	it('fills every row exactly, whatever the widths', () => {
		for (let seed = 1; seed < 400; seed++) {
			const needs = Array.from({ length: seed % 13 }, (_, i) => (seed * 97 + i * i * 61) % 420);
			let used = 0;
			for (const span of spans(...needs)) {
				used += span;
				expect(used).toBeLessThanOrEqual(6);
				if (used === 6) used = 0;
			}
			expect(used).toBe(0);
		}
	});
});

describe('lanesFor', () => {
	it.each([
		[340, 16, 1],
		[410, 16, 1],
		[748, 16, 2],
		[1356, 16, 4],
		[748, 32, 1],
		[0, 16, 1]
	])('%ipx at %ipx text: %i', (width, rem, lanes) => {
		expect(lanesFor(width, 6, rem)).toBe(lanes);
	});
});

describe('cardsFor ([D-378])', () => {
	it.each([
		['a phone', 370, 16, 1],
		['a large phone on its side', 640, 16, 1],
		['a tablet upright', 748, 16, 2],
		['an iPad mini on its side', 1113, 16, 3],
		['a laptop', 1356, 16, 3],
		['a laptop at 200% text', 1336, 32, 1]
	])('%s: %ipx at %ipx text, %i', (_, width, rem, columns) => {
		expect(cardsFor(width, rem).columns).toBe(columns);
	});

	it('leaves the labels what the gaps, edges and padding do not take', () => {
		// 1376 less 4 gaps of 16, a third each, less 2 edges and 2 pads of 10.
		expect(cardsFor(1356, 16).lane).toBeCloseTo((1376 - 64) / 3 - 22);
		expect(cardsFor(370, 16).lane).toBe(370);
	});
});

describe('placeAisles ([D-378])', () => {
	const aisles = (rows: Record<string, number>) =>
		Object.entries(rows).map(([id, count]) => ({ id, rows: count }));

	it('starts left to right, then takes the shortest column', () => {
		const placed = placeAisles(aisles({ a: 3, b: 1, c: 2, d: 1, e: 1 }), 3, new Map());
		expect([...placed]).toEqual([
			['a', 0],
			['b', 1],
			['c', 2],
			['d', 1],
			['e', 2]
		]);
	});

	it('keeps an aisle in its column when others go, grow or come back', () => {
		const before = placeAisles(aisles({ a: 1, b: 1, c: 1, d: 1 }), 2, new Map());
		const without = placeAisles(aisles({ b: 9, c: 1, d: 1 }), 2, before);
		expect(placeAisles(aisles({ a: 1, b: 1, c: 1, d: 1 }), 2, without)).toEqual(before);
	});

	it('gives a new aisle the shortest column, whatever stands after it', () => {
		const before = placeAisles(aisles({ b: 1, c: 5 }), 2, new Map());
		expect(placeAisles(aisles({ a: 1, b: 1, c: 5 }), 2, before).get('a')).toBe(0);
	});
});

describe('tileNeed', () => {
	const fonts = { name: 'n', note: 'o', quantity: 'q' };
	const need = (name: string, quantity = '', note = '', lead: 'photo' | 'info' | null = null) =>
		tileNeed({ name, quantity, note, lead }, fonts, 16, (text) => text.length * 10);

	it('counts the longer of name and note, the quantity and the lead', () => {
		expect(need('Milch', '', 'fettarm')).toBe(need('Fettarm'));
		expect(need('Milch', '2 l')).toBeGreaterThan(need('Milch'));
		expect(need('Milch', '', '', 'photo')).toBeCloseTo(need('Milch') + 40);
		expect(need('Milch', '', '', 'info')).toBeCloseTo(need('Milch') + 23);
	});

	it('leaves a long quantity half the tile', () => {
		expect(need('Ei', '2 Packungen')).toBeGreaterThan(220);
	});
});
