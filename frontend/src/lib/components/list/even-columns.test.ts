import { describe, expect, it } from 'vitest';
import { evenColumns } from './even-columns';

describe('evenColumns', () => {
	it.each([
		// count, columns that fit, columns
		[18, 10, 9],
		[18, 7, 6],
		[21, 10, 7],
		[21, 7, 7],
		[21, 6, 6],
		[22, 10, 8],
		[20, 10, 10],
		[19, 10, 10],
		[4, 10, 4],
		[3, 1, 1],
		[0, 10, 1]
	])('%i tiles where %i fit: %i to a row', (count, fit, columns) => {
		expect(evenColumns(count, fit)).toBe(columns);
	});
});
