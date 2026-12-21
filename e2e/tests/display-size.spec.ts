import { expect, test } from './fixtures';
import { openSameAccountDevice, registerAccount, reloadInPage } from './helpers';

test('display size previews immediately and stays on this device', async ({ browser, page }) => {
	await page.setViewportSize({ width: 320, height: 640 });
	await registerAccount(page, 'Display');
	await page.goto('/settings');
	await expect(page.getByTestId('settings-display-size-100')).toBeChecked();
	const root = page.locator('html');
	for (const [size, pixels] of [
		[125, 20],
		[150, 24],
		[100, 16],
		[90, 14.4]
	] as const) {
		const choice = page.getByTestId(`settings-display-size-${size}`);
		await choice.click();
		await expect(choice).toBeChecked();
		await expect(root).toHaveCSS('font-size', `${pixels}px`);
		const group = page.getByTestId('settings-display-size');
		const clipped = await group.evaluate((el) => {
			const bounds = el.getBoundingClientRect();
			const range = document.createRange();
			return Array.from(el.querySelectorAll('[role="radio"]'))
				.filter((button) => {
					// scrollWidth includes the chip's expanded ::after tap target.
					range.selectNodeContents(button);
					const text = range.getBoundingClientRect();
					const box = button.getBoundingClientRect();
					return (
						box.left < Math.max(0, bounds.left) ||
						box.right > Math.min(window.innerWidth, bounds.right) ||
						text.left < box.left ||
						text.right > box.right ||
						text.top < box.top ||
						text.bottom > box.bottom
					);
				})
				.map((button) => button.textContent);
		});
		expect(clipped, `size choices at ${size}%`).toEqual([]);
	}

	// At 90% the home action still has its 44px target and typing a list
	// name stays above the iOS focus-zoom threshold.
	await page.goto('/');
	const create = page.getByRole('button', { name: 'Neue Liste', exact: true }).first();
	await expect(create).toBeEnabled();
	await expect(root).toHaveCSS('font-size', '14.4px');
	expect(Math.round((await create.boundingBox())!.height)).toBeGreaterThanOrEqual(44);
	await create.click();
	const field = page.getByRole('dialog', { name: 'Neue Liste' }).getByLabel('Name der Liste');
	await expect(field).toBeVisible();
	expect(
		await field.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))
	).toBeGreaterThanOrEqual(16);

	const other = await openSameAccountDevice(browser, page);
	try {
		await other.page.goto('/settings');
		await expect(other.page.getByTestId('settings-display-size-100')).toBeChecked();
		await expect(other.page.locator('html')).toHaveCSS('font-size', '16px');
	} finally {
		await other.context.close();
	}
});

test(
	'display size can change and survive a cold start offline',
	{ tag: '@chromium' },
	async ({ page, context }) => {
		await registerAccount(page, 'OfflineSize');
		await page.goto('/settings');
		await expect(page.getByTestId('settings-display-size-100')).toBeChecked();
		await page.evaluate(() => navigator.serviceWorker.ready);
		await context.setOffline(true);
		const large = page.getByTestId('settings-display-size-150');
		await large.click();
		await expect(large).toBeChecked();
		await reloadInPage(page);
		await expect(large).toBeChecked();
		await expect(page.locator('html')).toHaveCSS('font-size', '24px');
	}
);
