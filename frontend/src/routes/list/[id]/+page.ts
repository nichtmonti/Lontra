// Read again each time the list itself shows ([D-205]), back from a sub-screen
// included: the layout's `load` runs once per list.
import { preloadRows } from '#lib/state/data.js';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ params }) => {
	await preloadRows(params.id);
};
