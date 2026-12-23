import { describe, expect, it } from 'vitest';

import type { Item } from '#lib/db.js';
import { makeItem } from '#lib/test-kit/db.js';
import { showsDoor, tileModel } from './tile-model';

const item = (o: Partial<Item>) => makeItem({ list: 'l1', name: 'Milch', ...o });

describe('tileModel', () => {
	it('a typed item has no photo, and a door only while cut', () => {
		const m = tileModel(item({ quantity: '2 l', note: 'fettarm' }));
		expect(m).toMatchObject({ photo: false, quantity: '2 l', note: 'fettarm' });
		expect(showsDoor(m, false)).toBe(false);
		expect(showsDoor(m, true)).toBe(true);
	});

	it('a photo or a barcode earns the door, whatever the text ([D-83], [D-331])', () => {
		const scanned = tileModel(item({ barcode: '4000000000001', image_url: 'https://x/p.jpg' }));
		expect(scanned.photo).toBe(true);
		expect(showsDoor(scanned, false)).toBe(true);
		expect(showsDoor(tileModel(item({ image_url: 'https://x/p.jpg' })), false)).toBe(true);
		expect(showsDoor(tileModel(item({ barcode: '4000000000001' })), false)).toBe(true);
	});

	it('a photo that failed is not shown; the door still leads to the sheet', () => {
		const failed = tileModel(item({ image_url: 'https://x/p.jpg' }), true);
		expect(failed.photo).toBe(false);
		expect(showsDoor(failed, false)).toBe(true);
	});

	it('an absent note reads as empty', () => {
		expect(tileModel(item({})).note).toBe('');
	});
});
