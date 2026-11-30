/**
 * The number of characters that the comparison of two texts takes at once, before it compares the
 * characters of the first block that differs one at a time.
 */
const BLOCK = 4096;

/**
 * The one span of a text that an edit changes: the offsets of its start and of its end in the text
 * before, and the text that replaces it.
 *
 * The common start and the common end are found by blocks of characters compared as strings, which
 * the engine compares far faster than one character at a time.  A block may cut a pair of UTF-16
 * code units, and the span stays the same, because every comparison works on code units.
 */
export function changedPart(
	before: string,
	after: string
): { start: number; end: number; text: string } {
	const limit = Math.min(before.length, after.length);
	let start = 0;
	while (
		start + BLOCK <= limit &&
		before.slice(start, start + BLOCK) === after.slice(start, start + BLOCK)
	) {
		start += BLOCK;
	}
	while (start < limit && before.charCodeAt(start) === after.charCodeAt(start)) {
		start++;
	}
	const rest = limit - start;
	let end = 0;
	while (
		end + BLOCK <= rest &&
		before.slice(before.length - end - BLOCK, before.length - end) ===
			after.slice(after.length - end - BLOCK, after.length - end)
	) {
		end += BLOCK;
	}
	while (
		end < rest &&
		before.charCodeAt(before.length - 1 - end) ===
			after.charCodeAt(after.length - 1 - end)
	) {
		end++;
	}
	return {
		start,
		end: before.length - end,
		text: after.slice(start, after.length - end),
	};
}
