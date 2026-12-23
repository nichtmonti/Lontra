import { describe, expect, it } from 'vitest';
import { isPluralOfKnown, typedEntry } from './add-model';

const known = new Set(['milch', 'tomaten, passiert', 'tempo 100']);

describe('typedEntry', () => {
	it.each([
		['Milch 2 l, bio', 'Milch', '2 l', 'bio'],
		['2 l Milch, bio, fettarm', 'Milch', '2 l', 'bio, fettarm'],
		['1,5 l Milch', 'Milch', '1,5 l', ''],
		['Milch 1,5 l, bio', 'Milch', '1,5 l', 'bio'],
		['Milch,bio', 'Milch', '', 'bio'],
		['Milch,2 l', 'Milch', '2 l', ''],
		['Milch, bio 2 l', 'Milch', '2 l', 'bio'],
		['Milch, 2 l bio', 'Milch', '2 l', 'bio'],
		['Milch, bio, 2 l', 'Milch', '2 l', 'bio'],
		['Milch, 1,5 l, bio', 'Milch', '1,5 l', 'bio'],
		['Milch, 4 x 500 ml', 'Milch', '4 x 500 ml', ''],
		['Milch, bio 4x500 ml', 'Milch', '4x500 ml', 'bio'],
		['Milch, 3,5 % Fett', 'Milch', '', '3,5 % Fett'],
		['Mehl, Typ 405', 'Mehl', '', 'Typ 405'],
		['Milch,', 'Milch', '', ''],
		['Milch, 2 l', 'Milch', '2 l', ''],
		['Tempo 100, weich', 'Tempo 100', '', 'weich'],
		['Tomaten, pas', 'Tomaten, pas', '', ''],
		['Tomaten, passiert 500 ml', 'Tomaten, passiert', '500 ml', ''],
		['500 ml Tomaten, passiert', 'Tomaten, passiert', '500 ml', ''],
		['Tomaten, passiert, scharf', 'Tomaten, passiert', '', 'scharf'],
		['Tomaten, passierte', 'Tomaten', '', 'passierte'],
		['Käse, 2 Monate gereift', 'Käse', '', '2 Monate gereift'],
		['Tomaten, gelb', 'Tomaten', '', 'gelb'],
		[', bio', ', bio', '', '']
	])('%s', (text, name, quantity, note) => {
		expect(typedEntry(text, known)).toEqual({ name, quantity, note });
	});
});

describe('isPluralOfKnown', () => {
	const words = new Set(['apple', 'tomate', 'ei', 'rosti', 'rostis']);
	const listed = [
		{ display: 'Rösti', key: 'rosti', slug: 'x', popularity: 1, forms: ['rosti', 'rostis'] }
	];
	it.each([
		['Apples', true],
		['Tomaten', true],
		['apple', false],
		['applesa', false],
		['Eis', false],
		['Röstis', false]
	])('%s: %s', (name, expected) => {
		expect(isPluralOfKnown(name, words, listed, ['n', 'en', 'e', 's'])).toBe(expected);
	});
});
