// What the add field decides, without a DOM (§9, §9.1); AddBar owns the
// input, focus and the combobox.
import type { CategoryTemplate, Item, ListCategory } from '#lib/db.js';
import { displayName, nameKeys } from '#lib/item-name.js';
import { lastBoughtLabel } from '#lib/sorting.js';
import { categoryName, categoryOf, othersCategory } from '#lib/categories.js';
import { normalizeName } from '#lib/normalize.js';
import { classify, type Corpus } from '#lib/classify.js';
import { matchedPrefixLength, type DictIndexEntry, type Ranked } from '#lib/typeahead.js';
import { cleanSpaces, readTypedAmount, splitQuantity, type Amounted } from '#lib/amount.js';
import { findByName } from '#lib/dedup.js';

/** Starts the as-typed row's key; never collides with a suggestion key
 *  (normalized names / item ids). */
const TYPED_PREFIX = '__typed__';

export interface Suggestion {
	key: string;
	name: string;
	/** The category's icon; empty when it has none (CategoryIcon draws the fallback). */
	icon: string;
	color: string;
	categoryLabel: string;
	/** The list's category-row slug to resolve on create — dictionary hits only. */
	categorySlug: string | null;
	/** §6.10's "last bought", for this list's picks only ([D-18]); null for a
	 *  dictionary hit or a name with no purchase stamp. */
	when: string | null;
	/** How many leading characters of `name` the query matched (bolded); 0 for
	 *  a synonym hit ("Rahm" → Sahne). */
	matchLength: number;
	/** The as-typed add: no ✕, since there is no name to suppress yet. */
	typed?: true;
	/** Set when an add of it lands on an open item of the list: that item's
	 *  quantity and note, '' for none. */
	onList?: { quantity: string; note: string };
	/** The open item this name is the plural of ("Apple" for "Apples"). */
	singularOnList?: string;
}

export interface ListContext {
	categories: ListCategory[];
	templates: Map<string, CategoryTemplate>;
}

/** The list's own live category row for a slug, if it has one. */
function categoryForSlug(slug: string | null, categories: ListCategory[]) {
	return slug ? categories.find((c) => c.deleted_at === null && c.slug === slug) : undefined;
}

function shown(cat: ListCategory | undefined, ctx: ListContext) {
	return {
		icon: cat?.icon ?? '',
		color: cat?.color ?? 'gray',
		categoryLabel: cat ? categoryName(cat, ctx.templates) : ''
	};
}

/**
 * The §9 ranking (#lib/typeahead), resolved into dropdown rows. Takes only the
 * ranked survivors, since resolving a row scans the category rows. `now` is the
 * caller's clock, so "heute"/"gestern" re-derives at midnight.
 */
export function resolveSuggestions(
	ranked: Ranked[],
	q: string,
	now: number,
	ctx: ListContext
): Suggestion[] {
	return ranked.map((r) => {
		if (r.kind === 'dict') {
			// A dictionary hit shows in the list's row for its slug, else Others (§6.6).
			const cat = categoryForSlug(r.slug, ctx.categories) ?? othersCategory(ctx.categories);
			return {
				key: r.key,
				name: r.display,
				...shown(cat, ctx),
				categorySlug: r.slug,
				when: null,
				matchLength: matchedPrefixLength(r.display, q)
			};
		}
		const name = displayName(r.item);
		return {
			key: normalizeName(name),
			name,
			...shown(categoryOf(r.item, ctx.categories), ctx),
			categorySlug: null,
			when: lastBoughtLabel(r.item, now),
			matchLength: matchedPrefixLength(name, q)
		};
	});
}

/**
 * The category an add lands in. A selected dictionary hit keeps its own
 * aisle; the head-noun classifier (§9 [D-48]) fills only what would
 * otherwise be null (Others).
 */
function categoryKeyForAdd(
	name: string,
	dictSlug: string | null,
	categories: ListCategory[],
	corpus: Corpus
): string | null {
	return categoryForSlug(dictSlug, categories)?.id ?? classify(name, corpus);
}

/**
 * The dropdown's rows: the suggestions, then the as-typed add, drawn as one
 * more candidate with the aisle an add of it takes (§9 [D-48], [D-332]). Left
 * out when a suggestion is the typed name already, since a second row for it
 * read as two items ([D-305]).
 *
 * `leads` puts it first, where Enter takes it ({@link isPluralOfKnown}).
 *
 * Its key changes with the suggestions above it: bits-ui re-highlights the
 * first candidate only when an item mounts while the highlighted node has left
 * the document, so a suggestion arriving after the keystroke (a late live
 * query, a sync push) takes the highlight only if the as-typed row remounts.
 */
export function withTypedCandidate(
	suggestions: Suggestion[],
	typedName: string,
	corpus: Corpus,
	ctx: ListContext,
	leads = false
): Suggestion[] {
	const key = normalizeName(typedName);
	if (!typedName.trim() || suggestions.some((s) => normalizeName(s.name) === key)) {
		return suggestions;
	}
	const cat = categoryOf({ category_key: classify(typedName.trim(), corpus) }, ctx.categories);
	const typed: Suggestion = {
		key: TYPED_PREFIX + (leads ? 'first' : '') + suggestions.map((s) => s.key).join('\u0000'),
		name: typedName,
		...shown(cat, ctx),
		categorySlug: null,
		when: null,
		matchLength: typedName.length,
		typed: true
	};
	if (!leads) return [...suggestions, typed];
	// Remounted for the same reason: the highlight sits on the suggestion that
	// led until the plural's last letter was typed.
	return [typed, ...suggestions.map((s) => ({ ...s, key: TYPED_PREFIX + 'after' + s.key }))];
}

/**
 * Whether the typed name is the plural of a known one the dictionary does not
 * list ("apples", "Tomaten"). It is a whole word then, not the start of
 * "applesauce" or "Tomatensauce", which would be the top match otherwise. A
 * plural the dictionary lists ("Röstis") is its entry's name.
 */
export function isPluralOfKnown(
	typedName: string,
	known: Set<string>,
	dictIndex: DictIndexEntry[],
	plurals: readonly string[]
): boolean {
	if (!singularsOf(typedName, plurals).some((singular) => known.has(singular))) return false;
	const key = normalizeName(typedName);
	return !dictIndex.some((entry) => entry.forms.includes(key));
}

/** The normalized words `name` may be the plural of. */
function singularsOf(name: string, plurals: readonly string[]): string[] {
	const key = normalizeName(name);
	return plurals
		.filter((tail) => key.endsWith(tail) && key.length - tail.length >= 3)
		.map((tail) => key.slice(0, -tail.length));
}

/**
 * The list's open items by normalized name. Of two living rows with one name
 * the first counts, as in `findByName`, which decides what an add does. Built
 * when the list changes, not per keystroke.
 */
export function openItemsByKey(items: Item[]): Map<string, Item> {
	const living = new Map<string, Item>();
	for (const item of items) {
		if (item.deleted_at !== null) continue;
		for (const key of nameKeys(item)) if (!living.has(key)) living.set(key, item);
	}
	return new Map([...living].filter(([, item]) => !item.checked));
}

/** Says on each row whether the list has it already, or has its singular. */
export function markOnList(
	candidates: Suggestion[],
	openItems: Map<string, Item>,
	plurals: readonly string[]
): Suggestion[] {
	return candidates.map((c) => {
		const item = openItems.get(normalizeName(c.name));
		if (item) return { ...c, onList: { quantity: item.quantity, note: item.note ?? '' } };
		for (const singular of singularsOf(c.name, plurals)) {
			const near = openItems.get(singular);
			if (near) return { ...c, singularOnList: displayName(near) };
		}
		return c;
	});
}

/** The name an add would commit, or null when there is nothing to add (only
 *  whitespace, or nothing left after normalizing). */
export function addableName(rawName: string): string | null {
	const name = rawName.trim();
	return name && normalizeName(name) ? name : null;
}

export type AddPlan =
	/** §9.1: an active match jumps, a checked or remembered one re-activates. */
	{ kind: 'existing'; item: Item } | { kind: 'create'; name: string; categoryKey: string | null };

/** What adding an `addableName()` does to this list. */
export function planAdd(
	name: string,
	dictSlug: string | null,
	items: Item[],
	categories: ListCategory[],
	corpus: Corpus
): AddPlan {
	const existing = findByName(items, name);
	if (existing) return { kind: 'existing', item: existing };
	return {
		kind: 'create',
		name,
		categoryKey: categoryKeyForAdd(name, dictSlug, categories, corpus)
	};
}

/**
 * Every normalized name the dictionary (in this locale) or the list holds, so
 * a typed name that is one of them keeps its number ("Tempo 100", [D-285]).
 * Built when the dictionary or the list changes, not per keystroke.
 */
export function knownNameKeys(
	dictIndex: DictIndexEntry[],
	rowsByKey: Map<string, Item>
): Set<string> {
	const keys = new Set(rowsByKey.keys());
	for (const entry of dictIndex) for (const form of entry.forms) keys.add(form);
	return keys;
}

export interface TypedEntry extends Amounted {
	/** What follows the first comma; '' for none. */
	note: string;
}

/** A comma with a digit on both sides ("1,5 l") separates nothing. */
const NOTE_COMMA = /,(?!\d)|(?<!\d),/gu;

const commasIn = (text: string) => [...text.matchAll(NOTE_COMMA)].map((m) => m.index);

/**
 * The typed text as a name, the amount written with it ([D-285]) and a note
 * after a comma ("Milch 2 l, bio"). A known name keeps its own comma
 * ("Tomaten, passiert 500 ml"), also while it is being typed. An amount may come after the comma
 * instead ("Milch, bio 2 l").
 */
export function typedEntry(query: string, known: Set<string>): TypedEntry {
	const isKnown = (name: string) => known.has(normalizeName(name));
	const comma = commasIn(query)[ownCommas(query, known)] ?? -1;
	const head = query.slice(0, comma).trim();
	if (comma < 0 || !head) {
		return { ...readTypedAmount(query, isKnown), note: '' };
	}
	const named = readTypedAmount(head, isKnown);
	const rest = cleanSpaces(query.slice(comma + 1));
	return named.quantity ? { ...named, note: rest } : { name: named.name, ...noteAmount(rest) };
}

/**
 * The first amount in a note's comma-separated parts, and the note without
 * it. A part may be the amount, start with it ("2 l bio") or end with it;
 * beside other words it needs a unit, since "Typ 405" and "2 Monate gereift"
 * hold no amount.
 */
function noteAmount(note: string): { quantity: string; note: string } {
	const parts = note.split(NOTE_COMMA).map((part) => part.trim());
	for (const [i, part] of parts.entries()) {
		const { quantity, name: rest } = partAmount(part);
		if (!quantity) continue;
		return { quantity, note: parts.with(i, rest).filter(Boolean).join(', ') };
	}
	return { quantity: '', note };
}

function partAmount(part: string): Amounted {
	// Alone: the amount after some name.
	const alone = readTypedAmount(`x ${part}`, () => false);
	if (alone.quantity && alone.name === 'x') return { name: '', quantity: alone.quantity };
	const beside = readTypedAmount(part, () => false);
	return /\p{L}/u.test(beside.quantity) ? beside : { name: part, quantity: '' };
}

/** How many of the text's first commas belong to a known name it holds, or
 *  is the start of. */
function ownCommas(query: string, known: Set<string>): number {
	if (!query.includes(',')) return 0;
	const text = normalizeName(splitQuantity(query).name);
	let own = 0;
	for (const name of known) {
		if (!name.includes(',')) continue;
		const whole = text.startsWith(name) && !/[\p{L}\p{N}]/u.test(text.charAt(name.length));
		if (whole || name.startsWith(text)) own = Math.max(own, commasIn(name).length);
	}
	return own;
}
