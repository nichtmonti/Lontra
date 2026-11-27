// Target device matrix ([D-367]): the single source of truth for CSS viewports,
// typical on-screen keyboard heights, and phone/tablet shape expectations
// across the layout and overlay audits.
//
// Two sizes per device, both portrait unless the entry says otherwise:
//   - `viewport`: the whole screen in CSS px, which an installed Home Screen
//     app gets: the maker's resolution divided by its scale factor;
//   - `browser`: Safari or Chrome with its bars showing, at page load, the
//     tightest real case.
// Each entry's comment says where its numbers come from: spec (resolution ÷
// scale), measured (with the device or simulator it was measured on), or
// estimate (with what it is estimated from). An estimate is replaced by a
// measurement on the real device when one is taken: `innerWidth`,
// `innerHeight`, and `visualViewport.height` with a text field focused.
//
// `shape` mirrors the `tablet:` variant in frontend/src/app.css
// (`@media (min-width: 744px) and (min-height: 500px)`, [D-359]); it holds for
// both sizes of every entry.

interface Size {
	readonly width: number;
	readonly height: number;
}

export interface TargetDevice {
	readonly id: string;
	readonly name: string;
	/** The whole screen in CSS px: an installed Home Screen app. */
	readonly viewport: Size;
	/** The default browser with its bars showing, at page load. */
	readonly browser: Size;
	/** The default keyboard's height in CSS px, suggestion bar included. */
	readonly keyboardHeight: number;
	/** Matches app.css `tablet:` (@media (min-width: 744px) and (min-height: 500px)). */
	readonly shape: 'phone' | 'tablet';
}

export const DEVICE = {
	// viewport: spec, 1080×2340 ÷ 3. browser, keyboard: measured on a Galaxy
	// S24 (same resolution), Chrome 156, Samsung Keyboard.
	galaxyS26: {
		id: 'galaxy-s26',
		name: 'Galaxy S26',
		viewport: { width: 360, height: 780 },
		browser: { width: 360, height: 646 },
		keyboardHeight: 294,
		shape: 'phone'
	},
	// viewport: spec, 1170×2532 ÷ 3. browser: estimate, the iPhone 17's
	// measured Safari bars less the notch's 15px shorter status bar.
	// keyboard: estimate, the iPhone 17's.
	iphone16e: {
		id: 'iphone-16e',
		name: 'iPhone 16e',
		viewport: { width: 390, height: 844 },
		browser: { width: 390, height: 699 },
		keyboardHeight: 403,
		shape: 'phone'
	},
	// viewport: spec, 1206×2622 ÷ 3. browser: measured, iOS 26.5 simulator,
	// Safari's compact tab bar (the default). keyboard: measured, iOS 26.2
	// simulator (visualViewport 874 → 471).
	iphone17: {
		id: 'iphone-17',
		name: 'iPhone 17',
		viewport: { width: 402, height: 874 },
		browser: { width: 402, height: 714 },
		keyboardHeight: 403,
		shape: 'phone'
	},
	// viewport: spec, 1080×2424 ÷ 2.625. browser: estimate, the 130px of
	// Chrome's bars measured on a Pixel 8 Pro. keyboard: estimate, Gboard's
	// 344px measured on a Pixel 8 Pro.
	pixel9a: {
		id: 'pixel-9a',
		name: 'Pixel 9a',
		viewport: { width: 412, height: 924 },
		browser: { width: 412, height: 794 },
		keyboardHeight: 340,
		shape: 'phone'
	},
	// viewport: spec, 1320×2868 ÷ 3. browser: estimate, the iPhone 17's
	// measured Safari bars. keyboard: estimate, the iPhone 17's.
	iphone17ProMax: {
		id: 'iphone-17-pro-max',
		name: 'iPhone 17 Pro Max',
		viewport: { width: 440, height: 956 },
		browser: { width: 440, height: 796 },
		keyboardHeight: 403,
		shape: 'phone'
	},
	// The outer screen. viewport: spec, 1398×2034 ÷ 3. browser: estimate, the
	// iPhone 17's measured Safari bars. keyboard: estimate, the iPhone 17's.
	iphoneDuoFolded: {
		id: 'iphone-duo-folded',
		name: 'iPhone Duo (folded)',
		viewport: { width: 466, height: 678 },
		browser: { width: 466, height: 518 },
		keyboardHeight: 403,
		shape: 'phone'
	},
	// The inner screen, held open (wider than tall). viewport: Apple's
	// screenshot size 2853×2007 ÷ 3; not confirmed by Apple in points.
	// browser: estimate, a modelled Safari layout, not a measurement.
	// keyboard: estimate.
	iphoneDuoOpen: {
		id: 'iphone-duo-open',
		name: 'iPhone Duo (unfolded)',
		viewport: { width: 951, height: 669 },
		browser: { width: 951, height: 585 },
		keyboardHeight: 300,
		shape: 'tablet'
	},
	// viewport: spec, 1488×2266 ÷ 2. browser: estimate, the landscape
	// entry's bars. keyboard: estimate.
	ipadMiniPortrait: {
		id: 'ipad-mini-portrait',
		name: 'iPad mini (portrait)',
		viewport: { width: 744, height: 1133 },
		browser: { width: 744, height: 949 },
		keyboardHeight: 340,
		shape: 'tablet'
	},
	// viewport: spec, 2266×1488 ÷ 2. browser: estimate, Safari under its tab,
	// tab-bar and favourites bars. keyboard: estimate.
	ipadMiniLandscape: {
		id: 'ipad-mini-landscape',
		name: 'iPad mini (landscape)',
		viewport: { width: 1133, height: 744 },
		browser: { width: 1133, height: 560 },
		keyboardHeight: 360,
		shape: 'tablet'
	},
	// viewport: spec, 2752×2064 ÷ 2. browser: estimate, the iPad mini's bars.
	// keyboard: estimate.
	ipadPro13: {
		id: 'ipad-pro-13',
		name: 'iPad Pro 13" (landscape)',
		viewport: { width: 1376, height: 1032 },
		browser: { width: 1376, height: 848 },
		keyboardHeight: 390,
		shape: 'tablet'
	},
	// viewport: spec, as the portrait entry. browser: measured, one report on
	// an iPhone 17 Pro with viewport-fit=cover (as this app). keyboard:
	// measured on an iPhone 16 Pro, iOS 26.5 simulator.
	iphone17Landscape: {
		id: 'iphone-17-landscape',
		name: 'iPhone 17 (landscape)',
		viewport: { width: 874, height: 402 },
		browser: { width: 874, height: 292 },
		keyboardHeight: 208,
		shape: 'phone'
	}
} as const satisfies Record<string, TargetDevice>;

export const TARGET_DEVICES: readonly TargetDevice[] = Object.values(DEVICE);
