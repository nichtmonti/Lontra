import { resolve } from 'node:path';
import type { Page } from '@playwright/test';
import { DEVICE } from '../devices';
import { OUT, shoot } from './shots';

export const responsive = process.env.SHOTS_RESPONSIVE === '1';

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
			// Simulate root text adjustment even on a baseline without the preference.
			const prior = await page.evaluate((percent) => {
				const root = document.documentElement;
				const font = root.style.fontSize;
				if (percent !== 100) root.style.fontSize = percent + '%';
				return font;
			}, scale);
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
			if (scale !== 100) {
				await page.evaluate((font) => {
					document.documentElement.style.fontSize = font;
				}, prior);
			}
		}
	}
	await page.setViewportSize(original);
}
