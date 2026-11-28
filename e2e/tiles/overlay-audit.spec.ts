import { expect, test, type CDPSession, type Locator, type Page } from '@playwright/test';
import { DEVICE, safeAreaAt, TARGET_DEVICES, type Insets, type TargetDevice } from '../devices';
import { openGallery } from './gallery';

// Overlay geometry audit over the canonical target device matrix ([D-367]).
// Opens /dev/gallery?page=overlays once per locale (no backend) and sweeps
// every target device, at its Home Screen size and its browser size, × overlay
// shape with and without a simulated on-screen keyboard (`window.visualViewport`).
// In Chromium each size also gets its device's `env(safe-area-inset-*)`
// (`Emulation.setSafeAreaInsetsOverride`); Firefox has no override and runs at 0.
// It checks:
//
//   - centred dialogs stay inside the visible visual viewport (above the
//     keyboard and below the top edge), at --dialog-max or 16px in per side;
//   - no horizontal overflow on the overlay or the document;
//   - sheets take the phone bottom shape on phone devices and the tablet form-
//     sheet card (540px wide, top at 10dvh) on tablet devices ([D-359]);
//   - every visible text button and input stays >= 42px tall (44px target
//     floor, [D-56]) and, when the overlay does not scroll, the primary action
//     and first input sit inside the visible viewport and win hit-testing;
//   - no unexpected internal vertical scrolling on dialogs or compact sheets;
//   - a phone sheet that does not scroll ends its controls above the bottom
//     safe area (the home indicator).

/** One device at one of its two sizes: `<id>` for the Home Screen size,
 *  `<id>@browser` for the browser's. The allow lists below use this key. */
interface SizedDevice {
	readonly key: string;
	readonly device: TargetDevice;
	readonly size: { readonly width: number; readonly height: number };
	readonly safeArea: Insets;
}

const SIZED_DEVICES: readonly SizedDevice[] = TARGET_DEVICES.flatMap((device) => [
	{ key: device.id, device, size: device.viewport, safeArea: safeAreaAt(device, 'viewport') },
	{
		key: `${device.id}@browser`,
		device,
		size: device.browser,
		safeArea: safeAreaAt(device, 'browser')
	}
]);

interface KeyboardControl {
	set(keyboardHeight: number, offsetTop?: number): void;
}

declare global {
	interface Window {
		__testKeyboard?: KeyboardControl;
	}
}

interface OverlaySpec {
	readonly id: string;
	readonly kind: 'dialog' | 'alertdialog' | 'sheet';
	/** Whether the overlay takes text input (so the keyboard state applies). */
	readonly hasInput: boolean;
	/** Whether the overlay is expected to fit without internal vertical scrolling
	 *  when no keyboard is open (e.g. CategoryFormSheet scrolls its pickers by design). */
	readonly fitsClosed: boolean;
}

const OVERLAYS: readonly OverlaySpec[] = [
	{ id: 'prompt-simple', kind: 'dialog', hasInput: true, fitsClosed: true },
	{ id: 'prompt-nickname', kind: 'dialog', hasInput: true, fitsClosed: true },
	{ id: 'prompt-error', kind: 'dialog', hasInput: true, fitsClosed: true },
	{ id: 'prompt-rename-shared', kind: 'dialog', hasInput: true, fitsClosed: true },
	{ id: 'confirm-danger', kind: 'alertdialog', hasInput: false, fitsClosed: true },
	{ id: 'sheet-item', kind: 'sheet', hasInput: true, fitsClosed: false },
	{ id: 'sheet-category', kind: 'sheet', hasInput: true, fitsClosed: false },
	{ id: 'sheet-actions', kind: 'sheet', hasInput: false, fitsClosed: true }
];

// Known tight cases where a dialog or compact sheet currently overflows and
// falls back to internal scrolling ([D-365]). Kept explicit so no new device
// or overlay quietly starts scrolling without a decision.
const ALLOW_CLOSED_SCROLL = new Set<string>([
	// Phone held landscape (402px tall): 2-field rename (378px) and 5-row menu
	// (350px in 80dvh=321px) exceed the resting landscape height.
	'iphone-17-landscape/prompt-rename-shared',
	'iphone-17-landscape/sheet-actions'
]);
const ALLOW_KEYBOARD_SCROLL = new Set<string>([
	// Phone held landscape (~182px left above keyboard): every prompt overflows.
	'iphone-17-landscape/prompt-simple',
	'iphone-17-landscape/prompt-nickname',
	'iphone-17-landscape/prompt-error',
	'iphone-17-landscape/prompt-rename-shared',
	// Short folded/unfolded/landscape/Safari-bar viewports with taller prompts.
	'iphone-duo-folded/prompt-rename-shared',
	'iphone-duo-open/prompt-error',
	'iphone-duo-open/prompt-rename-shared',
	'ipad-mini-landscape/prompt-rename-shared',
	'ipad-mini-landscape@browser/prompt-simple',
	'ipad-mini-landscape@browser/prompt-nickname',
	'ipad-mini-landscape@browser/prompt-error',
	'ipad-mini-landscape@browser/prompt-rename-shared'
]);

/** Installs a controllable `window.visualViewport` before app scripts run so
 *  `fitVisualViewport()` reacts to simulated keyboard heights and Safari pans. */
async function installKeyboardShim(page: Page): Promise<void> {
	await page.addInitScript(() => {
		let kb = 0;
		let offsetTop = 0;
		const target = new EventTarget();
		const vv = {
			get width() {
				return window.innerWidth;
			},
			get height() {
				return Math.max(120, window.innerHeight - kb);
			},
			get offsetLeft() {
				return 0;
			},
			get offsetTop() {
				return offsetTop;
			},
			get pageLeft() {
				return window.scrollX;
			},
			get pageTop() {
				return window.scrollY + offsetTop;
			},
			get scale() {
				return 1;
			},
			addEventListener: target.addEventListener.bind(target),
			removeEventListener: target.removeEventListener.bind(target),
			dispatchEvent: target.dispatchEvent.bind(target)
		};
		Object.defineProperty(window, 'visualViewport', { configurable: true, value: vv });
		window.__testKeyboard = {
			set(nextKb: number, nextOffsetTop = 0) {
				const prevOffset = offsetTop;
				kb = nextKb;
				offsetTop = nextOffsetTop;
				target.dispatchEvent(new Event('resize'));
				if (offsetTop !== prevOffset) target.dispatchEvent(new Event('scroll'));
			}
		};
	});
}

async function setKeyboard(page: Page, keyboardHeight: number, offsetTop = 0): Promise<void> {
	await page.evaluate(
		({ kb, top }) => {
			window.__testKeyboard?.set(kb, top);
		},
		{ kb: keyboardHeight, top: offsetTop }
	);
	await page.evaluate(
		() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
	);
}

const NO_INSETS: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

/** Sets the page's `env(safe-area-inset-*)` through CDP (Chromium only), then
 *  reads them back from a probe: an override Chromium ignored fails here, not
 *  as a sweep that quietly measured at 0. The session stays attached for the
 *  whole test: after a detach the override was lost under load. */
async function setSafeArea(page: Page, cdp: CDPSession, insets: Insets): Promise<void> {
	// An inset left out is undefined, not 0, so every one is sent.
	await cdp.send('Emulation.setSafeAreaInsetsOverride', {
		insets: {
			...insets,
			topMax: insets.top,
			rightMax: insets.right,
			bottomMax: insets.bottom,
			leftMax: insets.left
		}
	});
	const read = await page.evaluate(() => {
		const probe = document.createElement('div');
		probe.style.cssText =
			'position:fixed;visibility:hidden;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
		document.body.append(probe);
		const cs = getComputedStyle(probe);
		const px = (v: string) => Math.round(parseFloat(v));
		const insets = {
			top: px(cs.paddingTop),
			right: px(cs.paddingRight),
			bottom: px(cs.paddingBottom),
			left: px(cs.paddingLeft)
		};
		probe.remove();
		return insets;
	});
	expect(read, 'env(safe-area-inset-*) after the override').toEqual({ ...insets });
}

async function settle(el: Locator): Promise<void> {
	await el.evaluate(async (node) => {
		const finite = node
			.getAnimations({ subtree: true })
			.filter((a) => a.effect?.getComputedTiming().iterations !== Infinity);
		await Promise.all(finite.map((a) => a.finished.catch(() => null)));
		await new Promise((done) => requestAnimationFrame(() => done(null)));
	});
}

interface Measurement {
	rect: { top: number; bottom: number; left: number; right: number; width: number; height: number };
	scrollOverflowY: number;
	scrollOverflowX: number;
	docOverflowX: number;
	vvTop: number;
	vvHeight: number;
	vw: number;
	vh: number;
	smallControls: string[];
	/** Visible text inputs/textareas/selects below iOS Safari's 16px no-zoom floor. */
	smallFonts: string[];
	unhittablePrimary: string | null;
	unhittableInput: string | null;
	/** The lowest bottom edge of a visible button or input. */
	controlsBottom: number;
	/** `env(safe-area-inset-bottom)` as the page resolves it now. */
	envBottom: number;
}

async function measureOverlay(el: Locator, kind: OverlaySpec['kind']): Promise<Measurement> {
	return el.evaluate((node, overlayKind) => {
		const elNode = node as HTMLElement;
		const rect = elNode.getBoundingClientRect();
		const vv = window.visualViewport;
		const vvTop = vv?.offsetTop ?? 0;
		const vvHeight = vv?.height ?? window.innerHeight;
		// `.app-shell` width excludes headless Chromium's reserved scrollbar
		// gutter (`scrollbar-gutter: stable`), matching layout-invariants.spec.ts.
		const vw =
			document.querySelector('.app-shell')?.getBoundingClientRect().width ??
			document.documentElement.clientWidth;
		const vh = window.innerHeight;
		const scroller =
			overlayKind === 'sheet'
				? (elNode.querySelector<HTMLElement>('.sheet-body') ?? elNode)
				: elNode;
		const scrollOverflowY = Math.max(0, Math.round(scroller.scrollHeight - scroller.clientHeight));
		const scrollOverflowX = Math.max(0, Math.round(elNode.scrollWidth - elNode.clientWidth));
		const docOverflowX = Math.max(
			0,
			Math.round(document.documentElement.scrollWidth - document.documentElement.clientWidth)
		);

		const smallControls: string[] = [];
		const smallFonts: string[] = [];
		const nonTextTypes = new Set([
			'checkbox',
			'radio',
			'file',
			'range',
			'color',
			'hidden',
			'button',
			'submit',
			'reset',
			'image'
		]);
		let controlsBottom = 0;
		for (const ctrl of elNode.querySelectorAll<HTMLElement>('button, input, textarea, select')) {
			const r = ctrl.getBoundingClientRect();
			if (r.width === 0 && r.height === 0) continue;
			controlsBottom = Math.max(controlsBottom, r.bottom);
			const isTextControl =
				ctrl.tagName === 'TEXTAREA' ||
				ctrl.tagName === 'SELECT' ||
				(ctrl instanceof HTMLInputElement && !nonTextTypes.has(ctrl.type));
			if (isTextControl) {
				const fontSize = parseFloat(getComputedStyle(ctrl).fontSize);
				if (fontSize < 16) {
					smallFonts.push(
						`${ctrl.tagName.toLowerCase()}[${ctrl.id || ctrl.getAttribute('aria-label') || ctrl.getAttribute('placeholder')}] ${fontSize}px`
					);
				}
			}
			// Skip icon buttons whose hit area expands to >= 44px via ::after
			// (`hit-target` or `size-10` icon buttons with `after:-inset-1`, [D-312]).
			const isIconExpanded =
				ctrl.classList.contains('hit-target') ||
				(ctrl.classList.contains('size-10') && ctrl.textContent?.trim() === '');
			if (isIconExpanded) continue;
			if (r.height < 42) {
				smallControls.push(
					`${ctrl.tagName.toLowerCase()}[${ctrl.textContent?.trim() || ctrl.getAttribute('aria-label') || ctrl.id}] h=${Math.round(r.height)}`
				);
			}
		}

		const checkHit = (target: HTMLElement | null, label: string): string | null => {
			if (!target) return null;
			const r = target.getBoundingClientRect();
			if (r.top < vvTop - 1 || r.bottom > vvTop + vvHeight + 1) {
				return `${label} outside visual viewport (${Math.round(r.top)}..${Math.round(r.bottom)} vs ${Math.round(vvTop)}..${Math.round(vvTop + vvHeight)})`;
			}
			const cx = Math.round(r.left + r.width / 2);
			const cy = Math.round(r.top + r.height / 2);
			const hit = document.elementFromPoint(cx, cy);
			if (!hit || (hit !== target && !target.contains(hit))) {
				return `${label} blocked at (${cx},${cy}) by ${hit?.tagName.toLowerCase() ?? 'nothing'}`;
			}
			return null;
		};

		let unhittablePrimary: string | null = null;
		let unhittableInput: string | null = null;
		if (overlayKind !== 'sheet' && scrollOverflowY <= 1) {
			const primary =
				elNode.querySelector<HTMLElement>('button[type="submit"]') ??
				elNode.querySelector<HTMLElement>('button:last-of-type');
			unhittablePrimary = checkHit(primary, 'primary button');
			unhittableInput = checkHit(elNode.querySelector<HTMLElement>('input'), 'input');
		}

		return {
			rect: {
				top: rect.top,
				bottom: rect.bottom,
				left: rect.left,
				right: rect.right,
				width: rect.width,
				height: rect.height
			},
			scrollOverflowY,
			scrollOverflowX,
			docOverflowX,
			vvTop,
			vvHeight,
			vw,
			vh,
			smallControls,
			smallFonts,
			unhittablePrimary,
			unhittableInput,
			controlsBottom,
			envBottom: (() => {
				const probe = document.createElement('div');
				probe.style.cssText = 'position:fixed;padding-bottom:env(safe-area-inset-bottom)';
				document.body.append(probe);
				const px = parseFloat(getComputedStyle(probe).paddingBottom);
				probe.remove();
				return Math.round(px);
			})()
		};
	}, kind);
}

function checkMeasurement(
	{ key, device, size }: SizedDevice,
	/** The insets the page should have: the device's in Chromium, none in Firefox. */
	safeArea: Insets,
	overlay: OverlaySpec,
	locale: string,
	keyboardLabel: string,
	m: Measurement,
	findings: string[]
): void {
	const tag = `${locale} · ${key} (${size.width}×${size.height}) · ${overlay.id} · ${keyboardLabel}`;

	if (m.scrollOverflowX > 1) findings.push(`${tag}: horizontal overflow +${m.scrollOverflowX}px`);
	if (m.docOverflowX > 1)
		findings.push(`${tag}: document horizontal overflow +${m.docOverflowX}px`);
	for (const c of m.smallControls) findings.push(`${tag}: small control ${c}`);
	for (const f of m.smallFonts) findings.push(`${tag}: focus-zoom risk (<16px) ${f}`);
	if (m.envBottom !== safeArea.bottom) {
		findings.push(`${tag}: env(safe-area-inset-bottom) ${m.envBottom}px, set ${safeArea.bottom}px`);
	}

	if (overlay.kind === 'sheet') {
		if (device.shape === 'phone') {
			if (Math.abs(m.rect.bottom - m.vh) > 2) {
				findings.push(
					`${tag}: phone sheet bottom ${Math.round(m.rect.bottom)} != vh ${Math.round(m.vh)}`
				);
			}
			const floor = m.vh - safeArea.bottom;
			if (m.scrollOverflowY <= 1 && m.controlsBottom > floor + 1) {
				findings.push(
					`${tag}: sheet controls end at ${Math.round(m.controlsBottom)}, in the bottom safe area (> ${floor})`
				);
			}
		} else {
			const expectedTop = m.vh * 0.1;
			if (Math.abs(m.rect.top - expectedTop) > 2) {
				findings.push(
					`${tag}: tablet sheet top ${Math.round(m.rect.top)} != 10dvh ${Math.round(expectedTop)}`
				);
			}
			if (Math.abs(m.rect.width - 540) > 2) {
				findings.push(`${tag}: tablet sheet width ${Math.round(m.rect.width)} != 540`);
			}
		}
		if (
			overlay.fitsClosed &&
			keyboardLabel === 'kb=0' &&
			m.scrollOverflowY > 1 &&
			!ALLOW_CLOSED_SCROLL.has(`${key}/${overlay.id}`)
		) {
			findings.push(`${tag}: unexpected sheet scroll +${m.scrollOverflowY}px`);
		}
		return;
	}

	// Dialog / AlertDialog checks.
	const expectedWidth = Math.min(m.vw - 32, 384);
	if (Math.abs(m.rect.width - expectedWidth) > 2) {
		findings.push(
			`${tag}: dialog width ${Math.round(m.rect.width)} != expected ${Math.round(expectedWidth)}`
		);
	}
	if (m.rect.left < 14 || m.rect.right > m.vw - 14) {
		findings.push(
			`${tag}: dialog margin violated (${Math.round(m.rect.left)}..${Math.round(m.rect.right)} in ${m.vw})`
		);
	}
	if (m.rect.top < m.vvTop + 7) {
		findings.push(`${tag}: dialog clipped at top (${Math.round(m.rect.top)} < ${m.vvTop + 8})`);
	}
	if (m.rect.bottom > m.vvTop + m.vvHeight - 7) {
		findings.push(
			`${tag}: dialog covered at bottom (${Math.round(m.rect.bottom)} > ${Math.round(m.vvTop + m.vvHeight - 8)})`
		);
	}
	if (m.unhittablePrimary) findings.push(`${tag}: ${m.unhittablePrimary}`);
	if (m.unhittableInput) findings.push(`${tag}: ${m.unhittableInput}`);

	const allowedScroll =
		keyboardLabel === 'kb=0'
			? ALLOW_CLOSED_SCROLL.has(`${key}/${overlay.id}`)
			: ALLOW_KEYBOARD_SCROLL.has(`${key}/${overlay.id}`);
	if (m.scrollOverflowY > 1 && !allowedScroll) {
		findings.push(
			`${tag}: unexpected dialog scroll +${m.scrollOverflowY}px (height=${Math.round(m.rect.height)}, vvHeight=${Math.round(m.vvHeight)})`
		);
	}
}

test('prompts, confirmations and sheets contain scrolling over a scrolled page', async ({
	page
}) => {
	await page.setViewportSize(DEVICE.iphone17.browser);
	await openGallery(page, { page: 'overlays' });
	await expect(page.locator('[data-overlays-ready]')).toBeVisible();
	// Give the gallery page real vertical scroll slack behind the overlays.
	await page.addStyleTag({ content: '.overlays-page { min-height: 2000px; }' });
	await page.evaluate(() => window.scrollTo(0, 240));
	const beforeScroll = await page.evaluate(() => window.scrollY);
	expect(beforeScroll).toBeGreaterThan(0);

	async function wheelOver(locator: Locator): Promise<void> {
		const box = await locator.boundingBox();
		expect(box).not.toBeNull();
		await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
		await page.mouse.wheel(0, 300);
		await page.evaluate(() => new Promise((done) => requestAnimationFrame(done)));
	}

	await page.locator('[data-overlay="prompt-nickname"]').click();
	const prompt = page.getByRole('dialog');
	const promptScrim = page.locator('[data-slot="dialog-overlay"]');
	await expect(prompt).toHaveCSS('overscroll-behavior-y', 'contain');
	await expect(promptScrim).toHaveCSS('touch-action', 'pinch-zoom');
	await wheelOver(prompt);
	await wheelOver(promptScrim);
	expect(await page.evaluate(() => window.scrollY)).toBe(beforeScroll);
	await page.keyboard.press('Escape');
	await expect(prompt).toHaveCount(0);
	await expect(promptScrim).toHaveCount(0);

	await page.locator('[data-overlay="confirm-danger"]').click();
	const confirm = page.getByRole('alertdialog');
	const confirmScrim = page.locator('[data-slot="alert-dialog-overlay"]');
	await expect(confirm).toHaveCSS('overscroll-behavior-y', 'contain');
	await expect(confirmScrim).toHaveCSS('touch-action', 'pinch-zoom');
	await wheelOver(confirm);
	await wheelOver(confirmScrim);
	expect(await page.evaluate(() => window.scrollY)).toBe(beforeScroll);
	await page.keyboard.press('Escape');
	await expect(confirm).toHaveCount(0);
	await expect(confirmScrim).toHaveCount(0);

	await page.locator('[data-overlay="sheet-actions"]').click();
	const sheet = page.locator('[data-slot="sheet-content"]');
	const sheetScrim = page.locator('[data-slot="dialog-overlay"]');
	await expect(sheet.locator('.sheet-body')).toHaveCSS('overscroll-behavior-y', 'contain');
	await expect(sheet.locator('.sheet-head')).toHaveCSS('touch-action', 'pinch-zoom');
	await expect(sheetScrim).toHaveCSS('touch-action', 'pinch-zoom');
	await wheelOver(sheet.locator('.sheet-body'));
	await wheelOver(sheetScrim);
	expect(await page.evaluate(() => window.scrollY)).toBe(beforeScroll);
});

test('landscape shell and bottom sheet clear both horizontal safe areas', async ({ page }) => {
	await page.setViewportSize(DEVICE.iphone17Landscape.browser);
	await openGallery(page, { page: 'overlays' });
	// Headless browsers have zero hardware insets. Give the two sides different
	// values to check that each physical edge uses its own inset.
	await page.addStyleTag({
		content: 'html { --safe-area-left: 62px; --safe-area-right: 48px; }'
	});
	const shell = page.getByTestId('app-shell');
	await expect(shell).toHaveCSS('padding-left', '62px');
	await expect(shell).toHaveCSS('padding-right', '48px');
	await page.locator('[data-overlay="sheet-actions"]').click();
	const sheet = page.getByRole('dialog');
	await expect(sheet).toHaveCSS('padding-left', '78px');
	await expect(sheet).toHaveCSS('padding-right', '64px');
});

for (const locale of ['de', 'en'] as const) {
	test(`overlays hold geometry across every target device (${locale})`, async ({
		page,
		browserName
	}) => {
		await installKeyboardShim(page);
		await openGallery(page, { page: 'overlays', locale });
		await expect(page.locator('[data-overlays-ready]')).toBeVisible();

		const findings: string[] = [];
		const cdp = browserName === 'chromium' ? await page.context().newCDPSession(page) : null;

		for (const sized of SIZED_DEVICES) {
			const { device } = sized;
			await page.setViewportSize(sized.size);
			const safeArea = cdp ? sized.safeArea : NO_INSETS;
			if (cdp) await setSafeArea(page, cdp, safeArea);
			await setKeyboard(page, 0);

			for (const overlay of OVERLAYS) {
				await page.locator(`[data-overlay="${overlay.id}"]`).click();
				const slot =
					overlay.kind === 'sheet'
						? '[data-slot="sheet-content"]'
						: overlay.kind === 'alertdialog'
							? '[data-slot="alert-dialog-content"]'
							: '[data-slot="dialog-content"]';
				const surface = page.locator(slot);
				await expect(surface).toBeVisible();
				await settle(surface);

				// 1. Keyboard closed.
				const closed = await measureOverlay(surface, overlay.kind);
				checkMeasurement(sized, safeArea, overlay, locale, 'kb=0', closed, findings);

				// 2. Keyboard open (for text-input dialogs, plus one panned Safari offset).
				if (overlay.kind !== 'sheet' && overlay.hasInput) {
					await setKeyboard(page, device.keyboardHeight, 0);
					const kbOpen = await measureOverlay(surface, overlay.kind);
					checkMeasurement(
						sized,
						safeArea,
						overlay,
						locale,
						`kb=${device.keyboardHeight}`,
						kbOpen,
						findings
					);

					if (sized.key === 'iphone-17' && overlay.id === 'prompt-nickname') {
						await setKeyboard(page, device.keyboardHeight, 48);
						const panned = await measureOverlay(surface, overlay.kind);
						checkMeasurement(
							sized,
							safeArea,
							overlay,
							locale,
							`kb=${device.keyboardHeight}+pan48`,
							panned,
							findings
						);
					}
					await setKeyboard(page, 0, 0);
				}

				await page.keyboard.press('Escape');
				await expect(surface).toHaveCount(0);
			}
		}

		expect(findings, findings.join('\n')).toEqual([]);
	});
}
