<!--
  The rename prompt itself ([D-360]): the shared name every member sees
  ([D-08]) and, when `offerLocal`, the member's private one under it, with
  the shared name as its placeholder. Whether to offer it is
  RenameListDialog's, which reads the roster; this renders the fields with no
  data behind them, so the design gallery opens the same prompt the app does.
  What `onsubmit` receives is both names, trimmed; with the private field
  hidden, the private name as it was.
-->
<script lang="ts">
	import { untrack } from 'svelte';
	import { t } from '#lib/i18n/index.js';
	import { maxBytesFor } from '#lib/field-contract.js';
	import PromptDialog from '#lib/components/ui/PromptDialog.svelte';
	import { Field, FieldLabel } from '#lib/components/ui/field/index.js';
	import { Input } from '#lib/components/ui/input/index.js';

	let {
		open,
		globalName,
		localName,
		offerLocal,
		busy,
		error,
		onsubmit,
		oncancel
	}: {
		open: boolean;
		globalName: string;
		localName: string;
		offerLocal: boolean;
		busy: boolean;
		error: string | undefined;
		onsubmit: (globalName: string, localName: string) => void;
		oncancel: () => void;
	} = $props();

	// Seeded on each open only, as the prompt's own field is.
	let localDraft = $state('');
	$effect(() => {
		if (open) localDraft = untrack(() => localName);
	});
</script>

<PromptDialog
	{open}
	title={t('home_action_rename')}
	label={offerLocal ? t('home_rename_shared_label') : t('common_name')}
	maxlength={maxBytesFor('lists', 'name')}
	value={globalName}
	{busy}
	{error}
	onsubmit={(name) => onsubmit(name, offerLocal ? localDraft.trim() : localName)}
	{oncancel}
>
	{#if offerLocal}
		<Field class="mb-4" hint={t('home_rename_local_hint')}>
			<FieldLabel for="rename-local-input">{t('home_rename_local_label')}</FieldLabel>
			<Input
				id="rename-local-input"
				type="text"
				dir="auto"
				autocomplete="off"
				enterkeyhint="done"
				bind:value={localDraft}
				placeholder={globalName}
				maxlength={maxBytesFor('memberships', 'local_name')}
				disabled={busy}
			/>
		</Field>
	{/if}
</PromptDialog>
