/**
 * The one span of a text that an edit changes: the offsets of its start and of its end in the text
 * before, and the text that replaces it.
 */
export function changedPart(
	before: string,
	after: string
): { start: number; end: number; text: string } {
	const longestCommon = (isSame: (index: number) => boolean): number => {
		const limit = Math.min(before.length, after.length);
		let count = 0;
		while (count < limit && isSame(count)) {
			count++;
		}
		return count;
	};
	const start = longestCommon((index) => before[index] === after[index]);
	const end = longestCommon(
		(index) =>
			index < before.length - start &&
			index < after.length - start &&
			before[before.length - 1 - index] ===
				after[after.length - 1 - index]
	);
	return {
		start,
		end: before.length - end,
		text: after.slice(start, after.length - end),
	};
}
