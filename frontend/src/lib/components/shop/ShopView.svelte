<!--
  §9.1 shop view (tile grid), in the shared item order ([D-115]); category
  emoji and colour belong to the aisle headers ([D-37]). A tap checks an item
  off (with the undo toast). It keeps its place, crossed out, until its aisle
  is finished and put away ([D-377]); the rest of the current trip ([D-18])
  sits in "Erledigt (N)". A tap restores it in either place. No adding or
  editing here: the pencil button hands off to the list view's add box (startAdding).
-->
<script lang="ts">
	import { flushSync, untrack } from 'svelte';
	import type { Item } from '#lib/db.js';
	import { listCategories, listRows } from '#lib/state/data.js';
	import { templateLookup as templates } from '#lib/state/template-lookup.js';
	import { recentlyChecked, tripEndsAt } from '#lib/sorting.js';
	import { setChecked, toggleChecked } from '#lib/actions/items.js';
	import { displayName } from '#lib/item-name.js';
	import { uiDensity, itemSort } from '#lib/state/prefs.js';
	import { itemSortOrDefault } from '#lib/sorting.js';
	import { shopFocusRequested } from '#lib/state/add-focus.js';
	import { startAdding } from '#lib/components/list/start-adding.js';
	import { AISLE_FOLD_MS, dur, ROW_FLIP_MS } from '#lib/state/motion.js';
	import { Now } from '#lib/state/clock.svelte.js';
	import { t } from '#lib/i18n/index.js';
	import DoneItems from './DoneItems.svelte';
	import ProductSheet from '#lib/components/item/ProductSheet.svelte';
	import { LiveSelection } from '#lib/state/live-selection.svelte.js';
	import ShopItems from './ShopItems.svelte';
	import PrevItemsLink from '#lib/components/common/PrevItemsLink.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import Pencil from '@lucide/svelte/icons/pencil';
	import { SvelteMap, SvelteSet } from 'svelte/reactivity';
	import { createTapGuard, noteMoved, tapPoint } from './tap-guard';
	import { focusNeighbour, neighbourOf } from '#lib/components/common/focus-neighbour.js';

	interface Props {
		listId: string;
	}

	let { listId }: Props = $props();

	// The rows this screen shows, never the list's whole history ([D-308]).
	let rowsStore = $derived(listRows(listId));
	// "Nothing on this list" vs "Dexie has not answered yet".
	let itemsLoaded = $derived(rowsStore.loaded);
	let checkOffs = $derived($rowsStore.checkOffs);
	let counts = $derived($rowsStore.counts);
	let categoriesStore = $derived(listCategories(listId));
	let categories = $derived($categoriesStore);
	let templateLookup = $derived($templates);

	// §9.1's two empty states: no living row at all, or every row checked.
	let hasAnyItems = $derived(counts.open + counts.done > 0);
	let unchecked = $derived($rowsStore.open);
	let sort = $derived(itemSortOrDefault($itemSort));
	// The done pile empties when the trip ends ([D-18]), even on an idle screen.
	const now = new Now((at) => tripEndsAt(checkOffs, at));
	let done = $derived(recentlyChecked(checkOffs, now.value));

	// The list density ([D-313]).
	let rows = $derived($uiDensity === 'list');
	// Under aisle headers a ticked item keeps its place until its aisle is put
	// away ([D-377]); „Liste“ and A–Z have no aisle to finish, so there it
	// leaves at once.
	let holds = $derived(!rows && sort === 'category');
	// The items seen open on this screen and not put away since: whoever ticks
	// one, it stays. Leaving the screen lets go of them all. Each with the
	// purchase date it had, which taking a tick back restores ([D-303]).
	const here = new SvelteMap<string, string | null>();
	$effect.pre(() => {
		const open = unchecked;
		const gone = holds ? [] : done;
		untrack(() => {
			for (const item of open) here.set(item.id, item.last_bought_at);
			for (const item of gone) here.delete(item.id);
		});
	});
	let held = $derived(holds ? done.filter((item) => here.has(item.id)) : []);
	let settled = $derived(held.length > 0 ? done.filter((item) => !held.includes(item)) : done);
	let shown = $derived(held.length > 0 ? [...unchecked, ...held] : unchecked);

	function putAway(items: Item[], aisle: HTMLElement): void {
		// Its focus goes to the next aisle, else the one before, else "edit list".
		// It scrolls there for a keyboard only, as focusNeighbour does.
		const focused = document.activeElement;
		if (focused && aisle.contains(focused)) {
			const next = neighbourOf(aisle, {
				within: (el) => el.closest('.shop-items'),
				rows: '.aisle'
			});
			(next?.querySelector<HTMLElement>('.tile-check') ?? addButton)?.focus({
				preventScroll: !focused.matches(':focus-visible')
			});
		}
		// What stands below, in its column and under the aisles, slides up, for
		// longer than a tile's own slide: no tap on it counts meanwhile ([D-213]).
		const at = performance.now() + dur(AISLE_FOLD_MS) - ROW_FLIP_MS;
		for (const el of root?.querySelectorAll('.tile-wrap, .done-row') ?? [])
			if (
				aisle.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING &&
				(aisle.parentElement?.contains(el) || !el.closest('.shop-items'))
			)
				noteMoved(el, at);
		for (const item of items) here.delete(item.id);
	}
	// One item out of stock keeps its aisle unfinished, and all that was ticked
	// there with it. A tick elsewhere says the shopper has moved on: the ticked
	// items of every unfinished aisle off the screen go to "Erledigt" ([D-381]).
	// Not of cards side by side, where scrolling would move the other columns.
	function tidyAway(tile: Element): void {
		if (tile.closest('.aisle-cards')) return;
		const ticked = new Set(held.map((item) => item.id));
		const gone = [...(root?.querySelectorAll('.aisle') ?? [])]
			.filter((aisle) => {
				const { top, bottom } = aisle.getBoundingClientRect();
				return bottom < 0 || top > innerHeight;
			})
			.map((aisle) =>
				[...aisle.querySelectorAll<HTMLElement>('[data-item]')].map((el) => el.dataset.item ?? '')
			)
			// A finished one has its countdown, or was told to stay.
			.filter((ids) => ids.some((id) => !ticked.has(id)))
			.flatMap((ids) => ids.filter((id) => ticked.has(id)));
		if (gone.length === 0) return;
		// A focus in there goes to the tile tapped, which not every browser focuses.
		const focused = document.activeElement?.closest<HTMLElement>('[data-item]')?.dataset.item;
		if (focused && gone.includes(focused))
			tile.querySelector<HTMLElement>('.tile-check')?.focus({ preventScroll: true });
		const at = tile.getBoundingClientRect().top;
		flushSync(() => {
			for (const id of gone) here.delete(id);
		});
		// Not left to the browser's scroll anchoring: WebKit has none, and in the
		// others it did not act on this change, which left the tile a row higher.
		scrollBy({ top: tile.getBoundingClientRect().top - at, behavior: 'instant' });
		for (const row of root?.querySelectorAll('.done-row') ?? []) noteMoved(row);
	}

	// The history less the trip's rows, which are in the done pile.
	let previousCount = $derived(counts.done + counts.kept - done.length);

	// A row that leaves the grid (a co-shopper checked it) closes its sheet.
	const detail = new LiveSelection(() => shown);

	// [D-213], see tap-guard.ts.
	const acceptTap = createTapGuard();
	function check(item: Item, event: MouseEvent): void {
		const button = event.currentTarget;
		const tile = button instanceof HTMLElement ? button.closest('[data-item]') : null;
		if (!acceptTap(tapPoint(event), tile)) return;
		if (holds) {
			if (tile && !item.checked) tidyAway(tile);
			void tickInPlace(item);
			return;
		}
		// The ticked tile leaves the grid: its focus goes to the tile that takes
		// its place, else the one before, else "edit list".
		focusNeighbour(event, {
			within: (row) => row.closest('.shop-items'),
			rows: '.tile-check',
			fallback: () => addButton
		});
		void toggleChecked(item);
	}

	// A tile that keeps its place is its own undo, so no toast covers the ones
	// below ([D-379]); a screen reader still hears what the tap did.
	let spoken = $state('');
	async function tickInPlace(item: Item): Promise<void> {
		const ticked = !item.checked;
		await setChecked(item, ticked, { notBought: true, boughtBefore: here.get(item.id) });
		const name = displayName(item);
		spoken = ticked ? t('history_toast_checked', { name }) : t('history_toast_restored', { name });
	}

	let addButton = $state<HTMLElement | null>(null);

	// Come here by the list view's "Einkaufen gehen", at the foot of its rows.
	let root = $state<HTMLElement | null>(null);
	$effect(() => {
		if (!root || !$shopFocusRequested) return;
		root.focus({ preventScroll: true });
		scrollTo(0, 0);
		shopFocusRequested.set(false);
	});

	// Failed photos by item id, shared by the tiles and the sheet, so neither
	// shows a broken image (§9.2).
	let failedPhotos = new SvelteSet<string>();
</script>

<div bind:this={root} tabindex="-1" class="shop-view flex flex-col outline-none">
	<p class="sr-only" role="status">{spoken}</p>
	<ShopItems
		loaded={$itemsLoaded}
		hasAny={hasAnyItems}
		items={shown}
		{sort}
		{categories}
		templates={templateLookup}
		{rows}
		{failedPhotos}
		oncheck={check}
		oninfo={(item) => detail.open(item.id)}
		paused={detail.id !== null}
		onputaway={putAway}
	/>

	<!-- Above the done section: "edit list" acts on what is still to buy. -->
	<div class="flex justify-center py-3.5">
		<Button bind:ref={addButton} variant="outline" class="gap-2 px-5" onclick={startAdding}>
			<!-- A pencil, not a plus: it goes to edit the list ([D-213]). -->
			<Pencil />
			{t('shop_jump_to_add')}
		</Button>
	</div>

	<DoneItems items={settled} {categories} onrestore={toggleChecked} />

	{#if previousCount > 0}
		<PrevItemsLink {listId} count={previousCount} />
	{/if}
</div>

<ProductSheet
	item={detail.item}
	{categories}
	templates={templateLookup}
	photoFailed={detail.id !== null && failedPhotos.has(detail.id)}
	onphotoerror={() => {
		if (detail.id !== null) failedPhotos.add(detail.id);
	}}
	onclose={detail.close}
/>
