<!--
  Every real overlay shape in the app, driven with in-memory fixtures so
  e2e/tiles/overlay-audit.spec.ts can sweep them across the target device
  matrix with zero backend ([D-367]).
-->
<script lang="ts">
	import { t } from '#lib/i18n/index.js';
	import type { Item, ListCategory } from '#lib/db.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import PromptDialog from '#lib/components/ui/PromptDialog.svelte';
	import ConfirmDialog from '#lib/components/ui/ConfirmDialog.svelte';
	import Sheet from '#lib/components/ui/Sheet.svelte';
	import { Field, FieldLabel } from '#lib/components/ui/field/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import RuledRows from '#lib/components/common/RuledRows.svelte';
	import SettingsRow from '#lib/components/settings/SettingsRow.svelte';
	import ItemDetailSheet from '#lib/components/list/ItemDetailSheet.svelte';
	import CategoryFormSheet from '#lib/components/categories/CategoryFormSheet.svelte';
	import { TEMPLATES } from './fixtures';

	type OverlayId =
		| 'prompt-simple'
		| 'prompt-nickname'
		| 'prompt-error'
		| 'prompt-rename-shared'
		| 'confirm-danger'
		| 'sheet-item'
		| 'sheet-category'
		| 'sheet-actions';

	const OVERLAYS: { id: OverlayId; label: string }[] = [
		{ id: 'prompt-simple', label: 'Eingabe (1 Feld)' },
		{ id: 'prompt-nickname', label: 'Spitzname (Beschreibung)' },
		{ id: 'prompt-error', label: 'Spitzname (Fehler)' },
		{ id: 'prompt-rename-shared', label: 'Liste umbenennen (2 Felder)' },
		{ id: 'confirm-danger', label: 'Bestätigen (Konto löschen)' },
		{ id: 'sheet-item', label: 'Artikel bearbeiten' },
		{ id: 'sheet-category', label: 'Kategorie anlegen' },
		{ id: 'sheet-actions', label: 'Listen-Menü' }
	];

	// All 21 seeded aisles, matching a real freshly created list.
	const SEEDED_CATS: ListCategory[] = [...TEMPLATES.values()]
		.filter((tpl) => !tpl.retired)
		.map((tpl) => ({
			id: tpl.slug,
			list: 'gallery',
			slug: tpl.slug,
			name: null,
			icon: tpl.icon,
			color: tpl.color,
			sort_order: tpl.sort_order,
			updated: '',
			created: '',
			deleted_at: null
		}));

	const SAMPLE_ITEM: Item = {
		id: 'overlay-item',
		list: 'gallery',
		name: 'Vollmilch 3,5 %',
		name_de: null,
		name_en: null,
		quantity: '2 l',
		note: 'Bio, Glasflasche',
		category_key: 'dairy_eggs',
		barcode: null,
		image_url: null,
		checked: false,
		checked_at: null,
		last_bought_at: null,
		modified_by: null,
		updated: '2026-11-27T10:00:00Z',
		created: '2026-11-27T10:00:00Z',
		deleted_at: null
	};

	let open = $state<OverlayId | null>(null);
	let localDraft = $state('');
	const close = () => (open = null);
</script>

<section class="overlays-page" data-overlays-ready>
	<h2>Dialoge &amp; Blätter (Zielgeräte-Prüfung)</h2>
	<p class="hint">
		Jede Produktions-Oberfläche zum Öffnen auf dem aktuellen Viewport, unabhängig vom Backend.
	</p>
	<div class="flex flex-wrap gap-2">
		{#each OVERLAYS as entry (entry.id)}
			<Button variant="outline" data-overlay={entry.id} onclick={() => (open = entry.id)}>
				{entry.label}
			</Button>
		{/each}
	</div>
</section>

<PromptDialog
	open={open === 'prompt-simple'}
	title={t('home_clone_title')}
	label={t('home_clone_prompt')}
	value={t('home_clone_default_name', { name: 'Wocheneinkauf' })}
	submitLabel={t('home_action_duplicate')}
	onsubmit={close}
	oncancel={close}
/>

<PromptDialog
	open={open === 'prompt-nickname'}
	title={t('settings_nickname_title')}
	label={t('settings_nickname')}
	description={t('settings_nickname_hint')}
	value="Anna"
	onsubmit={close}
	oncancel={close}
/>

<PromptDialog
	open={open === 'prompt-error'}
	title={t('settings_nickname_title')}
	label={t('settings_nickname')}
	description={t('settings_nickname_hint')}
	value=""
	error={t('common_required')}
	onsubmit={close}
	oncancel={close}
/>

<PromptDialog
	open={open === 'prompt-rename-shared'}
	title={t('home_action_rename')}
	label={t('home_rename_shared_label')}
	value="Wocheneinkauf"
	onsubmit={close}
	oncancel={close}
>
	<Field class="mb-4" hint={t('home_rename_local_hint')}>
		<FieldLabel for="gallery-rename-local">{t('home_rename_local_label')}</FieldLabel>
		<Input
			id="gallery-rename-local"
			type="text"
			dir="auto"
			autocomplete="off"
			enterkeyhint="done"
			bind:value={localDraft}
			placeholder="Wocheneinkauf"
		/>
	</Field>
</PromptDialog>

<ConfirmDialog
	open={open === 'confirm-danger'}
	title={t('settings_delete_account')}
	body={t('settings_delete_account_no_lists')}
	confirmLabel={t('settings_delete_account_confirm')}
	danger="strong"
	onconfirm={close}
	oncancel={close}
/>

<ItemDetailSheet
	item={open === 'sheet-item' ? SAMPLE_ITEM : null}
	categories={SEEDED_CATS}
	templates={TEMPLATES}
	onclose={close}
	onedit={() => {}}
	onremove={close}
/>

<CategoryFormSheet
	listId="gallery"
	target={open === 'sheet-category' ? { kind: 'add' } : null}
	categories={SEEDED_CATS}
	templates={TEMPLATES}
	onclose={close}
/>

<Sheet
	open={open === 'sheet-actions'}
	title="Wocheneinkauf"
	description={t('list_shared_name', { name: 'Zuhause' })}
	onclose={close}
>
	<RuledRows flush>
		<SettingsRow label={t('home_action_share')} flush opens onclick={close} />
		<SettingsRow label={t('home_action_rename')} flush opens onclick={close} />
		<SettingsRow label={t('home_action_duplicate')} flush opens onclick={close} />
		<SettingsRow label={t('categories_edit')} flush opens onclick={close} />
		<SettingsRow label={t('home_action_leave')} tone="danger" flush opens onclick={close} />
	</RuledRows>
</Sheet>

<style>
	.overlays-page {
		display: grid;
		gap: 12px;
		padding-block: 20px;
	}
	h2 {
		font-size: 0.9375rem;
		font-weight: 700;
	}
	.hint {
		max-width: 80ch;
		font-size: 0.8125rem;
		color: var(--muted-foreground);
	}
</style>
