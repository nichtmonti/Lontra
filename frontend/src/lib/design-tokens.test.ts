import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { PALETTE } from './categories';
import { parseCss, type CssNode } from './test-kit/css';

// AA conformance for the tint recipes that axe cannot see: every failing pair
// here involves a background built from CSS custom properties + color-mix,
// which axe's color-contrast rule reports as "incomplete" — the e2e axe walk
// passed while the aisle count pill sat at 3.64:1. This test computes the same
// recipes from app.css itself (parsed, not duplicated) so token drift fails CI.

// ---- WCAG relative luminance / contrast, over sRGB hex triplets ----
type RGB = readonly [number, number, number];

const hex = (h: string): RGB => {
	const n = h.replace('#', '');
	return [
		parseInt(n.slice(0, 2), 16),
		parseInt(n.slice(2, 4), 16),
		parseInt(n.slice(4, 6), 16)
	] as const;
};
const mix = (fg: RGB, bg: RGB, pct: number): RGB =>
	[0, 1, 2].map((i) => fg[i] * pct + bg[i] * (1 - pct)) as unknown as RGB;
const lum = (c: RGB): number => {
	const f = (v: number) => {
		v /= 255;
		return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
	};
	return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
};
const contrast = (a: RGB, b: RGB): number => {
	const [l1, l2] = [lum(a), lum(b)].sort((x, y) => y - x);
	return (l1 + 0.05) / (l2 + 0.05);
};

// ---- token extraction: light block first, `.dark` block second ----
const css = readFileSync(new URL('../app.css', import.meta.url), 'utf8');

// Pull each theme's declarations by slicing on :root/.dark.
function themeTokens(which: 'light' | 'dark'): Record<string, string> {
	const start = which === 'light' ? css.indexOf(':root {') : css.indexOf('.dark {');
	const end = css.indexOf('}', start);
	const block = css.slice(start, end);
	const decls = block.match(/--[\w-]+:\s*#[0-9a-fA-F]{6}/g) ?? [];
	const out: Record<string, string> = {};
	for (const d of decls) {
		const [k, v] = d.split(/:\s*/);
		out[k] = v;
	}
	// One level of alias (`--icon-plate: var(--surface-2)`),
	// resolved within the same theme: a role token that points at a
	// different base per theme ([D-114]) is then tested as what it renders.
	for (const [, k, target] of block.matchAll(/(--[\w-]+):\s*var\((--[\w-]+)\)\s*;/g)) {
		if (!(k in out) && target in out) out[k] = out[target];
	}
	return out;
}

// §9.1's horizontal rhythm, as VALUES this time rather than contrast: the list
// surfaces share one gutter, and the aisle header's 2px offset from it is a
// design decision ([D-129] — it keeps the tinted band from reading as one more
// row) that had been sitting in the markup as px-4.5 against px-4, which is
// indistinguishable from a typo. Pinned here so the relationship survives: a
// future edit may MOVE the gutter, but the header must keep deriving from it.
describe('the list gutter and the aisle header that steps inside it ([D-129])', () => {
	const decl = (name: string) => css.match(new RegExp(`--${name}:\\s*([^;]+);`))?.[1]?.trim() ?? '';
	const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

	it('states the gutter once, in px', () => {
		expect(decl('row-gutter')).toMatch(/^\d+px$/);
	});

	it('derives the header gutter from it, so the two cannot drift apart', () => {
		expect(decl('aisle-head-gutter')).toBe('calc(var(--row-gutter) + var(--aisle-head-nudge))');
		expect(decl('aisle-head-nudge')).toBe('2px');
	});

	it('derives the chip-row hairline inset from it too', () => {
		expect(decl('row-rule-inset')).toContain('var(--row-gutter)');
	});

	it('is what the row, a settings row (the door too) and the header actually use', () => {
		const row = read('./components/list/ListRow.svelte');
		const door = read('./components/settings/SettingsRow.svelte');
		const head = read('./components/common/AisleHeader.svelte');
		expect(row).toContain('px-(--row-gutter)');
		// the chip-less mode's rule starts on the same column as the content
		expect(row).toContain('after:start-(--row-gutter)');
		expect(door).toContain('px-(--row-gutter)');
		expect(head).toContain('px-(--aisle-head-gutter)');
		// no bare px-4 / px-4.5 left in the markup to contradict them
		expect(head).not.toMatch(/class=[^>]*\bpx-4\.5\b/);
		expect(row).not.toMatch(/class=[^>]*\bpx-4\b/);
		expect(door).not.toMatch(/class=[^>]*\bpx-4\b/);
	});
});

// §9.1's vertical stacking, pinned for the same reason as the gutter above: it
// is a RELATIONSHIP between two files that neither file can state on its own.
// .addwrap is `sticky` with a z-index, which makes it a stacking context — so
// the dropdown's own z-index is local to the wrap and only the WRAP's layer is
// comparable with the aisle header's. It sat at 4 against the header's 5, and
// the header (which sticks at exactly `top: var(--addbar-h)`, the dropdown's
// top edge) painted over the first suggestion and swallowed its tap ([D-131]).
describe('the add-bar dropdown outranks the aisle headers it floats over ([D-131])', () => {
	const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
	// Scoped to the class ATTRIBUTE that carries the class (a string or a
	// list), so the prose above each of these (which names both the classes
	// and the layers) cannot answer for the markup.
	const layerOf = (src: string, cls: string) => {
		const attr = new RegExp(`class=(?:"[^"]*|\\{[^}]*)\\b${cls}\\b[^"}]*`).exec(src)?.[0] ?? '';
		// A page layer is named in app.css ([D-317]); read what it stands for.
		const z = /\bz-(?:(\d+)\b|\(--([\w-]+)\))/.exec(attr);
		const layer = z?.[2] && css.match(new RegExp(`--${z[2]}:\\s*(\\d+);`))?.[1];
		return Number(z?.[1] ?? layer ?? NaN);
	};

	const bar = read('./components/add/AddBar.svelte');
	// The dropdown is drawn by SuggestionList, inside the wrap's slot.
	const list = read('./components/add/SuggestionList.svelte');
	const head = read('./components/common/AisleHeader.svelte');

	it('puts the sticky wrap — the stacking context — above the header', () => {
		expect(layerOf(bar, 'addwrap')).toBeGreaterThan(layerOf(head, 'cat-head'));
	});

	it("orders the wrap's own children scrim < field < dropdown", () => {
		const scrim = layerOf(bar, 'ta-scrim');
		const field = layerOf(bar, 'add-field');
		const drop = layerOf(list, 'ta-drop');
		expect(scrim).toBeLessThan(field);
		expect(field).toBeLessThan(drop);
	});

	// The bar around the field takes no layer: positioned with z-index auto, it
	// paints below the scrim, so the scrim dims it and only the field, with
	// the scan button inside it ([D-277]), stays lit ([D-131]).
	it('leaves the bar itself under the scrim', () => {
		expect(layerOf(bar, 'addbar')).toBeNaN();
	});
});

describe('design tokens meet WCAG AA where they are used as text', () => {
	for (const theme of ['light', 'dark'] as const) {
		const t = themeTokens(theme);
		const fg = hex(t['--foreground']);
		const surface = hex(t['--surface']);
		const surface2 = hex(t['--surface-2']);

		// [D-114]: filled selections and green hover fills are shared by the
		// home, list and settings controls. Include secondary copy on a hovered
		// card: a pair that passes on white can fail on the green tint.
		for (const [label, text, background] of [
			['selected control', '--primary-foreground', '--primary'],
			['primary button hover', '--primary-foreground', '--primary-press'],
			['danger button press', '--danger-foreground', '--danger-press'],
			// The demo's notice and the soft danger button: small text on it.
			['danger on its soft fill', '--danger', '--danger-soft'],
			// [D-281]: a chosen option, the soft green with green text.
			['chosen option', '--primary-text', '--primary-soft'],
			// [D-114]: the primary as text and lines on the page's own surfaces.
			['primary as text on surface', '--primary-text', '--surface'],
			['primary as text on raised surface', '--primary-text', '--surface-2'],
			['primary as text on page', '--primary-text', '--background'],
			['secondary text on hover', '--muted-foreground', '--primary-soft'],
			['secondary text on page', '--muted-foreground', '--background']
		]) {
			it(`${theme}: ${label} ≥ 4.5`, () => {
				expect(contrast(hex(t[text]), hex(t[background]))).toBeGreaterThanOrEqual(4.5);
			});
		}

		it(`${theme}: aisle count pill (cat-text-65 on cat-surface-14 over the row's cat-surface-12) ≥ 4.5 for all categories`, () => {
			const worst: [string, number][] = [];
			for (const c of PALETTE) {
				const cat = hex(t[`--cat-${c}`]);
				const rowBg = mix(cat, surface, 0.12);
				const pillBg = mix(cat, rowBg, 0.14);
				const text = mix(cat, fg, 0.65);
				worst.push([c, contrast(text, pillBg)]);
			}
			const fails = worst.filter(([, r]) => r < 4.5);
			expect(
				fails.map(([c, r]) => `${c} ${r.toFixed(2)}`).join(', '),
				`count pill ratios: ${worst.map(([c, r]) => `${c} ${r.toFixed(2)}`).join(', ')}`
			).toBe('');
		});

		it(`${theme}: aisle name (cat-text-70 on cat-surface-12) ≥ 4.5 for all categories`, () => {
			const fails: string[] = [];
			for (const c of PALETTE) {
				const cat = hex(t[`--cat-${c}`]);
				const rowBg = mix(cat, surface, 0.12);
				const text = mix(cat, fg, 0.7);
				const r = contrast(text, rowBg);
				if (r < 4.5) fails.push(`${c} ${r.toFixed(2)}`);
			}
			expect(fails.join(', ')).toBe('');
		});

		// [D-102]: amber is pending's alone; expired uses the destructive pair
		// below (the count glyph sits on the same amber fill).
		it(`${theme}: sync banner pending (amber on amber-soft) ≥ 4.5`, () => {
			const r = contrast(hex(t['--amber']), hex(t['--amber-soft']));
			expect(r).toBeGreaterThanOrEqual(4.5);
		});

		// [D-102]: the expired chip is FILLED destructive with its own
		// foreground — the one actionable sync state is the only filled chip,
		// so its text pair is pinned like every other recipe.
		it(`${theme}: sync banner expired (destructive-foreground on destructive) ≥ 4.5`, () => {
			const r = contrast(hex(t['--danger-foreground']), hex(t['--danger']));
			expect(r).toBeGreaterThanOrEqual(4.5);
		});

		// The home card's unsynced badge wears the same amber-on-soft fill as
		// the sync chip (ListSummary) — pinned here so it can never regress
		// to bare amber on card, whose contrast this file does not cover.
		it(`${theme}: home unsynced badge (amber on amber-soft) ≥ 4.5`, () => {
			const r = contrast(hex(t['--amber']), hex(t['--amber-soft']));
			expect(r).toBeGreaterThanOrEqual(4.5);
		});

		// The sonner undo pill is the thinnest passing pair in the app (light:
		// 4.63) — pinned here because its fade-in composites toward the page
		// behind it, so any headroom loss flips it below AA in motion.
		it(`${theme}: toast undo pill (primary-text on accent-soft) ≥ 4.5`, () => {
			expect(contrast(hex(t['--primary-text']), hex(t['--primary-soft']))).toBeGreaterThanOrEqual(
				4.5
			);
		});

		it(`${theme}: danger actions (danger on danger-soft over surface) ≥ 4.5`, () => {
			const soft = mix(hex(t['--danger']), surface, 0.1);
			expect(contrast(hex(t['--danger']), soft)).toBeGreaterThanOrEqual(4.5);
		});

		it(`${theme}: shop row quantity (muted-foreground on its 12% chip over surface-2) ≥ 4.5`, () => {
			const mf = hex(t['--muted-foreground']);
			const bg = mix(mf, surface2, 0.12);
			expect(contrast(mf, bg)).toBeGreaterThanOrEqual(4.5);
		});
	}
});

// ---- --faint is for icons and glyphs, never for text ([D-213]) -------------
//
// The 2026-10 shopping-flow audit found --faint at 2.9:1 on the page, used as
// the text of previous-item notes and dates, the offline hint and three more
// labels. Text moved to --muted-foreground; --faint keeps the decorative
// glyphs (chevrons, grips, the suppress ✕) and is held to the non-text 3:1
// (WCAG 1.4.11) on every surface it can sit on. The source scan keeps it
// there: a `text-faint` element has to be aria-hidden, i.e. a picture.
describe('--faint stays a glyph colour ([D-213])', () => {
	for (const theme of ['light', 'dark'] as const) {
		const t = themeTokens(theme);
		for (const bg of ['--background', '--surface', '--surface-2']) {
			it(`${theme}: --faint on ${bg} ≥ 3`, () => {
				expect(contrast(hex(t['--faint']), hex(t[bg]))).toBeGreaterThanOrEqual(3);
			});
		}
	}

	it('colours no text: every text-faint element is aria-hidden', () => {
		const root = new URL('../', import.meta.url);
		const files = (readdirSync(root, { recursive: true }) as string[]).filter(
			(f) => f.endsWith('.svelte') && !f.startsWith('routes/dev/')
		);
		const offenders: string[] = [];
		for (const file of files) {
			const src = readFileSync(new URL(file, root), 'utf8');
			if (src.includes('placeholder:text-faint')) offenders.push(`${file}: placeholder`);
			for (const m of src.matchAll(/\btext-faint\b/g)) {
				const tag = openingTagAround(src, m.index);
				if (!/aria-hidden="true"/.test(tag)) offenders.push(`${file}: ${tag.slice(0, 60)}…`);
			}
		}
		expect(offenders).toEqual([]);
	});
});

/** The whole opening tag a class token sits in. Brace-aware, because a
 *  handler's `=>` would end a naive `[^>]*` match mid-tag. */
function openingTagAround(src: string, at: number): string {
	const start = src.lastIndexOf('<', at);
	let depth = 0;
	for (let i = start; i < src.length; i++) {
		const c = src[i];
		if (c === '{') depth++;
		else if (c === '}') depth--;
		else if (c === '>' && depth === 0) return src.slice(start, i + 1);
	}
	return src.slice(start);
}

// ---- hover rules: a device that can hover ([D-350]) ------------------------
//
// Tailwind's `hover:` variant sits in @media (hover: hover), so it cannot
// fire under a finger — but a tap does fire a raw `:hover`, and iOS Safari
// keeps it on the last-tapped element until the next tap. A hand-written
// `:hover` rule outside that media block is a sticky highlight on a phone,
// so every one the app ships, in a stylesheet or a component's <style>, must
// sit inside it. (An arbitrary `[&:hover]:` variant is lint's to refuse.)
describe('hover rules apply only where the device can hover ([D-350])', () => {
	it('every :hover rule in the app’s own CSS sits in (hover: hover)', () => {
		const root = new URL('../', import.meta.url);
		const sources = (readdirSync(root, { recursive: true }) as string[]).flatMap((file) => {
			if (file.endsWith('.css')) return [{ file, css: readFileSync(new URL(file, root), 'utf8') }];
			if (!file.endsWith('.svelte')) return [];
			const text = readFileSync(new URL(file, root), 'utf8');
			return [...text.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => ({
				file,
				css: m[1]
			}));
		});
		expect(sources.some((s) => s.file.endsWith('.svelte'))).toBe(true);
		const canHover = /\(\s*hover\s*:\s*hover\s*\)/;
		const offenders: string[] = [];
		const walk = (file: string, nodes: CssNode[], gated: boolean) => {
			for (const n of nodes) {
				if (!gated && !n.prelude.startsWith('@') && n.prelude.includes(':hover'))
					offenders.push(`${file}: ${n.prelude}`);
				walk(
					file,
					n.children,
					gated || (n.prelude.startsWith('@media') && canHover.test(n.prelude))
				);
			}
		};
		for (const { file, css } of sources) walk(file, parseCss(css), false);
		expect(offenders).toEqual([]);
	});
});

// ---- motion: named durations ([D-352]) -------------------------------------
//
// A duration is a role (a press, a pop, a state change, a sheet in or out),
// named once in app.css; a time written into a transition or an animation is
// a role nobody named. Lint refuses the same in a class (duration-100).
describe('motion durations are tokens ([D-352])', () => {
	it('no transition or animation in the app’s own CSS writes a time', () => {
		const root = new URL('../', import.meta.url);
		const files = (readdirSync(root, { recursive: true }) as string[]).filter((f) =>
			f.endsWith('.css')
		);
		const offenders: string[] = [];
		const walk = (file: string, nodes: CssNode[]) => {
			for (const n of nodes) {
				for (const [prop, value] of n.decls)
					if (
						/^(?:transition|animation)(?:-duration|-delay)?$/.test(prop) &&
						/\d(?:m?s)\b/.test(value)
					)
						offenders.push(`${file}: ${n.prelude} { ${prop}: ${value} }`);
				walk(file, n.children);
			}
		};
		for (const file of files) walk(file, parseCss(readFileSync(new URL(file, root), 'utf8')));
		expect(offenders).toEqual([]);
	});
});

// ---- iOS scroll-pocket guard ([D-366]) -------------------------------------
//
// WebKit's LocalFrameView::fixedContainerEdges() hides the top scroll-edge
// blur only when its hit test at (centre-x, 4px) hits a fixed element > 10px
// tall with a visible background-color (the computed one, not painted pixels),
// so `background-clip: text` keeps it unpainted and still counted.
describe('iOS top scroll-pocket guard ([D-366])', () => {
	it('declares an unpainted >10px fixed strip on --layer-bar', () => {
		const rule = parseCss(css).find((n) => n.prelude === '.scroll-pocket-guard');
		expect(rule).toBeDefined();
		const decls = Object.fromEntries(rule!.decls);
		expect(decls.position).toBe('fixed');
		expect(parseFloat(decls['block-size'])).toBeGreaterThan(10);
		expect(decls['pointer-events']).toBe('none');
		expect(decls['background-clip']).toBe('text');
		expect(decls['z-index']).toBe('var(--layer-bar)');
	});
});
