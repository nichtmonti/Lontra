// What a shop tile shows, decided without a DOM (§9.1, [D-83]); ShopTile adds
// what only layout knows, whether the text is cut.
import type { Item } from '#lib/db.js';
import { displayName } from '#lib/item-name.js';

export interface TileModel {
	/** The photo leads the tile, small ([D-331], [D-377]). */
	photo: boolean;
	name: string;
	note: string;
	quantity: string;
	/** The sheet holds something the tile does not show: a barcode, or the
	 *  photo, which its thumbnail only hints at. */
	hidesDetails: boolean;
}

/** The category mark a row leads with where no aisle header names it. */
export interface TileMark {
	icon: string | null;
	color: string | null;
	name: string;
}

/** @param photoFailed the photo errored; the tile stands without it (§9.2). */
export function tileModel(item: Item, photoFailed = false): TileModel {
	return {
		photo: Boolean(item.image_url) && !photoFailed,
		name: displayName(item),
		note: item.note ?? '',
		quantity: item.quantity,
		hidesDetails: Boolean(item.barcode || item.image_url)
	};
}

/**
 * The ⓘ door shows exactly while the tile hides something the sheet would
 * show: cut text, or details no tile has room for ([D-83]).
 */
export function showsDoor(model: TileModel, textCut: boolean): boolean {
	return model.hidesDetails || textCut;
}

/**
 * The accessible name of a tile or done row: its visible parts, comma-joined
 * ([D-213]). The tile's text is aria-hidden under the covering check button
 * ([D-83]), so this is all a screen reader hears.
 */
export function spokenName(parts: ReadonlyArray<string | null | undefined>): string {
	return parts
		.map((part) => part?.trim() ?? '')
		.filter(Boolean)
		.join(', ');
}
