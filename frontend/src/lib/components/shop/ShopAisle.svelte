<!--
  One aisle of the shop's tiles, and how it ends ([D-377]): once its last item
  is ticked, the header says where the aisle goes and a line runs out, then it
  folds away and its items stand under "Erledigt". "Nicht ausblenden" stops
  that and becomes "Ausblenden". Unticking an item stops it too.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { slide, type TransitionConfig } from 'svelte/transition';
	import AisleHeader from '#lib/components/common/AisleHeader.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { t } from '#lib/i18n/index.js';
	import { AISLE_FOLD_MS, dur } from '#lib/state/motion.js';
	import { createTapGuard, tapPoint } from './tap-guard';

	/** Long enough to read the header and reach its button. */
	const PUT_AWAY_MS = 5000;

	interface Props {
		title: string;
		icon: string | null | undefined;
		color: string | null | undefined;
		/** How many items are still to buy; at 0 the aisle is finished. */
		open: number;
		/** One of the cards side by side ([D-378]). */
		card?: boolean;
		/** Told to stay, once finished. */
		kept?: boolean;
		/** Something covers the aisle: the countdown waits and starts afresh. */
		paused?: boolean;
		onputaway: (aisle: HTMLElement) => void;
		children: Snippet;
	}

	let {
		title,
		icon,
		color,
		open,
		card = false,
		kept = $bindable(false),
		paused = false,
		onputaway,
		children
	}: Props = $props();

	let section = $state<HTMLElement | null>(null);
	let finished = $derived(open === 0);
	let counting = $derived(finished && !kept && !paused);

	function putAway(): void {
		if (section) onputaway(section);
	}

	// A double tap's second press would land on the button's other meaning ([D-213]).
	const acceptTap = createTapGuard();
	function toggleKept(event: MouseEvent): void {
		if (!acceptTap(tapPoint(event))) return;
		if (kept) putAway();
		else kept = true;
	}

	// What follows closes up to where a header stands under the bar, never past
	// it: the rows already scrolled out of sight take nothing on screen with
	// them. An aisle scrolled past goes at once, and nothing moves. Measured, as
	// WebKit has no scroll anchoring. Not a card: scrolling for one column would
	// move the others ([D-378]).
	function fold(node: HTMLElement): TransitionConfig {
		if (card) return slide(node, { duration: dur(AISLE_FOLD_MS) });
		const bottom = () => node.getBoundingClientRect().bottom;
		const header = node.querySelector('.cat-head');
		const stop = Math.min(bottom(), header ? parseFloat(getComputedStyle(header).top) : 0);
		return {
			...slide(node, { duration: bottom() < 0 ? 0 : dur(AISLE_FOLD_MS) }),
			tick: () => {
				if (bottom() < stop) scrollBy({ top: bottom() - stop, behavior: 'instant' });
			}
		};
	}

	$effect(() => {
		if (!counting) return;
		const timer = setTimeout(putAway, PUT_AWAY_MS);
		return () => clearTimeout(timer);
	});
	// Kept is about this finish; the next one counts down again.
	$effect(() => {
		if (!finished && kept) kept = false;
	});
</script>

{#snippet finish()}
	{@const label = kept ? t('shop_aisle_hide') : t('shop_aisle_keep')}
	<Button
		variant="category"
		size="pill"
		class="ms-auto"
		aria-label={`${label}, ${title}`}
		onclick={toggleKept}
	>
		{label}
	</Button>
	{#if counting}
		<span class="aisle-countdown" style="--put-away: {PUT_AWAY_MS}ms" aria-hidden="true"></span>
	{/if}
{/snippet}

<section class="aisle" bind:this={section} out:fold>
	<AisleHeader
		{title}
		{icon}
		{color}
		count={open}
		done={finished}
		note={finished && !kept ? t('shop_aisle_leaving') : ''}
		end={finished ? finish : undefined}
	/>
	{@render children()}
</section>
