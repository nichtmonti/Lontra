import { on } from 'svelte/events';

// The card a dialog or a confirmation is ([D-311], [D-327], [D-365]): centred
// in the visible viewport above any on-screen keyboard, --dialog-max wide or
// 16px in from the screen's edges, padded 16px like a sheet, its blocks 16px
// apart, never taller than the visible viewport (a long one scrolls inside,
// bounded by `overscroll-y-contain`).
export const dialogSurface =
	'fixed top-[calc(var(--vv-top,0px)+var(--vv-height,100dvh)/2)] left-1/2 z-(--layer-modal) grid max-h-[calc(var(--vv-height,100dvh)-2rem)] w-full max-w-[min(calc(100%-2rem),var(--dialog-max))] -translate-1/2 gap-4 overflow-y-auto overscroll-y-contain p-4 text-sm text-foreground outline-none transition-none duration-(--motion-pop) data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95';

// The one scrim behind every dialog, confirmation and sheet ([D-314], [D-365]):
// `touch-pinch-zoom` stops single-finger panning over the backdrop while
// keeping two-finger pinch-zoom accessible (WCAG 1.4.4).
export const dialogOverlay =
	'bg-overlay duration-(--motion-pop) supports-backdrop-filter:backdrop-blur-xs data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 fixed inset-0 touch-pinch-zoom isolate z-(--layer-modal)';

// As long as a sheet takes to arrive: a tap meant for the new screen comes later.
const OPENING_MS = 500;

/**
 * Which outside taps leave a dialog or sheet open ([D-372]): the second tap of
 * a double tap on what opened it, which lands on the new scrim, and any tap on
 * a toast, which lies above every layer. `opened` goes to bits-ui's
 * `onOpenAutoFocus`, fired on every open; `guard` to its `onInteractOutside`.
 */
export function outsideTaps(): { opened: () => void; guard: (event: Event) => void } {
	let openedAt = -Infinity;
	return {
		opened: () => (openedAt = performance.now()),
		guard: (event) => {
			const onToast =
				event.target instanceof Element && event.target.closest('[data-sonner-toast]') !== null;
			if (onToast || performance.now() - openedAt < OPENING_MS) event.preventDefault();
		}
	};
}

function allowsNativeTouch(target: EventTarget | null, boundary: HTMLElement): boolean {
	let node: Element | null =
		target instanceof Element ? target : target instanceof Node ? target.parentElement : null;
	while (node) {
		if (
			node instanceof HTMLInputElement ||
			node instanceof HTMLTextAreaElement ||
			node instanceof HTMLSelectElement
		) {
			return true;
		}
		if (node === boundary) return node.scrollHeight > node.clientHeight + 1;
		if (node.scrollHeight > node.clientHeight + 1) {
			const overflowY = getComputedStyle(node).overflowY;
			if (overflowY === 'auto' || overflowY === 'scroll') return true;
		}
		node = node.parentElement;
	}
	return boundary.scrollHeight > boundary.clientHeight + 1;
}

/**
 * Stops a single-finger swipe on a non-overflowing modal card or sheet body
 * from scrolling the page behind it on iOS Safari ([D-365]): WebKit ignores
 * `overscroll-behavior-y: contain` when a scroll container has no overflow
 * (WebKit Bug #243452), and bits-ui's BodyScrollLock only blocks `touchmove`
 * targeting `document.documentElement`. Pinch-zoom, form controls (caret and
 * selection-handle drags) and overflowing content stay untouched.
 */
export function containTouchScroll(el: HTMLElement): () => void {
	return on(
		el,
		'touchmove',
		(event) => {
			if (event.touches.length > 1 || !event.cancelable) return;
			if (allowsNativeTouch(event.target, el)) return;
			event.preventDefault();
		},
		{ passive: false }
	);
}

/**
 * Keeps a centred fixed dialog inside the visual viewport while an on-screen
 * keyboard is open ([D-365]): on iOS Safari (and Android Chrome under
 * resizes-visual), `100dvh` and `top: 50%` keep measuring the full layout
 * viewport, so a prompt dialog sits behind the keyboard once its input takes
 * focus.
 *
 * Writes both `--vv-top` (`offsetTop`) and `--vv-height` (`height`) so any
 * Safari visual-viewport pan is followed instead of double-counted (the bug
 * [D-348] removed from vaul's `bottom` shim). When the visual viewport matches
 * the layout viewport — or the user is pinch-zoomed — both properties are
 * cleared and CSS falls back to `100dvh`.
 * When the keyboard reduces the card's height, bring its focused field
 * back into view by scrolling the card itself.
 */
function fitVisualViewport(el: HTMLElement): () => void {
	const vv = window.visualViewport;
	if (!vv) return () => {};

	let height = window.innerHeight;
	const sync = () => {
		const shifted =
			(vv.scale ?? 1) <= 1.05 && (vv.offsetTop > 0.5 || vv.height < window.innerHeight - 1);
		const nextHeight = shifted ? Math.round(vv.height) : window.innerHeight;
		const shrank = nextHeight < height;
		height = nextHeight;
		if (shifted) {
			el.style.setProperty('--vv-top', `${Math.max(0, Math.round(vv.offsetTop))}px`);
			el.style.setProperty('--vv-height', `${height}px`);
		} else {
			el.style.removeProperty('--vv-top');
			el.style.removeProperty('--vv-height');
		}

		const field = document.activeElement;
		if (!shifted || !shrank || !field?.matches('input, textarea') || !el.contains(field)) return;
		// scrollIntoView can also move the page. Adjust only the dialog's scrollport.
		const card = el.getBoundingClientRect();
		const scale = card.height / el.offsetHeight || 1;
		const top = card.top + el.clientTop * scale;
		const bottom = top + el.clientHeight * scale;
		const rect = field.getBoundingClientRect();
		if (rect.top < top) el.scrollTop += (rect.top - top) / scale;
		else if (rect.bottom > bottom) el.scrollTop += (rect.bottom - bottom) / scale;
	};

	sync();
	vv.addEventListener('resize', sync);
	vv.addEventListener('scroll', sync);
	return () => {
		vv.removeEventListener('resize', sync);
		vv.removeEventListener('scroll', sync);
		el.style.removeProperty('--vv-top');
		el.style.removeProperty('--vv-height');
	};
}

/**
 * Attaches both mobile behaviours to a centred dialog card ([D-365]):
 * visual-viewport tracking above the on-screen keyboard and single-finger
 * touch-scroll containment on non-overflowing cards.
 */
export function dialogBehavior(el: HTMLElement): () => void {
	const stopViewport = fitVisualViewport(el);
	const stopTouch = containTouchScroll(el);
	return () => {
		stopViewport();
		stopTouch();
	};
}
