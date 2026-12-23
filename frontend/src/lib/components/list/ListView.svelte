<!--
  §9.1 "List view (rows) — planning & editing": the active items in the shared
  item order ([D-115]) under the pinned add box, with the item sheet.
-->
<script lang="ts">
	import {
		listCategories,
		listCheckOffs,
		listCounts,
		listOpenItems,
		listRememberedItems
	} from '#lib/state/data.js';
	import { templateLookup } from '#lib/state/template-lookup.js';
	import { itemSort } from '#lib/state/prefs.js';
	import { Now } from '#lib/state/clock.svelte.js';
	import { itemSortOrDefault, livingItems, recentlyChecked, tripEndsAt } from '#lib/sorting.js';
	import { LiveSelection } from '#lib/state/live-selection.svelte.js';
	import AddBar from '#lib/components/add/AddBar.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import ShoppingCart from '@lucide/svelte/icons/shopping-cart';
	import { t } from '#lib/i18n/index.js';
	import { startShopping } from './start-shopping';
	import ListItems from './ListItems.svelte';
	import ItemDetailSheet from './ItemDetailSheet.svelte';
	import PrevItemsLink from '#lib/components/common/PrevItemsLink.svelte';
	import { scrollBehavior } from '#lib/state/motion.js';
	import { removeItem } from '#lib/actions/items.js';
	import { neighbourOf } from '#lib/components/common/focus-neighbour.js';
	import { nameTakenBy } from '#lib/dedup.js';
	import type { Item } from '#lib/db.js';

	interface Props {
		listId: string;
	}

	let { listId }: Props = $props();

	// The rows this screen shows, never the list's whole history ([D-308]).
	let openStore = $derived(listOpenItems(listId));
	let checkOffsStore = $derived(listCheckOffs(listId));
	let countsStore = $derived(listCounts(listId));
	let categoriesStore = $derived(listCategories(listId));

	// Distinguishes "nothing on this list" from "Dexie has not answered yet".
	// All three, so no frame shows one without the others.
	let openLoaded = $derived(openStore.loaded);
	let checkOffsLoaded = $derived(checkOffsStore.loaded);
	let countsLoaded = $derived(countsStore.loaded);
	let itemsLoaded = $derived($openLoaded && $checkOffsLoaded && $countsLoaded);
	let active = $derived($openStore);
	let checkOffs = $derived($checkOffsStore);
	let counts = $derived($countsStore);
	let categories = $derived($categoriesStore);
	let templatesMap = $derived($templateLookup);

	let hasAnyItems = $derived(counts.open + counts.done > 0);
	// The count must move when the trip ends ([D-18]) even if no row does.
	const now = new Now((at) => tripEndsAt(checkOffs, at));
	// The history less the trip's rows, as the shop view counts it.
	let previousCount = $derived(
		counts.done + counts.kept - recentlyChecked(checkOffs, now.value).length
	);

	let sort = $derived(itemSortOrDefault($itemSort));

	// The item sheet (§9.1); a row that leaves the plan closes it.
	const detail = new LiveSelection(() => active);

	// A rename into a name another row on the list answers to (§8.3 merges
	// only an add, so the list would show it twice). The rows it checks are
	// read only while the sheet is open.
	let sheetOpen = $derived(detail.id !== null);
	let living: Item[] = [];
	$effect(() => {
		if (!sheetOpen) return;
		return listRememberedItems(listId).subscribe((rows) => (living = livingItems(rows)));
	});
	function nameTaken(name: string, item: Item): boolean {
		return nameTakenBy(living, name, item.id);
	}

	function slotOf(itemId: string): HTMLElement | undefined {
		return [...(listRoot?.querySelectorAll<HTMLElement>('[data-item]') ?? [])].find(
			(slot) => slot.dataset.item === itemId
		);
	}

	// The row whose name takes the focus when the sheet removes its item: the
	// next one, else the one before.
	function rowAfterRemove(item: Item): HTMLElement | null | undefined {
		const name = slotOf(item.id)?.querySelector<HTMLElement>('.row-name');
		return name && neighbourOf(name, { within: () => listRoot, rows: '.row-name' });
	}

	// The add box's dedup jump (§9.1).
	function handleJump(itemId: string): void {
		const el = slotOf(itemId);
		if (!el) return;
		// A JS argument, which app.css's reduced-motion rule cannot reach.
		el.scrollIntoView({ behavior: scrollBehavior(), block: 'center' });
	}

	// The add bar's fixed height (--band-h) feeds --addbar-h, where aisle
	// headers stick in the list view (other views inherit 0px from app.css).
	let listRoot: HTMLDivElement | null = $state(null);
</script>

<div class="block" bind:this={listRoot} style="--addbar-h: var(--band-h)">
	<AddBar {listId} onjump={handleJump} onopen={detail.open} />

	<ListItems
		loaded={itemsLoaded}
		hasAny={hasAnyItems}
		{active}
		{sort}
		{categories}
		templates={templatesMap}
		onopen={(item) => detail.open(item.id)}
		onremove={(item) => void removeItem(item)}
	/>

	{#if active.length > 0}
		<!-- The way to checking off, as the shop view has its "edit list" ([D-374]). -->
		<div class="flex justify-center py-3.5">
			<Button variant="outline" class="gap-2 px-5" onclick={startShopping}>
				<ShoppingCart />
				{t('list_go_shopping')}
			</Button>
		</div>
	{/if}

	<!-- Always shown: this is the only route to the screen, which has its own
	     empty state for a list with nothing aged out yet ([D-18]). -->
	<PrevItemsLink {listId} count={previousCount} always />

	<ItemDetailSheet
		item={detail.item}
		{categories}
		templates={templatesMap}
		onclose={detail.close}
		{rowAfterRemove}
		{nameTaken}
	/>
</div>
