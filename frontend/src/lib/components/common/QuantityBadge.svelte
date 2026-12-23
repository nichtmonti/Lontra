<!--
  §9.1: the free-text quantity ([D-20]) as a display-only badge, for the
  shop's label, the list density's row and the done row ([D-86]). On a label
  it is bold and large, with no chip, like a price ([D-377]); its colour is
  the label's. On the tinted row it is the aisle header's count chip, opaque,
  so the row's wash never stacks under its text ([D-329]). The shop's are a
  step larger: in the aisle the quantity is read at arm's length ([D-213]). Inside
  a tile the chip carries its paint only; position and truncation are
  shop-tile.css's, which a utility here would outrank ([D-83]); outside a
  tile (the add field's candidates, [D-332]) the caller places it with
  `class`. Renders nothing for an empty quantity. The editable control is
  QuantityControl.
-->
<script lang="ts">
	import { cn } from '#lib/utils.js';
	import ChangedValue from './ChangedValue.svelte';

	interface Props {
		quantity: string;
		/** The quantity this one is about to replace. */
		was?: string;
		variant?: 'tile' | 'label' | 'tile-category' | 'plain';
		/** A tile hides its text layers from assistive tech: its check
		 *  button's label names the item ([D-83]). */
		'aria-hidden'?: 'true';
		/** Placement outside a tile; never inside one ([D-83]). */
		class?: string;
		/** The chip, for a tile that measures whether it cuts the quantity. */
		ref?: HTMLElement | null;
	}

	let {
		quantity,
		was,
		variant = 'tile',
		'aria-hidden': ariaHidden,
		class: className,
		ref = $bindable(null)
	}: Props = $props();
</script>

{#if quantity}
	<span
		class={cn(
			'qty tabular-nums',
			variant === 'label' ? 'font-bold' : 'font-demi',
			variant === 'label'
				? 'text-tile'
				: variant === 'tile-category'
					? 'text-qty cat-text-65 cat-surface-14 rounded-chip px-1.5 py-0.5'
					: variant === 'tile'
						? 'text-qty text-muted-foreground bg-tint-strong rounded-chip px-1.5 py-0.5'
						: 'text-qty self-center text-muted-foreground',
			// Red and green reach 4.5:1 on the plain ground, not on the grey.
			was && 'bg-surface ring-1 ring-border ring-inset',
			className
		)}
		dir="auto"
		bind:this={ref}
		aria-hidden={ariaHidden}
	>
		{#if was}<ChangedValue {was} now={quantity} />{:else}{quantity}{/if}
	</span>
{/if}
