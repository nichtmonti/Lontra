/** How many columns, at most `fit`, leave the last row of `count` tiles
 *  fullest; between equals, the most ([D-376]). At least 70% of `fit`: beyond
 *  that a gap costs less than the extra rows. */
export function evenColumns(count: number, fit: number): number {
	let best = Math.max(1, fit);
	const gap = (columns: number) => Math.ceil(count / columns) * columns - count;
	// Fewer tiles than fit are one row, which they fill.
	if (count <= best) return Math.max(1, count);
	for (let columns = best - 1; columns >= Math.ceil(fit * 0.7); columns--) {
		if (gap(columns) < gap(best)) best = columns;
	}
	return best;
}
