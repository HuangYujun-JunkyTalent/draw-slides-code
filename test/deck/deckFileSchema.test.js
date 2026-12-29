const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const { loadTsModule } = require("../loadTsModule");
const { extensionRoot } = require("./deckHelpers");
const manifest = require("../../package.json");

const schema = loadTsModule("deck/deckFileSchema.ts");
const reference = loadTsModule("deck/deckReference.ts");

const plain = (value) => JSON.parse(JSON.stringify(value));
const { contributes } = manifest;
const declared = Object.assign(
	{},
	...contributes.configuration.map((section) => section.properties)
);

test("the schema of the settings file of a deck holds its own keys and each setting as package.json declares it", () => {
	const { properties, additionalProperties } = plain(schema.deckFileSchema(manifest));
	assert.equal(additionalProperties, false);
	const { title, slides, words, ...settings } = properties;
	for (const own of [title, slides, words]) {
		assert.ok(own.type && own.description);
	}
	assert.deepEqual(
		Object.keys(settings),
		plain(reference.DECK_FILE_SETTINGS).map((name) => `drawSlidesCode.${name}`)
	);
	for (const [key, setting] of Object.entries(settings)) {
		const { scope, order, ...declaration } = declared[key];
		assert.deepEqual(setting, declaration, key);
		assert.ok(setting.description || setting.markdownDescription, key);
	}
	// VS Code shows a swatch beside a value of this format.
	assert.equal(settings["drawSlidesCode.colors"].additionalProperties.format, "color-hex");
	assert.throws(
		() => schema.deckFileSchema({ contributes: { configuration: [] } }),
		/declares no setting drawSlidesCode\.colors/
	);
});

test("package.json gives the settings file of a deck the schema that webpack writes, and the language of JSON with comments", () => {
	assert.deepEqual(contributes.jsonValidation, [
		{
			fileMatch: "*.drawslides.jsonc",
			url: `./dist/extension/${schema.DECK_FILE_SCHEMA}`,
		},
	]);
	const languageOf = (ending) =>
		contributes.languages
			.filter((language) => language.extensions.includes(ending))
			.map((language) => language.id);
	assert.deepEqual(languageOf(".drawslides.jsonc"), ["jsonc"]);
	assert.deepEqual(languageOf(".drawslides.xml"), ["drawio"]);
	const editor = contributes.customEditors.find(
		({ viewType }) => viewType === "drawSlidesCode.textEditor"
	);
	assert.equal(editor.priority, "default");
	for (const pattern of ["*.drawslides.xml", "*.drawio.xml", "*.drawio"]) {
		assert.ok(
			editor.selector.some(({ filenamePattern }) => filenamePattern === pattern),
			pattern
		);
	}
});

test("the default of the templates matches both endings of a slide file in templates/", () => {
	assert.deepEqual(declared["drawSlidesCode.templates"].default, [
		"${deckFolder}/templates/*.drawio.xml",
		"${deckFolder}/templates/*.drawslides.xml",
	]);
});

test("each command of the decks is in the command palette, and the buttons of the title show on the files of a deck", () => {
	const titles = new Map(
		contributes.commands.map(({ command, title }) => [command, title])
	);
	assert.equal(titles.get("drawSlidesCode.newDeck"), "New Slide Deck…");
	assert.equal(titles.get("drawSlidesCode.openDeckSettings"), "Open the Settings of the Deck");
	assert.equal(titles.get("drawSlidesCode.openDeckSlides"), "Open the Slides of the Deck");
	assert.equal(
		titles.get("drawSlidesCode.moveToDeckFile"),
		"Move the Presentation to a Deck File…"
	);
	const feature = fs.readFileSync(
		path.join(extensionRoot, "src/features/DeckFileFeature/DeckFileFeature.ts"),
		"utf8"
	);
	const [settings, slides] = contributes.menus["editor/title"];
	assert.equal(settings.command, "drawSlidesCode.openDeckSettings");
	assert.equal(slides.command, "drawSlidesCode.openDeckSlides");
	for (const { command } of [settings, slides]) {
		assert.ok(feature.includes(`"${command}"`));
		// A button of a title shows the icon of its command.
		assert.match(
			contributes.commands.find((entry) => entry.command === command).icon,
			/^\$\([a-z-]+\)$/
		);
	}
	const endings = (when) =>
		[...when.matchAll(/resourceFilename =~ \/((?:[^/\\]|\\.)*)\//g)].map(
			(match) => new RegExp(match[1])
		);
	assert.ok(endings(settings.when)[0].test("talk.drawslides.xml"));
	assert.ok(!endings(settings.when)[0].test("talk.drawslides.jsonc"));
	// The editor of any other slide file shows the button by the context key that the extension sets.
	assert.equal(endings(settings.when).length, 1);
	assert.match(settings.when, / && resourcePath in drawSlidesCode\.deckDrawings$/);
	assert.ok(endings(slides.when)[0].test("talk.drawslides.jsonc"));
	assert.ok(!endings(slides.when)[0].test("talk.drawslides.xml"));
});

test("the extension runs in a window without trust, in which the settings that load code or files count as those of the user alone", () => {
	const { untrustedWorkspaces } = JSON.parse(
		fs.readFileSync(path.join(extensionRoot, "package.json"), "utf8")
	).capabilities;
	assert.equal(untrustedWorkspaces.supported, "limited");
	for (const name of ["config", "customLibraries", "plugins", "slides", "browserPath"]) {
		assert.ok(untrustedWorkspaces.restrictedConfigurations.includes(`drawSlidesCode.${name}`), name);
	}
});
