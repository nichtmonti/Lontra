import { describe, expect, it } from 'vitest';
import { lanesFor, snapSpans, tileNeed } from './snap';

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
