// The slide numbers that the editor of a section file draws from the outline of the saved deck, the
// place of the current page that it sends, and the dialog of an image of the current page, through
// the plugins slide-name-rules.js, deck-numbering.js and slide-numbers.plugin.js in the draw.io
// editor of the submodule, driven headless through the browser of the build.
const assert = require("node:assert/strict");
const { after, test } = require("node:test");
const { loadTsModule } = require("../loadTsModule");
const { page, drawing } = require("./deckHelpers");
const { serveEditor, openerBridge, editorAddress, slidePlugins, loadEditor } = require("./editorServer");

const browser = loadTsModule("deck/deckBrowser.ts");

const browserStarts = browser.launchBrowser().then(
	(launched) => launched,
	() => undefined
);

after(async () => {
	await (await browserStarts)?.close();
});

const TOKENS = "%slide%/%slides%";

/** The cells of a page: a label that holds the tokens and a label that holds none. */
function cells(name) {
	return (
		`<mxCell id="number-${name}" value="${TOKENS}" style="text;html=1;" vertex="1" parent="1">` +
		'<mxGeometry x="1600" y="1000" width="300" height="60" as="geometry" /></mxCell>' +
		`<mxCell id="plain-${name}" value="Plain words" style="text;html=1;" vertex="1" parent="1">` +
		'<mxGeometry x="100" y="100" width="300" height="60" as="geometry" /></mxCell>'
	);
}

/** The section file of the editor: two steps of a slide, a hidden page and a page that the saved file lacks. */
const FILE = drawing(
	page("plot-1", cells("plot-1")),
	page("plot-2", cells("plot-2")),
	page("aside-1-hide", cells("aside-1-hide")),
	page("new-1", cells("new-1"))
);

const SAVED_RESULTS = ["plot-1", "plot-2", "aside-1-hide"];

/** An outline of the version whose sections are each a file, a number, a name and page names. */
function outline(version, currentFile, sections, unsaved = []) {
	return {
		version,
		currentFile,
		sections: sections.map(([file, number, name, pages]) => ({
			file,
			number,
			name,
			pages: pages.map((pageName) => ({ id: pageName, name: pageName })),
		})),
		unsaved,
	};
}

/** The deck of three files whose second file the editor holds, and where plot-1 is slide 3 of 3. */
const DECK = outline(1, "sections/2-results.drawio.xml", [
	["sections/1-opening.drawio.xml", 1, "opening", ["title-1", "outline-1"]],
	["sections/2-results.drawio.xml", 2, "results", SAVED_RESULTS],
	["sections/3-backup-slides.drawio.xml", 3, "backup-slides", ["proof-1"]],
]);

/**
 * Opens the editor with the plugins of the numbers, and returns the page, with the events that the
 * plugins send in `window.sent`, the autosaves of draw.io counted in `window.autosaves`, the
 * images that Copy as Image would write in `window.copied`, and the arguments of the exports of
 * draw.io to PNG and SVG in `window.exported`.
 */
async function openEditor(launched, baseUrl) {
	const editorPage = await launched.newPage({ viewport: { width: 1400, height: 900 } });
	await editorPage.addInitScript(openerBridge);
	await loadEditor(editorPage, async () => {
		await editorPage.goto(editorAddress(baseUrl));
		await editorPage.waitForFunction(() => typeof window.Draw === "object" && window.Draw.loadPlugin);
		await editorPage.evaluate(() => {
			// The clipboard of the headless browser is out of reach, so Copy as Image records the image
			// that it would copy.
			window.copied = [];
			// The exports of draw.io to PNG and SVG record their arguments in place of a download.
			window.exported = [];
			EditorUi.prototype.exportImage = function () {
				window.exported.push(["image", ...arguments]);
			};
			EditorUi.prototype.exportSvg = function () {
				window.exported.push(["svg", ...arguments]);
			};
			EditorUi.prototype.copyImage = function (cells) {
				window.copied.push(
					mxUtils.getXml(
						this.editor.graph.getSvg(null, null, null, null, null, null, null, null, null,
							null, null, null, null, cells.length > 0 ? cells : null)
					)
				);
			};
		});
		for (const plugin of slidePlugins(["slide-name-rules.js", "deck-numbering.js", "slide-numbers.plugin.js"])) {
			await editorPage.addScriptTag({ url: `${baseUrl}/slides/${plugin}` });
		}
		await editorPage.addScriptTag({
			content:
				"Draw.loadPlugin(function (ui) { window.testUi = ui; window.loads = 0;" +
				" ui.addListener('embedLoaded', function () { window.loads++; }); });",
		});
		await editorPage.waitForFunction(() => window.testUi !== undefined);
	});
	return editorPage;
}

/** Sends the outline as the extension does, and waits until the plugins have numbered it. */
async function sendOutline(editorPage, given) {
	await editorPage.evaluate((value) => {
		window.toEditor({ action: "drawSlidesCodeDeckOutline", outline: value });
	}, given);
	await editorPage.waitForFunction(
		(version) => deckNumbering() !== null && deckNumbering().version >= version,
		given.version
	);
}

/** Loads the file through the action load of the embed protocol, as the extension does. */
async function load(editorPage, file) {
	const loads = await editorPage.evaluate(() => window.loads);
	await editorPage.evaluate((xml) => {
		window.toEditor({ action: "load", xml, autosave: 1 });
	}, file);
	await editorPage.waitForFunction((count) => window.loads > count, loads);
	await editorPage.evaluate(() => {
		// draw.io in embed mode shows its page after the handshake with its opener, which the test
		// leaves out.
		for (const element of [document.body, ...document.body.children]) {
			element.style.visibility = "visible";
		}
	});
}

/** The text that the label of the number cell of the current page draws, and its value in the model. */
function numberLabel(editorPage) {
	return editorPage.evaluate(() => {
		const ui = window.testUi;
		const graph = ui.editor.graph;
		const cell = graph.getModel().getCell(`number-${ui.currentPage.getName()}`);
		return {
			drawn: graph.view.getState(cell).text.value,
			label: graph.getLabel(cell),
			value: graph.getModel().getValue(cell),
		};
	});
}

function selectPage(editorPage, name) {
	return editorPage.evaluate((pageName) => {
		const ui = window.testUi;
		ui.selectPage(ui.pages.find((candidate) => candidate.getName() === pageName));
	}, name);
}

/** The last place of the current page that the plugin has sent. */
function lastPosition(editorPage) {
	return editorPage.evaluate(
		() =>
			window.sent.filter((event) => event.event === "drawSlidesCodeSlidePosition").pop()
				?.position
	);
}

/** The SVG of the current page that the graph of the editor draws for an image. */
function pageSvg(editorPage) {
	return editorPage.evaluate(() => mxUtils.getXml(window.testUi.editor.graph.getSvg()));
}

/** Sends the phase of the choice of an export, and returns the answer of the plugin to `choose` once it has come. */
async function askExport(editorPage, phase, actionId) {
	await editorPage.evaluate(
		([givenPhase, id]) => {
			window.toEditor({ action: "drawSlidesCodeExportNumbers", phase: givenPhase, actionId: id });
		},
		[phase, actionId]
	);
}

function exportAnswer(editorPage, actionId) {
	return editorPage
		.waitForFunction(
			(id) =>
				window.sent.find(
					(event) =>
						event.event === "drawSlidesCodeExportNumbers" && event.message.actionId === id
				),
			actionId
		)
		.then((handle) => handle.jsonValue());
}

/** The choices of the open dialog of the slide number, in their order. */
function dialogChoices(editorPage) {
	return editorPage
		.locator("[data-slide-number-dialog] button")
		.evaluateAll((buttons) => buttons.map((button) => button.getAttribute("data-choice")));
}

async function withEditor(t, run) {
	const launched = await browserStarts;
	if (launched === undefined) {
		t.skip("no headless browser starts on this machine");
		return;
	}
	const server = await serveEditor();
	t.after(() => server.close());
	const editorPage = await openEditor(launched, `http://127.0.0.1:${server.address().port}`);
	t.after(() => editorPage.close());
	await run(editorPage);
}

test("the editor draws the numbers of the saved deck in place of the tokens, while the file, the labels and the measured size keep the tokens", async (t) => {
	await withEditor(t, async (editorPage) => {
		// The outline reaches the editor before the drawing of the load, as at the event init.
		await sendOutline(editorPage, DECK);
		await load(editorPage, FILE);
		assert.deepEqual(await numberLabel(editorPage), {
			drawn: "3/3",
			label: TOKENS,
			value: TOKENS,
		});

		const fileData = () => editorPage.evaluate(() => window.testUi.getFileData(true));
		const before = await fileData();
		const autosaves = await editorPage.evaluate(() => window.autosaves);
		const size = () =>
			editorPage.evaluate(() => {
				const graph = window.testUi.editor.graph;
				const preferred = graph.getPreferredSizeForCell(graph.getModel().getCell("number-plot-1"));
				return [preferred.width, preferred.height];
			});
		const measured = await size();

		// A deck in which the saved file lacks the pages of the editor draws the tokens.
		await sendOutline(
			editorPage,
			outline(2, "sections/2-results.drawio.xml", [
				["sections/2-results.drawio.xml", 2, "results", ["other-1"]],
			])
		);
		assert.equal((await numberLabel(editorPage)).drawn, TOKENS);
		assert.deepEqual(await size(), measured);

		await sendOutline(editorPage, { ...DECK, version: 3, unsaved: ["sections/1-opening.drawio.xml"] });
		assert.equal((await numberLabel(editorPage)).drawn, "3/3");
		assert.equal(await fileData(), before);
		// draw.io posts an autosave in the task of a change of the model, so the wait is the means
		// of a check that no change follows in a later task.
		await new Promise((resolve) => setTimeout(resolve, 300));
		assert.equal(await editorPage.evaluate(() => window.autosaves), autosaves);

		await selectPage(editorPage, "plot-2");
		assert.equal((await numberLabel(editorPage)).drawn, "3/3");
		await selectPage(editorPage, "aside-1-hide");
		assert.equal((await numberLabel(editorPage)).drawn, TOKENS);
		await selectPage(editorPage, "new-1");
		assert.equal((await numberLabel(editorPage)).drawn, TOKENS);

		// The editor holds a backup section after 40 slides of the talk.
		const talk = Array.from({ length: 40 }, (_unused, index) => `slide${index + 1}-1`);
		const extras = Array.from({ length: 13 }, (_unused, index) => `extra${index + 1}-1`);
		const backupDeck = outline(4, "sections/2-backup-slides.drawio.xml", [
			["sections/1-talk.drawio.xml", 1, "talk", talk],
			["sections/2-backup-slides.drawio.xml", 2, "backup-slides", [...SAVED_RESULTS, ...extras]],
		]);
		await selectPage(editorPage, "plot-2");
		await sendOutline(editorPage, backupDeck);
		assert.equal((await numberLabel(editorPage)).drawn, "41/40-54");

		// An outline of a lower version changes nothing, and the plugins handle it in the task of the
		// message.
		await editorPage.evaluate((value) => {
			window.toEditor({ action: "drawSlidesCodeDeckOutline", outline: value });
		}, DECK);
		assert.equal(await editorPage.evaluate(() => deckNumbering().version), 4);
		assert.equal((await numberLabel(editorPage)).drawn, "41/40-54");

		const after = await fileData();
		assert.equal(after.split(TOKENS).length - 1, 4);
		assert.doesNotMatch(after, /41\/40-54|3\/3/);
	});
});

test("a drawing without an outline draws the tokens and sends no place", async (t) => {
	await withEditor(t, async (editorPage) => {
		await load(editorPage, FILE);
		assert.equal((await numberLabel(editorPage)).drawn, TOKENS);
		assert.equal(await lastPosition(editorPage), undefined);
	});
});

test("the editor sends the place of the current page in the saved deck after an outline and after a switch of pages", async (t) => {
	await withEditor(t, async (editorPage) => {
		await load(editorPage, FILE);
		await sendOutline(editorPage, { ...DECK, unsaved: ["sections/2-results.drawio.xml"] });
		const section = { number: 2, name: "results" };
		const unsaved = ["sections/2-results.drawio.xml"];
		assert.deepEqual(await lastPosition(editorPage), {
			saved: true,
			hidden: false,
			slide: "3",
			slides: "3",
			backup: false,
			step: 1,
			steps: 2,
			section,
			unsaved,
		});
		await selectPage(editorPage, "plot-2");
		assert.equal((await lastPosition(editorPage)).step, 2);
		await selectPage(editorPage, "aside-1-hide");
		assert.deepEqual(await lastPosition(editorPage), {
			saved: true,
			hidden: true,
			slide: null,
			slides: null,
			backup: false,
			step: 0,
			steps: 0,
			section,
			unsaved,
		});
		await selectPage(editorPage, "new-1");
		assert.equal((await lastPosition(editorPage)).saved, false);

		await sendOutline(editorPage, {
			version: 2,
			currentFile: DECK.currentFile,
			sections: [],
			unsaved: [],
			problem: "two section files of number 2",
		});
		assert.equal((await lastPosition(editorPage)).problem, "two section files of number 2");
		assert.equal((await numberLabel(editorPage)).drawn, TOKENS);
	});
});

test("an export of the current page asks whether the image shows the numbers, the placeholders or nothing, with the last choice first", async (t) => {
	await withEditor(t, async (editorPage) => {
		await load(editorPage, FILE);
		await sendOutline(editorPage, DECK);

		await askExport(editorPage, "choose", "first");
		assert.deepEqual(await dialogChoices(editorPage), ["numbers", "placeholders", "nothing", "cancel"]);
		await editorPage.locator('[data-slide-number-dialog] button[data-choice="placeholders"]').click();
		assert.equal((await exportAnswer(editorPage, "first")).choice, "placeholders");
		assert.equal(await editorPage.locator("[data-slide-number-dialog]").count(), 0);
		let svg = await pageSvg(editorPage);
		assert.match(svg, /%slide%\/%slides%/);
		assert.doesNotMatch(svg, /3\/3/);
		assert.equal((await numberLabel(editorPage)).drawn, "3/3");
		await askExport(editorPage, "end", "first-end");
		await editorPage.waitForFunction(() => !window.testUi.editor.graph.getSvg().outerHTML.includes("%slide%"));
		assert.match(await pageSvg(editorPage), /3\/3/);

		await askExport(editorPage, "choose", "second");
		assert.deepEqual(await dialogChoices(editorPage), ["placeholders", "numbers", "nothing", "cancel"]);
		await editorPage.locator('[data-slide-number-dialog] button[data-choice="nothing"]').click();
		assert.equal((await exportAnswer(editorPage, "second")).choice, "nothing");
		svg = await pageSvg(editorPage);
		assert.doesNotMatch(svg, /%slide|3\/3/);
		assert.match(svg, /Plain words/);
		await askExport(editorPage, "end", "second-end");

		await askExport(editorPage, "choose", "third");
		assert.deepEqual(await dialogChoices(editorPage), ["nothing", "numbers", "placeholders", "cancel"]);
		await editorPage.locator('[data-slide-number-dialog] button[data-choice="cancel"]').click();
		assert.equal((await exportAnswer(editorPage, "third")).choice, null);
		assert.match(await pageSvg(editorPage), /3\/3/);

		// A page that draws no number, here a hidden page, exports without a dialog.
		await selectPage(editorPage, "aside-1-hide");
		await askExport(editorPage, "choose", "fourth");
		assert.equal((await exportAnswer(editorPage, "fourth")).choice, "none");
		assert.equal(await editorPage.locator("[data-slide-number-dialog]").count(), 0);
	});
});

test("Copy as Image of a page that draws a number asks first, and a selection without a number copies at once", async (t) => {
	await withEditor(t, async (editorPage) => {
		await load(editorPage, FILE);
		await sendOutline(editorPage, DECK);
		const copyAsImage = () =>
			editorPage.evaluate(() => window.testUi.actions.get("copyAsImage").funct());

		await copyAsImage();
		assert.deepEqual(await editorPage.evaluate(() => window.copied.length), 0);
		await editorPage.locator('[data-slide-number-dialog] button[data-choice="placeholders"]').click();
		const copied = await editorPage.evaluate(() => window.copied);
		assert.equal(copied.length, 1);
		assert.match(copied[0], /%slide%\/%slides%/);
		assert.equal((await numberLabel(editorPage)).drawn, "3/3");
		assert.match(await pageSvg(editorPage), /3\/3/);

		await editorPage.evaluate(() => {
			const graph = window.testUi.editor.graph;
			graph.setSelectionCell(graph.getModel().getCell("plain-plot-1"));
		});
		await copyAsImage();
		assert.equal(await editorPage.locator("[data-slide-number-dialog]").count(), 0);
		assert.equal(await editorPage.evaluate(() => window.copied.length), 2);
	});
});

test("the command Convert arms the placeholders without a dialog, and the editor draws the numbers again after the end", async (t) => {
	await withEditor(t, async (editorPage) => {
		await load(editorPage, FILE);
		await sendOutline(editorPage, DECK);
		await editorPage.evaluate(() =>
			window.toEditor({ action: "drawSlidesCodeExportNumbers", phase: "arm", choice: "placeholders" })
		);
		assert.equal(await editorPage.locator("[data-slide-number-dialog]").count(), 0);
		assert.match(await pageSvg(editorPage), /%slide%\/%slides%/);
		assert.equal((await numberLabel(editorPage)).drawn, "3/3");
		await askExport(editorPage, "end", "convert-end");
		assert.match(await pageSvg(editorPage), /3\/3/);
		// A choice that the plugin does not know arms nothing.
		await editorPage.evaluate(() =>
			window.toEditor({ action: "drawSlidesCodeExportNumbers", phase: "arm", choice: "roman" })
		);
		assert.match(await pageSvg(editorPage), /3\/3/);
	});
});

test("an export of draw.io asks only when the cells that it draws hold a number, and an export of all the pages to SVG asks nothing", async (t) => {
	await withEditor(t, async (editorPage) => {
		await load(editorPage, FILE);
		await sendOutline(editorPage, DECK);
		const exportWith = (name, args) =>
			editorPage.evaluate(([key, given]) => window.testUi[key](...given), [name, args]);
		const select = (id) =>
			editorPage.evaluate((cellId) => {
				const graph = window.testUi.editor.graph;
				graph.setSelectionCell(graph.getModel().getCell(cellId));
			}, id);
		const dialogs = () => editorPage.locator("[data-slide-number-dialog]").count();
		const exported = () => editorPage.evaluate(() => window.exported.length);

		// The selection of a cell without a number, which the export draws alone.
		await select("plain-plot-1");
		await exportWith("exportImage", [1, false, false]);
		assert.equal(await dialogs(), 0);
		await exportWith("exportSvg", [1, false, null]);
		assert.equal(await dialogs(), 0);
		assert.equal(await exported(), 2);

		// The same selection in an export of the whole page, which draws the number.
		await exportWith("exportImage", [1, false, true]);
		assert.equal(await dialogs(), 1);
		await editorPage.locator('[data-slide-number-dialog] button[data-choice="numbers"]').click();
		assert.equal(await exported(), 3);

		// The selection of the number cell.
		await select("number-plot-1");
		await exportWith("exportSvg", [1, false, false]);
		assert.equal(await dialogs(), 1);
		await editorPage.locator('[data-slide-number-dialog] button[data-choice="cancel"]').click();
		assert.equal(await exported(), 3);

		// An export of all the pages to SVG, whose 18th argument is allPages.
		const allPages = Array(18).fill(null);
		allPages[0] = 1;
		allPages[2] = true;
		allPages[17] = true;
		await exportWith("exportSvg", allPages);
		assert.equal(await dialogs(), 0);
		assert.equal(await exported(), 4);
	});
});

test("a merge of the pages draws the labels of the current page again", async (t) => {
	await withEditor(t, async (editorPage) => {
		await load(editorPage, FILE);
		await sendOutline(editorPage, DECK);
		const drawnPlain = () =>
			editorPage.evaluate(() => {
				const graph = window.testUi.editor.graph;
				return graph.view.getState(graph.getModel().getCell("plain-plot-1")).text.value;
			});
		// The value changes outside the model, as a merge of the pages leaves the cells.
		await editorPage.evaluate(() => {
			window.testUi.editor.graph.getModel().getCell("plain-plot-1").value = "Now %slide%";
		});
		assert.equal(await drawnPlain(), "Plain words");
		await editorPage.evaluate(() =>
			window.testUi.editor.fireEvent(new mxEventObject("pagesPatched"))
		);
		assert.equal(await drawnPlain(), "Now 3");
	});
});
