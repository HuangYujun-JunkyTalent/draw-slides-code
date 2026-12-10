// The web fonts of the slide template, which every cell of a new deck and of a new slide copies
// in its style key fontSource.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");

const root = path.resolve(__dirname, "../..");
const template = path.join(root, "deck-templates", "slide-format.drawio.xml");

test("each web font of the slide template is a css2 address of Google Fonts, which serves the bold italic face", () => {
	// The first API of Google Fonts, `css?family=`, reads the axis syntax `ital,wght@...` that
	// draw.io writes and leaves out the bold italic face, so the editor on a machine without the
	// font drew bold italic text as italic, while the HTML file loads all four faces from `css2`.
	const sources = [...fs.readFileSync(template, "utf8").matchAll(/fontSource=([^;"]+)/g)].map(
		(match) => decodeURIComponent(match[1])
	);
	assert.ok(sources.length > 0);
	const others = sources.filter(
		(source) => !source.startsWith("https://fonts.googleapis.com/css2?family=")
	);
	assert.deepEqual([...new Set(others)], []);
});
