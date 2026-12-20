import { resolve } from 'node:path';
import type { Page } from '@playwright/test';
import { DEVICE } from '../devices';
import { OUT, shoot } from './shots';

const stage = process.env.SHOTS_RESPONSIVE;
export const responsive = stage === 'before' || stage === 'after';

// CSS viewport simulations in the story's touch context, without hardware
// insets or browser chrome. The Air is an approximate 11-inch viewport.
const sizes = [
	{ width: 320, height: 568 },
	DEVICE.iphone16e.viewport,
	DEVICE.pixel9a.viewport,
	DEVICE.ipadMiniPortrait.viewport,
	{ width: 820, height: 1180 },
	DEVICE.ipadPro13.viewport
].flatMap(({ width, height }) => [
	{ width, height },
	{ width: height, height: width }
]);
sizes.push({ width: 1440, height: 900 });

export async function capture(page: Page, name: string): Promise<void> {
	if (!responsive) return shoot(page, page, name);
	const original = page.viewportSize()!;
	const scalable = /\/(2-home|6-list|9-shop|13-settings)$/.test(name);
	for (const size of sizes) {
		await page.setViewportSize(size);
		const scales = scalable && [412, 744].includes(size.width) ? [100, 90, 125, 150, 200] : [100];
		for (const scale of scales) {
			// The baseline predates display size. 200% is a root text stress
			// test on both builds, outside the choices offered in Settings.
			const usePreference = stage === 'after' && scale !== 100 && scale !== 200;
			const settings = usePreference && name.endsWith('/13-settings');
			const prior = await page.evaluate(() => ({
				font: document.documentElement.style.fontSize,
				size: document.documentElement.getAttribute('data-display-size'),
				stored: localStorage.getItem('display-size')
			}));
			try {
				if (settings) {
					// Keep the checked radio accurate without scrolling it into view.
					await page.getByTestId(`settings-display-size-${scale}`).dispatchEvent('click');
				} else if (usePreference) {
					await page.locator('html').evaluate((root, percent) => {
						root.setAttribute('data-display-size', String(percent));
					}, scale);
				} else if (scale !== 100) {
					await page.evaluate((percent) => {
						document.documentElement.style.fontSize = percent + '%';
					}, scale);
				}
				// Let the resize observers lay out the tiles before Playwright paints.
				await page.evaluate(
					() =>
						new Promise<void>((done) =>
							requestAnimationFrame(() => requestAnimationFrame(() => done()))
						)
				);
				await page.screenshot({
					path: resolve(OUT, `${name}/${size.width}x${size.height}-${scale}.png`),
					scale: 'css',
					animations: 'disabled',
					caret: 'hide'
				});
			} finally {
				if (settings) {
					await page
						.getByTestId(`settings-display-size-${prior.size ?? '100'}`)
						.dispatchEvent('click');
				}
				await page.evaluate(
					({ font, size, stored, settings }) => {
						const root = document.documentElement;
						root.style.fontSize = font;
						if (size === null) root.removeAttribute('data-display-size');
						else root.setAttribute('data-display-size', size);
						if (settings) {
							if (stored === null) localStorage.removeItem('display-size');
							else localStorage.setItem('display-size', stored);
						}
					},
					{ ...prior, settings }
				);
			}
		}
	}
	await page.setViewportSize(original);
}
