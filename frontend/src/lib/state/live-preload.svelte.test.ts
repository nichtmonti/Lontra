// [D-205]: a store whose query a route preloaded starts from that value,
// loaded, so the screen's first frame is its finished one.
import { get } from 'svelte/store';
import { beforeEach, describe, expect, it } from 'vitest';

import { db } from '#lib/db.js';
import { wipeLocalAccountData } from '#lib/auth/account-data.js';
import { makeItem, putMyList, putSynced, resetDb } from '#lib/test-kit/db.js';
import {
	listCategories,
	listCounts,
	listLatestChange,
	listMembership,
	listOpenItems,
	listRememberedItems,
	listRows,
	preloadHome,
	preloadList,
	preloadPrevious,
	preloadRows,
	preloadSettings,
	preloadSwitcher
} from './data';
import { invalidateLiveCaches, live, preload, type LiveStore } from './live';
import { listView } from './prefs';
import { suppressedNames } from './suppression';

/** The value and loaded flag a NEW first subscriber is handed synchronously. */
function firstRead<T>(store: LiveStore<T>): { value: T; loaded: boolean } {
	let value!: T;
	let loaded = false;
	const stopValue = store.subscribe((v) => (value = v));
	const stopLoaded = store.loaded.subscribe((l) => (loaded = l));
	stopValue();
	stopLoaded();
	return { value, loaded };
}

beforeEach(async () => {
	await resetDb();
	await putMyList('list-a', 'Wocheneinkauf');
	await putSynced([
		makeItem({ list: 'list-a', name: 'Milch' }),
		makeItem({ list: 'list-a', name: 'Brot' })
	]);
	await db.meta.put({ key: 'list_view', value: 'list' });
});

describe('preload', () => {
	it('hands a store built afterwards its value on the first read, loaded', async () => {
		expect(firstRead(listRows('list-a')).loaded).toBe(false);

		await preloadList('list-a');
		await preloadRows('list-a');

		const items = firstRead(listRows('list-a'));
		expect(items.loaded).toBe(true);
		expect(items.value.open.map((i) => i.name).sort()).toEqual(['Brot', 'Milch']);
		expect(firstRead(listMembership('list-a')).value?.name).toBe('Wocheneinkauf');
		expect(get(listView)).toBe('list');
	});

	it('settings: the hidden suggestions are there on the first read, not "none" for a frame', async () => {
		await db.meta.put({ key: 'suppressed_names', value: ['gurkenwasser'] });
		expect(firstRead(suppressedNames)).toEqual({ value: [], loaded: false });

		await preloadSettings();

		expect(firstRead(suppressedNames)).toEqual({ value: ['gurkenwasser'], loaded: true });
	});

	it('home: a card shows the list as it is now, not as the home last showed it ([D-205])', async () => {
		await preloadHome();
		await putSynced([
			makeItem({ list: 'list-a', name: 'Eier', updated: '2099-01-01 00:00:00.000Z' })
		]);

		await preloadHome();

		expect(firstRead(listOpenItems('list-a')).value.map((i) => i.name)).toContain('Eier');
		expect(firstRead(listLatestChange('list-a')).value?.name).toBe('Eier');
		expect(firstRead(listCategories('list-a')).loaded).toBe(true);
	});

	// Each route's or sheet's own read, for what no screen before it kept.
	it.each([
		{
			what: 'the list',
			load: () => preloadRows('list-a'),
			read: () => firstRead(listRows('list-a')).value.open.length
		},
		{
			what: 'the previous items',
			load: () => preloadPrevious('list-a'),
			read: () => firstRead(listRememberedItems('list-a')).value.length
		},
		{
			what: 'the switcher',
			load: () => preloadSwitcher(),
			read: () => firstRead(listCounts('list-a')).value.open
		}
	])('opened again, $what: has what changed since', async ({ load, read }) => {
		await load();
		expect(read()).toBe(2);
		await putSynced([makeItem({ list: 'list-a', name: 'Eier' })]);
		await load();
		expect(read()).toBe(3);
	});

	it('is per query: another list is not read by preloading this one', async () => {
		await preloadRows('list-a');
		expect(firstRead(listRows('list-b')).loaded).toBe(false);
	});

	it('refuses a store without a key — it could never be found again', async () => {
		await expect(preload([live(async () => 1, 0)])).rejects.toThrow('without a key');
	});

	it('drops what it read when the account is wiped meanwhile', async () => {
		const reading = preloadRows('list-a');
		await wipeLocalAccountData();
		await reading;
		expect(firstRead(listRows('list-a'))).toEqual({
			value: { open: [], checkOffs: [], counts: { open: 0, done: 0, kept: 0 } },
			loaded: false
		});
	});

	it('drops a read that lands only after the wipe', async () => {
		// The read is still out when the caches are invalidated, so nothing
		// else clears what it hands back: only the generation check does.
		let land!: (rows: string[]) => void;
		const slow = live(() => new Promise<string[]>((resolve) => (land = resolve)), [], 'slow-read');
		const reading = preload([slow]);

		invalidateLiveCaches();
		land(['Milch vom vorigen Konto']);
		await reading;

		expect(firstRead(slow)).toEqual({ value: [], loaded: false });
	});
});
