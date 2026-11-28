<script lang="ts">
	import { dialogSurface, fitVisualViewport } from '#lib/components/ui/dialog/dialog-surface.js';
	import DialogOverlay from '#lib/components/ui/dialog/dialog-overlay.svelte';
	import { floatSurface } from '#lib/components/ui/card/card-surface.js';
	import { AlertDialog as AlertDialogPrimitive } from 'bits-ui';
	import { cn, type WithoutChild, type WithoutChildrenOrChild } from '#lib/utils.js';
	import AlertDialogPortal from './alert-dialog-portal.svelte';
	import type { ComponentProps } from 'svelte';

	let {
		ref = $bindable(null),
		class: className,
		portalProps,
		...restProps
	}: WithoutChild<AlertDialogPrimitive.ContentProps> & {
		portalProps?: WithoutChildrenOrChild<ComponentProps<typeof AlertDialogPortal>>;
	} = $props();

	$effect(() => {
		if (ref) return fitVisualViewport(ref);
	});
</script>

<AlertDialogPortal {...portalProps}>
	<DialogOverlay data-slot="alert-dialog-overlay" />
	<AlertDialogPrimitive.Content
		bind:ref
		data-slot="alert-dialog-content"
		class={cn(floatSurface, dialogSurface, className)}
		{...restProps}
	/>
</AlertDialogPortal>
