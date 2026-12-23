// The list's data is read before the screen renders, so it appears whole
// instead of filling in ([D-205]).
import { preloadList } from '#lib/state/data.js';
import { settleView } from '#lib/state/view-choice.js';
import type { LayoutLoad } from './$types';

export const load: LayoutLoad = async ({ params }) => {
	// First, so the view it chooses is the one preloaded.
	await settleView(params.id).catch(() => {});
	await preloadList(params.id);
};
