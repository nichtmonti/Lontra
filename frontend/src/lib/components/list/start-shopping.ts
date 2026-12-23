import { shopFocusRequested } from '#lib/state/add-focus.js';
import { chooseView } from '#lib/state/view-choice.js';

/** Hand off to checking off, startAdding's way back: the shop view opens at its
 *  top and takes the focus, whose button is gone ([D-374]). */
export function startShopping(): void {
	shopFocusRequested.set(true);
	void chooseView('shop');
}
