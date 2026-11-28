// The one span of a text that an edit changes, through changedPart of src/utils/changedPart.ts,
// which compares blocks of characters before single characters: the span of an edit near the
// start, in the middle and at the end of a text longer than a block, of an insertion and of a
// removal, of a text that repeats itself, and of random texts against the span of a comparison of
// one character at a time.
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { loadTsModule } = require("../loadTsModule");

const { changedPart } = loadTsModule("utils/changedPart.ts");

/** The span of the comparison of one character at a time from each end. */
function spanByCharacters(before, after) {
	const limit = Math.min(before.length, after.length);
	let start = 0;
	while (start < limit && before[start] === after[start]) {
		start++;
	}
	let end = 0;
	while (end < limit - start && before[before.length - 1 - end] === after[after.length - 1 - end]) {
		end++;
	}
	return { start, end: before.length - end, text: after.slice(start, after.length - end) };
}

/** A text of the length whose characters follow from the seed, from an alphabet of the size. */
function randomText(length, seed, alphabet = 3) {
	let state = seed;
	let text = "";
	for (let index = 0; index < length; index++) {
		state = (state * 1103515245 + 12345) % 2147483648;
		text += String.fromCharCode(97 + (state % alphabet));
	}
	return text;
}

/** The text with the part from start to end replaced by the insert. */
function edited(text, start, end, insert) {
	return text.slice(0, start) + insert + text.slice(end);
}

test("an edit near the start, in the middle and at the end of a text of several blocks gives its span", () => {
	const text = randomText(20000, 7, 26);
	for (const [start, end, insert] of [
		[3, 5, "xyz"],
		[4095, 4097, "-"],
		[9000, 9000, "<mxCell/>"],
		[12000, 12500, ""],
		[19998, 20000, "end"],
		[0, 20000, "all"],
	]) {
		const after = edited(text, start, end, insert);
		assert.deepEqual(changedPart(text, after), spanByCharacters(text, after), `${start} to ${end}`);
	}
	assert.deepEqual(changedPart(text, text), { start: 20000, end: 20000, text: "" });
	assert.deepEqual(changedPart("", text), { start: 0, end: 0, text });
	assert.deepEqual(changedPart(text, ""), { start: 0, end: 20000, text: "" });
});

test("an insertion into a text that repeats itself gives the span of the comparison of one character at a time", () => {
	const text = "ab".repeat(6000);
	for (const index of [0, 1, 4096, 4097, 8191, 12000]) {
		const after = edited(text, index, index, "ab");
		assert.deepEqual(changedPart(text, after), spanByCharacters(text, after), `at ${index}`);
		assert.deepEqual(changedPart(after, text), spanByCharacters(after, text), `at ${index}, removed`);
	}
});

test("random texts and random edits give the span of the comparison of one character at a time", () => {
	for (let seed = 1; seed <= 300; seed++) {
		const length = (seed * 97) % 10000;
		const text = randomText(length, seed);
		const start = length === 0 ? 0 : (seed * 31) % length;
		const end = Math.min(length, start + ((seed * 13) % 50));
		const after = edited(text, start, end, randomText(seed % 9, seed + 1));
		assert.deepEqual(changedPart(text, after), spanByCharacters(text, after), `seed ${seed}`);
	}
});
