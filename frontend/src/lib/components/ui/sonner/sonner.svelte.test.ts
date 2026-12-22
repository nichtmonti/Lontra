// The toaster keeps clear of the on-screen keyboard, which shrinks the visual
// viewport alone ([D-365]). Whether the toast is really above it is a matter
// of Sonner's CSS, which reads these two properties.
import { render, waitFor } from '@testing-library/svelte';
import { afterEach, expect, it, vi } from 'vitest';
import { toast } from 'svelte-sonner';
import { Toaster } from './index';

afterEach(() => vi.unstubAllGlobals());

it('lifts toasts by what the keyboard covers, on narrow and wide screens', async () => {
	const viewport = Object.assign(new EventTarget(), {
		height: innerHeight,
		offsetTop: 0,
		scale: 1
	});
	vi.stubGlobal('visualViewport', viewport);
	render(Toaster);
	toast('added');
	const offsets = () => {
		const style = document.querySelector<HTMLElement>('[data-sonner-toaster]')?.style;
		return ['--offset-bottom', '--mobile-offset-bottom'].map((n) => style?.getPropertyValue(n));
	};
	await waitFor(() => expect(offsets()).toEqual(['24px', '16px']));

	viewport.height = innerHeight - 300;
	viewport.dispatchEvent(new Event('resize'));
	await waitFor(() => expect(offsets()).toEqual(['324px', '316px']));
});
