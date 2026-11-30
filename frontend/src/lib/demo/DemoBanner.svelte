<!--
  The demo's notice ([D-234]): when this account is deleted. Once it is due,
  or the session is rejected (§5.8) because the sweep already took it, the
  device's copy is wiped and the start screen says the demo expired.
-->
<script lang="ts">
	import { authState } from '#lib/auth/index.js';
	import { t } from '#lib/i18n/index.js';
	import { Now } from '#lib/state/clock.svelte.js';
	import { demoEndsAt } from './start';
	import { endExpiredDemo } from './expiry.svelte';

	const MINUTE = 60_000;
	const HOUR = 60 * MINUTE;

	// Each minute: the last hour counts minutes.
	const now = new Now((at) => at + MINUTE);
	let endsAt = $derived($authState.nickname === null ? null : demoEndsAt());
	let left = $derived(endsAt === null ? null : endsAt - now.value);
	let expired = $derived(!$authState.isValid || (left !== null && left <= 0));

	// The banner would say the data is deleted above lists still showing it.
	$effect(() => {
		if (expired) void endExpiredDemo();
	});

	let text = $derived.by(() => {
		if (left === null) return t('demo_banner');
		if (left >= HOUR) return t('demo_banner_hours', { count: Math.ceil(left / HOUR) });
		return t('demo_banner_minutes', { count: Math.max(1, Math.ceil(left / MINUTE)) });
	});
</script>

<!-- Soft red, the soft danger button's tones: everything here is deleted,
     and no visitor should take it for a real list. -->
<div
	class="border-b border-danger-line bg-danger-soft px-4 py-1.5 text-center text-meta text-danger"
	role="status"
	data-testid="demo-banner"
>
	{expired ? t('demo_expired') : text}
</div>
