// A deck of one file per slide behind a main file: its reading and the checks of the reading, the
// split of a deck of section files or of one file into slide files and the join back, and the
// functions on texts that join the slide files into one drawing and take it apart again.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const { loadTsModule } = require("../loadTsModule");
const { extensionRoot, folderWith, page, drawing } = require("./deckHelpers");

const files = loadTsModule("deck/deckFiles.ts");
const assembly = loadTsModule("deck/deckAssembly.ts");
const split = loadTsModule("deck/slideFileSplit.ts");
const commandLine = loadTsModule("deck/commandLine.ts");
const { DeckError } = loadTsModule("deck/deckError.ts");

const PLACES = { main: "slides.deck.txt", slidesDir: "sections", deck: "slides.drawio.xml" };
const FRAME = { startTag: "<mxfile>", ending: "\n" };
const NUMBER = '<mxCell id="n" parent="1" value="%slide%/%slides%" vertex="1"><mxGeometry width="10" height="10" as="geometry" /></mxCell>';

/** A page that carries the slide number, with its name as its id. */
const numbered = (name) => page(name, NUMBER);

/** The text of a slide file of the pages, each a page name, in the form that the split writes. */
const slideFile = (...names) => split.drawingText(FRAME, names.map(numbered));

/** A deck folder of the main file and the slide files, each a slide name and its page names. */
function slideDeck(mainText, slides, others = {}) {
	return folderWith({
		"package.json": "{}",
		"slides.deck.txt": mainText,
		...Object.fromEntries(
			Object.entries(slides).map(([name, pages]) => [`slides/${name}.drawio.xml`, slideFile(...pages)])
		),
		...others,
	});
}

const readDeck = (folder) => files.readLocationFiles(files.deckSlidesLocation(folder));

/** The names of the pages of the files of a deck folder, by file, relative to the folder. */
function pagesByFile(folder) {
	return readDeck(folder).map((found) => [
		path.relative(folder, found.file),
		found.section,
		found.sectionName,
		found.pages.map((onePage) => onePage.pageName),
	]);
}

/** Every file below the folder, relative to it, in the order of the names. */
function listFiles(folder) {
	return fs
		.readdirSync(folder, { recursive: true, withFileTypes: true })
		.filter((entry) => entry.isFile())
		.map((entry) => path.relative(folder, path.join(entry.parentPath ?? entry.path, entry.name)))
		.sort();
}

test("a main file orders the slide files of its folder under its headings, each slide file as a file of the section of its heading", () => {
	const folder = slideDeck("# opening\ntitle\n\n  # results  \nplot\n\ntable\n", {
		title: ["title-1"],
		plot: ["plot-1", "plot-2", "plot-3-hide"],
		table: ["table-1"],
	});
	assert.deepEqual(pagesByFile(folder), [
		["slides/title.drawio.xml", 1, "opening", ["title-1"]],
		["slides/plot.drawio.xml", 2, "results", ["plot-1", "plot-2", "plot-3-hide"]],
		["slides/table.drawio.xml", 2, "results", ["table-1"]],
	]);
	assert.deepEqual(
		files.slideFiles(folder, PLACES).map((file) => path.relative(folder, file)),
		["slides/title.drawio.xml", "slides/plot.drawio.xml", "slides/table.drawio.xml"]
	);
	assert.deepEqual(
		loadTsModule("deck/deckColorFiles.ts").deckSectionFiles(folder).map((file) => path.relative(folder, file)),
		["slides/plot.drawio.xml", "slides/table.drawio.xml", "slides/title.drawio.xml"]
	);
	const main = files.parseMainFile("# opening\ntitle\n\n  # results  \nplot\n\ntable\n", "slides.deck.txt");
	assert.equal(files.mainFileText(main), "# opening\ntitle\n\n# results\nplot\ntable\n");
	assert.deepEqual(files.parseMainFile(files.mainFileText(main), "x"), main);
});

test("a main file without headings is one section, as a deck of one file is", () => {
	const folder = slideDeck("title\nplot\n", { title: ["title-1"], plot: ["plot-1"] });
	assert.deepEqual(pagesByFile(folder), [
		["slides/title.drawio.xml", 1, "slides", ["title-1"]],
		["slides/plot.drawio.xml", 1, "slides", ["plot-1"]],
	]);
	assert.equal(files.mainFileText(files.parseMainFile("title\nplot", "x")), "title\nplot\n");
});

/** Asserts that reading the deck of the main file and the slide files raises a `DeckError` whose message matches. */
function assertRefused(mainText, slides, message, others = {}) {
	assert.throws(
		() => readDeck(slideDeck(mainText, slides, others)),
		(error) => error instanceof DeckError && message.test(error.message),
		String(message)
	);
}

test("the reading refuses a missing slide file, a slide or a section named twice, and a slide before the first heading", () => {
	assertRefused("title\nplot\n", { title: ["title-1"] }, /^slides\.deck\.txt names the slide plot, whose file slides\/plot\.drawio\.xml does not exist$/);
	assertRefused("plot\ntable\nplot\n", { plot: ["plot-1"], table: ["table-1"] }, /^slides\.deck\.txt names the slide plot on the lines 1 and 3$/);
	assertRefused("# a\nplot\n# a\ntable\n", { plot: ["plot-1"], table: ["table-1"] }, /^slides\.deck\.txt names the section a on the lines 1 and 3$/);
	assertRefused("plot\n# a\ntable\n", { plot: ["plot-1"], table: ["table-1"] }, /^slides\.deck\.txt, line 1: the slide plot comes before the first section heading, on line 2$/);
});

test("the reading refuses a slide file that holds a page of another slide, and two pages of one id in two slide files", () => {
	assertRefused(
		"plot\ntable\n",
		{ plot: ["plot-1", "table-2"], table: ["table-1"] },
		/^slides\/plot\.drawio\.xml holds the page table-2, of the slide table, which belongs in table\.drawio\.xml/
	);
	assertRefused(
		"plot\ntable\n",
		{ plot: ["plot-1"] },
		/^the page plot-1 of slides\/plot\.drawio\.xml and the page table-1 of slides\/table\.drawio\.xml have the id shared/,
		{ "slides/table.drawio.xml": drawing(page("table-1").replace('id="table-1"', 'id="shared"')), "slides/plot.drawio.xml": drawing(page("plot-1").replace('id="plot-1"', 'id="shared"')) }
	);
});

test("the reading refuses a name that cannot name a file on every system, and two slide names that differ only in case", () => {
	assertRefused("a/b\n", {}, /^slides\.deck\.txt, line 1: the slide name "a\/b" holds the character "\/"/);
	assertRefused("# x\n.plot\n", {}, /^slides\.deck\.txt, line 2: the slide name "\.plot" starts with a dot/);
	assertRefused("# con\nplot\n", {}, /^slides\.deck\.txt, line 1: the section name "con" is a name that Windows keeps for a device/);
	assertRefused("plot.\n", {}, /ends with a dot/);
	assertRefused("#\nplot\n", {}, /line 1: the section name "" is empty/);
	assertRefused("Plot\nplot\n", { Plot: ["Plot-1"], plot: ["plot-1"] }, /^the slide names Plot, on line 1 of slides\.deck\.txt, and plot, on line 2 of slides\.deck\.txt, differ only in case/);
	assert.equal(files.fileNameProblem("point-wise probability (2)"), undefined);
	assert.throws(() => files.slideFolderOf("/a/deck.txt"), /does not end in \.deck\.txt/);
});

test("the build reads a deck of slide files from its main file, and warns of a slide file that the main file does not name", () => {
	const folder = slideDeck("title\n", { title: ["title-1"] }, { "slides/old.drawio.xml": drawing(page("old-1")) });
	const read = assembly.readDeckSlides(folder, assembly.deckOptions(folder));
	assert.equal(read.source, "slides.deck.txt");
	assert.deepEqual(read.slides.map((onePage) => onePage.pageName), ["title-1"]);
	assert.deepEqual(read.warnings, [
		"slides/old.drawio.xml is a slide file that slides.deck.txt does not name, so the deck leaves it out",
	]);
	assert.throws(
		() => assembly.readDeckSlides(folder, assembly.deckOptions(folder, { main: "talk.deck.txt" })),
		/holds neither sections\/ nor slides\.drawio\.xml nor talk\.deck\.txt/
	);
});

/** A deck of two section files with steps, a hidden page between the steps of another slide, a hidden last step and backup slides. */
const SECTIONS = {
	"1-talk.drawio.xml": ["title-1", "plot-1", "aside-1-hide", "plot-2", "plot-3-hide", "table-1", "table-2"],
	"2-backup-slides.drawio.xml": ["proof-1", "proof-2", "extra-1"],
};

const sectionDeck = () =>
	folderWith({
		"package.json": "{}",
		...Object.fromEntries(
			Object.entries(SECTIONS).map(([name, pages]) => [`sections/${name}`, drawing(...pages.map(numbered))])
		),
	});

/** The numbers that the assembly writes into each shown page of the deck, with the bookmarks of the PDF. */
function builtNumbers(folder) {
	const { slides } = assembly.readDeckSlides(folder, assembly.deckOptions(folder));
	const assembled = assembly.assembleDeck(slides, {
		project: folder,
		colors: new Map(),
		missingCommands: new Map(),
		pictures: new Map(),
	});
	return {
		pages: slides.map((onePage) => onePage.pageName),
		numbers: [...assembled.text.matchAll(/value="([^"]*)"/g)].map((match) => match[1]),
		total: assembled.total,
		bookmarks: JSON.parse(JSON.stringify(assembly.pdfOutline(files.deckOutline(slides)))),
	};
}

test("a split writes one file per slide behind a main file, keeps the slide numbers of the build, and a join gives back the shown pages in their order", () => {
	const folder = sectionDeck();
	const before = builtNumbers(folder);
	assert.deepEqual(before.numbers, ["1/3", "2/3", "2/3", "3/3", "3/3", "4/3-5", "4/3-5", "5/3-5"]);

	const change = split.planSplit(folder, PLACES);
	assert.deepEqual(split.deckFileChangeLines(change), [
		"write slides.deck.txt",
		"write slides/title.drawio.xml",
		"write slides/plot.drawio.xml",
		"write slides/aside.drawio.xml",
		"write slides/table.drawio.xml",
		"write slides/proof.drawio.xml",
		"write slides/extra.drawio.xml",
		"remove sections/1-talk.drawio.xml",
		"remove sections/2-backup-slides.drawio.xml",
	]);
	assert.deepEqual(change.warnings, []);
	split.applyDeckFileChange(change);
	assert.equal(
		fs.readFileSync(path.join(folder, "slides.deck.txt"), "utf8"),
		"# talk\ntitle\nplot\naside\ntable\n\n# backup-slides\nproof\nextra\n"
	);
	assert.equal(fs.readFileSync(path.join(folder, "slides/plot.drawio.xml"), "utf8"), slideFile("plot-1", "plot-2", "plot-3-hide"));
	assert.equal(fs.existsSync(path.join(folder, "sections")), false);
	assert.deepEqual(builtNumbers(folder), before);

	split.applyDeckFileChange(split.planJoin(folder, PLACES));
	assert.deepEqual(listFiles(folder), ["package.json", "sections/1-talk.drawio.xml", "sections/2-backup-slides.drawio.xml"]);
	assert.deepEqual(pagesByFile(folder).map(([file, , , pages]) => [file, pages]), [
		["sections/1-talk.drawio.xml", ["title-1", "plot-1", "plot-2", "plot-3-hide", "aside-1-hide", "table-1", "table-2"]],
		["sections/2-backup-slides.drawio.xml", ["proof-1", "proof-2", "extra-1"]],
	]);
	assert.deepEqual(builtNumbers(folder), before);
});

test("a deck of one file splits into a main file without headings, and joins back into the one file", () => {
	const folder = folderWith({
		"package.json": "{}",
		"slides.drawio.xml": '<mxfile host="x" pages="3">\n    ' + [numbered("title-1"), numbered("plot-1"), numbered("plot-2")].join("\n    ") + "\n</mxfile>",
	});
	split.applyDeckFileChange(split.planSplit(folder, PLACES));
	assert.equal(fs.readFileSync(path.join(folder, "slides.deck.txt"), "utf8"), "title\nplot\n");
	assert.equal(
		fs.readFileSync(path.join(folder, "slides/plot.drawio.xml"), "utf8"),
		split.drawingText({ startTag: '<mxfile host="x" pages="9">', ending: "" }, [numbered("plot-1"), numbered("plot-2")])
	);
	assert.match(fs.readFileSync(path.join(folder, "slides/plot.drawio.xml"), "utf8"), /^<mxfile host="x" pages="2">\n {4}<diagram/);
	assert.equal(fs.existsSync(path.join(folder, "slides.drawio.xml")), false);
	split.applyDeckFileChange(split.planJoin(folder, PLACES));
	assert.deepEqual(listFiles(folder), ["package.json", "slides.drawio.xml"]);
	assert.deepEqual(pagesByFile(folder), [["slides.drawio.xml", 1, "slides", ["title-1", "plot-1", "plot-2"]]]);
});

/** Asserts that the split of the section files, each a name and its page names, raises a `DeckError` whose message matches. */
function assertSplitRefused(sections, message, others = {}) {
	const folder = folderWith({
		...Object.fromEntries(
			Object.entries(sections).map(([name, pages]) => [`sections/${name}`, drawing(...pages.map((name) => page(name)))])
		),
		...others,
	});
	assert.throws(
		() => split.planSplit(folder, PLACES),
		(error) => error instanceof DeckError && message.test(error.message),
		String(message)
	);
}

test("a split refuses a slide name that starts two slides, that cannot name a file or that differs from another in case alone", () => {
	assertSplitRefused({ "1-a.drawio.xml": ["x-1", "y-1", "x-2"] }, /^the slide name x starts the slides 1 and 3, which one slide file cannot hold$/);
	assertSplitRefused({ "1-a.drawio.xml": ["x:y-1"] }, /^the slide name "x:y" of the page x:y-1 of sections\/1-a\.drawio\.xml holds the character ":"/);
	assertSplitRefused({ "1-a.drawio.xml": ["Plot-1", "plot-1"] }, /^the slide names Plot, of the page Plot-1 of sections\/1-a\.drawio\.xml, and plot, of the page plot-1 of sections\/1-a\.drawio\.xml, differ only in case/);
});

test("a split refuses two pages of one id, two sections of one name apart, a folder of slide files that holds files, and a deck of slide files", () => {
	assertSplitRefused(
		{ "1-a.drawio.xml": ["x-1"] },
		/^the page x-1 of sections\/1-a\.drawio\.xml and the page y-1 of sections\/2-b\.drawio\.xml have the id x-1/,
		{ "sections/2-b.drawio.xml": drawing(page("y-1").replace('id="y-1"', 'id="x-1"')) }
	);
	assertSplitRefused({ "1-a.drawio.xml": ["x-1"], "2-b.drawio.xml": ["y-1"], "3-a.drawio.xml": ["z-1"] }, /^two sections apart from each other have the name a/);
	assertSplitRefused({ "1-a.drawio.xml": ["x-1"] }, /^slides\/ holds files already, such as notes\.md/, { "slides/notes.md": "" });
	assert.throws(() => split.planSplit(slideDeck("x\n", { x: ["x-1"] }), PLACES), /is a deck of slide files already/);
	assert.throws(() => split.planJoin(sectionDeck(), PLACES), /holds no slides\.deck\.txt, so it is no deck of slide files/);
});

test("a section file that starts no slide gives a warning of the split, and a slide file that the main file does not name stays through a join", () => {
	const folder = folderWith({
		"sections/1-a.drawio.xml": drawing(page("x-1")),
		"sections/2-b.drawio.xml": drawing(page("x-2")),
	});
	const change = split.planSplit(folder, PLACES);
	assert.deepEqual(change.warnings, ["sections/2-b.drawio.xml starts no slide, so the main file has no heading for its section"]);
	split.applyDeckFileChange(change);
	fs.writeFileSync(path.join(folder, "slides/old.drawio.xml"), drawing(page("old-1")));
	const join = split.planJoin(folder, PLACES);
	assert.deepEqual(join.warnings, [
		"slides/old.drawio.xml is a slide file that slides.deck.txt does not name, so the deck leaves it out, and the join leaves it in its folder",
	]);
	split.applyDeckFileChange(join);
	assert.deepEqual(listFiles(folder), ["sections/1-a.drawio.xml", "slides/old.drawio.xml"]);
});

test("the slide files join into one drawing in the order of the main file, and the drawing splits back into the same texts", () => {
	const mainFile = "/deck/slides.deck.txt";
	const mainText = "# opening\ntitle\n\n# results\nplot\naside\n";
	const texts = new Map([
		["title", slideFile("title-1")],
		["plot", slideFile("plot-1", "plot-2")],
		["aside", slideFile("aside-1-hide")],
	]);
	const joined = split.joinSlideTexts(mainFile, mainText, (slide) => texts.get(slide));
	assert.deepEqual(
		files.readPagesOfText(joined.text, 1, "", "x").map((onePage) => onePage.pageName),
		["title-1", "plot-1", "plot-2", "aside-1-hide"]
	);
	assert.deepEqual(joined.slideFiles.map((found) => [found.file, found.section]), [
		["/deck/slides/title.drawio.xml", 1],
		["/deck/slides/plot.drawio.xml", 2],
		["/deck/slides/aside.drawio.xml", 2],
	]);
	const previous = files.parseMainFile(mainText, "slides.deck.txt");
	const back = split.splitJoinedDrawing(mainFile, joined.text, previous);
	assert.equal(back.mainText, mainText);
	assert.deepEqual([...back.slideTexts], [...texts]);
	assert.throws(() => split.joinSlideTexts(mainFile, "title\nplot\n", (slide) => texts.get(slide === "plot" ? "title" : slide)), /slides\/plot\.drawio\.xml holds the page title-1/);
});

test("a slide of the drawing keeps the section of the main file before, and a renamed slide keeps the section of its page ids", () => {
	const previous = files.parseMainFile("# a\nx\n\n# b\ny\nz\n", "slides.deck.txt");
	const text = split.drawingText(FRAME, [numbered("x-1"), numbered("w-1").replace('id="w-1"', 'id="y-1"'), numbered("z-1"), numbered("new-1")]);
	const renamed = split.splitJoinedDrawing("/deck/slides.deck.txt", text, previous, new Map([["y-1", "y"]]));
	assert.equal(renamed.mainText, "# a\nx\n\n# b\nw\nz\nnew\n");
	const unknown = split.splitJoinedDrawing("/deck/slides.deck.txt", text, previous);
	assert.equal(unknown.mainText, "# a\nx\nw\n\n# b\nz\nnew\n");
	assert.throws(
		() => split.splitJoinedDrawing("/deck/slides.deck.txt", split.drawingText(FRAME, [page("x-1"), page("z-1"), page("x-2")]), previous),
		/the slide name x starts the slides 1 and 3/
	);
});

/** Runs the command line on the arguments, and returns its exit status and what it printed. */
async function run(args) {
	const out = [];
	const err = [];
	const status = await commandLine.runCommandLine(
		args,
		{},
		extensionRoot,
		{ out: (line) => out.push(line), err: (line) => err.push(line) },
		new AbortController().signal
	);
	return { status, out, err };
}

test("the modes split and join of the command line print the files they change, and change them with --yes alone when no terminal asks", async () => {
	const folder = sectionDeck();
	const asked = await run(["split", folder]);
	assert.equal(asked.status, commandLine.ExitStatus.STOPPED);
	assert.deepEqual(asked.err, ["nothing changed: run split again with --yes to make the changes"]);
	assert.equal(asked.out[0], `The split of ${folder} changes:`);
	assert.ok(asked.out.includes("  write slides/plot.drawio.xml"));
	assert.deepEqual(listFiles(folder), ["package.json", "sections/1-talk.drawio.xml", "sections/2-backup-slides.drawio.xml"]);
	const outline = await run(["outline", folder]);

	const splitRun = await run(["split", folder, "--yes"]);
	assert.equal(splitRun.status, commandLine.ExitStatus.DONE);
	assert.equal(splitRun.out[splitRun.out.length - 1], "the changes are made");
	const splitOutline = await run(["outline", folder]);
	// The hidden page plot-3-hide comes before aside-1-hide, which moved to the file of its slide.
	assert.deepEqual(
		splitOutline.out.map((line) => line.replace("from slides.deck.txt", "from sections")),
		["2 pages hidden: plot-3-hide, aside-1-hide", ...outline.out.slice(1)]
	);

	const joinRun = await run(["join", "--project", folder, "--yes"]);
	assert.equal(joinRun.status, commandLine.ExitStatus.DONE);
	assert.deepEqual(listFiles(folder), ["package.json", "sections/1-talk.drawio.xml", "sections/2-backup-slides.drawio.xml"]);
	const refused = await run(["join", folder, "--yes"]);
	assert.equal(refused.status, commandLine.ExitStatus.STOPPED);
	assert.match(refused.err[0], /holds no slides\.deck\.txt/);
});

test("the longest run of slides whose sections never go down keeps its sections, and of two runs of one length the run of the lower section at their first difference", () => {
	assert.deepEqual(split.slidesKeepingSections([0, 2, 0, 1, 1, 2]), [true, false, true, true, true, true]);
	assert.deepEqual(split.slidesKeepingSections([0, 1, 0, 1, 2]), [true, false, true, true, true]);
	assert.deepEqual(split.slidesKeepingSections([undefined, 1, undefined, 0]), [false, false, false, true]);
	assert.deepEqual(split.slidesKeepingSections([]), []);
});

test("a slide moved into another section takes the section of the slide before it, in either direction, and the other slides keep theirs", () => {
	const previous = files.parseMainFile("# a\nx\ny\n\n# b\nz\nw\n\n# c\nu\nv\n", "slides.deck.txt");
	const splitOf = (...names) =>
		split.splitJoinedDrawing("/deck/slides.deck.txt", split.drawingText(FRAME, names.map((name) => numbered(`${name}-1`))), previous)
			.mainText;
	assert.equal(splitOf("x", "y", "z", "w", "u", "v"), "# a\nx\ny\n\n# b\nz\nw\n\n# c\nu\nv\n");
	assert.equal(splitOf("x", "u", "y", "z", "w", "v"), "# a\nx\nu\ny\n\n# b\nz\nw\n\n# c\nv\n", "a slide of section c moved up between two slides of a");
	assert.equal(splitOf("y", "z", "w", "u", "x", "v"), "# a\ny\n\n# b\nz\nw\n\n# c\nu\nx\nv\n", "a slide of section a moved down between two slides of c");
	assert.equal(splitOf("u", "x", "y", "z", "w", "v"), "# a\nu\nx\ny\n\n# b\nz\nw\n\n# c\nv\n", "a slide moved before every other slide");
	assert.equal(splitOf("x", "y", "u", "v", "z", "w"), "# a\nx\ny\nu\nv\n\n# b\nz\nw\n", "the two slides of section c moved before section b, which ties with b moved after c and keeps b");
	assert.equal(splitOf("x", "z", "y", "w", "u", "v"), "# a\nx\nz\ny\n\n# b\nw\n\n# c\nu\nv\n", "two neighbors that swap across a boundary keep the slide of section a in place");
	assert.equal(splitOf("x", "y", "u", "z", "w", "v"), "# a\nx\ny\nu\n\n# b\nz\nw\n\n# c\nv\n");
});

test("a new slide takes the section of the slide before it, and a renamed slide keeps its section by the ids of its pages", () => {
	const previous = files.parseMainFile("# a\nx\ny\n\n# b\nz\nw\n", "slides.deck.txt");
	const renamedZ = numbered("chart-1").replace('id="chart-1"', 'id="z-1"');
	const text = split.drawingText(FRAME, [numbered("x-1"), numbered("y-1"), numbered("new-1"), renamedZ, numbered("w-1")]);
	const result = split.splitJoinedDrawing("/deck/slides.deck.txt", text, previous, new Map([["x-1", "x"], ["y-1", "y"], ["z-1", "z"], ["w-1", "w"]]));
	assert.equal(result.mainText, "# a\nx\ny\nnew\n\n# b\nchart\nw\n");
	assert.deepEqual([...result.slideTexts.keys()], ["x", "y", "new", "chart", "w"]);
});
