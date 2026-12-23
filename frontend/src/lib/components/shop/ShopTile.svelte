<!--
  §9.1 one shop tile: a label as wide as its text needs ([D-377]), or at the
  list density the full-width check-off row ([D-313]). Pure presentation,
  shared with /dev/gallery; what it shows is tileModel()'s, and this file adds
  whether the text is cut.

  The card pattern ([D-83]): the check-off is a transparent button covering a
  plain box, so the door (a button may not nest one) sits in the tile's own
  grid. The door leads the tile: the photo's thumbnail, a row's category icon,
  each marked by an ⓘ badge, or the bare ⓘ ([D-331]). All styling is
  shop-tile.css's, keyed on the data attributes. The text layers are
  aria-hidden: the check button's label carries them.
-->
<script lang="ts">
	import { t } from '#lib/i18n/index.js';
	import type { Item } from '#lib/db.js';
	import QuantityBadge from '#lib/components/common/QuantityBadge.svelte';
	import CategoryIcon from '#lib/components/common/CategoryIcon.svelte';
	import { categoryStyle } from '#lib/categories.js';
	import Info from '@lucide/svelte/icons/info';
	import { showsDoor, spokenName, tileModel, type TileMark } from './tile-model';

	interface Props {
		item: Item;
		/** The list density's shape ([D-83], [D-313]). */
		row?: boolean;
		/** The row's category, shown first where no aisle header names it. */
		mark?: TileMark | null;
		/** The aisle's colour, for a label ([D-377]); a row's is its mark's. */
		color?: string | null;
		/** The photo errored; the tile stands without it. */
		photoFailed?: boolean;
		onphotoerror?: () => void;
		/** Gets the click, so the caller can tell where a finger landed. */
		oncheck?: (event: MouseEvent) => void;
		/** Opens the detail sheet; the door is its only trigger ([D-83]). */
		oninfo?: () => void;
		/** The label's columns ([D-377]): its line changes with them. */
		span?: number;
		/** Changes when the line the name is measured against can have
		 *  changed: the shop's width, the text size, a font (ShopItems). */
		remeasure?: unknown;
	}

	let {
		item,
		row = false,
		mark = null,
		color,
		photoFailed = false,
		onphotoerror,
		oncheck,
		oninfo,
		span,
		remeasure
	}: Props = $props();

	let model = $derived(tileModel(item, photoFailed));

	// Truncation ([D-83]): whether the name's clamp or the note's or the
	// quantity's ellipsis cuts text, which decides the door ([D-83]). One
	// line of name is cut in width, a label's two in height.
	let nameEl = $state<HTMLElement | null>(null);
	let noteEl = $state<HTMLElement | null>(null);
	let qtyEl = $state<HTMLElement | null>(null);
	let nameCut = $state(false);
	let noteCut = $state(false);
	let qtyCut = $state(false);

	// Primitives, because `model` is a new object on every store emission and
	// only a change the tile can show should re-measure.
	let measuredContent = $derived(
		[model.photo, model.name, model.note, model.quantity, model.hidesDetails].join('\u0000')
	);

	$effect(() => {
		const name = nameEl;
		const note = noteEl;
		const qty = qtyEl;
		void remeasure;
		void span;
		void row;
		void measuredContent;
		noteCut = note ? note.scrollWidth > note.clientWidth + 1 : false;
		qtyCut = qty ? qty.scrollWidth > qty.clientWidth + 1 : false;
		nameCut = name
			? name.scrollWidth > name.clientWidth + 1 ||
				(!row && !note && name.scrollHeight > name.clientHeight + 1)
			: false;
	});

	let door = $derived(showsDoor(model, nameCut || noteCut || qtyCut));
</script>

{#snippet leadFace()}
	{#if model.photo}
		<img
			class="tile-thumb"
			data-testid="tile-photo"
			src={item.image_url}
			alt=""
			loading="lazy"
			decoding="async"
			onerror={() => onphotoerror?.()}
		/>
	{:else if mark}
		<CategoryIcon icon={mark.icon} chip={2.125} />
	{/if}
{/snippet}

<div
	class="tile"
	class:row
	data-testid="tile"
	data-shape={row ? 'row' : 'label'}
	data-checked={item.checked ? '' : undefined}
	data-door={door ? '' : undefined}
	data-marked={mark ? '' : undefined}
	style={categoryStyle(mark ? mark.color : color)}
>
	<button
		type="button"
		class="tile-check"
		onclick={(event) => oncheck?.(event)}
		aria-label={t(item.checked ? 'shop_restore_tile' : 'shop_check_tile', {
			name: spokenName([model.name, model.quantity, model.note, mark?.name])
		})}
	></button>
	<span class="tile-text" aria-hidden="true">
		<span class="tile-name" bind:this={nameEl} dir="auto">
			{model.name}
		</span>
		{#if model.note}
			<span class="tile-meta">
				<span class="tile-note" bind:this={noteEl} dir="auto">{model.note}</span>
			</span>
		{/if}
	</span>
	<QuantityBadge
		quantity={model.quantity}
		variant={!row ? 'label' : mark ? 'tile-category' : 'tile'}
		aria-hidden="true"
		bind:ref={qtyEl}
	/>
	{#if door}
		<!-- [D-331]: the lead, so nothing comes and goes at the tile's end.
		     After the check in the focus order. -->
		<button
			type="button"
			class="tile-lead"
			onclick={() => oninfo?.()}
			aria-label={t('shop_product_info', { name: model.name })}
		>
			{#if model.photo || mark}
				<span class="tile-cat">{@render leadFace()}</span>
				<span class="tile-badge" aria-hidden="true">i</span>
			{:else}
				<Info class="tile-info-icon" />
			{/if}
		</button>
	{:else if mark}
		<span class="tile-lead" aria-hidden="true">
			<span class="tile-cat">{@render leadFace()}</span>
		</span>
	{/if}
</div>
