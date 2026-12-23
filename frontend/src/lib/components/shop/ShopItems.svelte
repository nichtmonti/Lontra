<!--
  The shop view's item area (§9.1): loading and empty states, then the
  items as labels of snapping widths ([D-377]), in aisles or one A–Z grid;
  or, with `rows`, as one run of rows in aisle order (or A–Z), each led by
  its category ([D-313]). Shared by ShopView and /dev/gallery ([D-228]). The
  gallery harnesses find a cell by `data-item`.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import { cubicOut } from 'svelte/easing';
	import { on } from 'svelte/events';
	import type { CategoryTemplate, Item, ListCategory } from '#lib/db.js';
	import { groupByAisle, sortByName } from '#lib/sorting.js';
	import { categoryName, categoryOf } from '#lib/categories.js';
	import type { TileMark } from './tile-model';
	import { dur, flipNear, ROW_FLIP_MS } from '#lib/state/motion.js';
	import EmptyState from '#lib/components/common/EmptyState.svelte';
	import ViewEmptyState from '#lib/components/common/ViewEmptyState.svelte';
	import ShopAisle from './ShopAisle.svelte';
	import ShopTile from './ShopTile.svelte';
	import {
		cardsFor,
		LANE_COLUMNS,
		lanesFor,
		placeAisles,
		snapSpans,
		textWidth,
		tileNeed,
		type TileFonts
	} from './snap';
	import { noteMoved } from './tap-guard';
	import { tileModel } from './tile-model';

	interface Props {
		/** False until the store has answered: a skeleton, not "empty". */
		loaded: boolean;
		/** Any living item at all — "no items" and "all done" are different
		 *  empty states (§9.1). */
		hasAny: boolean;
		/** What is still to buy, and what was ticked off and keeps its place. */
		items: Item[];
		sort: 'az' | 'category';
		categories: ListCategory[];
		templates: Map<string, CategoryTemplate>;
		/** The list density ([D-313]): one run of rows with no aisle headers,
		 *  each led by its category's icon. */
		rows: boolean;
		/** Ids whose photo failed to load; shared with the caller's sheet. */
		failedPhotos: SvelteSet<string>;
		oncheck: (item: Item, event: MouseEvent) => void;
		oninfo: (item: Item) => void;
		/** Something covers the tiles: no finished aisle leaves meanwhile. */
		paused?: boolean;
		/** A finished aisle folds away ([D-377]). */
		onputaway: (items: Item[], aisle: HTMLElement) => void;
		/** Rendered under a tile, inside its grid cell. */
		below?: Snippet<[Item]>;
	}

	let {
		loaded,
		hasAny,
		items,
		sort,
		categories,
		templates,
		rows,
		failedPhotos,
		oncheck,
		oninfo,
		paused = false,
		onputaway,
		below
	}: Props = $props();

	// The tiles re-measure whether their text is cut ([D-83]) when the line
	// they measure against can have changed: the probe has the grid's inline
	// padding, in rem, so its width follows the shop's width and the text size;
	// and when a font finishes loading. The probe sits above the aisles in the
	// tree (.shop-items is display: contents), so a re-measure
	// inside its notification resizes only deeper boxes, tiles and aisles,
	// which the browser delivers in the same frame. A size at the probe's depth
	// or above changing there would be a ResizeObserver loop error.
	// The content box, not the border box: a text-size change moves the padding
	// inside a width that stays.
	let probeBox = $state<DOMRectReadOnly>();
	let fontsLoaded = $state(0);
	$effect(() =>
		document.fonts ? on(document.fonts, 'loadingdone', () => fontsLoaded++) : undefined
	);
	// A new token whenever either changes; the tiles only watch it.
	let remeasure = $derived([probeBox, fontsLoaded]);

	// The tiles' widths ([D-377]), from the probe's own type and width. The gap
	// is .shop-grid's.
	const GAP = 6;
	let probe = $state<HTMLElement | null>(null);
	let type = $derived.by(() => {
		void remeasure;
		if (!probe) return null;
		const [name, note, quantity] = [...probe.children].map((el) => {
			const { fontWeight, fontSize, fontFamily } = getComputedStyle(el);
			return `${fontWeight} ${fontSize} ${fontFamily}`;
		});
		const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
		return { fonts: { name, note, quantity } satisfies TileFonts, rem };
	});
	// Read here until the observer's first report: the tiles are drawn once the
	// probe is there, so they need its width at once. Drawn before it they would
	// slide into place, and a sliding tile refuses taps ([D-213]).
	let width = $derived(probeBox?.width ?? contentWidth(probe));

	function contentWidth(el: HTMLElement | null): number {
		if (!el) return 0;
		const { width, paddingInlineStart, paddingInlineEnd } = getComputedStyle(el);
		return parseFloat(width) - parseFloat(paddingInlineStart) - parseFloat(paddingInlineEnd) || 0;
	}
	let lanes = $derived(type ? lanesFor(width, GAP, type.rem) : 1);

	function spansOf(items: Item[], lane: number): number[] {
		if (!type) return snapSpans(Array<number>(items.length).fill(0), 0, GAP);
		const { fonts, rem } = type;
		const needs = items.map((item) => {
			const model = tileModel(item, failedPhotos.has(item.id));
			const lead = model.photo ? 'photo' : model.hidesDetails ? 'info' : null;
			return tileNeed({ ...model, lead }, fonts, rem, textWidth);
		});
		return snapSpans(needs, lane, GAP);
	}

	// A tile's slide is also what the tap guard keys on ([D-213]): Svelte runs
	// it only for a tile whose place changed.
	function slide(
		node: Element,
		positions: { from: DOMRect; to: DOMRect },
		params: Parameters<typeof flipNear>[2]
	) {
		noteMoved(node);
		return flipNear(node, positions, params);
	}

	let alphabetical = $derived.by(() => {
		if (sort !== 'az' || rows) return { items: [], spans: [] };
		const sorted = sortByName(items);
		return { items: sorted, spans: spansOf(sorted, (width - GAP * (lanes - 1)) / lanes) };
	});
	let aisles = $derived(
		sort === 'category' && !rows ? groupByAisle(items, categories, templates) : []
	);

	// The aisles as cards in columns, where two or more fit ([D-378]). An aisle
	// keeps its column until their number changes; one that comes back, too.
	let cards = $derived(type ? cardsFor(width, type.rem) : { columns: 1, lane: 0 });
	let placed: { columns: number; at: Map<string, number> } = { columns: 0, at: new Map() };
	let columns = $derived.by(() => {
		const { columns: count, lane } = cards;
		const fitted = aisles.map((aisle) => ({ aisle, spans: spansOf(aisle.items, lane) }));
		const at = placeAisles(
			fitted.map(({ aisle, spans }) => ({
				id: aisle.category.id,
				rows: spans.reduce((sum, span) => sum + span, 0) / LANE_COLUMNS
			})),
			count,
			placed.columns === count ? placed.at : new Map()
		);
		placed = { columns: count, at };
		return Array.from({ length: count }, (_, column) =>
			fitted.filter(({ aisle }) => at.get(aisle.category.id) === column)
		);
	});
	// The finished aisles told to stay; here, because a turned tablet sets the
	// columns anew.
	const kept = new SvelteSet<string>();

	// The marked run: one grid, the aisle order kept without its headers.
	let marked = $derived.by(() => {
		if (!rows) return [];
		const order =
			sort === 'az'
				? sortByName(items)
				: groupByAisle(items, categories, templates).flatMap((aisle) => aisle.items);
		return order.map((item) => {
			const category = categoryOf(item, categories);
			return { item, category: category?.id ?? '', mark: markOf(category) };
		});
	});
	let markFor = $derived(new Map(marked.map((row, i) => [row.item.id, { ...row, i }])));

	function markOf(category: ListCategory | undefined): TileMark | null {
		if (!category) return null;
		return {
			icon: category.icon,
			color: category.color,
			name: categoryName(category, templates)
		};
	}
</script>

{#snippet tiles(items: Item[], spans: number[], lanes: number)}
	<div class="shop-grid grid" class:marked={rows} style="--columns: {LANE_COLUMNS * lanes}">
		{#each items as item, i (item.id)}
			{@const row = markFor.get(item.id)}
			<div
				class="tile-wrap min-w-0"
				data-item={item.id}
				style={rows ? undefined : `--span: ${spans[i]}`}
				data-cat={row?.category}
				data-run-start={row && marked[row.i - 1]?.category !== row.category ? '' : undefined}
				data-run-end={row && marked[row.i + 1]?.category !== row.category ? '' : undefined}
				animate:slide={{ duration: dur(ROW_FLIP_MS), easing: cubicOut }}
			>
				<ShopTile
					{item}
					row={rows}
					mark={row?.mark}
					color={categoryOf(item, categories)?.color}
					photoFailed={failedPhotos.has(item.id)}
					onphotoerror={() => failedPhotos.add(item.id)}
					oncheck={(event) => oncheck(item, event)}
					oninfo={() => oninfo(item)}
					span={spans[i]}
					{remeasure}
				/>
				{@render below?.(item)}
			</div>
		{/each}
	</div>
{/snippet}

<!-- The three type sizes of a tile, for its width. -->
<div class="shop-probe" aria-hidden="true" bind:this={probe} bind:contentRect={probeBox}>
	<span class="text-base font-demi"></span>
	<span class="text-note font-book"></span>
	<span class="text-tile font-bold"></span>
</div>
<div class="shop-items">
	{#if probe}
		<!-- Unreached when the route preloaded ([D-205]); the fallback for a
		     read that outlasted the preload's cap. -->
		{#if !loaded}
			<EmptyState aria-busy="true" />
		{:else if !hasAny}
			<ViewEmptyState view="shop" state="empty" />
		{:else if rows && items.length > 0}
			{@render tiles(
				marked.map((row) => row.item),
				[],
				1
			)}
		{:else if sort === 'az' && items.length > 0}
			{@render tiles(alphabetical.items, alphabetical.spans, lanes)}
		{:else}
			<!-- One block for the aisles and the state after them, so the last
			     aisle folds away like any other. The key: a new number of columns
			     sets the aisles anew, without folding the old ones away. -->
			{#key columns.length}
				<div class:aisle-cards={columns.length > 1} style="--cards: {columns.length}">
					{#each columns as column, i (i)}
						<div class="aisle-column">
							{#each column as { aisle, spans } (aisle.category.id)}
								{@const id = aisle.category.id}
								<ShopAisle
									title={categoryName(aisle.category, templates)}
									icon={aisle.category.icon}
									color={aisle.category.color}
									open={aisle.items.filter((item) => !item.checked).length}
									card={columns.length > 1}
									bind:kept={
										() => kept.has(id), (keep) => void (keep ? kept.add(id) : kept.delete(id))
									}
									{paused}
									onputaway={(el) => onputaway(aisle.items, el)}
								>
									{@render tiles(aisle.items, spans, 1)}
								</ShopAisle>
							{/each}
						</div>
					{/each}
				</div>
			{/key}
			{#if items.length === 0}
				<ViewEmptyState view="shop" state="done" />
			{/if}
		{/if}
	{/if}
</div>
