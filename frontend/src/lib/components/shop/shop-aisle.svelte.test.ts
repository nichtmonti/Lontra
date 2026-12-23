// [D-377] A finished aisle's countdown: it says where the aisle goes, waits
// five seconds, and can be stopped.
import { fireEvent, render, screen } from '@testing-library/svelte';
import { createRawSnippet } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ShopAisle from './ShopAisle.svelte';

const onputaway = vi.fn();
const children = createRawSnippet(() => ({ render: () => '<p>Milch</p>' }));
const aisle = (open: number, paused = false) => ({
	title: 'Molkerei',
	icon: '🥛',
	color: 'sky',
	open,
	paused,
	onputaway,
	children
});
const line = () => document.querySelector('.aisle-countdown');

beforeEach(() => {
	onputaway.mockClear();
	vi.useFakeTimers();
});
afterEach(() => {
	vi.useRealTimers();
});

describe('ShopAisle', () => {
	it('shows its count, and no button, while something is open', async () => {
		render(ShopAisle, aisle(2));
		expect(screen.getByText('2')).toBeDefined();
		expect(screen.queryByRole('button')).toBeNull();
		await vi.advanceTimersByTimeAsync(10_000);
		expect(onputaway).not.toHaveBeenCalled();
	});

	it('finished, says where it goes and is put away after five seconds', async () => {
		const { rerender } = render(ShopAisle, aisle(1));
		await rerender(aisle(0));
		expect(screen.getByRole('status').textContent).toBe('Geht zu „Erledigt“');
		expect(line()).not.toBeNull();
		await vi.advanceTimersByTimeAsync(4_900);
		expect(onputaway).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(200);
		expect(onputaway).toHaveBeenCalledTimes(1);
	});

	it('„Nicht ausblenden“ keeps it, and „Ausblenden“ then puts it away at once', async () => {
		render(ShopAisle, aisle(0));
		await fireEvent.click(screen.getByRole('button', { name: 'Nicht ausblenden, Molkerei' }));
		expect(screen.getByRole('status').textContent).toBe('');
		expect(line()).toBeNull();
		await vi.advanceTimersByTimeAsync(60_000);
		expect(onputaway).not.toHaveBeenCalled();
		await fireEvent.click(screen.getByRole('button', { name: 'Ausblenden, Molkerei' }));
		expect(onputaway).toHaveBeenCalledTimes(1);
	});

	it('an item put back stops it, and the next finish counts down afresh', async () => {
		const { rerender } = render(ShopAisle, aisle(0));
		await fireEvent.click(screen.getByRole('button', { name: 'Nicht ausblenden, Molkerei' }));
		await rerender(aisle(1));
		await vi.advanceTimersByTimeAsync(10_000);
		expect(onputaway).not.toHaveBeenCalled();
		await rerender(aisle(0));
		expect(line()).not.toBeNull();
		await vi.advanceTimersByTimeAsync(5_100);
		expect(onputaway).toHaveBeenCalledTimes(1);
	});

	it('waits while a sheet covers it', async () => {
		const { rerender } = render(ShopAisle, aisle(0));
		await vi.advanceTimersByTimeAsync(3_000);
		await rerender(aisle(0, true));
		await vi.advanceTimersByTimeAsync(10_000);
		expect(onputaway).not.toHaveBeenCalled();
		await rerender(aisle(0));
		await vi.advanceTimersByTimeAsync(5_100);
		expect(onputaway).toHaveBeenCalledTimes(1);
	});
});
