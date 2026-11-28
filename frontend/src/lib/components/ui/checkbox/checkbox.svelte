<!--
  A checkbox in the app's state language ([D-314]): checked is the soft green
  a chosen option wears ([D-281]), with the done row's tick; unchecked is the
  secondary's white with a firm edge ([D-284]). Built directly on a native
  <input type="checkbox"> with `appearance-none` (as NativeSelect does for
  <select>), so keyboard, label click and form state are the browser's own.
-->
<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import { cn, type WithElementRef } from '#lib/utils.js';
	import type { HTMLInputAttributes } from 'svelte/elements';

	let {
		ref = $bindable(null),
		checked = $bindable(false),
		onCheckedChange,
		class: className,
		...restProps
	}: Omit<WithElementRef<HTMLInputAttributes, HTMLInputElement>, 'type' | 'checked'> & {
		checked?: boolean;
		onCheckedChange?: (checked: boolean) => void;
	} = $props();
</script>

<span class={cn('relative inline-grid size-5 shrink-0 place-items-center', className)}>
	<input
		bind:this={ref}
		type="checkbox"
		bind:checked
		data-slot="checkbox"
		onchange={(event) => onCheckedChange?.(event.currentTarget.checked)}
		class="peer col-start-1 row-start-1 size-full cursor-pointer appearance-none rounded-chip border border-faint bg-surface-2 checked:border-primary-line checked:bg-primary-soft disabled:cursor-not-allowed disabled:not-checked:border-transparent disabled:not-checked:bg-tint-strong"
		{...restProps}
	/>
	<Check
		class="pointer-events-none col-start-1 row-start-1 hidden size-3.5 text-primary-text peer-checked:block peer-disabled:text-muted-foreground"
		strokeWidth={2.4}
		aria-hidden="true"
	/>
</span>
