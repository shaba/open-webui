/**
 * Helpers that turn a human readable name into an identifier.
 *
 * Identifiers are used as API handles (the `model` field of an OpenAI compatible
 * request, `?id=` query parameters, command names, ...), so they have to survive
 * being typed by hand. Simply dropping every character outside `[a-z0-9]` turns a
 * non latin name such as "Личный агент" into `-` (or an empty string), which is
 * either unusable or collides with every other non latin name. Transliterating
 * first keeps the identifier readable and unique.
 */

// Cyrillic (Russian, Ukrainian, Belarusian, Serbian, Macedonian, Bulgarian).
const CYRILLIC_MAP: Record<string, string> = {
	а: 'a',
	б: 'b',
	в: 'v',
	г: 'g',
	ґ: 'g',
	ѓ: 'g',
	д: 'd',
	ђ: 'dj',
	е: 'e',
	ё: 'yo',
	є: 'ye',
	ж: 'zh',
	з: 'z',
	ѕ: 'dz',
	и: 'i',
	і: 'i',
	ї: 'yi',
	й: 'y',
	ј: 'j',
	к: 'k',
	ќ: 'k',
	л: 'l',
	љ: 'lj',
	м: 'm',
	н: 'n',
	њ: 'nj',
	о: 'o',
	п: 'p',
	р: 'r',
	с: 's',
	т: 't',
	ћ: 'c',
	у: 'u',
	ў: 'u',
	ф: 'f',
	х: 'kh',
	ц: 'ts',
	ч: 'ch',
	џ: 'dz',
	ш: 'sh',
	щ: 'shch',
	ъ: '',
	ы: 'y',
	ь: '',
	э: 'e',
	ю: 'yu',
	я: 'ya'
};

// Latin letters that NFD normalization cannot decompose into ASCII + accents.
const LATIN_MAP: Record<string, string> = {
	ß: 'ss',
	æ: 'ae',
	œ: 'oe',
	ø: 'o',
	đ: 'd',
	ð: 'd',
	þ: 'th',
	ł: 'l',
	ħ: 'h',
	ı: 'i',
	ŋ: 'ng'
};

const TRANSLITERATION_MAP: Record<string, string> = { ...CYRILLIC_MAP, ...LATIN_MAP };

/**
 * Replace letters that have a well known latin equivalent with that equivalent.
 * Characters without a mapping (CJK, Arabic, Hebrew, emoji, ...) are left as-is
 * for the caller to deal with.
 *
 * e.g. "Личный агент" → "Lichnyy agent"
 */
export const transliterate = (str: string): string => {
	let result = '';

	for (const char of str) {
		const lower = char.toLowerCase();
		const mapped = TRANSLITERATION_MAP[lower];

		if (mapped === undefined) {
			result += char;
			continue;
		}

		// Preserve capitalization: "Щ" → "Shch", "щ" → "shch".
		result += char === lower ? mapped : mapped.charAt(0).toUpperCase() + mapped.slice(1);
	}

	return result;
};

export const slugify = (str: string): string => {
	return (
		// 0. Transliterate letters that would otherwise be dropped entirely
		transliterate(str)
			// 1. Normalize: separate accented letters into base + combining marks
			.normalize('NFD')
			// 2. Remove all combining marks (the accents)
			.replace(/[\u0300-\u036f]/g, '')
			// 3. Replace any sequence of whitespace with a single hyphen
			.replace(/\s+/g, '-')
			// 4. Remove all characters except alphanumeric characters, hyphens, and underscores
			.replace(/[^a-zA-Z0-9-_]/g, '')
			// 5. Collapse runs of separators left behind by removed characters
			.replace(/-{2,}/g, '-')
			// 6. Trim leading/trailing separators so the result is never just "-"
			.replace(/^[-_]+|[-_]+$/g, '')
			// 7. Convert to lowercase
			.toLowerCase()
	);
};

/**
 * Convert a display name into a safe, underscore-delimited identifier.
 * Strips emojis, accents, and any non-alphanumeric characters so the
 * result is always accepted by backend validation.
 *
 * e.g. "My Tool 😄" → "my_tool"
 */
export const nameToId = (name: string): string => {
	return transliterate(name)
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
		.replace(/[^\w]+/g, '_')
		.replace(/^_+|_+$/g, '')
		.toLowerCase();
};

/** Stable 32-bit FNV-1a hash, rendered as 8 hex characters. */
const hashToHex = (value: string): string => {
	let hash = 0x811c9dc5;

	for (let i = 0; i < value.length; i++) {
		hash ^= value.charCodeAt(i);
		hash = Math.imul(hash, 0x01000193);
	}

	return (hash >>> 0).toString(16).padStart(8, '0');
};

/** Longest model id the backend will accept. */
export const MODEL_ID_MAX_LENGTH = 256;

/**
 * Derive a model id from a model name.
 *
 * Names in scripts we cannot transliterate (Chinese, Arabic, Hebrew, ...) would
 * otherwise slugify to an empty string, so they fall back to a deterministic
 * `model-<hash>` id. The hash is derived from the name, which keeps the id stable
 * while the user is typing and keeps two different names from colliding.
 */
export const modelIdFromName = (name: string): string => {
	const trimmed = name.trim();

	if (trimmed === '') {
		return '';
	}

	// Truncating can leave a trailing separator behind, so trim once more.
	const slug = slugify(trimmed)
		.slice(0, MODEL_ID_MAX_LENGTH)
		.replace(/[-_]+$/g, '');

	return slug || `model-${hashToHex(trimmed)}`;
};

/**
 * A model id has to be addressable through the API, so it must be non-empty,
 * short enough, and contain at least one letter or digit. Ids such as `-` pass a
 * naive "is not empty" check but cannot meaningfully be used as a `model` value.
 *
 * Mirrors `is_valid_model_id` in backend/open_webui/routers/models.py.
 */
export const isValidModelId = (id: string): boolean => {
	return id.length > 0 && id.length <= MODEL_ID_MAX_LENGTH && /[\p{L}\p{N}]/u.test(id);
};
