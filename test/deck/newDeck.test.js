const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const { loadTsModule } = require("../loadTsModule");
const { extensionRoot, folderWith, page, drawing } = require("./deckHelpers");

const newDeck = loadTsModule("deck/newDeck.ts");
const { writeNewFiles } = loadTsModule("deck/newFiles.ts");
const reference = loadTsModule("deck/deckReference.ts");
const setUp = loadTsModule("deck/deckSetUp.ts");
const { runCommandLine, ExitStatus } = loadTsModule("deck/commandLine.ts");

const plain = (value) => JSON.parse(JSON.stringify(value));

/** Runs the command line on the arguments, and returns its exit status and what it printed. */
async function run(...args) {
	const out = [];
	const err = [];
	const status = await runCommandLine(
		args,
		{},
		extensionRoot,
		{ out: (line) => out.push(line), err: (line) => err.push(line) },
		new AbortController().signal
	);
	return { status, out, err };
}

test("a new deck is its slide file with the starting pages and its settings file with the title, the palette and the styles", async () => {
	const folder = folderWith({ "notes.md": "" });
	const { status, out, err } = await run(
		"new",
		path.join(folder, "talks/my.talk.drawslides.xml"),
		"--title",
		"Über A & B"
	);
	assert.equal(status, ExitStatus.DONE, err.join("\n"));
	assert.deepEqual(err, []);
	assert.match(out.at(-1), /^next: open .*my\.talk\.drawslides\.xml in VS Code/);
	assert.deepEqual(fs.readdirSync(folder).sort(), ["notes.md", "talks"]);
	const talks = path.join(folder, "talks");
	assert.deepEqual(fs.readdirSync(talks).sort(), [
		"my.talk.drawslides.jsonc",
		"my.talk.drawslides.xml",
	]);
	const settingsFile = path.join(talks, "my.talk.drawslides.jsonc");
	assert.match(fs.readFileSync(settingsFile, "utf8"), /^\{\n  "title": "Über A & B",\n/);
	const reading = reference.readDeckFile(settingsFile);
	assert.deepEqual(plain(reading.warnings), []);
	assert.equal(reading.title, "Über A & B");
	assert.deepEqual(
		plain(reading.settings["drawSlidesCode.colors"]),
		Object.fromEntries(
			setUp
				.startingPalette(extensionRoot)
				.colors.members.map(({ key, value }) => [key, value])
		)
	);
	assert.deepEqual(
		plain(reading.settings["drawSlidesCode.deckStyles"]),
		plain(setUp.templateStyles(extensionRoot))
	);
	const outline = await run("outline", talks);
	assert.equal(outline.status, ExitStatus.DONE, outline.err.join("\n"));
	assert.match(outline.out[0], /^3 pages assembled from my\.talk\.drawslides\.xml: 3 slides/);
});

test("the path of a new deck names it with or without an ending of its files, and the title is the name by default", () => {
	const folder = folderWith({});
	for (const [given, name] of [
		["a", "a"],
		["b.drawslides.jsonc", "b"],
		["c.drawslides", "c"],
		["d.drawio.xml", "d"],
		["e.xml", "e"],
		["2026.12 talk", "2026.12 talk"],
		["F.XML", "F"],
		["My Talk.v2.DRAWSLIDES.XML", "My Talk.v2"],
		["G.Drawio.Xml", "G"],
	]) {
		const { deck, slidesFile } = newDeck.startFileDeck({
			file: path.join(folder, given),
			extensionRoot,
		});
		assert.equal(deck.settingsFile, path.join(folder, `${name}.drawslides.jsonc`));
		assert.equal(slidesFile, path.join(folder, `${name}.drawslides.xml`));
		assert.equal(reference.readDeckFile(deck.settingsFile).title, name);
	}
});

test("a new deck replaces neither of its files and writes nothing when one exists", async () => {
	for (const existing of ["talk.drawslides.xml", "talk.drawslides.jsonc"]) {
		const folder = folderWith({ [existing]: "mine" });
		const { status, err } = await run("new", path.join(folder, "talk"));
		assert.equal(status, ExitStatus.STOPPED);
		assert.ok(err[0].startsWith(`${path.join(folder, existing)} exists already`), err[0]);
		assert.deepEqual(fs.readdirSync(folder), [existing]);
		assert.equal(fs.readFileSync(path.join(folder, existing), "utf8"), "mine");
	}
});

test("a new deck is refused in the slides folder of another deck, in a folder as its file and without a name", async () => {
	const folder = folderWith({
		"package.json": "{}",
		"sections/1-a.drawslides.xml": drawing(page("a-1")),
		"notes/x.drawslides.jsonc": '{ "slides": "parts" }',
		"notes/parts/1-a.drawslides.xml": drawing(page("a-1")),
	});
	for (const [given, reason] of [
		["sections/talk", /would be a slide file or a template of the presentation of /],
		["notes/parts/2-b", /would be a slide file or a template of the presentation of .*x\.drawslides\.jsonc/],
		["notes", /is a folder, so name the slide file of the new presentation/],
		[".drawslides.xml", /names no deck/],
	]) {
		const { status, err } = await run("new", path.join(folder, given));
		assert.equal(status, ExitStatus.STOPPED, given);
		assert.match(err[0], reason);
	}
	assert.deepEqual(fs.readdirSync(folder).sort(), ["notes", "package.json", "sections"]);
});

test("a new deck beside a presentation of the folder warns that a command on the folder runs on the new one", async () => {
	const folder = folderWith({
		"package.json": "{}",
		"sections/1-a.drawio.xml": drawing(page("a-1")),
	});
	const { status, err } = await run("new", path.join(folder, "talk"));
	assert.equal(status, ExitStatus.DONE);
	assert.equal(err.length, 1);
	assert.match(err[0], /^warning: .* also holds the presentation of .*sections, and the settings file of the new presentation now stands for the folder/);
	// The folder of a deck with a settings file, and a folder of sections of a paper, give no warning.
	const other = folderWith({ "sections/intro.tex": "" });
	assert.deepEqual((await run("new", path.join(other, "a"))).err, []);
	assert.deepEqual((await run("new", path.join(other, "b"))).err, []);
});

test("new without a file and with the options that name slides is a wrong command line", async () => {
	const folder = folderWith({});
	for (const args of [
		["new"],
		["new", path.join(folder, "a"), path.join(folder, "b")],
		["new", path.join(folder, "a"), "--deck", "b.drawio.xml"],
		["new", path.join(folder, "a"), "--project", folder],
		["new", path.join(folder, "a"), "--name", "b"],
		["new", path.join(folder, "a"), "--rename"],
	]) {
		const { status, err } = await run(...args);
		assert.equal(status, ExitStatus.USAGE, args.join(" "));
		assert.match(err.at(-1), /^error: new /);
	}
	assert.deepEqual(fs.readdirSync(folder), []);
});

test("new takes its file from --project in place of the argument", async () => {
	const folder = folderWith({ "notes/x.md": "" });
	const { status, err } = await run("new", "--project", path.join(folder, "notes/talk.drawslides.xml"));
	assert.equal(status, ExitStatus.DONE, err.join("\n"));
	assert.deepEqual(fs.readdirSync(path.join(folder, "notes")).sort(), [
		"talk.drawslides.jsonc",
		"talk.drawslides.xml",
		"x.md",
	]);
	const ofFolder = await run("new", "--project", path.join(folder, "notes"));
	assert.equal(ofFolder.status, ExitStatus.STOPPED);
	assert.match(ofFolder.err[0], /is a folder, so name the slide file/);
});

test("a new deck beside a presentation of the folder is refused under a name whose build folder that presentation writes", async () => {
	const files = {
		"package.json": "{}",
		"sections/1-a.drawio.xml": drawing(page("a-1")),
	};
	const folder = folderWith(files);
	for (const name of ["media", "slides", "Export-Cache", "page-snapshots"]) {
		const { status, err } = await run("new", path.join(folder, name));
		assert.equal(status, ExitStatus.STOPPED, name);
		assert.match(err[0], /whose build writes into .* as well, so give the new presentation another name than /);
	}
	assert.deepEqual(fs.readdirSync(folder).sort(), ["package.json", "sections"]);
	// The folder of a paper and one without other slides take each name.
	for (const other of [folderWith({ "sections/intro.tex": "" }), folderWith({})]) {
		assert.equal((await run("new", path.join(other, "media"))).status, ExitStatus.DONE);
	}
});

test("the missing settings file of a deck is created once with its title", () => {
	const folder = folderWith({ "talk.drawslides.xml": drawing(page("a-1")) });
	const deck = reference.deckOfDrawing(path.join(folder, "talk.drawslides.xml"), extensionRoot);
	assert.equal(newDeck.createMissingDeckFile(deck), true);
	assert.equal(fs.readFileSync(deck.settingsFile, "utf8"), '{\n  "title": "talk"\n}\n');
	fs.writeFileSync(deck.settingsFile, "{}");
	assert.equal(newDeck.createMissingDeckFile(deck), false);
	assert.equal(fs.readFileSync(deck.settingsFile, "utf8"), "{}");
});

test("files that cannot all be created leave none", () => {
	const folder = folderWith({ "b.txt": "mine" });
	assert.throws(
		() =>
			writeNewFiles([
				{ file: path.join(folder, "a.txt"), text: "a" },
				{ file: path.join(folder, "b.txt"), text: "b" },
			]),
		/b\.txt cannot be created: EEXIST/
	);
	assert.deepEqual(fs.readdirSync(folder), ["b.txt"]);
	assert.equal(fs.readFileSync(path.join(folder, "b.txt"), "utf8"), "mine");
});
