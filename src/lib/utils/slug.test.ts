import { describe, expect, it } from 'vitest';
import {
	MODEL_ID_MAX_LENGTH,
	isValidModelId,
	modelIdFromName,
	nameToId,
	slugify,
	transliterate
} from './slug';

describe('transliterate', () => {
	it('maps cyrillic letters to their latin equivalents', () => {
		expect(transliterate('Личный агент')).toBe('Lichnyy agent');
		expect(transliterate('Щука')).toBe('Shchuka');
		expect(transliterate('объявление')).toBe('obyavlenie');
	});

	it('preserves capitalization of multi-character mappings', () => {
		expect(transliterate('Ж')).toBe('Zh');
		expect(transliterate('ж')).toBe('zh');
	});

	it('maps latin letters that NFD cannot decompose', () => {
		expect(transliterate('Straße')).toBe('Strasse');
		expect(transliterate('Ålesund øst')).toBe('Ålesund ost');
	});

	it('leaves untransliterable scripts untouched', () => {
		expect(transliterate('智能助手')).toBe('智能助手');
		expect(transliterate('مساعد')).toBe('مساعد');
	});

	it('leaves plain ascii untouched', () => {
		expect(transliterate('My Assistant 1')).toBe('My Assistant 1');
	});
});

describe('slugify', () => {
	it('keeps the previous behaviour for latin names', () => {
		expect(slugify('My Assistant')).toBe('my-assistant');
		expect(slugify('Crème Brûlée')).toBe('creme-brulee');
		expect(slugify('keep_underscores')).toBe('keep_underscores');
	});

	it('produces a readable slug for cyrillic names instead of a bare hyphen', () => {
		expect(slugify('Личный агент')).toBe('lichnyy-agent');
		expect(slugify('Мой Ассистент')).toBe('moy-assistent');
	});

	it('never returns a degenerate separator-only slug', () => {
		expect(slugify('智能助手')).toBe('');
		expect(slugify('   ')).toBe('');
		expect(slugify('---')).toBe('');
		expect(slugify('😄')).toBe('');
		expect(slugify('')).toBe('');
	});

	it('collapses and trims separators left behind by dropped characters', () => {
		expect(slugify('  Hello   World  ')).toBe('hello-world');
		expect(slugify('a // b')).toBe('a-b');
	});
});

describe('nameToId', () => {
	it('keeps the previous behaviour for latin names', () => {
		expect(nameToId('My Tool 😄')).toBe('my_tool');
		expect(nameToId('Crème Brûlée')).toBe('creme_brulee');
	});

	it('transliterates cyrillic names instead of returning an empty id', () => {
		expect(nameToId('Мой инструмент')).toBe('moy_instrument');
	});

	it('returns an empty id when nothing can be transliterated', () => {
		expect(nameToId('智能助手')).toBe('');
	});
});

describe('modelIdFromName', () => {
	it('derives a readable id from a latin name', () => {
		expect(modelIdFromName('My Assistant')).toBe('my-assistant');
	});

	it('derives a readable id from a cyrillic name', () => {
		expect(modelIdFromName('Личный агент')).toBe('lichnyy-agent');
	});

	it('never yields the same degenerate id for different non-latin names', () => {
		const first = modelIdFromName('智能助手');
		const second = modelIdFromName('مساعد شخصي');

		expect(first).toMatch(/^model-[0-9a-f]{8}$/);
		expect(second).toMatch(/^model-[0-9a-f]{8}$/);
		expect(first).not.toBe(second);
	});

	it('is stable for the same name', () => {
		expect(modelIdFromName('智能助手')).toBe(modelIdFromName('智能助手'));
	});

	it('returns an empty id for a blank name so the required-field check fires', () => {
		expect(modelIdFromName('')).toBe('');
		expect(modelIdFromName('   ')).toBe('');
	});

	it('always produces an id that passes validation', () => {
		for (const name of ['Личный агент', '智能助手', 'مساعد', 'Straße', '😄', '---', 'a']) {
			expect(isValidModelId(modelIdFromName(name))).toBe(true);
		}
	});

	it('truncates over-long names without leaving a trailing separator', () => {
		const id = modelIdFromName(`${'a'.repeat(MODEL_ID_MAX_LENGTH)} b`);

		expect(id.length).toBe(MODEL_ID_MAX_LENGTH);
		expect(id.endsWith('-')).toBe(false);
		expect(isValidModelId(id)).toBe(true);
	});
});

describe('isValidModelId', () => {
	it('accepts ids containing at least one letter or number', () => {
		expect(isValidModelId('my-assistant')).toBe(true);
		expect(isValidModelId('1')).toBe(true);
		// Hand-typed non-latin ids stay allowed: the frontend and backend both
		// carry them as query parameters / JSON bodies, never as URL path segments.
		expect(isValidModelId('личный-агент')).toBe(true);
		expect(isValidModelId('智能助手')).toBe(true);
	});

	it('rejects empty and separator-only ids', () => {
		expect(isValidModelId('')).toBe(false);
		expect(isValidModelId('-')).toBe(false);
		expect(isValidModelId('--')).toBe(false);
		expect(isValidModelId('___')).toBe(false);
		expect(isValidModelId('   ')).toBe(false);
	});

	it('rejects ids longer than the backend limit', () => {
		expect(isValidModelId('a'.repeat(MODEL_ID_MAX_LENGTH))).toBe(true);
		expect(isValidModelId('a'.repeat(MODEL_ID_MAX_LENGTH + 1))).toBe(false);
	});
});
