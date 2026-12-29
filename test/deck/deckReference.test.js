const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const { loadTsModule } = require("../loadTsModule");
const { extensionRoot, folderWith, linked, page, drawing } = require("./deckHelpers");

const reference = loadTsModule("deck/deckReference.ts");
const files = loadTsModule("deck/deckFiles.ts");
const settings = loadTsModule("deck/deckSettings.ts");
const { DeckKind } = reference;

const slides = drawing(page("title-1"));

/** The path of the settings file or of the folder that tells the deck of a drawing, relative to the folder. */
function keyOf(folder, file, folderDeckOf) {
	const deck = reference.deckOfDrawing(
		path.join(folder, file),
		extensionRoot,
		folderDeckOf
	);
	return (
		deck &&
		(path.relative(folder, deck.key).split(path.sep).join("/") || ".")
	);
}

test("a file deck takes its name, its folder and its build folder from its settings file, and a folder deck from its folder", () => {
	const folder = path.resolve("/talks");
	const settingsFile = path.join(folder, "2026.talk.drawslides.jsonc");
	assert.deepEqual(
		{ ...reference.fileDeck(settingsFile) },
		{
			kind: DeckKind.FILE,
			folder,
			name: "2026.talk",
			settingsFile,
			key: settingsFile,
			buildFolder: path.join(folder, "build", "2026.talk"),
		}
	);
	assert.deepEqual(
		{ ...reference.folderDeck(folder) },
		{
			kind: DeckKind.FOLDER,
			folder,
			name: "talks",
			settingsFile: path.join(folder, ".vscode", "settings.json"),
			key: folder,
			buildFolder: path.join(folder, "build"),
		}
	);
	for (const name of [
		".drawslides.jsonc",
		".talk.drawslides.jsonc",
		"talk.jsonc",
	]) {
		assert.throws(
			() => reference.fileDeck(path.join(folder, name)),
			/names no deck, because the settings file of a deck is named <name>\.drawslides\.jsonc/
		);
	}
});

test("a settings file reads with its comments, and each key that it may not hold gives a warning", () => {
	const text = `\uFEFF{\r
	// the talk\r
	"title": "My talk",\r
	"slides": "parts", /* a folder */\r
	"words": ["antichain"],\r
	"drawSlidesCode.colors": { "accent": "#B30000" },\r
	"drawSlidesCode.theme": "dark",\r
	"color": "red",\r
}\r
`;
	const folder = folderWith({ "talk.drawslides.jsonc": text });
	const file = path.join(folder, "talk.drawslides.jsonc");
	const reading = reference.readDeckFile(file);
	assert.equal(reading.title, "My talk");
	assert.equal(reading.slides, "parts");
	assert.deepEqual(reading.words, ["antichain"]);
	assert.deepEqual(reading.settings, {
		"drawSlidesCode.colors": { accent: "#B30000" },
	});
	assert.deepEqual(
		reading.warnings,
		["drawSlidesCode.theme", "color"].map(
			(key) =>
				`${file} holds the key "${key}", which is none of the keys of the settings file of a deck, so it is ignored`
		)
	);
	// The text of an open document takes the place of the file, which may be missing.
	assert.equal(
		reference.readDeckFile(file, '{ "title": "Unsaved" }').title,
		"Unsaved"
	);
	const missing = path.join(folder, "other.drawslides.jsonc");
	assert.deepEqual(
		{ ...reference.readDeckFile(missing) },
		{
			title: undefined,
			slides: undefined,
			words: [],
			settings: {},
			warnings: [],
		}
	);
	assert.equal(
		reference.readDeckFile(missing, '{ "title": "New" }').title,
		"New"
	);
});

test("a settings file that does not read, or that gives a title, slides or words of another type, is refused", () => {
	const file = path.resolve("/talks/talk.drawslides.jsonc");
	const refused = (text, reason) =>
		assert.throws(
			() => reference.readDeckFile(file, text),
			(error) =>
				error.name === "DeckError" &&
				error.message.includes(file) &&
				reason.test(error.message)
		);
	refused('{ "title": ', /does not read as JSON with comments/);
	refused("", /does not read as JSON with comments/);
	refused("[1]", /where an object of settings was expected/);
	refused(
		'{ "title": 3 }',
		/the key title of .* holds 3, where a text was expected/
	);
	refused(
		'{ "slides": ["a"] }',
		/the key slides of .* where a text was expected/
	);
	refused(
		'{ "words": "a" }',
		/the key words of .* where a list of texts was expected/
	);
	refused('{ "words": ["a", 1] }', /where a list of texts was expected/);
	const empty = reference.readDeckFile(file, '{ "title": "", "slides": "" }');
	assert.equal(empty.title, undefined);
	assert.equal(empty.slides, undefined);
});

test("every setting of a settings file is a setting of the extension, and its value merges over the default", () => {
	for (const name of reference.DECK_FILE_SETTINGS) {
		assert.doesNotThrow(
			() => settings.defaultSetting(extensionRoot, name),
			name
		);
	}
	const reading = reference.readDeckFile(
		"/t.drawslides.jsonc",
		'{ "drawSlidesCode.slideSize": { "width": 1280 }, "drawSlidesCode.presetColors": ["FF0000"] }'
	);
	const size = settings.defaultSetting(extensionRoot, "slideSize");
	assert.deepEqual(
		reference.deckFileSetting(reading, extensionRoot, "slideSize"),
		{ ...size, width: 1280 }
	);
	assert.deepEqual(
		reference.deckFileSetting(reading, extensionRoot, "presetColors"),
		["FF0000"]
	);
	assert.equal(
		reference.deckFileSetting(reading, extensionRoot, "colors"),
		undefined
	);
});

test("the slides of a settings file read from its folder in every form of the path", () => {
	const folder = folderWith({
		"talk.drawslides.xml": slides,
		"parts/1-a.drawslides.xml": slides,
	});
	const deck = reference.fileDeck(path.join(folder, "talk.drawslides.jsonc"));
	const file = path.join(folder, "talk.drawslides.xml");
	const parts = path.join(folder, "parts");
	const cases = [
		[undefined, file, false],
		["talk.drawslides.xml", file, false],
		["./talk.drawslides.xml", file, false],
		["${deckFolder}/talk.drawslides.xml", file, false],
		["${workspaceFolder}/parts", parts, true],
		["parts/", parts, true],
		["parts/../parts", parts, true],
		[parts, parts, true],
		[file, file, false],
	];
	for (const [written, location, isFolder] of cases) {
		const text = JSON.stringify({ slides: written });
		fs.writeFileSync(deck.settingsFile, text);
		assert.deepEqual(
			{ ...reference.currentDeckSlides(deck) },
			{ location, isFolder },
			written
		);
		const drawn = isFolder ? path.join(parts, "1-a.drawslides.xml") : file;
		assert.equal(
			reference.claimsDrawing(deck, drawn, extensionRoot),
			true,
			written
		);
		assert.deepEqual(reference.currentSlideFiles(deck), [drawn]);
	}
	const given = reference.readDeckFile(
		deck.settingsFile,
		'{ "slides": "none" }'
	);
	assert.equal(reference.currentDeckSlides(deck, given), undefined);
	assert.deepEqual(reference.currentSlideFiles(deck, given), []);
	// A look at a deck whose settings file does not read takes the slides of its name.
	fs.writeFileSync(deck.settingsFile, "{");
	assert.equal(reference.currentDeckSlides(deck).location, file);
});

test("the settings file of the name of the drawing claims it first, then the others by their names, then those of the folders above", () => {
	const names = '{ "slides": "talk.drawio.xml" }';
	const folder = folderWith({
		"z.drawslides.jsonc": '{ "slides": "inner/talk.drawio.xml" }',
		"inner/talk.drawio.xml": slides,
		"inner/other.drawio.xml": slides,
		"inner/b.drawslides.jsonc": names,
		"inner/c.drawslides.jsonc": names,
		"inner/talk.drawslides.jsonc": names,
	});
	const drawn = "inner/talk.drawio.xml";
	assert.equal(keyOf(folder, drawn), "inner/talk.drawslides.jsonc");
	fs.rmSync(path.join(folder, "inner/talk.drawslides.jsonc"));
	assert.equal(keyOf(folder, drawn), "inner/b.drawslides.jsonc");
	fs.rmSync(path.join(folder, "inner/b.drawslides.jsonc"));
	fs.rmSync(path.join(folder, "inner/c.drawslides.jsonc"));
	assert.equal(keyOf(folder, drawn), "z.drawslides.jsonc");
	assert.equal(keyOf(folder, "inner/other.drawio.xml"), undefined);
});

test("a settings file claims the section files directly in its slides folder and the template files of its patterns", () => {
	const folder = folderWith({
		"talk.drawslides.jsonc": '{ "slides": "sections" }',
		"sections/1-a.drawio.xml": slides,
		"sections/.1-a.drawio.xml": slides,
		"sections/old/1-a.drawio.xml": slides,
		"sections/figure.drawio": slides,
		"templates/slides.drawio.xml": slides,
		"layouts/a+b.drawslides.xml": slides,
		"layouts/aab.drawslides.xml": slides,
	});
	const deck = "talk.drawslides.jsonc";
	assert.equal(keyOf(folder, "sections/1-a.drawio.xml"), deck);
	assert.equal(keyOf(folder, "sections/.1-a.drawio.xml"), undefined);
	assert.equal(keyOf(folder, "sections/old/1-a.drawio.xml"), undefined);
	assert.equal(keyOf(folder, "sections/figure.drawio"), undefined);
	// The default of drawSlidesCode.templates.
	assert.equal(keyOf(folder, "templates/slides.drawio.xml"), deck);
	assert.deepEqual(
		reference
			.claimedDrawings(
				reference.fileDeck(path.join(folder, deck)),
				extensionRoot
			)
			.map((file) =>
				path.relative(folder, file).split(path.sep).join("/")
			),
		["sections/1-a.drawio.xml", "templates/slides.drawio.xml"]
	);
	fs.writeFileSync(
		path.join(folder, deck),
		'{ "slides": "sections", "drawSlidesCode.templates": ["${deckFolder}/layouts/a+*.drawslides.xml", 3] }'
	);
	assert.equal(keyOf(folder, "layouts/a+b.drawslides.xml"), deck);
	assert.equal(
		keyOf(folder, "layouts/aab.drawslides.xml"),
		"layouts/aab.drawslides.jsonc"
	);
	assert.equal(keyOf(folder, "templates/slides.drawio.xml"), undefined);
	const reading = reference.readDeckFile(path.join(folder, deck));
	assert.deepEqual(
		reference.deckFileTemplatePatterns(
			reference.fileDeck(path.join(folder, deck)),
			reading,
			extensionRoot
		),
		[path.join(folder, "layouts", "a+*.drawslides.xml")]
	);
});

test("a settings file that does not read claims the drawing of its own name alone", () => {
	const folder = folderWith({
		"a.drawslides.jsonc": '{ "slides": ',
		"a.drawslides.xml": slides,
		"a.drawio.xml": slides,
		"b.drawslides.xml": slides,
		"templates/slides.drawio.xml": slides,
		"below/a.drawslides.xml": slides,
	});
	assert.equal(keyOf(folder, "a.drawslides.xml"), "a.drawslides.jsonc");
	assert.equal(keyOf(folder, "a.drawio.xml"), "a.drawslides.jsonc");
	assert.equal(keyOf(folder, "b.drawslides.xml"), "b.drawslides.jsonc");
	assert.equal(keyOf(folder, "templates/slides.drawio.xml"), undefined);
	assert.equal(
		keyOf(folder, "below/a.drawslides.xml"),
		"below/a.drawslides.jsonc"
	);
});

test("a folder deck covers a drawing below its package.json, and one ending in .drawslides.xml only when it reads its slides there", () => {
	const folder = folderWith({
		"package.json": JSON.stringify({ name: "a web project" }),
		"notes/talk.drawslides.xml": slides,
		"notes/figure.drawio.xml": slides,
		"deck/package.json": "{}",
		"deck/sections/1-a.drawslides.xml": slides,
		"deck/other.drawslides.xml": slides,
		"single/package.json": JSON.stringify({
			config: { deck: "talk.drawslides.xml" },
		}),
		"single/talk.drawslides.xml": slides,
	});
	assert.equal(
		keyOf(folder, "notes/talk.drawslides.xml"),
		"notes/talk.drawslides.jsonc"
	);
	assert.equal(keyOf(folder, "notes/figure.drawio.xml"), ".");
	assert.equal(keyOf(folder, "deck/sections/1-a.drawslides.xml"), "deck");
	assert.equal(
		keyOf(folder, "deck/other.drawslides.xml"),
		"deck/other.drawslides.jsonc"
	);
	assert.equal(keyOf(folder, "single/talk.drawslides.xml"), "single");
	// A settings file claims its drawing before the folder deck covers it.
	fs.writeFileSync(
		path.join(folder, "deck/talk.drawslides.jsonc"),
		'{ "slides": "sections" }'
	);
	assert.equal(
		keyOf(folder, "deck/sections/1-a.drawslides.xml"),
		"deck/talk.drawslides.jsonc"
	);
	// The search for the folder deck ends at the folder given.
	assert.equal(
		reference.coveringFolderDeck(
			path.join(folder, "notes/figure.drawio.xml"),
			path.join(folder, "notes")
		),
		undefined
	);
});

test("a caller gives its own rule for the folder deck, which comes after the settings files and before the drawing itself", () => {
	const folder = folderWith({
		"talk.drawslides.xml": slides,
		"claimed.drawslides.xml": slides,
		"claimed.drawslides.jsonc": "{}",
	});
	const folderDeckOf = () => reference.folderDeck(folder);
	assert.equal(keyOf(folder, "talk.drawslides.xml", folderDeckOf), ".");
	assert.equal(
		keyOf(folder, "claimed.drawslides.xml", folderDeckOf),
		"claimed.drawslides.jsonc"
	);
	assert.equal(
		keyOf(folder, "talk.drawslides.xml", () => undefined),
		"talk.drawslides.jsonc"
	);
});

test("a drawing ending in .drawslides.xml is a deck of its own, unless the settings file of its name names other slides", () => {
	const folder = folderWith({
		"2026.talk.drawslides.xml": slides,
		"plain.drawio.xml": slides,
		"plain.drawio": slides,
		".drawslides.xml": slides,
		".drawslides.jsonc": '{ "slides": "plain.drawio.xml" }',
		"taken.drawslides.xml": slides,
		"taken.drawslides.jsonc": '{ "slides": "elsewhere.drawslides.xml" }',
	});
	const own = reference.deckOfDrawing(
		path.join(folder, "2026.talk.drawslides.xml"),
		extensionRoot
	);
	assert.equal(own.name, "2026.talk");
	assert.equal(fs.existsSync(own.settingsFile), false);
	assert.equal(
		reference.currentDeckSlides(own).location,
		path.join(folder, "2026.talk.drawslides.xml")
	);
	for (const file of [
		"plain.drawio.xml",
		"plain.drawio",
		".drawslides.xml",
		"taken.drawslides.xml",
	]) {
		assert.equal(keyOf(folder, file), undefined, file);
	}
});

test("a drawing opened through a symbolic link belongs to the deck of its real place", (t) => {
	const folder = folderWith({
		"deck/talk.drawslides.jsonc": '{ "slides": "sections" }',
		"deck/one.drawslides.jsonc": '{ "slides": "linked.drawio.xml" }',
		"shared/1-a.drawio.xml": slides,
		"shared/figure.drawio.xml": slides,
	});
	const at = (name) => path.join(folder, name);
	if (
		!linked(t, at("shared"), at("deck/sections"), "junction") ||
		!linked(
			t,
			at("shared/figure.drawio.xml"),
			at("deck/linked.drawio.xml"),
			"file"
		) ||
		!linked(t, at("deck"), at("link"), "junction")
	) {
		return;
	}
	assert.equal(
		keyOf(folder, "deck/sections/1-a.drawio.xml"),
		"deck/talk.drawslides.jsonc"
	);
	assert.equal(
		keyOf(folder, "link/sections/1-a.drawio.xml"),
		"link/talk.drawslides.jsonc"
	);
	assert.equal(
		keyOf(folder, "deck/linked.drawio.xml"),
		"deck/one.drawslides.jsonc"
	);
	// The settings file above the link names the real place.
	fs.writeFileSync(at("all.drawslides.jsonc"), '{ "slides": "shared" }');
	fs.rmSync(at("deck/talk.drawslides.jsonc"));
	assert.equal(
		keyOf(folder, "deck/sections/1-a.drawio.xml"),
		"all.drawslides.jsonc"
	);
	assert.equal(
		reference.claimsDrawing(
			reference.fileDeck(at("x.drawslides.jsonc")),
			at("deck/sections/1-a.drawio.xml"),
			extensionRoot
		),
		false
	);
});

test("a folder and a settings file on the way that do not read are passed over", (t) => {
	const folder = folderWith({
		"top.drawslides.jsonc": '{ "slides": "closed/inner/talk.drawio.xml" }',
		"closed/secret.drawslides.jsonc": "{}",
		"closed/inner/talk.drawio.xml": slides,
		"closed/inner/broken.drawslides.jsonc": "{ no",
		"closed/inner/folder.drawslides.jsonc/a.txt": "",
	});
	const closed = path.join(folder, "closed");
	const drawn = "closed/inner/talk.drawio.xml";
	assert.equal(keyOf(folder, drawn), "top.drawslides.jsonc");
	// A folder that lists no entry still lets a path through it.
	fs.chmodSync(closed, 0o111);
	t.after(() => fs.chmodSync(closed, 0o755));
	assert.equal(keyOf(folder, drawn), "top.drawslides.jsonc");
});

test("a folder stands for the deck of its one settings file, for its folder deck without any, and for none with several", () => {
	const folder = folderWith({
		"package.json": "{}",
		".hidden.drawslides.jsonc": "{}",
		".drawslides.jsonc": "{}",
	});
	assert.equal(reference.deckOfFolder(folder).kind, DeckKind.FOLDER);
	const one = path.join(folder, "one.drawslides.jsonc");
	fs.writeFileSync(one, "{}");
	assert.equal(reference.deckOfFolder(folder).key, one);
	assert.equal(reference.deckOf(folder).key, one);
	const given = reference.folderDeck(folder);
	assert.equal(reference.deckOf(given), given);
	fs.writeFileSync(path.join(folder, "a.drawslides.jsonc"), "{}");
	assert.throws(
		() => reference.deckOfFolder(folder),
		/holds 2 decks, so name one of their settings files: a\.drawslides\.jsonc, one\.drawslides\.jsonc/
	);
	assert.equal(
		reference.deckOfFolder(path.join(folder, "missing")).kind,
		DeckKind.FOLDER
	);
});

test("a path of the command line is a folder, a settings file or a slide file, and any other file is refused", () => {
	const folder = folderWith({
		"talk.drawslides.jsonc": '{ "slides": "sections" }',
		"sections/1-a.drawio.xml": slides,
		"plain/figure.drawio.xml": slides,
		"own/x.drawslides.xml": slides,
		"notes.txt": "",
	});
	const deckOf = (name) =>
		reference.deckOfPath(path.join(folder, name), extensionRoot);
	const talk = path.join(folder, "talk.drawslides.jsonc");
	assert.equal(deckOf("").key, talk);
	assert.equal(deckOf("talk.drawslides.jsonc").key, talk);
	assert.equal(deckOf("sections/1-a.drawio.xml").key, talk);
	assert.equal(
		deckOf("own/x.drawslides.xml").key,
		path.join(folder, "own", "x.drawslides.jsonc")
	);
	for (const gone of [
		"gone.drawslides.jsonc",
		"gone.drawslides.xml",
		"talk.drawslides.json",
		"gone",
	]) {
		assert.throws(
			() => deckOf(gone),
			(error) =>
				error.name === "DeckError" &&
				error.message === `${path.join(folder, gone)} does not exist`
		);
	}
	assert.throws(
		() => deckOf("notes.txt"),
		/is neither the folder of a deck, nor its settings file/
	);
	assert.throws(
		() => deckOf("plain/figure.drawio.xml"),
		/belongs to no deck\. A settings file figure\.drawslides\.jsonc beside it/
	);
});

test("the slide files take both endings, and a slides folder of both is refused with a file of each", () => {
	const folder = folderWith({
		"package.json": "{}",
		"sections/2-b.drawslides.xml": slides,
		"sections/10-c.drawslides.xml": slides,
		"sections/1-a.drawslides.xml": slides,
	});
	const sections = path.join(folder, "sections");
	assert.deepEqual(
		files.readSectionFiles(sections).map((found) => found.sectionName),
		["a", "b", "c"]
	);
	assert.deepEqual(
		files
			.slideFiles(folder, "sections", "slides.drawio.xml")
			.map((file) => path.basename(file)),
		["1-a.drawslides.xml", "2-b.drawslides.xml", "10-c.drawslides.xml"]
	);
	fs.writeFileSync(path.join(sections, "4-d.drawio.xml"), slides);
	const mixed = /1-a\.drawslides\.xml and 4-d\.drawio\.xml have two endings/;
	assert.throws(() => files.readSectionFiles(sections), mixed);
	assert.throws(
		() => files.slideFiles(folder, "sections", "slides.drawio.xml"),
		mixed
	);
	assert.throws(
		() => reference.currentSlideFiles(reference.folderDeck(folder)),
		mixed
	);
});

test("missing slides of a file deck are refused with the settings file, the key slides and the missing path", () => {
	const folder = folderWith({
		"talk.drawslides.jsonc": '{ "slides": "parts" }',
		"empty/note.txt": "",
	});
	const deck = reference.fileDeck(path.join(folder, "talk.drawslides.jsonc"));
	const names = (name) => ({ slidesDir: name, deck: name });
	assert.throws(
		() => reference.findDeckSlides(deck, names("parts")),
		(error) =>
			error.name === "DeckError" &&
			error.message ===
				`the key slides of ${deck.settingsFile} names ${path.join(
					folder,
					"parts"
				)}, which does not exist`
	);
	assert.throws(
		() => reference.deckSlideFiles(deck, names("empty")),
		/empty, which the key slides of .* names, holds no file \*\.drawslides\.xml or \*\.drawio\.xml/
	);
	fs.writeFileSync(deck.settingsFile, "{}");
	assert.throws(
		() => reference.findDeckSlides(deck, names("talk.drawslides.xml")),
		/talk\.drawslides\.jsonc has no key slides, and the slides of the deck by default, .*talk\.drawslides\.xml, do not exist/
	);
});

test("the build takes each setting whole from the settings file, or else from .vscode/settings.json of the deck folder", () => {
	const folder = folderWith({
		"talk.drawslides.jsonc":
			'{ "drawSlidesCode.colors": { "accent": "#B30000" } }',
		".vscode/settings.json":
			'{ "drawSlidesCode.colors": { "warm": "#FF8000" }, "drawSlidesCode.languageTool": "http://localhost:1", "drawSlidesCode.colorDefinitions": ["a.tex"] }',
	});
	const deck = reference.fileDeck(path.join(folder, "talk.drawslides.jsonc"));
	const shared = path.join(folder, ".vscode", "settings.json");
	assert.deepEqual(reference.readBuildSettings(deck), {
		"drawSlidesCode.colors": { accent: "#B30000" },
		"drawSlidesCode.languageTool": "http://localhost:1",
	});
	assert.equal(
		reference.fileOfSetting(deck, "drawSlidesCode.colors"),
		deck.settingsFile
	);
	assert.equal(
		reference.fileOfSetting(deck, "drawSlidesCode.languageTool"),
		shared
	);
	assert.equal(
		reference.fileOfSetting(deck, "drawSlidesCode.listStyles"),
		deck.settingsFile
	);
	const folderDeck = reference.folderDeck(folder);
	assert.deepEqual(
		reference.readBuildSettings(folderDeck),
		settings.readDeckSettings(folder)
	);
	assert.equal(
		reference.fileOfSetting(folderDeck, "drawSlidesCode.colors"),
		shared
	);
	// Without colors of its own, the deck has those of the folder, and the refusal names their file.
	fs.writeFileSync(deck.settingsFile, "{}");
	assert.throws(
		() =>
			settings.readDeckColors(
				folder,
				reference.readBuildSettings(deck),
				extensionRoot,
				(setting) => reference.fileOfSetting(deck, setting)
			),
		(error) =>
			error.message.startsWith(
				`${shared} holds the setting drawSlidesCode.colorDefinitions`
			)
	);
	fs.writeFileSync(
		deck.settingsFile,
		'{ "drawSlidesCode.colors": 3, "drawSlidesCode.listStyles": 4 }'
	);
	const read =
		(reader, ...more) =>
		() =>
			reader(
				folder,
				reference.readBuildSettings(deck),
				extensionRoot,
				...more,
				(setting) => reference.fileOfSetting(deck, setting)
			);
	assert.throws(read(settings.readDeckColors), (error) =>
		error.message.startsWith(
			`drawSlidesCode.colors of ${deck.settingsFile} holds 3`
		)
	);
	assert.throws(read(settings.readListStyles, new Map()), (error) =>
		error.message.startsWith(
			`drawSlidesCode.listStyles of ${deck.settingsFile} holds 4`
		)
	);
});

test("an edit of the uses of a color reaches the slide files of both endings", () => {
	const colorFiles = loadTsModule("deck/deckColorFiles.ts");
	const folder = folderWith({ "talk.drawslides.xml": slides });
	const file = path.join(folder, "talk.drawslides.xml");
	const deck = reference.fileDeck(path.join(folder, "talk.drawslides.jsonc"));
	assert.deepEqual(reference.currentSlideFiles(deck), [file]);
	assert.deepEqual(
		colorFiles.deckDrawingFiles(
			[],
			[],
			[file, "/x/a.drawio.xml", "/x/b.drawio.png"]
		),
		[file, "/x/a.drawio.xml"]
	);
});

test("a settings file with a title, slides or words of the wrong type keeps its section files and its templates", () => {
	const folder = folderWith({
		"talk.drawslides.jsonc": "{}",
		"talk.drawio.xml": slides,
		"sections/1-a.drawslides.xml": slides,
		"sections/2-b.drawslides.xml": slides,
		"templates/slides.drawio.xml": slides,
	});
	const deck = reference.fileDeck(path.join(folder, "talk.drawslides.jsonc"));
	const section = "sections/1-a.drawslides.xml";
	for (const fault of [{ words: "antichain" }, { title: null }]) {
		fs.writeFileSync(
			deck.settingsFile,
			JSON.stringify({ slides: "sections", ...fault })
		);
		assert.equal(keyOf(folder, section), "talk.drawslides.jsonc");
		assert.equal(
			keyOf(folder, "templates/slides.drawio.xml"),
			"talk.drawslides.jsonc"
		);
		assert.equal(keyOf(folder, "talk.drawio.xml"), undefined);
		assert.equal(reference.currentSlideFiles(deck).length, 2);
		assert.throws(
			() => reference.readDeckFile(deck.settingsFile),
			new RegExp(`the key ${Object.keys(fault)[0]} of .* was expected`)
		);
	}
	// Slides of the wrong type name no place, so the drawing of the name of the deck stays with it.
	fs.writeFileSync(deck.settingsFile, '{ "slides": 3 }');
	assert.equal(keyOf(folder, "talk.drawio.xml"), "talk.drawslides.jsonc");
	assert.equal(
		keyOf(folder, "templates/slides.drawio.xml"),
		"talk.drawslides.jsonc"
	);
	assert.equal(keyOf(folder, section), "sections/1-a.drawslides.jsonc");
});

test("a drawing ending in .drawio or .dio belongs first to the settings file of its name, on the command line as well", () => {
	for (const ending of [".drawio", ".dio"]) {
		const drawn = `talk${ending}`;
		const names = JSON.stringify({ slides: drawn });
		const folder = folderWith({
			"a.drawslides.jsonc": names,
			"talk.drawslides.jsonc": names,
			[drawn]: slides,
			[`other${ending}`]: slides,
		});
		const talk = path.join(folder, "talk.drawslides.jsonc");
		const deckOf = (name) =>
			reference.deckOfPath(path.join(folder, name), extensionRoot);
		assert.equal(keyOf(folder, drawn), "talk.drawslides.jsonc");
		assert.equal(deckOf(drawn).key, talk);
		fs.rmSync(path.join(folder, "a.drawslides.jsonc"));
		fs.writeFileSync(talk, "{ no");
		assert.equal(keyOf(folder, drawn), "talk.drawslides.jsonc");
		assert.equal(keyOf(folder, `other${ending}`), undefined);
		// A folder deck covers the drawing, whose ending still makes it no slide file.
		fs.writeFileSync(path.join(folder, "package.json"), "{}");
		assert.throws(
			() => deckOf(`other${ending}`),
			/is neither the folder of a deck, nor its settings file/
		);
	}
});

test("a slide file that the settings file of its name leaves out is refused with the slides of that file", () => {
	const folder = folderWith({
		"taken.drawslides.xml": slides,
		"taken.drawslides.jsonc": '{ "slides": "o.drawslides.xml" }',
		"talk.drawio.xml": slides,
		"talk.drawslides.jsonc": "{}",
	});
	const refusal = (name) => {
		try {
			reference.deckOfPath(path.join(folder, name), extensionRoot);
		} catch (error) {
			assert.equal(error.name, "DeckError");
			return error.message;
		}
		return undefined;
	};
	assert.equal(
		refusal("taken.drawslides.xml"),
		`${path.join(
			folder,
			"taken.drawslides.xml"
		)} belongs to no deck, because the slides of taken.drawslides.jsonc beside it are o.drawslides.xml, which its key slides may change`
	);
	assert.match(
		refusal("talk.drawio.xml"),
		/the slides of talk\.drawslides\.jsonc beside it are talk\.drawslides\.xml/
	);
});

test("a drawing opened through a symbolic link in another folder belongs to the deck beside its real place", (t) => {
	const folder = folderWith({
		"deck/talk.drawslides.jsonc": "{}",
		"deck/talk.drawslides.xml": slides,
		"old/package.json": "{}",
		"old/sections/1-a.drawslides.xml": slides,
		"x/note.txt": "",
	});
	const at = (name) => path.join(folder, name);
	if (
		!linked(t, at("deck/talk.drawslides.xml"), at("x/a.drawslides.xml")) ||
		!linked(
			t,
			at("old/sections/1-a.drawslides.xml"),
			at("x/1-a.drawslides.xml")
		)
	) {
		return;
	}
	assert.equal(
		keyOf(folder, "x/a.drawslides.xml"),
		"deck/talk.drawslides.jsonc"
	);
	assert.equal(
		reference.deckOfPath(at("x/a.drawslides.xml"), extensionRoot).key,
		at("deck/talk.drawslides.jsonc")
	);
	assert.equal(keyOf(folder, "x/1-a.drawslides.xml"), "old");
	// A settings file beside the link comes before the one beside the real place.
	fs.writeFileSync(at("x/a.drawslides.jsonc"), "{}");
	assert.equal(keyOf(folder, "x/a.drawslides.xml"), "x/a.drawslides.jsonc");
});

test("the search looks once into each folder above a drawing, also when a folder above it is a symbolic link", (t) => {
	const folder = folderWith({ "real/talks/a.drawslides.xml": slides, "x/note.txt": "" });
	const at = (name) => path.join(folder, name);
	if (
		!linked(t, at("real"), at("alias"), "junction") ||
		!linked(t, at("real/talks/a.drawslides.xml"), at("x/b.drawslides.xml"))
	) {
		return;
	}
	const above = (start) => {
		const parent = path.dirname(start);
		return parent === start ? [start] : [start, ...above(parent)];
	};
	assert.deepEqual([...reference.searchedFolders(at("real/talks/a.drawslides.xml"))], above(at("real/talks")));
	// The folders alias/ and real/ are one, so the search takes it under the path of the drawing alone.
	assert.deepEqual([...reference.searchedFolders(at("alias/talks/a.drawslides.xml"))], above(at("alias/talks")));
	assert.deepEqual(
		[...reference.searchedFolders(at("x/b.drawslides.xml"))],
		[...above(at("x")), at("real/talks"), at("real")]
	);
	if (process.platform === "win32") {
		// VS Code writes the letter of the drive in lower case.
		const lower = (file) => file[0].toLowerCase() + file.slice(1);
		assert.deepEqual(
			[...reference.searchedFolders(lower(at("real/talks/a.drawslides.xml")))],
			above(lower(at("real/talks")))
		);
	}
});

/** Takes the permission to read a file from its owner, or skips the test for a user who reads every file. */
function closed(t, file) {
	fs.chmodSync(file, 0);
	try {
		fs.readFileSync(file);
	} catch {
		return true;
	}
	t.skip("this user reads a file without the permission");
	return false;
}

test("a settings file that the disk does not give is refused with its path, and keeps the drawing of its name", (t) => {
	const folder = folderWith({
		"talk.drawslides.jsonc": "{}",
		"talk.drawslides.xml": slides,
		".vscode/settings.json": "{}",
	});
	const deck = reference.fileDeck(path.join(folder, "talk.drawslides.jsonc"));
	const shared = path.join(folder, ".vscode", "settings.json");
	const refused = (file) => (error) =>
		error.name === "DeckError" &&
		error.message.startsWith(`${file} cannot be read: EACCES`);
	if (!closed(t, shared)) {
		return;
	}
	assert.throws(() => reference.readBuildSettings(deck), refused(shared));
	if (!closed(t, deck.settingsFile)) {
		return;
	}
	assert.throws(
		() => reference.readDeckFile(deck.settingsFile),
		refused(deck.settingsFile)
	);
	assert.equal(keyOf(folder, "talk.drawslides.xml"), "talk.drawslides.jsonc");
});

test("both settings files of the build may start with a byte order mark", () => {
	const folder = folderWith({
		"talk.drawslides.jsonc": '\uFEFF{ "drawSlidesCode.colors": {} }',
		".vscode/settings.json":
			'\uFEFF{\r\n// the server\r\n"drawSlidesCode.languageTool": "http://localhost:1"\r\n}',
	});
	const deck = reference.fileDeck(path.join(folder, "talk.drawslides.jsonc"));
	assert.deepEqual(reference.readBuildSettings(deck), {
		"drawSlidesCode.colors": {},
		"drawSlidesCode.languageTool": "http://localhost:1",
	});
});

test("an unrelated package.json between a slide file ending in .drawslides.xml and its folder deck is passed over", () => {
	const folder = folderWith({
		"package.json": JSON.stringify({ config: { "slides-dir": "parts" } }),
		"parts/package.json": JSON.stringify({ name: "a web project" }),
		"parts/1-a.drawslides.xml": slides,
	});
	assert.equal(keyOf(folder, "parts/1-a.drawslides.xml"), ".");
	const found = reference.deckOfPath(
		path.join(folder, "parts/1-a.drawslides.xml"),
		extensionRoot
	);
	assert.equal(found.kind, DeckKind.FOLDER);
	assert.equal(found.key, folder);
});

test("a slide file of a folder deck stands for that deck on the command line", () => {
	const folder = folderWith({
		"package.json": "{}",
		"sections/1-a.drawio.xml": slides,
	});
	const found = reference.deckOfPath(
		path.join(folder, "sections/1-a.drawio.xml"),
		extensionRoot
	);
	assert.deepEqual({ ...found }, { ...reference.folderDeck(folder) });
});

test("a relative pattern of the templates is read from the deck folder", () => {
	const folder = folderWith({
		"talk.drawslides.jsonc":
			'{ "drawSlidesCode.templates": ["tpl/*.drawslides.xml"] }',
		"tpl/slides.drawslides.xml": slides,
	});
	const deck = reference.fileDeck(path.join(folder, "talk.drawslides.jsonc"));
	assert.equal(
		keyOf(folder, "tpl/slides.drawslides.xml"),
		"talk.drawslides.jsonc"
	);
	assert.deepEqual(reference.claimedDrawings(deck, extensionRoot), [
		path.join(folder, "tpl", "slides.drawslides.xml"),
	]);
});
