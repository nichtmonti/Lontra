<!--
  §9.1: the colour-tinted aisle header over a group, in both views ([D-86]),
  and over a settings group ([D-269]).
  Padding is --aisle-py and --aisle-head-gutter, deliberately 2px inside the
  rows ([D-129]). It sticks at --addbar-h (0 in
  the shop view). Layer 5 keeps it above every tile door (4); the add bar's
  dropdown clears it through .addwrap's bar layer ([D-131]).

  Ruled above and below ([D-332]).

  A finished aisle in the shop ([D-377]) wears a tick for its icon, a line
  under its name and, for the count, its own control.

  The count pill is cat-text-65, not -80: it stacks on the row's tint, and at
  80 several palette colours miss 4.5:1. design-tokens.test.ts pins the
  layers and the ratios.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import Check from '@lucide/svelte/icons/check';
	import { categoryStyle } from '#lib/categories.js';
	import { cn } from '#lib/utils.js';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import CategoryPlate from '#lib/components/common/CategoryPlate.svelte';

	interface Props {
		title: string;
		icon: string | null | undefined;
		/** A palette token: the aisle's colour, or a settings group's. */
		color: string | null | undefined;
		/** How many rows the group holds; a settings group shows none. */
		count?: number;
		/** Everything in the group is ticked off. */
		done?: boolean;
		/** A line under the title, announced as it appears; pass '' until then. */
		note?: string;
		/** Takes the count's place. */
		end?: Snippet;
		/** Off for a settings group, which does not stick. */
		sticky?: boolean;
	}

	let { title, icon, color, count, done = false, note, end, sticky = true }: Props = $props();
</script>

<header
	class={cn(
		'cat-head z-(--layer-sticky) flex items-center gap-2 px-(--aisle-head-gutter) cat-surface-12 border-y cat-border-26',
		// The control is taller than the count; the header is not.
		end ? 'aisle-head-end min-h-11 py-0.5' : 'py-(--aisle-py)',
		sticky && 'sticky top-(--addbar-h)'
	)}
	style={categoryStyle(color)}
>
	{#if done}
		<span
			class="grid size-6.5 flex-none place-items-center rounded-full bg-primary text-primary-foreground"
			aria-hidden="true"
		>
			<Check class="size-4" strokeWidth={3} />
		</span>
	{:else}
		<CategoryPlate {icon} size="head" band class="aisle-emoji" />
	{/if}
	<!-- A real heading ([D-213]): screen readers jump group to group by it.
	     Level 2 under the screen's own h1. -->
	<div class="aisle-head-text min-w-0">
		<h2 class={cn('cat-head-name type-section cat-text-70', end && 'truncate')}>{title}</h2>
		{#if note !== undefined}
			<p class="text-note font-book cat-text-65" role="status">{note}</p>
		{/if}
	</div>
	{#if end}
		{@render end()}
	{:else if count !== undefined}
		<Badge tone="category" class="cat-head-count ms-auto">{count}</Badge>
	{/if}
</header>
