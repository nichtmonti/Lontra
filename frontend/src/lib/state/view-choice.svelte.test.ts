// [D-374] "Bearbeiten" lapses once the app was left for a trip's pause, on a
// list with something to buy.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db, getMeta } from '#lib/db.js';
import { TRIP_GAP_MS } from '#lib/sorting.js';
import { makeItem, resetDb, seedList } from '#lib/test-kit/db.js';
import { chooseView, settleView, watchLeaving } from './view-choice';

const LIST = 'list-a';
let now = 0;
let stop = () => {};

/** Date alone is set: Dexie's own timers must run. */
function setNow(ms: number): void {
	now = ms;
	vi.setSystemTime(now);
}

async function page(state: 'hidden' | 'visible'): Promise<void> {
	vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state);
	document.dispatchEvent(new Event('visibilitychange'));
	await vi.waitFor(async () => {
		const leftAt = await getMeta('left_at');
		if (state === 'hidden') expect(leftAt).not.toBeNull();
	});
}

async function away(ms: number): Promise<void> {
	await page('hidden');
	setNow(now + ms);
	await page('visible');
}

beforeEach(async () => {
	await resetDb();
	vi.useFakeTimers({ toFake: ['Date'] });
	setNow(Date.UTC(2026, 11, 1, 9));
	await seedList({ listId: LIST, items: [makeItem({ list: LIST, name: 'Milch' })] });
	await chooseView('list');
	stop = watchLeaving();
});
afterEach(() => {
	stop();
	vi.restoreAllMocks();
	vi.useRealTimers();
});

describe('settleView', () => {
	it('opens a list in Einkaufen after a long pause', async () => {
		await away(TRIP_GAP_MS);
		await settleView(LIST);
		expect(await getMeta('list_view')).toBe('shop');
	});

	it('keeps the choice over a short pause, however long the app is used after it', async () => {
		await away(TRIP_GAP_MS - 1);
		await vi.waitFor(async () => expect(await getMeta('left_at')).toBeNull());
		setNow(now + 2 * TRIP_GAP_MS);
		await settleView(LIST);
		expect(await getMeta('list_view')).toBe('list');
	});

	it('keeps a list with nothing to buy where it can be filled, also once it has an item', async () => {
		const other = 'list-b';
		await seedList({
			listId: other,
			items: [makeItem({ list: other, name: 'Brot', checked: true })]
		});
		await away(TRIP_GAP_MS);
		await settleView(other);
		expect(await getMeta('list_view')).toBe('list');
		await db.items.add(makeItem({ list: other, name: 'Milch' }));
		await away(1000);
		await settleView(other);
		expect(await getMeta('list_view')).toBe('list');
		// The next long pause counts anew.
		await vi.waitFor(async () => expect(await getMeta('left_at')).toBeNull());
		await away(TRIP_GAP_MS + 1000);
		await settleView(other);
		expect(await getMeta('list_view')).toBe('shop');
	});

	it('leaves a choice made since the pause alone', async () => {
		await away(TRIP_GAP_MS);
		await chooseView('list');
		await settleView(LIST);
		expect(await getMeta('list_view')).toBe('list');
	});
});
