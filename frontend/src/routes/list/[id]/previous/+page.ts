// Read before the screen renders ([D-205]); see ../+page.ts.
import { preloadPrevious } from '#lib/state/data.js';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ params }) => {
	await preloadPrevious(params.id);
};
