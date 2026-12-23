// ShopTile measures whether its text is cut ([D-83]). Every Dexie emission
// hands it a new item object; only a change the tile shows may re-measure,
// or every tile on the grid does layout work on every edit anywhere.
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { makeItem } from '#lib/test-kit/db.js';
import ShopTile from './ShopTile.svelte';

afterEach(() => {
	vi.restoreAllMocks();
});

describe('ShopTile measurement', () => {
	it('re-measures when the shown text changes, not when only the object does', () => {
		const measure = vi.spyOn(Element.prototype, 'scrollWidth', 'get');
		const item = makeItem({ list: 'list-1', name: 'Milch', note: 'die frische', quantity: '2' });
		// Mounted on a $state props object, as a parent passes props: assigning
		// `item` changes that prop alone.
		const props = $state({ item });
		const tile = mount(ShopTile, { target: document.body, props });
		try {
			flushSync();

			measure.mockClear();
			props.item = { ...item };
			flushSync();
			expect(measure).not.toHaveBeenCalled();

			props.item = { ...item, name: 'Vollmilch' };
			flushSync();
			expect(measure).toHaveBeenCalled();
		} finally {
			void unmount(tile);
		}
	});

	it('re-measures when the shop says the line may have changed', () => {
		const measure = vi.spyOn(Element.prototype, 'scrollHeight', 'get');
		const props = $state({ item: makeItem({ list: 'list-1', name: 'Milch' }), remeasure: 0 });
		const tile = mount(ShopTile, { target: document.body, props });
		try {
			flushSync();
			measure.mockClear();
			props.remeasure++;
			flushSync();
			expect(measure).toHaveBeenCalled();
		} finally {
			void unmount(tile);
		}
	});
});

describe('ShopTile, ticked off in its place ([D-377])', () => {
	it('is marked, and its button offers to put it back', () => {
		const item = makeItem({ list: 'list-1', name: 'Butter', checked: true });
		const tile = mount(ShopTile, { target: document.body, props: { item } });
		try {
			flushSync();
			const el = document.querySelector<HTMLElement>('[data-testid="tile"]')!;
			expect(el.hasAttribute('data-checked')).toBe(true);
			expect(el.querySelector('.tile-check')?.getAttribute('aria-label')).toBe(
				'Butter, wieder auf die Liste'
			);
		} finally {
			void unmount(tile);
		}
	});
});
