// The size of the undo history in the live settings of the editor of a slide, which
// readLiveSlideSettings reads from the setting drawSlidesCode.undoHistorySize and checks against the
// default and the minimum that package.json declares.
const assert = require("node:assert/strict");
const path = require("node:path");
const { test } = require("node:test");
const { loadTsModule, useStandIn } = require("../loadTsModule");
const standIn = require("../vscodeStandIn");
const packageJson = require("../../package.json");

useStandIn("vscode", standIn.vscode);
const { readLiveSlideSettings } = loadTsModule("DrawioClient/slideSettings.ts");
const { loadDeckStyleRules } = loadTsModule("deck/deckStyles.ts");
const rules = loadDeckStyleRules(
	path.resolve(__dirname, "../../drawio-custom-plugins/slides/deck-style-rules.js")
);

const DECLARED = packageJson.contributes.configuration.find(
	(section) => "drawSlidesCode.undoHistorySize" in section.properties
).properties["drawSlidesCode.undoHistorySize"];

/** The live settings and their problems for a value of drawSlidesCode.undoHistorySize. */
function readSize(value) {
	const { settings, problems } = readLiveSlideSettings(
		{
			colors: {},
			listStyles: { bulleted: [], numbered: [] },
			listMarkers: [],
			customColorSchemes: [],
			presetColors: [],
			colorNames: {},
			deckStyles: {},
			undoHistorySize: value,
		},
		[],
		rules
	);
	return { size: settings.undoHistorySize, problems };
}

test("the setting drawSlidesCode.undoHistorySize declares 200 edits by default and at least 10", () => {
	assert.deepEqual(
		{ type: DECLARED.type, default: DECLARED.default, minimum: DECLARED.minimum, scope: DECLARED.scope },
		{ type: "integer", default: 200, minimum: 10, scope: "resource" }
	);
});

test("the live settings give the size of the setting, and the default with a line for a size that is no whole number of at least 10", () => {
	assert.deepEqual(readSize(50), { size: 50, problems: [] });
	assert.deepEqual(readSize(10), { size: 10, problems: [] });
	const problem = (shown) =>
		`drawSlidesCode.undoHistorySize holds ${shown}, where a whole number of at least 10 was expected, so the undo history keeps 200 edits.`;
	assert.deepEqual(readSize(9), { size: 200, problems: [problem("9")] });
	assert.deepEqual(readSize(12.5), { size: 200, problems: [problem("12.5")] });
	assert.deepEqual(readSize("many"), { size: 200, problems: [problem('"many"')] });
});
