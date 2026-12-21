<!--
  The one sheet primitive, so modality behaves alike on every surface
  ([D-348]): a bits-ui dialog, the app's dialogs' own primitive, drawn at the
  bottom edge on a phone and as a card on a tablet ([D-359]). bits-ui does the portal, focus trap and return, scroll lock,
  Escape and outside taps; ui/dialog's Root adds Back. Nothing here moves the
  sheet for the keyboard: the browser brings a focused field into view.
-->
<script lang="ts">
	import { Dialog as DialogPrimitive } from 'bits-ui';
	import type { Snippet } from 'svelte';
	import * as Dialog from '#lib/components/ui/dialog/index.js';
	import { containTouchScroll, outsideTaps } from '#lib/components/ui/dialog/dialog-surface.js';
	import CloseButton from './CloseButton.svelte';
	import OverlayHead from './OverlayHead.svelte';

	interface Props {
		open: boolean;
		title: string;
		/** A line under the title, its dialog's description. */
		description?: string;
		onclose: () => void;
		children: Snippet;
		headerActions?: Snippet;
		/** It keeps what was typed as it closes: its close is a ✓ ([D-355]). */
		done?: boolean;
		/** The sheet's action, on its bottom edge while the content scrolls
		 *  under it ([D-327]). */
		footer?: Snippet;
		/** bits-ui's own, before it hands the focus back to what opened the
		 *  sheet: prevented, the focus stays where the caller put it. */
		onCloseAutoFocus?: (event: Event) => void;
	}

	let {
		open,
		title: titleText,
		description,
		onclose,
		children,
		headerActions,
		footer,
		done,
		onCloseAutoFocus
	}: Props = $props();

	const taps = outsideTaps();
</script>

<Dialog.Root
	bind:open
	onOpenChange={(o) => {
		if (!o) onclose();
	}}
>
	<Dialog.Portal>
		<!-- The scrim fades as long as the sheet slides; both leave faster than
		     they came ([D-352]). -->
		<Dialog.Overlay
			class="duration-(--motion-sheet-in) data-[state=closed]:duration-(--motion-sheet-out)"
		/>
		<!-- 80dvh, not 80vh: `vh` assumes the mobile URL bar expanded, so the
		     sheet would stop short. No focus moved on open: a focused field
		     would raise the keyboard over a sheet the user only meant to read.
		     On a tablet it is iPadOS's form sheet ([D-359]): a card centred across
		     the scrim, its top fixed so it grows downward, floating with a
		     dialog's shadow and sliding in from the screen's foot.
		     `containTouchScroll` attaches to the whole card ([D-365]): a swipe on
		     its gutters or above the home indicator would otherwise reach the page,
		     while the overflowing `.sheet-body` still scrolls. -->
		<DialogPrimitive.Content
			data-slot="sheet-content"
			{@attach containTouchScroll}
			class="fixed inset-x-0 bottom-0 z-(--layer-modal) mx-auto mt-24 flex h-auto max-h-[80dvh] max-w-(--app-max) flex-col rounded-t-card border-t border-line-strong bg-surface pl-[calc(1rem+var(--safe-area-left))] pr-[calc(1rem+var(--safe-area-right))] pt-4 pb-[calc(18px+env(safe-area-inset-bottom))] text-sm text-foreground shadow-sheet outline-none duration-(--motion-sheet-in) data-[state=closed]:duration-(--motion-sheet-out) ease-[cubic-bezier(0.32,0.72,0,1)] data-[state=closed]:animate-out data-[state=closed]:slide-out-to-bottom data-[state=open]:animate-in data-[state=open]:slide-in-from-bottom tablet:top-(--sheet-top) tablet:bottom-auto tablet:mt-0 tablet:max-w-(--sheet-max) tablet:rounded-card tablet:border tablet:px-4 tablet:pb-4 tablet:shadow-pop tablet:data-[state=closed]:slide-out-to-bottom-[100dvh] tablet:data-[state=open]:slide-in-from-bottom-[100dvh]"
			onOpenAutoFocus={(e) => {
				taps.opened();
				e.preventDefault();
			}}
			onInteractOutside={taps.guard}
			{onCloseAutoFocus}
		>
			<OverlayHead class="sheet-head mb-2.5 touch-pinch-zoom" actions={headerActions}>
				<!-- A title, like a screen's ([D-278]). -->
				{#snippet title()}
					<Dialog.Title>{titleText}</Dialog.Title>
					{#if description}
						<Dialog.Description class="mt-px truncate text-meta">{description}</Dialog.Description>
					{/if}
				{/snippet}
				{#snippet close()}
					<DialogPrimitive.Close>
						{#snippet child({ props })}<CloseButton {...props} {done} />{/snippet}
					</DialogPrimitive.Close>
				{/snippet}
			</OverlayHead>
			<!-- `overflow-y: auto` clips horizontally too (overflow-x computes to
			     auto), which would cut off full-width children's focus rings. The
			     padding slack, taken back as margin, keeps them clear of the clip
			     edge without moving anything. -->
			<!-- Its blocks 16px apart ([D-327]). Typing into a field scrolled out
			     of view makes the browser scroll back only to the caret's line;
			     the scroll padding brings the field's edge (11px above the line)
			     and its focus ring (4px outside the edge) along. -->
			<div
				class="sheet-body -mx-1.5 -mt-1.5 flex scroll-py-5 flex-col gap-4 overflow-y-auto overscroll-y-contain p-1.5"
			>
				{@render children()}
				{#if footer}
					<!-- Pinned where the scroll ends, so the action shows while long
					     content (a picker) scrolls under it; 6px down takes back the
					     body's slack. -->
					<div
						class="sheet-foot sticky -bottom-1.5 z-1 -mx-1.5 -mb-1.5 border-t border-border bg-surface px-1.5 pt-3 pb-1.5"
					>
						{@render footer()}
					</div>
				{/if}
			</div>
		</DialogPrimitive.Content>
	</Dialog.Portal>
</Dialog.Root>
