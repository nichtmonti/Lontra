// Both Dialog and AlertDialog follow window.visualViewport so an on-screen
// keyboard does not cover a centred dialog ([D-365]).
import { render, waitFor } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import ConfirmDialog from '../ConfirmDialog.svelte';
import PromptDialog from '../PromptDialog.svelte';

async function withVisualViewport(
	initial: { height: number; offsetTop?: number; scale?: number },
	run: (
		vv: EventTarget & { height: number; offsetTop: number; scale: number }
	) => void | Promise<void>
): Promise<void> {
	const prevInnerHeight = window.innerHeight;
	Object.defineProperty(window, 'innerHeight', { configurable: true, value: 844 });
	const vv = Object.assign(new EventTarget(), {
		height: initial.height,
		offsetTop: initial.offsetTop ?? 0,
		scale: initial.scale ?? 1
	});
	Object.defineProperty(window, 'visualViewport', { configurable: true, value: vv });
	try {
		await run(vv);
	} finally {
		Reflect.deleteProperty(window, 'visualViewport');
		Object.defineProperty(window, 'innerHeight', { configurable: true, value: prevInnerHeight });
	}
}

// The properties do nothing unless the card's CSS reads them: its centre and
// its height cap both follow --vv-top and --vv-height.
function expectReadsViewport(dialog: HTMLElement): void {
	const classes = dialog.className.split(/\s+/);
	expect(classes).toContainEqual(
		expect.stringMatching(/^top-\[calc\(var\(--vv-top,.*--vv-height,/)
	);
	expect(classes).toContainEqual(expect.stringMatching(/^max-h-\[calc\(var\(--vv-height,/));
}

describe('dialogSurface visual-viewport fit ([D-365])', () => {
	it('tracks resize and pan on DialogContent, ignores pinch-zoom, and resets on close', async () => {
		await withVisualViewport({ height: 844, offsetTop: 0 }, (vv) => {
			const { unmount } = render(PromptDialog, {
				props: {
					open: true,
					title: 'Spitzname',
					label: 'Spitzname',
					value: 'Anna',
					onsubmit: vi.fn(),
					oncancel: vi.fn()
				}
			});
			const dialog = document.querySelector<HTMLElement>('[data-slot="dialog-content"]')!;
			expectReadsViewport(dialog);
			expect(dialog.style.getPropertyValue('--vv-top')).toBe('');
			expect(dialog.style.getPropertyValue('--vv-height')).toBe('');

			// Keyboard opens (~336px) and Safari pans the visual viewport by 48px.
			vv.height = 508;
			vv.offsetTop = 48;
			vv.dispatchEvent(new Event('resize'));
			expect(dialog.style.getPropertyValue('--vv-top')).toBe('48px');
			expect(dialog.style.getPropertyValue('--vv-height')).toBe('508px');

			// Safari adjusts the visual-viewport pan during scroll; negative bounce clamps to 0.
			vv.offsetTop = 92.4;
			vv.dispatchEvent(new Event('scroll'));
			expect(dialog.style.getPropertyValue('--vv-top')).toBe('92px');
			vv.offsetTop = -12;
			vv.dispatchEvent(new Event('scroll'));
			expect(dialog.style.getPropertyValue('--vv-top')).toBe('0px');

			// Pinch-zoom is ignored rather than cramping the dialog.
			vv.scale = 1.5;
			vv.dispatchEvent(new Event('resize'));
			expect(dialog.style.getPropertyValue('--vv-top')).toBe('');
			expect(dialog.style.getPropertyValue('--vv-height')).toBe('');

			// Keyboard closes: properties clear and CSS falls back to 100dvh.
			vv.scale = 1;
			vv.height = 844;
			vv.offsetTop = 0;
			vv.dispatchEvent(new Event('resize'));
			expect(dialog.style.getPropertyValue('--vv-top')).toBe('');
			expect(dialog.style.getPropertyValue('--vv-height')).toBe('');

			unmount();
		});
	});

	it('tracks the visual viewport on AlertDialogContent too', async () => {
		await withVisualViewport({ height: 500, offsetTop: 20 }, (vv) => {
			render(ConfirmDialog, {
				props: {
					open: true,
					title: 'Bestätigen',
					body: 'Sicher?',
					confirmLabel: 'Ja',
					onconfirm: vi.fn(),
					oncancel: vi.fn()
				}
			});
			const dialog = document.querySelector<HTMLElement>('[data-slot="alert-dialog-content"]')!;
			expectReadsViewport(dialog);
			expect(dialog.style.getPropertyValue('--vv-top')).toBe('20px');
			expect(dialog.style.getPropertyValue('--vv-height')).toBe('500px');

			vv.height = 844;
			vv.offsetTop = 0;
			vv.dispatchEvent(new Event('resize'));
			expect(dialog.style.getPropertyValue('--vv-height')).toBe('');
		});
	});

	it('re-arms viewport tracking and touch containment after close and reopen on both dialog kinds', async () => {
		await withVisualViewport({ height: 844, offsetTop: 0 }, async (vv) => {
			const promptProps = {
				open: true,
				title: 'Spitzname',
				label: 'Spitzname',
				value: 'Anna',
				onsubmit: vi.fn(),
				oncancel: vi.fn()
			};
			const prompt = render(PromptDialog, { props: promptProps });
			expect(document.querySelector('[data-slot="dialog-content"]')).not.toBeNull();

			await prompt.rerender({ ...promptProps, open: false });
			await waitFor(() =>
				expect(document.querySelector('[data-slot="dialog-content"]')).toBeNull()
			);

			vv.height = 520;
			vv.offsetTop = 24;
			vv.dispatchEvent(new Event('resize'));

			await prompt.rerender({ ...promptProps, open: true });
			const reopenedPrompt = document.querySelector<HTMLElement>('[data-slot="dialog-content"]')!;
			expect(reopenedPrompt.style.getPropertyValue('--vv-top')).toBe('24px');
			expect(reopenedPrompt.style.getPropertyValue('--vv-height')).toBe('520px');
			Object.defineProperty(reopenedPrompt, 'clientHeight', { configurable: true, value: 240 });
			Object.defineProperty(reopenedPrompt, 'scrollHeight', { configurable: true, value: 240 });
			expect(touchMove(reopenedPrompt, 1).defaultPrevented).toBe(true);
			prompt.unmount();

			vv.height = 844;
			vv.offsetTop = 0;

			const confirmProps = {
				open: true,
				title: 'Bestätigen',
				body: 'Sicher?',
				confirmLabel: 'Ja',
				onconfirm: vi.fn(),
				oncancel: vi.fn()
			};
			const confirm = render(ConfirmDialog, { props: confirmProps });
			expect(document.querySelector('[data-slot="alert-dialog-content"]')).not.toBeNull();

			await confirm.rerender({ ...confirmProps, open: false });
			await waitFor(() =>
				expect(document.querySelector('[data-slot="alert-dialog-content"]')).toBeNull()
			);

			vv.height = 500;
			vv.offsetTop = 16;
			vv.dispatchEvent(new Event('resize'));

			await confirm.rerender({ ...confirmProps, open: true });
			const reopenedConfirm = document.querySelector<HTMLElement>(
				'[data-slot="alert-dialog-content"]'
			)!;
			expect(reopenedConfirm.style.getPropertyValue('--vv-top')).toBe('16px');
			expect(reopenedConfirm.style.getPropertyValue('--vv-height')).toBe('500px');
			Object.defineProperty(reopenedConfirm, 'clientHeight', { configurable: true, value: 240 });
			Object.defineProperty(reopenedConfirm, 'scrollHeight', { configurable: true, value: 240 });
			expect(touchMove(reopenedConfirm, 1).defaultPrevented).toBe(true);
			confirm.unmount();
		});
	});
});

function touchMove(target: EventTarget, count = 1): Event {
	const event = new Event('touchmove', { bubbles: true, cancelable: true });
	Object.defineProperty(event, 'touches', { value: { length: count } });
	target.dispatchEvent(event);
	return event;
}

describe('dialogSurface scroll containment ([D-365])', () => {
	it('applies containment and pinch-zoom classes on both Dialog and AlertDialog', () => {
		const prompt = render(PromptDialog, {
			props: {
				open: true,
				title: 'Spitzname',
				label: 'Spitzname',
				value: 'Anna',
				onsubmit: vi.fn(),
				oncancel: vi.fn()
			}
		});
		expect(document.querySelector('[data-slot="dialog-content"]')?.className).toContain(
			'overscroll-y-contain'
		);
		const dialogOverlay = document.querySelector('[data-slot="dialog-overlay"]')!;
		expect(dialogOverlay.className).toContain('touch-pinch-zoom');
		expect(dialogOverlay.className).toContain('isolate');
		prompt.unmount();

		const confirm = render(ConfirmDialog, {
			props: {
				open: true,
				title: 'Bestätigen',
				body: 'Sicher?',
				confirmLabel: 'Ja',
				onconfirm: vi.fn(),
				oncancel: vi.fn()
			}
		});
		expect(document.querySelector('[data-slot="alert-dialog-content"]')?.className).toContain(
			'overscroll-y-contain'
		);
		const alertOverlay = document.querySelector('[data-slot="alert-dialog-overlay"]')!;
		expect(alertOverlay.className).toContain('touch-pinch-zoom');
		expect(alertOverlay.className).toContain('isolate');
		confirm.unmount();
	});

	it('blocks single-finger touchmove on a non-overflowing card, allows pinch-zoom and overflowing scroll', () => {
		const { unmount } = render(ConfirmDialog, {
			props: {
				open: true,
				title: 'Bestätigen',
				body: 'Sicher?',
				confirmLabel: 'Ja',
				onconfirm: vi.fn(),
				oncancel: vi.fn()
			}
		});
		const dialog = document.querySelector<HTMLElement>('[data-slot="alert-dialog-content"]')!;
		Object.defineProperty(dialog, 'clientHeight', { configurable: true, value: 240 });
		Object.defineProperty(dialog, 'scrollHeight', { configurable: true, value: 240 });

		// Single-finger drag on a non-overflowing card is prevented (WebKit Bug #243452).
		expect(touchMove(dialog, 1).defaultPrevented).toBe(true);
		// Multi-touch pinch-zoom stays untouched.
		expect(touchMove(dialog, 2).defaultPrevented).toBe(false);

		// Once the card actually overflows, native scrolling runs inside it.
		Object.defineProperty(dialog, 'scrollHeight', { configurable: true, value: 400 });
		expect(touchMove(dialog, 1).defaultPrevented).toBe(false);
		unmount();
	});

	it('leaves touchmove alone on form inputs inside a non-overflowing prompt', () => {
		const { unmount } = render(PromptDialog, {
			props: {
				open: true,
				title: 'Spitzname',
				label: 'Spitzname',
				value: 'Anna',
				onsubmit: vi.fn(),
				oncancel: vi.fn()
			}
		});
		const dialog = document.querySelector<HTMLElement>('[data-slot="dialog-content"]')!;
		const input = dialog.querySelector<HTMLInputElement>('input')!;
		Object.defineProperty(dialog, 'clientHeight', { configurable: true, value: 240 });
		Object.defineProperty(dialog, 'scrollHeight', { configurable: true, value: 240 });
		Object.defineProperty(input, 'clientWidth', { configurable: true, value: 240 });
		Object.defineProperty(input, 'scrollWidth', { configurable: true, value: 240 });

		// Caret and selection-handle drags inside short inputs are never blocked.
		expect(touchMove(input, 1).defaultPrevented).toBe(false);
		// Dragging on the non-input card chrome still blocks background scroll.
		expect(touchMove(dialog, 1).defaultPrevented).toBe(true);
		unmount();
	});
});
