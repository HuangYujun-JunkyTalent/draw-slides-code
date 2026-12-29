const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const { loadTsModule } = require("../loadTsModule");
const { extensionRoot, folderWith, pathIn, linked, page, drawing } = require("./deckHelpers");

const targets = loadTsModule("features/DeckBuildFeature/deckCommandTargets.ts");
const plain = (value) => JSON.parse(JSON.stringify(value));

test("the deck of a path is the nearest folder at or above it with a package.json, up to the workspace folder", () => {
	const workspace = folderWith({
		"talks/a/package.json": "{}",
		"talks/a/sections/1-x.drawio.xml": "",
		"notes/b.txt": "",
	});
	const deck = path.join(workspace, "talks", "a");
	assert.equal(
		targets.deckFolderAbove(path.join(deck, "sections"), workspace),
		deck
	);
	assert.equal(targets.deckFolderAbove(deck, workspace), deck);
	assert.equal(
		targets.deckFolderAbove(path.join(workspace, "notes"), workspace),
		undefined
	);
	fs.writeFileSync(path.join(workspace, "package.json"), "{}");
	assert.equal(
		targets.deckFolderAbove(path.join(workspace, "notes"), workspace),
		workspace
	);
	assert.equal(
		targets.deckFolderAbove(
			path.join(workspace, "notes"),
			path.join(workspace, "notes")
		),
		undefined
	);
});

test("a cell is found by its id inside its page, and a missing cell gives the start of its page", () => {
	const text = [
		"<mxfile>",
		'  <diagram id="a" name="a-1">',
		'    <mxGraphModel><root><mxCell id="2" value="x" /></root></mxGraphModel>',
		"  </diagram>",
		'  <diagram id="2" name="b-1">',
		'    <mxGraphModel><root><mxCell id="2" value="y" />',
		'    <UserObject label="z" id="a&amp;b"><mxCell /></UserObject></root></mxGraphModel>',
		"  </diagram>",
		"</mxfile>",
	].join("\r\n");
	assert.deepEqual(plain(targets.cellPlace(text, 1, "2")), {
		line: 5,
		character: 32,
		length: 6,
	});
	assert.deepEqual(plain(targets.cellPlace(text, 1, "a&b")), {
		line: 6,
		character: 26,
		length: 12,
	});
	assert.deepEqual(plain(targets.cellPlace(text, 0, "9")), {
		line: 1,
		character: 2,
		length: 8,
	});
	assert.deepEqual(plain(targets.cellPlace(text, 5, "2")), {
		line: 0,
		character: 0,
		length: 0,
	});
});

test("an issue of the check reads with its kind, its suggestions and its place", () => {
	const issue = {
		slide: 4,
		pageName: "plan-2",
		cellId: "7",
		file: "/x/sections/1-a.drawio.xml",
		pagePosition: 1,
		otherSlides: 2,
		isSpelling: true,
		message: "Possible spelling mistake found.",
		fixes: ["plan", "plane"],
		context: "the [plann] of the talk",
	};
	assert.equal(
		targets.issueText(issue),
		'Spelling: Possible spelling mistake found. Suggestions: plan, plane. In "the [plann] of the talk", on slide 4 and 2 other slides, page plan-2, cell 7.'
	);
	assert.equal(
		targets.issueText({
			...issue,
			isSpelling: false,
			fixes: [],
			otherSlides: 0,
		}),
		'Grammar or style: Possible spelling mistake found. In "the [plann] of the talk", on slide 4, page plan-2, cell 7.'
	);
	assert.equal(
		targets.progressText({
			step: "export of the pages",
			done: 3,
			total: 81,
		}),
		"export of the pages 3/81"
	);
	assert.equal(
		targets.progressText({ step: "PDF", done: 1, total: 1 }),
		"PDF"
	);
});

const FILE_DECKS = {
	"a.drawslides.jsonc": "{}",
	"a.drawslides.xml": drawing(page("a-1")),
	"b.drawslides.jsonc": '{ "slides": "parts" }',
	"parts/1-b.drawio.xml": drawing(page("b-1")),
	"c.drawslides.xml": drawing(page("c-1")),
	"notes.md": "",
	"old/package.json": "{}",
	"old/sections/1-o.drawio.xml": drawing(page("o-1")),
	"old/.vscode/settings.json": "{}",
	"plain/x.drawio": "",
};

/** The keys of the decks that a command finds for the path in the folder, relative to the folder. */
function keysOf(folder, place, top = folder) {
	return targets
		.decksOfPath(path.join(folder, place), top, extensionRoot)
		.map((deck) => pathIn(folder, deck.key));
}

test("a command takes the one deck of a drawing or of a settings file, and the decks of the nearest folder of any other path", () => {
	const folder = folderWith(FILE_DECKS);
	assert.deepEqual(keysOf(folder, "a.drawslides.xml"), ["a.drawslides.jsonc"]);
	assert.deepEqual(keysOf(folder, "b.drawslides.jsonc"), ["b.drawslides.jsonc"]);
	assert.deepEqual(keysOf(folder, "parts/1-b.drawio.xml"), ["b.drawslides.jsonc"]);
	// A drawing without a settings file is a deck of its own.
	assert.deepEqual(keysOf(folder, "c.drawslides.xml"), ["c.drawslides.jsonc"]);
	assert.deepEqual(keysOf(folder, "old/sections/1-o.drawio.xml"), ["old"]);
	assert.deepEqual(keysOf(folder, "old/.vscode/settings.json"), ["old"]);
	assert.deepEqual(keysOf(folder, "old/sections"), ["old"]);
	assert.deepEqual(keysOf(folder, "plain/x.drawio"), []);
	for (const place of ["", "notes.md", "parts", "plain"]) {
		assert.deepEqual(
			keysOf(folder, place),
			["a.drawslides.jsonc", "b.drawslides.jsonc", "c.drawslides.jsonc"],
			place
		);
	}
	// No folder above the workspace folder counts for a path that is no drawing.
	assert.deepEqual(keysOf(folder, "plain", path.join(folder, "plain")), []);
	assert.deepEqual(keysOf(folder, "old/sections", path.join(folder, "old/sections")), []);
	// A package.json above the workspace folder covers no drawing in it.
	assert.deepEqual(keysOf(folder, "old/sections/1-o.drawio.xml", path.join(folder, "old/sections")), []);
	fs.writeFileSync(path.join(folder, "c.drawslides.jsonc"), '{ "slides": "a.drawslides.xml" }');
	assert.throws(() => keysOf(folder, "c.drawslides.xml"), /belongs to no deck, because the slides of c\.drawslides\.jsonc/);
});

test("a package.json above the workspace folder covers no drawing in it when the workspace folder is opened through a symbolic link", (t) => {
	const folder = folderWith({
		"old/package.json": "{}",
		"old/sections/1-o.drawio.xml": drawing(page("o-1")),
		"old/inner/figure.drawio": "",
		"x/note.txt": "",
	});
	const at = (name) => path.join(folder, name);
	if (
		!linked(t, at("old/inner"), at("x/inner"), "junction") ||
		!linked(t, at("old"), at("alias"), "junction") ||
		!linked(t, at("old/sections/1-o.drawio.xml"), at("x/1-o.drawio.xml"))
	) {
		return;
	}
	assert.deepEqual(keysOf(folder, "x/inner/figure.drawio", at("x/inner")), []);
	assert.deepEqual(keysOf(folder, "alias/inner/figure.drawio", at("alias/inner")), []);
	assert.deepEqual(keysOf(folder, "alias/inner/figure.drawio", at("alias")), ["alias"]);
	// A drawing that is itself a link to a place outside the workspace folder belongs to the deck there.
	assert.deepEqual(keysOf(folder, "x/1-o.drawio.xml", at("x")), ["old"]);
});

test("the decks of a folder are those of its settings files, of its single slide files and of its package.json, each presentation once", () => {
	const names = (folder) =>
		plain(targets.decksOfFolder(folder, extensionRoot)).map(({ kind, name }) => [kind, name]);
	const folder = folderWith(FILE_DECKS);
	assert.deepEqual(names(folder), [["file", "a"], ["file", "b"], ["file", "c"]]);
	assert.deepEqual(names(path.join(folder, "old")), [["folder", "old"]]);
	const single = folderWith({ "x.drawslides.xml": "", "y.drawslides.xml": "", ".z.drawslides.xml": "" });
	assert.deepEqual(names(single), [["file", "x"], ["file", "y"]]);
	// The package.json of another project, whose sections/ holds no slides, is no presentation.
	fs.writeFileSync(path.join(single, "package.json"), "{}");
	fs.mkdirSync(path.join(single, "sections"));
	fs.writeFileSync(path.join(single, "sections/intro.tex"), "");
	assert.deepEqual(names(single), [["file", "x"], ["file", "y"]]);
	fs.writeFileSync(path.join(single, "sections/1-a.drawio.xml"), "");
	const ofFolder = ["folder", path.basename(single)];
	assert.deepEqual(names(single), [["file", "x"], ["file", "y"], ofFolder]);
	fs.writeFileSync(path.join(single, "x.drawslides.jsonc"), "{}");
	assert.deepEqual(names(single), [["file", "x"], ["file", "y"], ofFolder]);
	// A settings file of the same slides, as a move of the folder deck writes it, takes its place.
	fs.writeFileSync(path.join(single, "talk.drawslides.jsonc"), '{ "slides": "sections" }');
	assert.deepEqual(names(single), [["file", "talk"], ["file", "x"], ["file", "y"]]);
	const empty = folderWith({});
	assert.deepEqual(names(empty), [["folder", path.basename(empty)]]);
});

test("a drawing beside the slides of a moved presentation gives the deck of the settings file", () => {
	const folder = folderWith({
		"package.json": "{}",
		"sections/1-a.drawio.xml": drawing(page("a-1")),
		"figures/f.drawio": "",
	});
	assert.deepEqual(keysOf(folder, "figures/f.drawio"), [""]);
	fs.writeFileSync(path.join(folder, "other.drawslides.jsonc"), '{ "slides": "elsewhere" }');
	assert.deepEqual(keysOf(folder, "figures/f.drawio"), [""]);
	fs.writeFileSync(path.join(folder, "talk.drawslides.jsonc"), '{ "slides": "sections" }');
	assert.deepEqual(keysOf(folder, "figures/f.drawio"), ["talk.drawslides.jsonc"]);
});
