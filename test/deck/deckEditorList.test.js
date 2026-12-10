// The Slides list of the editor of the main file of a deck of slide files, through the plugins of
// the list in the draw.io editor of the submodule, driven headless through the browser of the
// build: the drawing of every page of the deck and the outline that the extension sends it give a
// heading per section between rows of the drawing alone, and the numbers that the build gives.
const assert = require("node:assert/strict");
const path = require("node:path");
const { test } = require("node:test");
const { loadTsModule, useStandIn } = require("../loadTsModule");
const standIn = require("../vscodeStandIn");
const { folderWith, page, drawing } = require("./deckHelpers");
const { useBrowser, withEditor, exampleCells: cells } = require("./slideListHarness");

useStandIn("vscode", standIn.vscode);
const { readSavedDeck, deckEditorOutline } = loadTsModule("DrawioClient/deckSession.ts");
const assembly = loadTsModule("deck/deckAssembly.ts");
const split = loadTsModule("deck/slideFileSplit.ts");
const { readTextFile } = loadTsModule("deck/textFormats.ts");

useBrowser();

const NUMBER = '<mxCell id="number" parent="1" value="%slide%/%slides%" vertex="1"><mxGeometry width="10" height="10" as="geometry" /></mxCell>';

/** A page with a title and the cell of the slide number. */
const numbered = (name) => page(name, cells(name, NUMBER.replace('id="number"', `id="number-${name}"`)));

/** A deck of slide files of three sections, a backup section among them, with steps and hidden pages. */
function slideDeck() {
	const slides = {
		title: ["title-1"],
		plot: ["plot-1", "plot-2", "plot-3-hide"],
		aside: ["aside-1-hide"],
		table: ["table-1", "table-2"],
		proof: ["proof-1"],
	};
	return folderWith({
		"package.json": "{}",
		"slides.deck.txt": "# opening\ntitle\n\n# results\nplot\naside\ntable\n\n# backup-slides\nproof\n",
		...Object.fromEntries(
			Object.entries(slides).map(([slide, names]) => [`slides/${slide}.drawio.xml`, drawing(...names.map(numbered))])
		),
	});
}

/** The labels that the build writes into the cell of the slide number of each shown page, by the name of the page. */
function builtLabels(deck) {
	const { slides } = assembly.readDeckSlides(deck, assembly.deckOptions(deck));
	const assembled = assembly.assembleDeck(slides, { project: deck, colors: new Map(), missingCommands: new Map(), pictures: new Map() });
	const values = [...assembled.text.matchAll(/value="(\d[^"]*)"/g)].map((match) => match[1]);
	return Object.fromEntries(slides.map((one, index) => [one.pageName, values[index]]));
}

test("the Slides list of the editor of a main file heads each section once between rows of the drawing, and numbers the pages as the build does", async (t) => {
	const deck = slideDeck();
	const mainFile = path.join(deck, "slides.deck.txt");
	const joined = split.joinSlideTexts(mainFile, readTextFile(mainFile), (slide) =>
		readTextFile(path.join(deck, "slides", `${slide}.drawio.xml`))
	);
	const { location, ...saved } = readSavedDeck(deck);
	const outline = deckEditorOutline(saved, "slides.deck.txt");
	assert.deepEqual(
		outline.sections.map((section) => [section.file, section.number, section.name, section.pages.length]),
		[
			["slides.deck.txt", 1, "opening", 1],
			["slides.deck.txt", 2, "results", 6],
			["slides.deck.txt", 3, "backup-slides", 1],
		]
	);
	const built = builtLabels(deck);
	assert.deepEqual(built, {
		"title-1": "1/3",
		"plot-1": "2/3",
		"plot-2": "2/3",
		"table-1": "3/3",
		"table-2": "3/3",
		"proof-1": "4/3-4",
	});
	await withEditor(
		t,
		"kennedy",
		async (editorPage) => {
			const items = await editorPage.evaluate(() =>
				Array.from(document.querySelectorAll(".slide-nav-list > .slide-nav-section, .slide-nav-list > .slide-nav-row")).map((item) =>
					item.classList.contains("slide-nav-section")
						? ["heading", item.textContent, item.getAttribute("data-gap"), item.classList.contains("slide-nav-other")]
						: ["row", item.getAttribute("data-page-id"), item.classList.contains("slide-nav-other")]
				)
			);
			assert.deepEqual(items, [
				["heading", "1 Opening", "0", false],
				["row", "title-1", false],
				["heading", "2 Results", "1", false],
				["row", "plot-1", false],
				["row", "plot-2", false],
				["row", "plot-3-hide", false],
				["row", "aside-1-hide", false],
				["row", "table-1", false],
				["row", "table-2", false],
				["heading", "3 Backup slides", "7", false],
				["row", "proof-1", false],
			]);
			const labels = await editorPage.evaluate(() => {
				const numbering = deckNumbering();
				return Object.fromEntries(
					Object.entries(numbering.pagesById)
						.filter(([, numbered]) => numbered.labels != null)
						.map(([id, numbered]) => [id, `${numbered.labels.slide}/${numbered.labels.slides}`])
				);
			});
			assert.deepEqual(labels, built);
			const numbers = await editorPage.evaluate(() =>
				Array.from(document.querySelectorAll(".slide-nav-row")).map((row) => row.querySelector(".slide-nav-number").textContent)
			);
			assert.deepEqual(numbers, ["1", "2", "step 2", "", "", "3", "step 2", "4"]);
		},
		{ file: joined.text, outline }
	);
});
