// An expired demo's end ([D-234]): the server has deleted the account, or
// will at its next sweep, so the device's copy goes too, and the start screen
// says why it is back.
import { tick } from 'svelte';
import { logout } from '#lib/auth/index.js';

/** The start screen shows that the last demo expired, until the next starts. */
export const expiry = $state({ notice: false });

let ending = false;

/** Wipe this device's copy of the expired demo and return to the start screen. */
export async function endExpiredDemo(): Promise<void> {
	if (ending) return;
	ending = true;
	expiry.notice = true;
	try {
		// After the flush that showed the session: the root layout then sees the
		// sign-out as one and goes home ([D-185]), off a list the next demo
		// will not have.
		await tick();
		await logout();
	} finally {
		ending = false;
	}
}
