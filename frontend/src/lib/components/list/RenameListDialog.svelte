<!--
  A list's one rename, for both of its ⋮ menus ([D-270]). The private field
  ([D-360]) shows while the list has another member, or while there is a
  private name to clear; a list only this account is on gets the shared field
  alone. This decides which, from the roster; RenameListPrompt draws it. What
  `onsubmit` receives is both names, trimmed; the caller sends what changed.
-->
<script lang="ts">
	import RenameListPrompt from './RenameListPrompt.svelte';
	import { listRoster } from '#lib/state/data.js';
	import { refreshRoster } from '#lib/sync/index.js';

	let {
		open,
		listId,
		globalName,
		localName,
		busy,
		error,
		onsubmit,
		oncancel
	}: {
		open: boolean;
		listId: string;
		globalName: string;
		localName: string;
		busy: boolean;
		error: string | undefined;
		onsubmit: (globalName: string, localName: string) => void;
		oncancel: () => void;
	} = $props();

	// The cached roster (§7.4), read again on open as the leave's is: it is
	// fetched once a session, so a member who joined since is not in it yet.
	// Until it loads, a list counts as this account's alone.
	$effect(() => {
		if (open && listId) void refreshRoster(listId).catch(() => {});
	});
	let rosterStore = $derived(listRoster(listId));
	let rosterLoaded = $derived(rosterStore.loaded);
	let offerLocal = $derived(localName !== '' || ($rosterLoaded && $rosterStore.length > 1));
</script>

<RenameListPrompt
	{open}
	{globalName}
	{localName}
	{offerLocal}
	{busy}
	{error}
	{onsubmit}
	{oncancel}
/>
