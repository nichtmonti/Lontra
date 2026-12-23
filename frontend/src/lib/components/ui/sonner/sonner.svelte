<script lang="ts">
	import { on } from 'svelte/events';
	import { mode } from 'mode-watcher';
	import { Toaster as Sonner, type ToasterProps as SonnerProps } from 'svelte-sonner';
	import CheckIcon from '@lucide/svelte/icons/check';
	import CircleAlertIcon from '@lucide/svelte/icons/circle-alert';

	let { ...restProps }: SonnerProps = $props();

	// The on-screen keyboard shrinks the visual viewport alone, so a toast at
	// the page's bottom would lie behind it. Sonner reads one offset up to 600px
	// wide and the other above; the gaps are its own.
	let covered = $state(0);
	$effect(() => {
		const vv = window.visualViewport;
		if (!vv) return;
		const sync = () => {
			const zoomed = vv.scale > 1.05;
			covered = zoomed ? 0 : Math.max(0, Math.round(innerHeight - vv.height - vv.offsetTop));
		};
		sync();
		const offs = [on(vv, 'resize', sync), on(vv, 'scroll', sync)];
		return () => offs.forEach((off) => off());
	});
</script>

<Sonner
	theme={mode.current}
	class="toaster group"
	style="--normal-bg: var(--color-surface); --normal-text: var(--color-foreground); --normal-border: var(--color-border);"
	offset={{ bottom: covered + 24 }}
	mobileOffset={{ bottom: covered + 16 }}
	{...restProps}
>
	<!-- The app sends plain, done and failed toasts only (#lib/toasts); app.css gives a failure a red edge ([D-375]). -->
	{#snippet successIcon()}
		<CheckIcon class="size-4 text-primary-text" strokeWidth={2.5} />
	{/snippet}
	{#snippet errorIcon()}
		<CircleAlertIcon class="size-4 text-danger" />
	{/snippet}
</Sonner>
