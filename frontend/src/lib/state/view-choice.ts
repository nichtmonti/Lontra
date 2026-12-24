// Which view a list opens in (§9.1). The choice is the device's last one
// ([D-101]), but "Bearbeiten" lapses: adding an item needs it, so it stuck, and
// new users went shopping in it and removed what they had bought ([D-374]).
// Back after a trip's pause, a list with something to buy opens in "Einkaufen".
import { on } from 'svelte/events';
import { db, getMeta, setMeta } from '#lib/db.js';
import { TRIP_GAP_MS } from '#lib/sorting.js';
import { listView, type ListView } from './prefs';

/** The user's choice, which holds until the app is next left for long. */
export async function chooseView(view: ListView): Promise<void> {
	await db.transaction('rw', db.meta, async () => {
		await listView.set(view);
		await setMeta('left_at', null);
	});
}

/** When the app was left, if that is long enough ago to end the choice. */
function lapsed(leftAt: number | null | undefined): boolean {
	return typeof leftAt === 'number' && Date.now() - leftAt >= TRIP_GAP_MS;
}

/** Notes when the app is left, keeping a pause no list has answered yet. */
async function leave(): Promise<void> {
	if (!lapsed(await getMeta('left_at'))) await setMeta('left_at', Date.now());
}

/** Forgets a short pause: only time away counts, not time in the app. */
async function comeBack(): Promise<void> {
	const leftAt = await getMeta('left_at');
	if (typeof leftAt === 'number' && !lapsed(leftAt)) await setMeta('left_at', null);
}

/** Watches the app being left and come back to. An unreadable database only
 *  costs the reset. */
export function watchLeaving(): () => void {
	void comeBack().catch(() => {});
	return on(document, 'visibilitychange', () => {
		void (document.visibilityState === 'hidden' ? leave() : comeBack()).catch(() => {});
	});
}

/** Before a list shows: after a long pause, back to "Einkaufen" if it has
 *  something to buy. An empty one keeps the view that can fill it. Either way
 *  the pause is over, or the view would turn once the list had an item. */
export async function settleView(listId: string): Promise<void> {
	if (!lapsed(await getMeta('left_at'))) return;
	const open = await db.items
		.where('list')
		.equals(listId)
		.filter((item) => item.deleted_at === null && !item.checked)
		.count();
	if (open > 0) await chooseView('shop');
	else await setMeta('left_at', null);
}
