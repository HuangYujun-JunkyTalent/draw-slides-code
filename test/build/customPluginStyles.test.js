// The style sheets that the custom plugins of draw.io bring into the page of the editor, which
// draws the labels of the slides in the same document, so that a rule of an element reaches every
// label as well.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");

const root = path.resolve(__dirname, "../..");
const sources = path.join(root, "drawio-custom-plugins", "src");

/** The files under the folder, at any depth. */
function filesUnder(folder) {
	return fs.readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
		const file = path.join(folder, entry.name);
		return entry.isDirectory() ? filesUnder(file) : [file];
	});
}

// The elements whose layout a label of a slide holds, whose rules would lay out a label in the
// editor otherwise than in the HTML file and the PDF, which the viewer of draw.io draws without
// these style sheets.
const LABEL_ELEMENTS = /(^|[\s,>+~}])(li|ul|ol|p|div|span|b|i|font|sub|sup|br)(?=[\s,{:.[>+~]|$)/m;

test("no style sheet of the custom plugins styles an element of a label by its tag", () => {
	const sheets = filesUnder(sources).filter((file) => /\.(css|less|scss)$/.test(file));
	for (const sheet of sheets) {
		const selectors = fs
			.readFileSync(sheet, "utf8")
			.replace(/\/\*[\s\S]*?\*\//g, "")
			.split("}")
			.map((rule) => rule.split("{")[0].trim())
			.filter((selector) => selector !== "" && !selector.startsWith("@"));
		const reaching = selectors.filter((selector) => LABEL_ELEMENTS.test(selector) && !/^[.#[]/.test(selector));
		assert.deepEqual(reaching, [], `${path.relative(root, sheet)} styles the elements of every label`);
	}
});
