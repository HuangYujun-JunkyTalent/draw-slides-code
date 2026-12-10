// The moves of slide-moves.js: the order and the names of the pages of a section file after a drop
// of a row of the Slides list or an operation of the menu of a row, and the warnings of each change,
// on decks of page names alone.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const { extensionRoot } = require("./deckHelpers");

const SLIDES = path.join(extensionRoot, "drawio-custom-plugins", "slides");
const rules = require(path.join(SLIDES, "slide-name-rules.js"))();
const moves = require(path.join(SLIDES, "slide-moves.js"))(rules);

/**
 * A deck of section files, each a name and its pages, and the index of the section of the
 * drawing. A page is its name, which is also its id, or `<id>=<name>` for a page whose name
 * another page has.
 */
function deckOf(sections, current = 0, extra = {}) {
	return {
		sections: sections.map(([name, pages]) => ({
			name,
			file: `sections/${name}.drawio.xml`,
			pages: pages.map((page) => {
				const [id, pageName] = page.includes("=") ? page.split("=") : [page, page];
				return { id, name: pageName };
			}),
		})),
		current,
		...extra,
	};
}

/** The example deck of the plan: one section file with a slide of three steps and a hidden page. */
const EXAMPLE = deckOf([
	[
		"1-opening",
		["intro-1", "plot-1", "plot-2", "aside-1-hide", "plot-3", "table-1", "table-2", "summary-1"],
	],
]);

/** The page names after a change, its renames as `from>to`, and the kinds of its warnings. */
function outcome(change) {
	return change == null
		? null
		: {
				names: change.pages.map((page) => page.name),
				renames: change.renames.map(({ from, name }) => `${from}>${name}`),
				warnings: change.warnings.map((warning) => warning.kind),
		  };
}

/** The change of a drop of the row of the page at the gap in the half, through `placeAt`. */
function dropAt(deck, id, gap, side, name) {
	const place = moves.placeAt(deck, id, gap, side);
	if (place == null) {
		return null;
	}
	return moves.drop(
		deck,
		id,
		place,
		place.needsName ? name ?? moves.newSlideName(deck, moves.blockOf(deck, id).slideName) : null
	);
}

test("each drop of the example deck of the plan gives its renames and its warning, and one move of draw.io", () => {
	const rows = [
		// The slide table between intro and plot.
		[["table-1", 1, "left"], ["intro-1", "table-1", "table-2", "plot-1", "plot-2", "aside-1-hide", "plot-3", "summary-1"], [], []],
		// The slide table into plot as its last steps.
		[["table-1", 5, "right"], ["intro-1", "plot-1", "plot-2", "aside-1-hide", "plot-3", "plot-4", "plot-5", "summary-1"], ["table-1>plot-4", "table-2>plot-5"], ["disappears"]],
		// The slide table into plot after its step 1.
		[["table-1", 2, "left"], ["intro-1", "plot-1", "plot-2", "plot-3", "plot-4", "aside-1-hide", "plot-5", "summary-1"], ["table-1>plot-2", "table-2>plot-3", "plot-2>plot-4", "plot-3>plot-5"], ["disappears"]],
		// The step plot-2 out as a slide between table and summary.
		[["plot-2", 7, "left"], ["intro-1", "plot-1", "aside-1-hide", "plot-2", "table-1", "table-2", "plot-new-1", "summary-1"], ["plot-3>plot-2", "plot-2>plot-new-1"], []],
		// The step plot-3 before plot-2.
		[["plot-3", 2, "left"], ["intro-1", "plot-1", "plot-2", "plot-3", "aside-1-hide", "table-1", "table-2", "summary-1"], ["plot-3>plot-2", "plot-2>plot-3"], []],
		// The step plot-3 into table after table-2.
		[["plot-3", 7, "right"], ["intro-1", "plot-1", "plot-2", "aside-1-hide", "table-1", "table-2", "table-3", "summary-1"], ["plot-3>table-3"], []],
		// The hidden page aside-1-hide at two places.
		[["aside-1-hide", 1, "left"], ["intro-1", "aside-1-hide", "plot-1", "plot-2", "plot-3", "table-1", "table-2", "summary-1"], [], []],
		[["aside-1-hide", 6, "right"], ["intro-1", "plot-1", "plot-2", "plot-3", "table-1", "aside-1-hide", "table-2", "summary-1"], [], []],
	];
	for (const [[id, gap, side], names, renames, warnings] of rows) {
		assert.deepEqual(outcome(dropAt(EXAMPLE, id, gap, side)), { names, renames, warnings }, `${id} at ${gap} ${side}`);
	}

	const intoPlot = dropAt(EXAMPLE, "table-1", 2, "left");
	assert.deepEqual(intoPlot.moves, [{ start: 5, end: 6, index: 2 }]);
	assert.deepEqual(intoPlot.select, { id: "table-1" });
	assert.equal(intoPlot.asks, true);
	assert.equal(intoPlot.warnings[0].text, 'The slide name "table" disappears from the deck.');
	// The slide table dropped onto its own place as steps of plot moves no page.
	assert.deepEqual(dropAt(EXAMPLE, "table-1", 5, "right").moves, []);
	assert.deepEqual(dropAt(EXAMPLE, "plot-2", 7, "left").moves, [{ start: 2, end: 2, index: 6 }]);
});

test("the place of a drop is a step over the steps of a slide in both halves, and elsewhere a slide on the left and a step of the slide above on the right", () => {
	const at = (id, gap, side) => {
		const place = moves.placeAt(EXAMPLE, id, gap, side);
		return place && [place.level, place.slideName, place.needsName, place.label];
	};
	assert.deepEqual(at("table-1", 2, "left"), ["step", "plot", false, "step 2 of Plot"]);
	assert.deepEqual(at("table-1", 4, "left"), ["step", "plot", false, "step 3 of Plot"]);
	assert.deepEqual(at("table-1", 1, "left"), ["slide", null, false, "slide after Intro"]);
	assert.deepEqual(at("table-1", 1, "right"), ["step", "intro", false, "step 2 of Intro"]);
	assert.deepEqual(at("table-1", 0, "right"), ["slide", null, false, "slide, first"]);
	assert.deepEqual(at("summary-1", 5, "right"), ["step", "plot", false, "step 4 of Plot"]);
	// A step place names the shown pages of the slide that the drop joins, which the list outlines.
	assert.deepEqual(moves.placeAt(EXAMPLE, "table-1", 2, "left").slideIds, ["plot-1", "plot-2", "plot-3"]);
	assert.deepEqual(moves.placeAt(EXAMPLE, "table-1", 1, "right").slideIds, ["intro-1"]);
	assert.equal(moves.placeAt(EXAMPLE, "table-1", 1, "left").slideIds, undefined);
	assert.deepEqual(at("plot-2", 7, "left"), ["slide", null, true, "new slide after Table"]);
	assert.deepEqual(at("aside-1-hide", 1, "left"), ["slide", null, false, "hidden slide after Intro"]);

	// A gap inside the block, and a gap next to it at the level that the block has, are no place.
	assert.equal(at("plot-1", 2, "left"), null);
	assert.equal(at("plot-1", 5, "left"), null);
	assert.equal(at("table-1", 5, "left"), null);
	assert.equal(at("table-1", 7, "left"), null);
	assert.equal(at("plot-2", 2, "right"), null);
	assert.equal(at("plot-3", 5, "right"), null);
	assert.equal(at("table-1", 9, "left"), null);
	// A page of another section file is no row of the drawing.
	assert.equal(moves.blockOf(EXAMPLE, "elsewhere"), null);
});

test("a slide row carries its later steps and the hidden pages between them, also when the list hides its steps", () => {
	assert.deepEqual(moves.blockOf(EXAMPLE, "plot-1"), {
		kind: "slide",
		start: 1,
		end: 4,
		slideName: "plot",
	});
	assert.equal(moves.blockOf(EXAMPLE, "plot-2").kind, "step");
	assert.equal(moves.blockOf(EXAMPLE, "aside-1-hide").kind, "hidden");
	// The gap after the last step of a slide whose steps the list hides.
	assert.deepEqual(outcome(dropAt(EXAMPLE, "plot-1", 7, "left")).names, [
		"intro-1",
		"table-1",
		"table-2",
		"plot-1",
		"plot-2",
		"aside-1-hide",
		"plot-3",
		"summary-1",
	]);
	assert.deepEqual(dropAt(EXAMPLE, "plot-1", 7, "left").moves, [{ start: 1, end: 4, index: 3 }]);
});

test("a slide row carries the hidden pages of its slide name after its last step, which the list indents under it, through every operation of a slide", () => {
	const deck = deckOf([["1-a", ["intro-1", "plot-1", "plot-2", "plot-3-hide", "summary-1"]]]);
	const names = (change) => outcome(change).names;
	assert.deepEqual(moves.blockOf(deck, "plot-1"), { kind: "slide", start: 1, end: 3, slideName: "plot" });
	assert.deepEqual(names(moves.renameSlide(deck, "plot-2", "graph")), ["intro-1", "graph-1", "graph-2", "graph-3-hide", "summary-1"]);
	assert.deepEqual(names(moves.deleteSlide(deck, "plot-1")), ["intro-1", "summary-1"]);
	assert.deepEqual(names(moves.hideSlide(deck, "plot-1")), ["intro-1", "plot-1-hide", "plot-2-hide", "plot-3-hide", "summary-1"]);
	assert.deepEqual(names(moves.duplicateSlide(deck, "plot-1")), [
		"intro-1",
		"plot-1",
		"plot-2",
		"plot-3-hide",
		"plot-new-1",
		"plot-new-2",
		"plot-new-3-hide",
		"summary-1",
	]);
	assert.deepEqual(names(moves.moveSlideUp(deck, "plot-1")), ["plot-1", "plot-2", "plot-3-hide", "intro-1", "summary-1"]);
	assert.deepEqual(names(moves.moveSlideDown(deck, "intro-1")), ["plot-1", "plot-2", "plot-3-hide", "intro-1", "summary-1"]);
	assert.deepEqual(names(moves.moveSlideDown(deck, "plot-1")), ["intro-1", "summary-1", "plot-1", "plot-2", "plot-3-hide"]);
	assert.deepEqual(names(dropAt(deck, "plot-1", 5, "left")), ["intro-1", "summary-1", "plot-1", "plot-2", "plot-3-hide"]);
	// The operations that give the shown pages of the slide another slide name give it to the hidden
	// last step as well, which keeps its step and its -hide, as Rename slide does.
	const below = deckOf([["1-a", ["intro-1", "table-1", "table-2", "plot-1", "plot-2", "plot-3-hide", "summary-1"]]]);
	const joined = ["intro-1", "table-1", "table-2", "table-3", "table-4", "table-3-hide", "summary-1"];
	assert.deepEqual(names(moves.makeStepsOfSlideBefore(below, "plot-1")), joined);
	assert.deepEqual(names(dropAt(below, "plot-1", 3, "right")), joined);
	assert.deepEqual(names(moves.splitSlide(below, "plot-2", "graph")), ["intro-1", "table-1", "table-2", "plot-1", "graph-1", "graph-3-hide", "summary-1"]);
	// A split gives the new slide name to the hidden pages of the slide name between the later steps
	// as well, and a hidden page of another slide name keeps its name.
	const split = deckOf([["1-a", ["plot-1", "plot-2", "plot-2-hide", "aside-1-hide", "plot-3", "plot-4-hide", "end-1"]]]);
	assert.deepEqual(names(moves.splitSlide(split, "plot-2", "graph")), ["plot-1", "graph-1", "graph-2-hide", "aside-1-hide", "graph-2", "graph-4-hide", "end-1"]);
	// The gap between the last shown step and the hidden last step lies inside the slide, so both
	// halves drop a row there as a step, and the gap after the hidden last step gives a slide on the left.
	const tail = deckOf([["1-a", ["intro-1", "plot-1", "plot-2", "plot-3-hide", "table-1", "summary-1"]]]);
	for (const side of ["left", "right"]) {
		const place = moves.placeAt(tail, "summary-1", 3, side);
		assert.deepEqual([place.level, place.label], ["step", "step 3 of Plot"], side);
		assert.deepEqual(names(dropAt(tail, "summary-1", 3, side)), ["intro-1", "plot-1", "plot-2", "plot-3", "plot-3-hide", "table-1"], side);
	}
	assert.deepEqual([moves.placeAt(tail, "summary-1", 4, "left").level, moves.placeAt(tail, "summary-1", 4, "left").label], ["slide", "slide after Plot"]);
	// A hidden page of another slide name after the last step stays a row of its own.
	const other = deckOf([["1-a", ["plot-1", "plot-2", "aside-1-hide", "summary-1"]]]);
	assert.equal(moves.blockOf(other, "plot-1").end, 1);
});

test("a slide that joins its neighbour of the same name, and two slides that join when the slide between them leaves, ask first", () => {
	const neighbour = deckOf([["1-a", ["a-1", "x-1", "b-1", "x2=x-1"]]]);
	assert.deepEqual(outcome(dropAt(neighbour, "x2", 2, "left")), {
		names: ["a-1", "x-1", "x-2", "b-1"],
		renames: ["x-1>x-2"],
		warnings: ["joins"],
	});

	const between = deckOf([["1-a", ["a-1", "x-1", "a2=a-1", "z-1"]]]);
	const leaves = dropAt(between, "x-1", 4, "left");
	assert.deepEqual(outcome(leaves), {
		names: ["a-1", "a-2", "z-1", "x-1"],
		renames: ["a-1>a-2"],
		warnings: ["joins"],
	});
	assert.equal(leaves.renames[0].id, "a2");
	assert.equal(leaves.warnings[0].text, '2 slides named "a" join into 1.');

	// A new slide named after the slide above it joins that slide.
	const sameName = dropAt(EXAMPLE, "plot-2", 7, "left", "table");
	assert.deepEqual(outcome(sameName).warnings, ["joins"]);
});

test("a slide name that comes back and steps out of order ask first, compared by the slide names and not by the numbers", () => {
	const clash = dropAt(EXAMPLE, "plot-2", 1, "left", "table");
	assert.deepEqual(outcome(clash), {
		names: ["intro-1", "table-1", "plot-1", "aside-1-hide", "plot-2", "table-1", "table-2", "summary-1"],
		renames: ["plot-2>table-1", "plot-3>plot-2"],
		warnings: ["repeated"],
	});
	assert.equal(
		clash.warnings[0].text,
		'The name "table" would start slides 2 and 4, which the build counts as different slides.'
	);

	// A drop of another slide before a name that already starts two slides adds no warning.
	const repeated = deckOf([["1-a", ["intro-1", "plot-1", "table-1", "plot2=plot-1", "summary-1"]]]);
	assert.deepEqual(outcome(dropAt(repeated, "summary-1", 1, "left")), {
		names: ["intro-1", "summary-1", "plot-1", "table-1", "plot-1"],
		renames: [],
		warnings: [],
	});
});

test("a step that leaves a slide which runs on into the next section file names the pages there that keep the slide name", () => {
	const deck = deckOf([
		["1-opening", ["intro-1", "plot-1", "plot-2"]],
		["2-results", ["plot-3", "plot-4", "table-1"]],
	]);
	const change = dropAt(deck, "plot-2", 1, "left", "curve");
	assert.deepEqual(outcome(change), {
		names: ["intro-1", "curve-1", "plot-1"],
		renames: ["plot-2>curve-1"],
		warnings: ["steps", "runsOn"],
	});
	assert.equal(
		change.warnings[1].text,
		'The slides plot-3 and plot-4 of 2-results.drawio.xml keep the slide name "plot".'
	);

	// Rename slide and Delete slide on the part of the slide in the drawing leave the pages of the
	// next file, while Delete step keeps a page of the drawing with them.
	assert.deepEqual(outcome(moves.renameSlide(deck, "plot-1", "curve")).warnings, ["steps", "runsOn"]);
	assert.deepEqual(outcome(moves.deleteSlide(deck, "plot-1")).warnings, ["steps", "runsOn"]);
	assert.deepEqual(outcome(moves.deleteStep(deck, "plot-2")).warnings, ["steps"]);
});

test("a change of the steps of a slide that runs on from the section file before leaves that slide whole and gives no warning of the pages there", () => {
	const deck = deckOf(
		[
			["1-a", ["intro-1", "plot-1", "plot-2"]],
			["2-b", ["plot-3", "table-1", "summary-1"]],
		],
		1
	);
	for (const change of [
		moves.deleteStep(deck, "plot-3"),
		moves.hideStep(deck, "plot-3"),
		moves.splitSlide(deck, "plot-3", "curve"),
		dropAt(deck, "plot-3", 2, "left", "curve"),
	]) {
		assert.ok(change != null);
		assert.deepEqual(
			change.warnings.filter((warning) => warning.kind === "runsOn"),
			[]
		);
	}

	// Delete slide of plot in the file before still names the page of the drawing that keeps the
	// slide name.
	const before = deckOf(
		[
			["1-a", ["intro-1", "plot-1", "plot-2"]],
			["2-b", ["plot-3", "table-1", "summary-1"]],
		],
		0
	);
	assert.equal(
		moves.deleteSlide(before, "plot-1").warnings.find((warning) => warning.kind === "runsOn").text,
		'The slide plot-3 of 2-b.drawio.xml keeps the slide name "plot".'
	);
});

test("over the steps that run on from the section file before, both halves of the gap before the first row give a step of that slide", () => {
	const deck = deckOf(
		[
			["1-opening", ["intro-1", "plot-1", "plot-2"]],
			["2-results", ["plot-3", "plot-4", "table-1"]],
		],
		1
	);
	for (const side of ["left", "right"]) {
		const place = moves.placeAt(deck, "table-1", 0, side);
		assert.deepEqual([place.level, place.slideName, place.label], ["step", "plot", "step 3 of Plot"]);
	}
	assert.deepEqual(outcome(dropAt(deck, "table-1", 0, "left")), {
		names: ["plot-3", "plot-4", "plot-5"],
		renames: ["table-1>plot-3", "plot-3>plot-4", "plot-4>plot-5"],
		warnings: ["disappears"],
	});
	// The steps that run on are step rows of the drawing.
	assert.equal(moves.blockOf(deck, "plot-3").kind, "step");
	assert.equal(moves.moveStepUp(deck, "plot-3"), null);
	// Their slide starts in the file before, so Rename slide on them would split it between files.
	assert.equal(moves.slideStartOf(deck, "plot-3"), null);
	assert.equal(moves.renameSlide(deck, "plot-4", "curve"), null);
});

test("a new slide takes a name that no page of the deck has, and a name that ends in digits stays the slide name", () => {
	const deck = deckOf([
		["1-opening", ["intro-1", "plot-1", "plot-2"]],
		["2-results", ["plot-new-1", "plot-new2-1-hide"]],
	]);
	assert.equal(moves.newSlideName(deck, "plot"), "plot-new3");
	assert.equal(moves.newSlideName(EXAMPLE, "plot"), "plot-new");

	assert.deepEqual(outcome(dropAt(EXAMPLE, "plot-2", 7, "left", "results-2024")).names.slice(6), [
		"results-2024-1",
		"summary-1",
	]);
	const digitless = deckOf([["1-a", ["plot", "plot-2", "table-1"]]]);
	assert.deepEqual(outcome(moves.renameSlide(digitless, "plot", "results-2024")).names, [
		"results-2024-1",
		"results-2024-2",
		"table-1",
	]);
	assert.deepEqual(outcome(moves.renameSlide(digitless, "plot", "curve")).names, [
		"curve",
		"curve-2",
		"table-1",
	]);
});

test("the items of the menu of a slide row give their pages, names and warnings", () => {
	const names = (change) => outcome(change).names;

	const inserted = moves.insertSlide(EXAMPLE, "plot-1", "title-and-body-1");
	assert.deepEqual(names(inserted).slice(4, 6), ["plot-3", "title-and-body-new-1"]);
	assert.deepEqual(inserted.copies, [{ index: 5, name: "title-and-body-new-1", layout: "title-and-body-1" }]);
	assert.deepEqual(inserted.select, { index: 5 });
	assert.equal(inserted.asks, false);

	const duplicated = moves.duplicateSlide(EXAMPLE, "plot-1");
	// The hidden page of another slide name between the steps takes a slide name that no page of
	// the deck has, so that no two pages share a name.
	assert.deepEqual(names(duplicated).slice(5, 9), ["plot-new-1", "plot-new-2", "aside-new-1-hide", "plot-new-3"]);
	assert.equal(new Set(names(duplicated)).size, names(duplicated).length);
	assert.deepEqual(
		duplicated.copies.map((copy) => [copy.index, copy.copyOf]),
		[[5, "plot-1"], [6, "plot-2"], [7, "aside-1-hide"], [8, "plot-3"]]
	);
	assert.deepEqual(duplicated.warnings, []);

	assert.deepEqual(outcome(moves.renameSlide(EXAMPLE, "plot-1", "curve")), {
		names: ["intro-1", "curve-1", "curve-2", "aside-1-hide", "curve-3", "table-1", "table-2", "summary-1"],
		renames: ["plot-1>curve-1", "plot-2>curve-2", "plot-3>curve-3"],
		warnings: [],
	});
	assert.equal(moves.renameSlide(EXAMPLE, "plot-1", "plot"), null);
	// On a step, Rename slide renames the slide of the step, and a hidden page has no slide to rename.
	assert.deepEqual(outcome(moves.renameSlide(EXAMPLE, "plot-3", "curve")), outcome(moves.renameSlide(EXAMPLE, "plot-1", "curve")));
	assert.equal(moves.renameSlide(EXAMPLE, "aside-1-hide", "curve"), null);
	assert.deepEqual(outcome(moves.renameSlide(EXAMPLE, "plot-1", "intro")).warnings, ["joins"]);

	assert.deepEqual(outcome(moves.hideSlide(EXAMPLE, "table-1")), {
		names: ["intro-1", "plot-1", "plot-2", "aside-1-hide", "plot-3", "table-1-hide", "table-2-hide", "summary-1"],
		renames: ["table-1>table-1-hide", "table-2>table-2-hide"],
		warnings: [],
	});

	const up = moves.moveSlideUp(EXAMPLE, "table-1");
	assert.deepEqual(outcome(up), {
		names: ["intro-1", "table-1", "table-2", "plot-1", "plot-2", "aside-1-hide", "plot-3", "summary-1"],
		renames: [],
		warnings: [],
	});
	assert.deepEqual(up.moves, [{ start: 5, end: 6, index: 1 }]);
	assert.equal(moves.moveSlideUp(EXAMPLE, "intro-1"), null);
	const down = moves.moveSlideDown(EXAMPLE, "plot-1");
	assert.deepEqual(names(down), ["intro-1", "table-1", "table-2", "plot-1", "plot-2", "aside-1-hide", "plot-3", "summary-1"]);
	assert.deepEqual(down.moves, [{ start: 1, end: 4, index: 3 }]);
	assert.equal(moves.moveSlideDown(EXAMPLE, "summary-1"), null);

	// The item renames the pages as the drop does, and the slide name that it renames gives no warning.
	const steps = moves.makeStepsOfSlideBefore(EXAMPLE, "table-1");
	const dropped = dropAt(EXAMPLE, "table-1", 5, "right");
	assert.deepEqual(outcome(steps), { ...outcome(dropped), warnings: [] });
	assert.deepEqual(outcome(dropped).warnings, ["disappears"]);
	assert.equal(steps.asks, false);
	assert.equal(moves.makeStepsOfSlideBefore(EXAMPLE, "intro-1"), null);

	const deleted = moves.deleteSlide(EXAMPLE, "plot-1");
	assert.deepEqual(outcome(deleted), {
		names: ["intro-1", "table-1", "table-2", "summary-1"],
		renames: [],
		warnings: [],
	});
	assert.deepEqual(deleted.removals, ["plot-1", "plot-2", "aside-1-hide", "plot-3"]);

	// The items of a slide row give nothing on the row of a step or of a hidden page.
	for (const item of ["duplicateSlide", "hideSlide", "moveSlideUp", "deleteSlide", "makeStepsOfSlideBefore"]) {
		assert.equal(moves[item](EXAMPLE, "plot-2"), null, item);
		assert.equal(moves[item](EXAMPLE, "aside-1-hide"), null, item);
	}
	assert.equal(moves.insertSlide(EXAMPLE, "plot-2", "title-1"), null);
	// Rename slide, which a step row offers as well, renames the slide of the step.
	assert.equal(moves.renameSlide(EXAMPLE, "plot-2", "curve").pages[1].name, "curve-1");
});

test("the items of the menu of a step and of a hidden page give their pages and names", () => {
	const duplicated = moves.duplicateStep(EXAMPLE, "plot-2");
	assert.deepEqual(outcome(duplicated), {
		names: ["intro-1", "plot-1", "plot-2", "plot-3", "aside-1-hide", "plot-4", "table-1", "table-2", "summary-1"],
		renames: ["plot-3>plot-4"],
		warnings: [],
	});
	assert.deepEqual(duplicated.copies, [{ index: 3, name: "plot-3", copyOf: "plot-2" }]);

	const up = moves.moveStepUp(EXAMPLE, "plot-3");
	assert.deepEqual(outcome(up), {
		names: ["intro-1", "plot-1", "plot-2", "aside-1-hide", "plot-3", "table-1", "table-2", "summary-1"],
		renames: ["plot-3>plot-2", "plot-2>plot-3"],
		warnings: [],
	});
	assert.deepEqual(up.pages.slice(2, 5).map((page) => page.id), ["plot-3", "aside-1-hide", "plot-2"]);
	assert.deepEqual(up.moves, [
		{ start: 4, end: 4, index: 2 },
		{ start: 3, end: 3, index: 4 },
	]);
	assert.deepEqual(outcome(moves.moveStepDown(EXAMPLE, "plot-2")), outcome(up));
	assert.equal(moves.moveStepDown(EXAMPLE, "plot-3"), null);
	const head = moves.moveStepUp(EXAMPLE, "plot-2");
	assert.deepEqual(head.pages.slice(1, 3).map((page) => [page.id, page.name]), [
		["plot-2", "plot-1"],
		["plot-1", "plot-2"],
	]);
	assert.deepEqual(head.moves, [{ start: 2, end: 2, index: 1 }]);

	assert.deepEqual(outcome(moves.splitSlide(EXAMPLE, "plot-2", "curve")), {
		names: ["intro-1", "plot-1", "curve-1", "aside-1-hide", "curve-2", "table-1", "table-2", "summary-1"],
		renames: ["plot-2>curve-1", "plot-3>curve-2"],
		warnings: [],
	});
	assert.equal(moves.splitSlide(EXAMPLE, "plot-2", "plot"), null);
	assert.deepEqual(outcome(moves.splitSlide(EXAMPLE, "plot-2", "table")).warnings, ["joins"]);

	assert.deepEqual(outcome(moves.hideStep(EXAMPLE, "plot-2")), {
		names: ["intro-1", "plot-1", "plot-2-hide", "aside-1-hide", "plot-2", "table-1", "table-2", "summary-1"],
		renames: ["plot-2>plot-2-hide", "plot-3>plot-2"],
		warnings: [],
	});
	assert.deepEqual(outcome(moves.deleteStep(EXAMPLE, "plot-2")), {
		names: ["intro-1", "plot-1", "aside-1-hide", "plot-2", "table-1", "table-2", "summary-1"],
		renames: ["plot-3>plot-2"],
		warnings: [],
	});

	const shown = moves.showPage(EXAMPLE, "aside-1-hide");
	assert.deepEqual(outcome(shown), {
		names: ["intro-1", "plot-1", "plot-2", "aside-1", "plot-1", "table-1", "table-2", "summary-1"],
		renames: ["aside-1-hide>aside-1", "plot-3>plot-1"],
		warnings: ["repeated"],
	});
	const copy = moves.duplicatePage(EXAMPLE, "aside-1-hide");
	assert.deepEqual(copy.copies, [{ index: 4, name: "aside-new-1-hide", copyOf: "aside-1-hide" }]);
	assert.deepEqual(outcome(moves.deletePage(EXAMPLE, "aside-1-hide")).names, [
		"intro-1",
		"plot-1",
		"plot-2",
		"plot-3",
		"table-1",
		"table-2",
		"summary-1",
	]);

	for (const item of ["duplicateStep", "moveStepUp", "hideStep", "deleteStep"]) {
		assert.equal(moves[item](EXAMPLE, "plot-1"), null, item);
	}
	for (const item of ["showPage", "duplicatePage", "deletePage"]) {
		assert.equal(moves[item](EXAMPLE, "plot-2"), null, item);
	}
});

test("Hide step followed by Show step, and Hide slide followed by Show slide on its first page, give the names back", () => {
	const deck = deckOf([["1-a", ["plot-1", "plot-2", "plot-3"]]]);
	const hiddenStep = moves.hideStep(deck, "plot-2");
	assert.deepEqual(outcome(hiddenStep).names, ["plot-1", "plot-2-hide", "plot-2"]);
	const afterHide = { ...deck, sections: [{ ...deck.sections[0], pages: hiddenStep.pages }] };
	assert.deepEqual(outcome(moves.showPage(afterHide, "plot-2")), {
		names: ["plot-1", "plot-2", "plot-3"],
		renames: ["plot-2-hide>plot-2", "plot-2>plot-3"],
		warnings: [],
	});
	const slides = deckOf([["1-a", ["intro-1", "plot-1", "plot-2", "plot-3", "end-1"]]]);
	const hiddenSlide = moves.hideSlide(slides, "plot-1");
	const afterHideSlide = { ...slides, sections: [{ ...slides.sections[0], pages: hiddenSlide.pages }] };
	assert.deepEqual(outcome(moves.showPage(afterHideSlide, "plot-1")).names, ["intro-1", "plot-1", "plot-2", "plot-3", "end-1"]);
});

test("Show slide after Hide slide on a slide with a hidden page shows that page as well, and a hidden page of another slide name ends the hidden slide", () => {
	const hideThenShow = (names) => {
		const deck = deckOf([["1-a", names]]);
		const hidden = { ...deck, sections: [{ ...deck.sections[0], pages: moves.hideSlide(deck, "plot-1").pages }] };
		return {
			hidden: hidden.sections[0].pages.map((page) => page.name),
			shown: outcome(moves.showPage(hidden, "plot-1")).names,
		};
	};
	assert.deepEqual(hideThenShow(["intro-1", "plot-1", "plot-2", "plot-3-hide", "summary-1"]), {
		hidden: ["intro-1", "plot-1-hide", "plot-2-hide", "plot-3-hide", "summary-1"],
		shown: ["intro-1", "plot-1", "plot-2", "plot-3", "summary-1"],
	});
	assert.deepEqual(hideThenShow(["intro-1", "plot-1", "plot-2-hide", "plot-2", "summary-1"]), {
		hidden: ["intro-1", "plot-1-hide", "plot-2-hide", "plot-2-hide", "summary-1"],
		shown: ["intro-1", "plot-1", "plot-2", "plot-3", "summary-1"],
	});
	assert.deepEqual(hideThenShow(["intro-1", "plot-1", "aside-1-hide", "plot-2", "summary-1"]), {
		hidden: ["intro-1", "plot-1-hide", "aside-1-hide", "plot-2-hide", "summary-1"],
		shown: ["intro-1", "plot-1", "aside-1-hide", "plot-2-hide", "summary-1"],
	});
});

test("the row of the first page of a hidden slide carries the hidden pages of its slide name right after it, which the list indents under it, through Show slide, Duplicate hidden slide, Delete hidden slide and a drop", () => {
	const deck = deckOf([["1-a", ["intro-1", "plot-1", "plot-2", "plot-3-hide", "aside-1-hide", "aside-2-hide", "summary-1"]]]);
	const names = (change) => outcome(change).names;
	assert.deepEqual(moves.blockOf(deck, "aside-1-hide"), { kind: "hidden", start: 4, end: 5, slideName: "aside", indented: false });
	// A hidden page that the list indents, a hidden last step or a later page of a hidden slide,
	// carries its own page.
	assert.deepEqual(moves.blockOf(deck, "aside-2-hide"), { kind: "hidden", start: 5, end: 5, slideName: "aside", indented: true });
	assert.deepEqual(moves.blockOf(deck, "plot-3-hide"), { kind: "hidden", start: 3, end: 3, slideName: "plot", indented: true });
	assert.deepEqual(names(moves.showPage(deck, "aside-1-hide")), ["intro-1", "plot-1", "plot-2", "plot-3-hide", "aside-1", "aside-2", "summary-1"]);
	assert.deepEqual(names(moves.showPage(deck, "plot-3-hide")), ["intro-1", "plot-1", "plot-2", "plot-3", "aside-1-hide", "aside-2-hide", "summary-1"]);
	const copy = moves.duplicatePage(deck, "aside-1-hide");
	assert.deepEqual(copy.copies, [
		{ index: 6, name: "aside-new-1-hide", copyOf: "aside-1-hide" },
		{ index: 7, name: "aside-new-2-hide", copyOf: "aside-2-hide" },
	]);
	assert.deepEqual(copy.select, { index: 6 });
	assert.deepEqual(names(moves.deletePage(deck, "aside-1-hide")), ["intro-1", "plot-1", "plot-2", "plot-3-hide", "summary-1"]);
	assert.deepEqual(names(dropAt(deck, "aside-1-hide", 1, "left")), ["intro-1", "aside-1-hide", "aside-2-hide", "plot-1", "plot-2", "plot-3-hide", "summary-1"]);
	// A hidden page between two steps, whose next shown page is a step, is indented and carries its own page.
	const between = deckOf([["1-a", ["plot-1", "aside-1-hide", "aside-2-hide", "plot-2"]]]);
	assert.equal(moves.blockOf(between, "aside-1-hide").end, 1);
	assert.equal(moves.blockOf(between, "aside-1-hide").indented, true);
});

test("Rename slide renames the hidden pages of the slide name of the slide and keeps the others", () => {
	const deck = deckOf([["1-a", ["plot-1", "plot-2-hide", "plot-2", "aside-1-hide", "plot-3", "table-1"]]]);
	assert.deepEqual(outcome(moves.renameSlide(deck, "plot-1", "curve")).names, [
		"curve-1",
		"curve-2-hide",
		"curve-2",
		"aside-1-hide",
		"curve-3",
		"table-1",
	]);
});

test("Rename slide, Hide slide and Delete slide leave out the name of their own slide, and ask for a slide that joins or a link that the deck would no longer show", () => {
	assert.equal(moves.renameSlide(EXAMPLE, "table-1", "tables").asks, false);
	assert.equal(moves.hideSlide(EXAMPLE, "table-1").asks, false);
	assert.equal(moves.deleteSlide(EXAMPLE, "table-1").asks, false);
	assert.equal(moves.deleteStep(EXAMPLE, "plot-3").asks, false);

	const between = deckOf([["1-a", ["a-1", "x-1", "a2=a-1"]]]);
	assert.deepEqual(outcome(moves.hideSlide(between, "x-1")).warnings, ["joins"]);
	assert.deepEqual(outcome(moves.deleteSlide(between, "x-1")).renames, ["a-1>a-2"]);

	const linked = {
		...deckOf([
			["1-opening", EXAMPLE.sections[0].pages.map((page) => page.name)],
			["2-end", ["thanks-1"]],
		]),
		links: [
			{ target: "table-1", page: "thanks-1", file: "sections/2-end.drawio.xml" },
			{ target: "table-2", page: "summary-1", file: null, pageId: "summary-1" },
			{ target: "table-2", page: "table-1", file: null, pageId: "table-1" },
		],
	};
	const deleted = moves.deleteSlide(linked, "table-1");
	assert.deepEqual(outcome(deleted).warnings, ["links", "links"]);
	assert.equal(deleted.asks, true);
	assert.equal(
		deleted.warnings[0].text,
		'The slide "thanks-1" of 2-end.drawio.xml links to the slide "table-1", which the deck would no longer show.'
	);
	assert.equal(
		deleted.warnings[1].text,
		'The slide "summary-1" links to the slide "table-2", which the deck would no longer show.'
	);
	// The link of table-1 to table-2 leaves with both pages, so only a hide of table-2 names it.
	assert.deepEqual(
		moves.hideStep(linked, "table-2").warnings.map((warning) => warning.text),
		[
			'The slide "summary-1" links to the slide "table-2", which the deck would no longer show.',
			'The slide "table-1" links to the slide "table-2", which the deck would no longer show.',
		]
	);
	assert.deepEqual(outcome(moves.deleteSlide(linked, "plot-1")).warnings, []);
	// A page that the change hides takes its own links out of the deck as well.
	assert.deepEqual(
		moves.hideSlide(linked, "table-1").warnings.map((warning) => warning.text),
		[
			'The slide "thanks-1" of 2-end.drawio.xml links to the slide "table-1", which the deck would no longer show.',
			'The slide "summary-1" links to the slide "table-2", which the deck would no longer show.',
		]
	);
});

test("a change asks exactly when it gives a warning", () => {
	const warned = dropAt(EXAMPLE, "table-1", 5, "right");
	assert.deepEqual(outcome(warned).warnings, ["disappears"]);
	assert.equal(warned.asks, true);
	assert.equal(dropAt(EXAMPLE, "table-1", 1, "left").asks, false);
});

test("in a drawing without an outline a drop moves pages without renames, the right half gives no step, and the items that rename give nothing", () => {
	const template = deckOf([["", ["title-1", "title-and-body-1", "two-columns-1"]]], 0, { plain: true });
	const place = moves.placeAt(template, "two-columns-1", 1, "right");
	assert.deepEqual([place.level, place.needsName], ["slide", false]);
	assert.deepEqual(outcome(moves.drop(template, "two-columns-1", place, null)), {
		names: ["title-1", "two-columns-1", "title-and-body-1"],
		renames: [],
		warnings: [],
	});
	for (const item of ["hideSlide", "makeStepsOfSlideBefore"]) {
		assert.equal(moves[item](template, "two-columns-1"), null, item);
	}
	assert.equal(moves.renameSlide(template, "two-columns-1", "columns"), null);
	assert.deepEqual(outcome(moves.duplicateSlide(template, "title-1")).names, [
		"title-1",
		"title-new-1",
		"title-and-body-1",
		"two-columns-1",
	]);
	assert.deepEqual(outcome(moves.moveSlideDown(template, "title-1")).names, [
		"title-and-body-1",
		"title-1",
		"two-columns-1",
	]);
});

test("a deletion of every page of the file gives nothing, because draw.io would give the file a new page", () => {
	const one = deckOf([["1-a", ["plot-1", "plot-2"]]]);
	assert.equal(moves.deleteSlide(one, "plot-1"), null);
	assert.notEqual(moves.deleteStep(one, "plot-2"), null);
	const hiddenOnly = deckOf([["1-a", ["aside-1-hide"]]]);
	assert.equal(moves.deletePage(hiddenOnly, "aside-1-hide"), null);
});

test("the editor loads the script as a plain script whose global function finds the rules itself", () => {
	const source = ["slide-name-rules.js", "slide-moves.js"]
		.map((file) => fs.readFileSync(path.join(SLIDES, file), "utf8"))
		.join("\n");
	const editorMoves = new Function("module", `${source}\nreturn slideMoves;`)(undefined)();
	assert.deepEqual(
		outcome(editorMoves.drop(EXAMPLE, "table-1", { gap: 5, level: "step", slideName: "plot" }, null)),
		outcome(dropAt(EXAMPLE, "table-1", 5, "right"))
	);
});

/** The ids of the pages after the moves of a change, each as movePages of draw.io runs it. */
function idsAfterMoves(deck, change) {
	let ids = deck.sections[deck.current].pages.map((page) => page.id);
	for (const { start, end, index } of change.moves) {
		const moved = ids.slice(start, end + 1);
		const rest = [...ids.slice(0, start), ...ids.slice(end + 1)];
		ids = [...rest.slice(0, index), ...moved, ...rest.slice(index)];
	}
	return ids;
}

test("the blocks of selected rows come in the order of the drawing, without the rows that a selected slide carries", () => {
	assert.deepEqual(
		moves.rowBlocks(EXAMPLE, ["summary-1", "plot-3", "aside-1-hide", "plot-1", "missing"]).map((block) => [block.id, block.kind, block.start, block.end]),
		[
			["plot-1", "slide", 1, 4],
			["summary-1", "slide", 7, 7],
		]
	);
	assert.deepEqual(
		moves.rowBlocks(EXAMPLE, ["plot-3", "plot-2"]).map((block) => [block.id, block.kind]),
		[
			["plot-2", "step"],
			["plot-3", "step"],
		]
	);
});

test("Delete, Hide, Show and Duplicate of several selected rows act on each row, and on one row give the change of its own item", () => {
	assert.deepEqual(
		{ ...outcome(moves.deleteRows(EXAMPLE, ["table-1", "intro-1"])), removals: moves.deleteRows(EXAMPLE, ["table-1", "intro-1"]).removals },
		{
			names: ["plot-1", "plot-2", "aside-1-hide", "plot-3", "summary-1"],
			renames: [],
			warnings: [],
			removals: ["intro-1", "table-1", "table-2"],
		}
	);
	assert.deepEqual(outcome(moves.hideRows(EXAMPLE, ["intro-1", "plot-3", "aside-1-hide"])), {
		names: ["intro-1-hide", "plot-1", "plot-2", "aside-1-hide", "plot-3-hide", "table-1", "table-2", "summary-1"],
		renames: ["intro-1>intro-1-hide", "plot-3>plot-3-hide"],
		warnings: [],
	});
	assert.equal(moves.hideRows(EXAMPLE, ["aside-1-hide"]), null);
	assert.equal(moves.showRows(EXAMPLE, ["intro-1", "plot-1"]), null);
	const hidden = deckOf([["1-a", ["intro-1-hide", "plot-1", "aside-1-hide", "summary-1"]]]);
	assert.deepEqual(outcome(moves.showRows(hidden, ["intro-1-hide", "aside-1-hide", "plot-1"])), {
		names: ["intro-1", "plot-1", "aside-1", "summary-1"],
		renames: ["intro-1-hide>intro-1", "aside-1-hide>aside-1"],
		warnings: [],
	});

	const duplicated = moves.duplicateRows(EXAMPLE, ["table-1", "intro-1", "plot-2"]);
	assert.deepEqual(outcome(duplicated), {
		names: ["intro-1", "intro-new-1", "plot-1", "plot-2", "plot-3", "aside-1-hide", "plot-4", "table-1", "table-2", "table-new-1", "table-new-2", "summary-1"],
		renames: ["plot-3>plot-4"],
		warnings: [],
	});
	assert.deepEqual(duplicated.copies, [
		{ index: 1, name: "intro-new-1", copyOf: "intro-1" },
		{ index: 4, name: "plot-3", copyOf: "plot-2" },
		{ index: 9, name: "table-new-1", copyOf: "table-1" },
		{ index: 10, name: "table-new-2", copyOf: "table-2" },
	]);
	assert.deepEqual(duplicated.select, { index: 1 });

	const one = [
		["deleteRows", "deleteSlide", "table-1"],
		["deleteRows", "deleteStep", "plot-3"],
		["hideRows", "hideSlide", "table-1"],
		["hideRows", "hideStep", "plot-2"],
		["showRows", "showPage", "aside-1-hide"],
		["duplicateRows", "duplicateSlide", "table-1"],
		["duplicateRows", "duplicateStep", "plot-2"],
		["duplicateRows", "duplicatePage", "aside-1-hide"],
	];
	for (const [several, single, id] of one) {
		assert.deepEqual(moves[several](EXAMPLE, [id]), moves[single](EXAMPLE, id), `${several} of ${id}`);
	}
});

test("Delete of several selected rows gives nothing when they hold every page of the file, and names the links to the pages it removes", () => {
	const two = deckOf([["1-a", ["intro-1", "plot-1"]]]);
	assert.equal(moves.deleteRows(two, ["intro-1", "plot-1"]), null);
	const linked = {
		...EXAMPLE,
		links: [{ target: "table-1", page: "summary-1", file: null, pageId: "summary-1" }],
	};
	assert.deepEqual(outcome(moves.deleteRows(linked, ["intro-1", "table-1"])).warnings, ["links"]);
	assert.deepEqual(outcome(moves.deleteRows(linked, ["summary-1", "table-1"])).warnings, []);
});

test("a drop of several selected rows puts their pages at the place in the order of the drawing, with moves of draw.io that give that order", () => {
	const rows = [
		// intro and table as slides after summary.
		[["intro-1", "table-1"], 8, "left", "2 rows as slides after Summary", ["plot-1", "plot-2", "aside-1-hide", "plot-3", "summary-1", "intro-1", "table-1", "table-2"]],
		// intro and table as slides between plot and summary.
		[["table-1", "intro-1"], 7, "left", "2 rows as slides after Plot", ["plot-1", "plot-2", "aside-1-hide", "plot-3", "intro-1", "table-1", "table-2", "summary-1"]],
		// intro and summary as steps of table, after table-2.
		[["intro-1", "summary-1"], 7, "right", "2 rows as steps of Table", ["plot-1", "plot-2", "aside-1-hide", "plot-3", "table-1", "table-2", "table-3", "table-4"]],
		// The steps plot-2 and plot-3 as one new slide, first.
		[["plot-2", "plot-3"], 0, "left", "2 rows as slides, first", ["plot-new-1", "plot-new-2", "intro-1", "plot-1", "aside-1-hide", "table-1", "table-2", "summary-1"]],
	];
	for (const [ids, gap, side, label, names] of rows) {
		const place = moves.placeAtRows(EXAMPLE, ids, gap, side);
		assert.equal(place.label, label, label);
		const name = place.needsName ? moves.newSlideName(EXAMPLE, "plot") : null;
		const change = moves.dropRows(EXAMPLE, ids, place, name);
		assert.deepEqual(change.pages.map((page) => page.name), names, label);
		assert.deepEqual(idsAfterMoves(EXAMPLE, change), change.pages.map((page) => page.id), label);
		assert.deepEqual(change.select, { id: ids[0] }, label);
	}

	const stepPlace = moves.placeAtRows(EXAMPLE, ["intro-1", "summary-1"], 7, "right");
	assert.deepEqual(stepPlace.slideIds, ["table-1", "table-2"]);
	assert.deepEqual(moves.dropRows(EXAMPLE, ["intro-1", "summary-1"], stepPlace, null).warnings.map((warning) => warning.kind), ["disappears", "disappears"]);
});

test("a drop of several selected rows gives no place inside a selected row or where nothing changes, and its selected steps need the name of a new slide at a slide place", () => {
	assert.equal(moves.placeAtRows(EXAMPLE, ["plot-1", "summary-1"], 3, "left"), null);
	assert.equal(moves.placeAtRows(EXAMPLE, ["intro-1", "plot-1"], 0, "left"), null);
	assert.equal(moves.placeAtRows(EXAMPLE, ["intro-1", "plot-1"], 5, "left"), null);

	const place = moves.placeAtRows(EXAMPLE, ["plot-3", "table-1"], 8, "left");
	assert.deepEqual([place.level, place.needsName], ["slide", true]);
	assert.equal(moves.dropRows(EXAMPLE, ["plot-3", "table-1"], place, null), null);
	assert.deepEqual(moves.dropRows(EXAMPLE, ["plot-3", "table-1"], place, "extra").pages.map((page) => page.name), [
		"intro-1", "plot-1", "plot-2", "aside-1-hide", "summary-1", "extra-1", "table-1", "table-2",
	]);

	const one = moves.placeAtRows(EXAMPLE, ["table-1"], 1, "left");
	assert.deepEqual(one, moves.placeAt(EXAMPLE, "table-1", 1, "left"));
	assert.deepEqual(moves.dropRows(EXAMPLE, ["table-1"], one, null), moves.drop(EXAMPLE, "table-1", one, null));
});

test("in a drawing without an outline, a drop of several selected rows moves their pages without renames, and Hide and Show of them give nothing", () => {
	const template = deckOf([["", ["title-1", "title-and-body-1", "two-columns-1"]]], 0, { plain: true });
	const place = moves.placeAtRows(template, ["title-1", "title-and-body-1"], 3, "right");
	assert.deepEqual([place.level, place.needsName], ["slide", false]);
	assert.deepEqual(outcome(moves.dropRows(template, ["title-1", "title-and-body-1"], place, null)), {
		names: ["two-columns-1", "title-1", "title-and-body-1"],
		renames: [],
		warnings: [],
	});
	assert.equal(moves.hideRows(template, ["title-1", "two-columns-1"]), null);
	assert.equal(moves.showRows(template, ["title-1", "two-columns-1"]), null);
});
