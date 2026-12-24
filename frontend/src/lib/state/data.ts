// The liveQuery-backed views every component reads (§9.3). Components never
// touch Dexie directly: they subscribe here and mutate through #lib/actions/*.
import Dexie from 'dexie';
import {
	db,
	getMeta,
	ownMembership,
	type Item,
	type ItemDictionary,
	type ListCategory,
	type ListRow,
	type Membership,
	type PendingOp
} from '#lib/db.js';
import {
	queryLatestCheckOffs,
	queryOpenRows,
	queryPendingOps,
	queryRememberedRows,
	queryShelfCounts,
	type ShelfCounts
} from '#lib/sync/index.js';
import { TRIP_GAP_MS } from '#lib/sorting.js';
import { live, preload, type LiveStore } from './live';
import {
	historySort,
	itemSort,
	localePref,
	listOrder,
	listSort,
	listView,
	uiDensity
} from './prefs';
import { suppressedNames } from './suppression';

/** A list the user is on: their membership row, with the name their screens
 *  show — their private override when set, else the list's shared name
 *  ([D-08], [D-360]) — and the shared name itself, for what acts on it. */
export type MyList = Membership & { name: string; globalName: string };

/** Its screens show a private name in place of the shared one ([D-360]);
 *  the list's ⋮ sheet names the shared one under it. */
export function hasPrivateName(list: MyList): boolean {
	return list.globalName !== '' && list.name !== list.globalName;
}

/** A membership row joined with its list's row (absent until the cycle names it). */
function myList(membership: Membership, list: ListRow | undefined): MyList {
	const globalName = list?.name ?? '';
	return { ...membership, name: membership.local_name || globalName, globalName };
}

/**
 * One membership per list, the newest. A list left and re-joined on another
 * device leaves this one a second row for it until the next sync drops the
 * stale one (cycle.ts), offline for as long as it is offline; every view
 * keys its lists by list, and a duplicate key blanked the home.
 */
function onePerList(rows: Membership[]): Membership[] {
	const byList = new Map<string, Membership>();
	for (const m of rows) {
		const kept = byList.get(m.list);
		if (!kept || m.updated > kept.updated) byList.set(m.list, m);
	}
	return [...byList.values()];
}

/** The user's lists are their membership rows, joined to the list index (§9.3). */
export const memberships = live<MyList[]>(
	async () => {
		const [rows, lists] = await Promise.all([db.memberships.toArray(), db.lists.toArray()]);
		const byId = new Map(lists.map((l) => [l.id, l] as const));
		return onePerList(rows).map((m) => myList(m, byId.get(m.list)));
	},
	[],
	'memberships'
);

/**
 * The `lists` index. `updated` here is the digest's `max_updated`, the newest
 * item/category timestamp, which §9.3's "recent activity" order sorts on; it is
 * not the server's lists.updated column.
 */
export const listIndex = live(() => db.lists.toArray(), [], 'lists');

/** The mirrored global reference data (§6.12), read-only to clients. */
export const categoryTemplates = live(
	() => db.category_templates.toArray(),
	[],
	'category_templates'
);

/** The mirrored item dictionary (§6.9). One store per caller, so a remount
 * does not replay a previous value until the first emission lands. */
export function itemDictionary(): LiveStore<ItemDictionary[]> {
	return live(() => db.item_dictionary.toArray(), []);
}

/** `meta.last_synced_at`, stamped by the leader after each cycle (§12.1). */
export const lastSyncedAt = live<string | null>(
	async () => (await getMeta('last_synced_at')) ?? null,
	null,
	'meta:last_synced_at'
);

/**
 * `meta.memberships_synced_at`: set once this account's memberships have been
 * pulled ([D-182]). Null means an empty `memberships` table is not an answer yet.
 */
export const membershipsSyncedAt = live<string | null>(
	async () => (await getMeta('memberships_synced_at')) ?? null,
	null,
	'meta:memberships_synced_at'
);

// A list's rows as the screens read them ([D-308]): each screen subscribes to
// the rows it shows, never the whole list, whose history and tombstones only
// grow. Views still sort and bucket with #lib/sorting.

/** How many rows sit on each shelf: the home card's counts, without reading a row. */
export function listCounts(listId: string): LiveStore<ShelfCounts> {
	return live(() => queryShelfCounts(listId), { open: 0, done: 0, kept: 0 }, `counts:${listId}`);
}

/** The list's newest change the server has stamped, removals included: the
 *  home card's "who, when" ([D-362]). One row, through `[list+updated]`. */
export function listLatestChange(listId: string): LiveStore<Item | undefined> {
	return live(
		() =>
			db.items
				.where('[list+updated]')
				.between([listId, Dexie.minKey], [listId, Dexie.maxKey])
				.last(),
		undefined,
		`latest:${listId}`
	);
}

/** The living, unchecked rows: what a home card pictures ([D-362]). */
export function listOpenItems(listId: string): LiveStore<Item[]> {
	return live(() => queryOpenRows(listId), [], `open:${listId}`);
}

/** The active list (§9.1): its open rows, the latest run of check-offs, which
 *  holds the current trip ([D-18]), and how many rows sit on each shelf. Read
 *  together: a tick moves a row from one to the other, and no frame may show it
 *  in neither ([D-377]), nor call a list done that a count says is empty. Both views of a
 *  list read this one query, so the tab that opens starts from what the other
 *  kept up to date ([D-205]). */
export function listRows(
	listId: string
): LiveStore<{ open: Item[]; checkOffs: Item[]; counts: ShelfCounts }> {
	return live(
		async () => {
			const [open, checkOffs, counts] = await Promise.all([
				queryOpenRows(listId),
				queryLatestCheckOffs(listId, TRIP_GAP_MS),
				queryShelfCounts(listId)
			]);
			return { open, checkOffs, counts };
		},
		{ open: [], checkOffs: [], counts: { open: 0, done: 0, kept: 0 } },
		`rows:${listId}`
	);
}

/** Living and remembered rows: what the add box, the import and the history read. */
export function listRememberedItems(listId: string): LiveStore<Item[]> {
	return live(() => queryRememberedRows(listId), [], `remembered:${listId}`);
}

/** Every category row of a list, tombstones included (the editor shows hidden ones). */
export function listCategories(listId: string): LiveStore<ListCategory[]> {
	return live(
		() => db.list_categories.where('list').equals(listId).toArray(),
		[],
		`list_categories:${listId}`
	);
}

/** The cached roster of a list (§7.4), its members in the order they joined,
 *  as the server lists them; the cache's own key order is by account id. */
export function listRoster(listId: string) {
	return live(
		() => db.roster.where('list').equals(listId).sortBy('joined'),
		[],
		`roster:${listId}`
	);
}

/** The membership row for one list, with the list's name. */
export function listMembership(listId: string): LiveStore<MyList | undefined> {
	return live<MyList | undefined>(
		async () => {
			const [m, list] = await Promise.all([ownMembership(listId), db.lists.get(listId)]);
			return m && myList(m, list);
		},
		undefined,
		`membership:${listId}`
	);
}

/**
 * `listId`'s queued ops, or the whole device's for `''` ([D-130]): what the
 * sync status ([D-296]), the §12.1 chip and the §9.3 unsynced counts read.
 */
export function outbox(listId: string): LiveStore<PendingOp[]> {
	return live(() => queryPendingOps(listId), [], `outbox:${listId}`);
}

/** How long a navigation waits for its screen's data before rendering anyway. */
const PRELOAD_CAP_MS = 1000;

/** `read`'s value, or `null` when it fails or takes longer than `capMs`. */
export function capped<T>(read: Promise<T>, capMs = PRELOAD_CAP_MS): Promise<T | null> {
	return Promise.race([
		read.catch(() => null),
		new Promise<null>((resolve) => setTimeout(() => resolve(null), capMs))
	]);
}

/**
 * What a list's route and its sub-screens share on their first frame
 * ([D-205]), awaited by the layout's `load`, which runs once per list. Capped,
 * so a stalled IndexedDB never holds a navigation; past the cap the screens'
 * `loaded` fallbacks apply.
 */
export async function preloadList(listId: string): Promise<void> {
	const reads = preload([
		memberships,
		membershipsSyncedAt,
		listIndex,
		lastSyncedAt,
		categoryTemplates,
		listMembership(listId),
		listRoster(listId),
		listCategories(listId),
		outbox(listId),
		listView,
		uiDensity,
		itemSort,
		historySort,
		suppressedNames
	] as LiveStore<unknown>[]);
	await capped(reads);
}

/** The list's own rows, for its page's `load`: that one runs on the way back
 *  from a sub-screen too, where the layout's does not. */
export async function preloadRows(listId: string): Promise<void> {
	await capped(preload([listRows(listId), listCategories(listId)] as LiveStore<unknown>[]));
}

/** What „Frühere Artikel“ adds to the layout's reads. */
export async function preloadPrevious(listId: string): Promise<void> {
	await capped(
		preload([listRememberedItems(listId), listCategories(listId)] as LiveStore<unknown>[])
	);
}

/** Every list's counts, for the switcher: a list's screen keeps only its own. */
export async function preloadSwitcher(): Promise<void> {
	const reads = (async () => {
		const rows = await db.memberships.toArray();
		await preload([
			memberships,
			listIndex,
			...rows.flatMap((m) => [listCounts(m.list), outbox(m.list)])
		] as LiveStore<unknown>[]);
	})();
	await capped(reads);
}

/**
 * Everything the home screen reads on its first frame ([D-205]): the lists,
 * their order, and each card's picture, counts, members, latest change and
 * unsynced count.
 */
export async function preloadHome(): Promise<void> {
	const reads = (async () => {
		const rows = await db.memberships.toArray();
		await preload([
			memberships,
			membershipsSyncedAt,
			listIndex,
			lastSyncedAt,
			listSort,
			listOrder,
			outbox(''),
			...rows.flatMap((m) => [
				listCounts(m.list),
				listOpenItems(m.list),
				listCategories(m.list),
				listRoster(m.list),
				listLatestChange(m.list),
				outbox(m.list)
			])
		] as LiveStore<unknown>[]);
	})();
	await capped(reads);
}

/** Everything the settings screen reads on its first frame ([D-205]). */
export async function preloadSettings(): Promise<void> {
	await capped(preload([memberships, suppressedNames, localePref] as LiveStore<unknown>[]));
}
