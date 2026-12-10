// The rules of the page names of slide-name-rules.js, as the build reads them through deckFiles.ts
// and as the editor runs the script, which give one table of page names the same numbers and the
// same warnings.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const { loadTsModule } = require("../loadTsModule");
const { extensionRoot } = require("./deckHelpers");

const files = loadTsModule("deck/deckFiles.ts");
const { nameRules } = loadTsModule("deck/slideNameRules.ts");

/** The rules as the editor runs the script: a plain script whose function is global. */
const editorRules = new Function(
	fs.readFileSync(
		path.join(extensionRoot, "drawio-custom-plugins", "slides", "slide-name-rules.js"),
		"utf8"
	) + "\nreturn slideNameRules;"
)()();

/** A page of the section, as `readPagesOfText` gives it, with the name alone. */
function deckPage(sectionName, pageName) {
	return {
		section: 0,
		sectionName,
		position: 0,
		id: pageName,
		pageName,
		...files.splitStep(pageName),
		diagram: "",
		source: "",
	};
}

/**
 * The slide number and the labels of each shown page of the sections, each a section name and its
 * page names, through deckFiles.ts as the build numbers them.
 */
function buildLabels(sections) {
	const pages = files.shownPages(
		sections.flatMap(([sectionName, names]) =>
			names.map((name) => deckPage(sectionName, name))
		)
	);
	const { numbers, total: everything } = files.numberSlides(pages);
	const total = files.mainTotal(pages);
	const backups = files.backupPages(pages);
	return pages.map((page, index) => [
		page.pageName,
		nameRules.fillNumbers(
			"%slide%/%slides%",
			nameRules.numberLabels(
				numbers[index],
				total,
				everything,
				backups[index]
			)
		),
	]);
}

/** The same through the script alone, on plain strings, as a plugin of the editor numbers them. */
function editorLabels(sections) {
	const shown = sections.flatMap(([sectionName, names]) =>
		names
			.filter((name) => !editorRules.isHidden(name))
			.map((name) => ({
				name,
				section: sectionName,
				slide: editorRules.splitStep(name).name,
			}))
	);
	const backups = editorRules.backupFlags(
		shown.map((page) => page.section),
		shown.map((page) => page.slide)
	);
	const { numbers, total: everything } = editorRules.numberSlides(
		shown.map((page) => page.slide)
	);
	const total = editorRules.mainTotal(numbers, backups);
	return shown.map((page, index) => [
		page.name,
		editorRules.fillNumbers(
			"%slide%/%slides%",
			editorRules.numberLabels(numbers[index], total, everything, backups[index])
		),
	]);
}

const DECK = [
	["opening", ["title-slide", "outline-1"]],
	["results", ["outline-2", "plot-1", "plot-1-hide", "plot-2", "aside-1-hide", "table-1"]],
	["backup-slides", ["proof-1", "proof-2", "data-1"]],
];

test("a name without a step, the steps of a slide across two files, a hidden page and the backup slides number alike in the build and in the editor", () => {
	const expected = [
		["title-slide", "1/4"],
		["outline-1", "2/4"],
		["outline-2", "2/4"],
		["plot-1", "3/4"],
		["plot-2", "3/4"],
		["table-1", "4/4"],
		["proof-1", "5/4-6"],
		["proof-2", "5/4-6"],
		["data-1", "6/4-6"],
	];
	assert.deepEqual(buildLabels(DECK), expected);
	assert.deepEqual(editorLabels(DECK), expected);
});

test("the backup slides of the guide read 41/40-54 to 54/40-54", () => {
	const talk = Array.from({ length: 40 }, (_unused, index) => `slide${index + 1}-1`);
	const backup = Array.from({ length: 14 }, (_unused, index) => `extra${index + 1}-1`);
	const labels = editorLabels([
		["talk", talk],
		["backup-slides", backup],
	]).map(([, label]) => label);
	assert.equal(labels[19], "20/40");
	assert.equal(labels[40], "41/40-54");
	assert.equal(labels[53], "54/40-54");
	assert.deepEqual(
		buildLabels([
			["talk", talk],
			["backup-slides", backup],
		]).map(([, label]) => label),
		labels
	);
});

test("a page whose slide name contains backup-slides starts the backup slides of a deck in one file, and a hidden one starts none", () => {
	const deck = [
		[
			"slides",
			[
				"title-slide",
				"plot-1",
				"plot-2",
				"other-backup-slides-1-hide",
				"thank-you-1",
				"section-backup-slides-1",
				"proof-1",
				"proof-2",
				"data-1",
			],
		],
	];
	const expected = [
		["title-slide", "1/3"],
		["plot-1", "2/3"],
		["plot-2", "2/3"],
		["thank-you-1", "3/3"],
		["section-backup-slides-1", "4/3-6"],
		["proof-1", "5/3-6"],
		["proof-2", "5/3-6"],
		["data-1", "6/3-6"],
	];
	assert.deepEqual(buildLabels(deck), expected);
	assert.deepEqual(editorLabels(deck), expected);
	const numbered = editorRules.numberDeck(
		deck.map(([name, pages]) => ({ name, pages: pages.map((pageName) => ({ name: pageName })) }))
	);
	assert.deepEqual([numbered.total, numbered.everything], [3, 6]);
	assert.deepEqual(
		numbered.sections[0].pages.map((page) => page.backup),
		[false, false, false, false, false, true, true, true, true]
	);
	assert.equal(numbered.sections[0].backup, false);
	const outline = files.deckOutline(
		files.shownPages(deck[0][1].map((name) => deckPage("slides", name)))
	);
	assert.deepEqual(
		outline[0].slides.map((slide) => [slide.number, slide.isBackup]),
		[[1, false], [2, false], [3, false], [4, true], [5, true], [6, true]]
	);
});

test("the backup slides that a page starts end with its section file", () => {
	const deck = [
		["results", ["plot-1", "backup-slides-1", "proof-1"]],
		["closing", ["thank-you-1"]],
	];
	const expected = [
		["plot-1", "1/2"],
		["backup-slides-1", "2/2-4"],
		["proof-1", "3/2-4"],
		["thank-you-1", "4/2"],
	];
	assert.deepEqual(buildLabels(deck), expected);
	assert.deepEqual(editorLabels(deck), expected);
});

test("the script splits a step, hides a page, finds a backup section and gives a title as deckFiles.ts does", () => {
	for (const name of ["point-wise-probability-2", "title-slide", "a-12", "-3", "x-1-hide"]) {
		assert.deepEqual(editorRules.splitStep(name), files.splitStep(name));
	}
	assert.deepEqual(editorRules.splitStep("x-1-hide"), { name: "x-1-hide", step: 1 });
	assert.equal(editorRules.isHidden("x-1-hide"), true);
	assert.equal(editorRules.isHidden("hide-1"), false);
	assert.equal(editorRules.hiddenName("plot-2"), "plot-2-hide");
	assert.equal(editorRules.hiddenName("plot-2-hide"), "plot-2-hide");
	assert.equal(editorRules.isBackupSection("backup-slides"), true);
	assert.equal(editorRules.isBackupSection("results"), false);
	assert.equal(editorRules.titleOf("point-wise-probability"), "Point wise probability");
	assert.equal(files.titleOf("point-wise-probability"), "Point wise probability");
});

test("the labels fill each token of a text and leave the rest of it", () => {
	const labels = editorRules.numberLabels(41, 40, 54, true);
	assert.deepEqual(labels, { slide: "41", slides: "40-54" });
	assert.equal(
		editorRules.fillNumbers("%slide% of %slides%, %slide%", labels),
		"41 of 40-54, 41"
	);
	assert.equal(editorRules.fillNumbers("%slide", labels), "%slide");
});

test("numberDeck gives each page of a deck the number and the labels of the build, its place in its slide, and none to a hidden page", () => {
	const numbered = editorRules.numberDeck(
		DECK.map(([name, pages]) => ({
			name,
			pages: pages.map((pageName) => ({ id: `id-${pageName}`, name: pageName })),
		}))
	);
	assert.deepEqual(
		{ total: numbered.total, everything: numbered.everything },
		{ total: 4, everything: 6 }
	);
	const shown = numbered.sections
		.flatMap((section) => section.pages)
		.filter((entry) => !entry.hidden)
		.map((entry) => [entry.name, editorRules.fillNumbers("%slide%/%slides%", entry.labels)]);
	assert.deepEqual(shown, buildLabels(DECK));
	assert.deepEqual(nameRules.numberDeck(DECK.map(([name, pages]) => ({
		name,
		pages: pages.map((pageName) => ({ name: pageName })),
	}))).total, 4);

	const results = numbered.sections[1].pages;
	assert.deepEqual(
		results.map(({ name, number, starts, stepIndex, stepCount }) => [
			name,
			number,
			starts,
			stepIndex,
			stepCount,
		]),
		[
			["outline-2", 2, false, 2, 2],
			["plot-1", 3, true, 1, 2],
			["plot-1-hide", null, false, 0, 0],
			["plot-2", 3, false, 2, 2],
			["aside-1-hide", null, false, 0, 0],
			["table-1", 4, true, 1, 1],
		]
	);
	assert.equal(results[2].labels, null);
	assert.equal(results[0].id, "id-outline-2");
	assert.deepEqual(numbered.sections.map((section) => section.backup), [false, false, true]);
	assert.deepEqual(numbered.sections[2].pages[0].labels, { slide: "5", slides: "4-6" });
	assert.deepEqual(editorRules.numberDeck([]), { total: 0, everything: 0, sections: [] });
});

/**
 * The page names of one section file, in order, with the names that start two slides and the
 * slides whose steps do not run 1, 2, 3, as the build warns about them.
 */
const NAME_CHECKS = [
	[["plot-1", "plot-2-hide", "plot-3"], [], [{ number: 1, name: "plot", steps: [1, 3] }]],
	[["results-2024", "summary"], [], [{ number: 1, name: "results", steps: [2024] }]],
	[
		["plot-1", "aside-1", "plot-2"],
		[{ name: "plot", numbers: [1, 3] }],
		[{ number: 3, name: "plot", steps: [2] }],
	],
	[["plot-1", "plot-2", "plot-1"], [], [{ number: 1, name: "plot", steps: [1, 2, 1] }]],
	[["plot-1", "plot-3", "plot-2"], [], [{ number: 1, name: "plot", steps: [1, 3, 2] }]],
	[["plot", "plot-2"], [], []],
	[["x-1", "y-1", "x-2", "z-2", "z-1"], [{ name: "x", numbers: [1, 3] }], [
		{ number: 3, name: "x", steps: [2] },
		{ number: 4, name: "z", steps: [2, 1] },
	]],
];

test("the build and the editor find the same names that start two slides and the same steps out of order, on the shown pages alone", () => {
	for (const [names, repeated, problems] of NAME_CHECKS) {
		const pages = files.shownPages(names.map((name) => deckPage("results", name)));
		assert.deepEqual(
			[...files.repeatedNames(pages)],
			repeated.map(({ name, numbers }) => [name, numbers]),
			names.join(", ")
		);
		assert.deepEqual(files.stepProblems(pages), problems, names.join(", "));

		const shown = names.filter((name) => !editorRules.isHidden(name)).map(editorRules.splitStep);
		const slideNames = shown.map((split) => split.name);
		assert.deepEqual(editorRules.repeatedNames(slideNames), repeated, names.join(", "));
		assert.deepEqual(
			editorRules.stepProblems(slideNames, shown.map((split) => split.step)),
			problems,
			names.join(", ")
		);
	}
	assert.deepEqual(editorRules.repeatedNames([]), []);
	assert.deepEqual(editorRules.stepProblems([], []), []);
	assert.deepEqual(editorRules.repeatedNames(["__proto__", "a", "__proto__"]), [
		{ name: "__proto__", numbers: [1, 3] },
	]);
});
