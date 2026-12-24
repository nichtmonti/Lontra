// The list route's page renders one list's view. Switching lists through the
// ▾ switcher keeps the route mounted, so the page must not carry anything
// typed on one list over to the next.
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { flushSync } from 'svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('$app/state', () => import('#lib/test-kit/app-state.svelte.js'));

import { page } from '$app/state';
import { itemSort, listView } from '#lib/state/prefs.js';
import { invalidateLiveCaches } from '#lib/state/live.js';
import { preloadList, preloadRows } from '#lib/state/data.js';
import { makeItem, putSynced, resetDb, seedList, updateSynced } from '#lib/test-kit/db.js';
import { t } from '#lib/i18n/index.js';
import Page from './+page.svelte';

beforeEach(async () => {
	await resetDb();
	await seedList({ listId: 'list-a' });
	await seedList({ listId: 'list-b' });
	await listView.set('list');
	page.params = { id: 'list-a' };
});

describe('list page', () => {
	it('starts the next list with an empty add bar', async () => {
		render(Page);
		const input = await screen.findByRole<HTMLInputElement>('combobox', { name: t('add_label') });
		await fireEvent.input(input, { target: { value: 'Milch' } });
		expect(input.value).toBe('Milch');

		page.params = { id: 'list-b' };
		flushSync();

		await waitFor(() =>
			expect(screen.getByRole<HTMLInputElement>('combobox', { name: t('add_label') }).value).toBe(
				''
			)
		);
	});

	// [D-196] The view pref answers asynchronously and falls back to 'shop', so
	// a device set to the list view painted the shop view first on a cold open.
	it('renders no view before the saved one is known', async () => {
		// Nothing reads the pref now, so it restarts from its fallback: a cold start.
		invalidateLiveCaches();
		const { container } = render(Page);

		// The very first render: a cold pref store has not answered yet.
		expect(container.querySelector('.shop-view')).toBeNull();
		await screen.findByRole('combobox', { name: t('add_label') });
		expect(container.querySelector('.shop-view')).toBeNull();
	});

	// A view opened by the tabs replays what its queries last held, and only a
	// query on screen is kept up to date: the two views share theirs ([D-205]).
	it.each([
		{ from: 'shop', to: 'list' },
		{ from: 'list', to: 'shop' }
	] as const)('$from to $to: the first frame has what arrived meanwhile', async ({ from, to }) => {
		page.params = { id: 'list-c' };
		await seedList({ listId: 'list-c' });
		await itemSort.set('az');
		await listView.set(from);
		await preloadList('list-c');
		await preloadRows('list-c');
		const { container } = render(Page);
		await waitFor(() =>
			expect(container.querySelector('.shop-view') !== null).toBe(from === 'shop')
		);
		await putSynced([makeItem({ list: 'list-c', name: 'Milch' })]);
		await waitFor(() => expect(container.textContent).toContain('Milch'));

		const frames: string[] = [];
		const watch = new MutationObserver(() => {
			if ((container.querySelector('.shop-view') !== null) === (to === 'shop'))
				frames.push(container.textContent);
		});
		watch.observe(container, { childList: true, subtree: true, characterData: true });
		await listView.set(to);
		await waitFor(() => expect(frames.length).toBeGreaterThan(0));
		watch.disconnect();
		expect(frames[0]).toContain('Milch');
	});

	// Rows and counts are one read ([D-205]): apart, an emptied list said
	// "all done" for a frame, and a first item's stood beside "nothing yet".
	it.each(['shop', 'list'] as const)('%s: no frame between empty and one item', async (view) => {
		const listId = `list-${view}`;
		page.params = { id: listId };
		await seedList({ listId });
		await itemSort.set('az');
		await listView.set(view);
		await preloadList(listId);
		await preloadRows(listId);
		const { container } = render(Page);
		await waitFor(() => expect(container.querySelector('[aria-busy="true"]')).toBeNull());
		const text = () => container.textContent.replace(/\s+/g, ' ');
		const empty = text();
		const frames = [empty];
		const watch = new MutationObserver(() => {
			if (frames.at(-1) !== text()) frames.push(text());
		});
		watch.observe(container, { childList: true, subtree: true, characterData: true });

		const item = makeItem({ list: listId, name: 'Milch' });
		await putSynced([item]);
		await waitFor(() => expect(frames.at(-1)).toContain('Milch'));
		await updateSynced(item.id, { deleted_at: new Date().toISOString() });
		await waitFor(() => expect(frames.at(-1)).toBe(empty));
		watch.disconnect();
		expect(frames.map((f) => (f.includes('Milch') ? 'item' : f))).toEqual([empty, 'item', empty]);
	});
});
