// The drag of the rows of the Slides list, through slide-navigator.plugin.js, slide-moves.js and the
// plugins that they use in the draw.io editor of the submodule, driven headless with the mouse of
// the browser of the build: the drops of a slide, a step and a hidden page at a slide place and at
// a step place with their renames, the line of the place, the dialog of the name of a new slide and
// the dialog of a warning, the one step of the undo history of a drop, the gray rows, the drops
// outside the list, the scrolling of the list, the rows built once a drag ends, the text of the
// file after a drop, and a drawing without an outline.
const assert = require("node:assert/strict");
const { after, test } = require("node:test");
const { loadTsModule } = require("../loadTsModule");
const { page, drawing } = require("./deckHelpers");
const { serveEditor, openerBridge, editorAddress, slidePlugins } = require("./editorServer");

const browser = loadTsModule("deck/deckBrowser.ts");
const { formatDrawioXml, withExtensionHost } = loadTsModule("utils/formatDrawioXml.ts");

const browserStarts = browser.launchBrowser().then(
	(launched) => launched,
	() => undefined
);

after(async () => {
	await (await browserStarts)?.close();
});

/** The plugins of the list, of its moves and of the undo history, in the order of the extension. */
const PLUGINS = slidePlugins([
	"deck-files.js",
	"graph-hooks.js",
	"slide-settings.js",
	"slide-name-rules.js",
	"single-page.plugin.js",
	"view-position.plugin.js",
	"page-attribute-order.plugin.js",
	"deck-numbering.js",
	"slide-moves.js",
	"slide-numbers.plugin.js",
	"undo-history.plugin.js",
	"slide-navigator.plugin.js",
]);

const SETTINGS = { slideSize: { width: 1920, height: 1080 }, undoHistorySize: 200 };

const NAMES = ["intro-1", "plot-1", "plot-2", "aside-1-hide", "plot-3", "table-1", "table-2", "summary-1"];

/** The cells of a page: a title of the name of the page and a box. */
function cells(name) {
	return (
		`<mxCell id="title-${name}" value="${name}" style="text;html=1;fontSize=60;" vertex="1" parent="1">` +
		'<mxGeometry x="100" y="100" width="1200" height="120" as="geometry" /></mxCell>' +
		`<mxCell id="box-${name}" value="" style="rounded=0;fillColor=#dae8fc;" vertex="1" parent="1">` +
		'<mxGeometry x="300" y="400" width="800" height="400" as="geometry" /></mxCell>'
	);
}

const FILE = drawing(...NAMES.map((name) => page(name, cells(name))));

const CURRENT_FILE = "sections/1-talk.drawio.xml";

/** The deck of the section file of the editor and of a second file, whose rows are gray. */
const DECK = {
	version: 1,
	currentFile: CURRENT_FILE,
	unsaved: [],
	sections: [
		[CURRENT_FILE, 1, "talk", NAMES],
		["sections/2-results.drawio.xml", 2, "results", ["results-1", "appendix-1"]],
	].map(([file, number, name, pages]) => ({
		file,
		number,
		name,
		pages: pages.map((pageName) => ({ id: pageName, name: pageName })),
	})),
};

/**
 * Opens the editor in the theme with the plugins, tall enough to show every row in the pane, and
 * keeps the XML of the last autosave in `window.lastXml` and the errors of the page.
 */
async function openEditor(launched, baseUrl, theme) {
	const editorPage = await launched.newPage({ viewport: { width: 1400, height: 1400 } });
	editorPage.errors = [];
	editorPage.on("pageerror", (error) => editorPage.errors.push(String(error)));
	await editorPage.addInitScript(openerBridge);
	await editorPage.addInitScript(() => {
		const bridge = window.opener;
		const post = bridge.postMessage;
		window.lastXml = null;
		bridge.postMessage = (data) => {
			if (typeof data === "string" && data.includes('"event":"autosave"')) {
				window.lastXml = JSON.parse(data).xml;
			}
			post(data);
		};
	});
	await editorPage.goto(editorAddress(baseUrl, theme));
	await editorPage.waitForFunction(() => typeof window.Draw === "object" && window.Draw.loadPlugin);
	await editorPage.evaluate((settings) => {
		window.drawSlidesCodeSettings = settings;
		window.mediaPluginDeckFolders = ["/deck"];
	}, SETTINGS);
	for (const plugin of PLUGINS) {
		await editorPage.addScriptTag({ url: `${baseUrl}/slides/${plugin}` });
	}
	await editorPage.addScriptTag({
		content:
			"Draw.loadPlugin(function (ui) { window.testUi = ui; window.loads = 0;" +
			" ui.addListener('embedLoaded', function () { window.loads++; }); });",
	});
	await editorPage.waitForFunction(() => window.testUi !== undefined);
	return editorPage;
}

/** Opens the editor in the theme, loads the file with the outline of the deck, and runs the test. */
async function withEditor(t, theme, run) {
	const launched = await browserStarts;
	if (launched === undefined) {
		t.skip("no headless browser starts on this machine");
		return;
	}
	const server = await serveEditor();
	t.after(() => server.close());
	const baseUrl = `http://127.0.0.1:${server.address().port}`;
	const editorPage = await openEditor(launched, baseUrl, theme);
	t.after(() => editorPage.close());
	await start(editorPage);
	await run(editorPage);
	assert.deepEqual(editorPage.errors, []);
}

/** Sends the editor an action of the embed protocol and waits for the event embedLoaded of it. */
async function sendLoaded(editorPage, message) {
	const loads = await editorPage.evaluate(() => window.loads);
	await editorPage.evaluate((data) => window.toEditor(data), message);
	await editorPage.waitForFunction((count) => window.loads > count, loads);
}

/** Sends the outline as the extension does, and waits until the plugins have numbered it. */
async function sendOutline(editorPage, outline) {
	await editorPage.evaluate((value) => {
		window.toEditor({ action: "drawSlidesCodeDeckOutline", outline: value });
	}, outline);
	await editorPage.waitForFunction(
		(version) => deckNumbering() !== null && deckNumbering().version >= version,
		outline.version
	);
}

let outlineVersion = 1;

/**
 * Loads the file as the extension does, shows the page, which waits for its opener otherwise, and
 * sends a new version of the outline unless the test asks for none.
 */
async function start(editorPage, withOutline = true) {
	await sendLoaded(editorPage, { action: "load", xml: FILE, autosave: 1 });
	await editorPage.evaluate(() => {
		for (const element of [document.body, ...document.body.children]) {
			element.style.visibility = "visible";
		}
	});
	if (withOutline) {
		outlineVersion += 1;
		await sendOutline(editorPage, { ...DECK, version: outlineVersion });
	}
}

/** The names of the pages in their order, the current page, and the steps of the undo history before and after the current one. */
function state(editorPage) {
	return editorPage.evaluate(() => {
		const ui = window.testUi;
		const manager = ui.editor.undoManager;
		return {
			pages: ui.pages.map((each) => each.getName()),
			current: ui.currentPage.getName(),
			undos: manager.indexOfNextAdd,
			redos: manager.history.length - manager.indexOfNextAdd,
		};
	});
}

function pageIds(editorPage) {
	return editorPage.evaluate(() => window.testUi.pages.map((each) => each.getId()));
}

/** The text of the document after the last autosave, formatted as the extension writes it. */
async function documentText(editorPage) {
	const xml = await editorPage.evaluate(() => window.lastXml);
	return formatDrawioXml(withExtensionHost(xml), "\n", "end\n");
}

function rowOf(editorPage, id) {
	return editorPage.locator(`.slide-nav-row[data-page-id="${id}"]`);
}

/**
 * The point of a drop on the row of the id, in its upper or lower half and in the left or the
 * right half of the list.
 */
async function pointAt(editorPage, id, half, side) {
	return editorPage.evaluate(
		([pageId, rowHalf, listSide]) => {
			const list = document.querySelector(".slide-nav-list");
			const listRect = list.getBoundingClientRect();
			const row = document.querySelector(`.slide-nav-row[data-page-id="${pageId}"]`).getBoundingClientRect();
			return {
				x: listRect.left + list.clientWidth * (listSide === "left" ? 0.25 : 0.75),
				y: row.top + row.height * (rowHalf === "upper" ? 0.25 : 0.75),
			};
		},
		[id, half, side]
	);
}

/** Presses the mouse on the row of the id and moves it far enough to start a drag. */
async function startDrag(editorPage, id) {
	const source = await rowOf(editorPage, id).boundingBox();
	await editorPage.mouse.move(source.x + source.width / 2, source.y + source.height / 2);
	await editorPage.mouse.down();
	await editorPage.mouse.move(source.x + source.width / 2, source.y + source.height / 2 - 10, { steps: 3 });
}

/**
 * Moves the mouse of a drag to the point. Chromium leaves out the dragover of some moves that
 * follow one another closely, so two moves of a pixel each end at the point.
 */
async function hover(editorPage, point) {
	await editorPage.mouse.move(point.x, point.y, { steps: 4 });
	await editorPage.mouse.move(point.x, point.y + 1);
	await editorPage.mouse.move(point.x, point.y);
}

/** Drags the row of the id to the point, and releases the mouse there. */
async function dragTo(editorPage, id, point) {
	await startDrag(editorPage, id);
	await hover(editorPage, point);
	await editorPage.mouse.up();
}

/**
 * Drags the row of the id to a half of the row of the target id, in a half of the list, with both
 * rows scrolled into view.
 */
async function dragRow(editorPage, id, target, half, side) {
	await rowOf(editorPage, target).scrollIntoViewIfNeeded();
	await rowOf(editorPage, id).scrollIntoViewIfNeeded();
	await dragTo(editorPage, id, await pointAt(editorPage, target, half, side));
}

function dialog(editorPage) {
	return editorPage.locator(".geDialog");
}

async function pressInDialog(editorPage, label) {
	await dialog(editorPage).getByRole("button", { name: label, exact: true }).click();
	await editorPage.waitForFunction(() => document.querySelector(".geDialog") === null);
}

/** The label of the line of the place and whether the line is indented as a step, or null without a line. */
function dropLine(editorPage) {
	return editorPage.evaluate(() => {
		const line = document.querySelector(".slide-nav-list > .slide-nav-drop-line");
		return line === null ? null : { label: line.textContent, step: parseFloat(line.style.left) > 10 };
	});
}

/** The number shown in the row of the id. */
function numberOf(editorPage, id) {
	return rowOf(editorPage, id).locator(".slide-nav-number").textContent();
}

/** The number of cells of the current page. */
function cellCount(editorPage) {
	return editorPage.evaluate(() => Object.keys(window.testUi.editor.graph.model.cells).length);
}

/**
 * The drops of the table of the plan in the example deck, each with the row dragged, the row and
 * the halves of the place, the dialog it shows and the button pressed there, and the ids and the
 * names of the pages after the drop.
 */
const DROPS = [
	{
		what: "the row of table at a slide place between intro and plot",
		drag: "table-1",
		place: ["plot-1", "upper", "left"],
		ids: ["intro-1", "table-1", "table-2", "plot-1", "plot-2", "aside-1-hide", "plot-3", "summary-1"],
		names: ["intro-1", "table-1", "table-2", "plot-1", "plot-2", "aside-1-hide", "plot-3", "summary-1"],
	},
	{
		what: "the row of table at a step place after plot-3",
		drag: "table-1",
		place: ["plot-3", "lower", "right"],
		warning: 'The slide name "table" disappears from the deck.',
		ids: NAMES,
		names: ["intro-1", "plot-1", "plot-2", "aside-1-hide", "plot-3", "plot-4", "plot-5", "summary-1"],
	},
	{
		what: "the row of table at a step place between plot-1 and plot-2",
		drag: "table-1",
		place: ["plot-1", "lower", "left"],
		warning: 'The slide name "table" disappears from the deck.',
		ids: ["intro-1", "plot-1", "table-1", "table-2", "plot-2", "aside-1-hide", "plot-3", "summary-1"],
		names: ["intro-1", "plot-1", "plot-2", "plot-3", "plot-4", "aside-1-hide", "plot-5", "summary-1"],
	},
	{
		what: "the row step 2 of plot at a slide place between table and summary",
		drag: "plot-2",
		place: ["summary-1", "upper", "left"],
		name: "plot-new",
		ids: ["intro-1", "plot-1", "aside-1-hide", "plot-3", "table-1", "table-2", "plot-2", "summary-1"],
		names: ["intro-1", "plot-1", "aside-1-hide", "plot-2", "table-1", "table-2", "plot-new-1", "summary-1"],
	},
	{
		what: "the row step 3 of plot at a step place before plot-2",
		drag: "plot-3",
		place: ["plot-2", "upper", "right"],
		ids: ["intro-1", "plot-1", "plot-3", "plot-2", "aside-1-hide", "table-1", "table-2", "summary-1"],
		names: ["intro-1", "plot-1", "plot-2", "plot-3", "aside-1-hide", "table-1", "table-2", "summary-1"],
	},
	{
		what: "the row step 3 of plot at a step place after table-2",
		drag: "plot-3",
		place: ["table-2", "lower", "right"],
		ids: ["intro-1", "plot-1", "plot-2", "aside-1-hide", "table-1", "table-2", "plot-3", "summary-1"],
		names: ["intro-1", "plot-1", "plot-2", "aside-1-hide", "table-1", "table-2", "table-3", "summary-1"],
	},
	{
		what: "the hidden row aside-1-hide at the place before summary",
		drag: "aside-1-hide",
		place: ["summary-1", "upper", "left"],
		ids: ["intro-1", "plot-1", "plot-2", "plot-3", "table-1", "table-2", "aside-1-hide", "summary-1"],
		names: ["intro-1", "plot-1", "plot-2", "plot-3", "table-1", "table-2", "aside-1-hide", "summary-1"],
	},
];

test("in the theme kennedy, each drop of the table of the plan moves and renames the pages as one step of the undo history, shows the moved page, and one undo restores the order and the names", async (t) => {
	await withEditor(t, "kennedy", async (editorPage) => {
		for (const drop of DROPS) {
			await start(editorPage);
			const message = drop.what;
			await dragRow(editorPage, drop.drag, ...drop.place);
			if (drop.warning !== undefined) {
				assert.match(await dialog(editorPage).textContent(), new RegExp(drop.warning.replace(/[.]/g, "\\.")), message);
				await pressInDialog(editorPage, "Move");
			} else if (drop.name !== undefined) {
				assert.equal(await dialog(editorPage).locator("input").inputValue(), drop.name, message);
				await pressInDialog(editorPage, "Move");
			}
			assert.equal(await dialog(editorPage).count(), 0, message);
			assert.deepEqual(await pageIds(editorPage), drop.ids, message);
			const moved = drop.names[drop.ids.indexOf(drop.drag)];
			assert.deepEqual(await state(editorPage), { pages: drop.names, current: moved, undos: 1, redos: 0 }, message);

			await editorPage.evaluate(() => window.testUi.selectPage(window.testUi.pages[0]));
			await editorPage.evaluate(() => window.testUi.undo());
			assert.deepEqual(await pageIds(editorPage), NAMES, message);
			assert.deepEqual(await state(editorPage), { pages: NAMES, current: drop.drag, undos: 0, redos: 1 }, message);
		}
	});
});

for (const theme of ["simple", "min", "sketch"]) {
	test(`in the theme ${theme}, a drop at a slide place and a drop at a step place move and rename the pages`, async (t) => {
		await withEditor(t, theme, async (editorPage) => {
			await dragRow(editorPage, "summary-1", "table-1", "upper", "left");
			assert.deepEqual((await state(editorPage)).pages, [
				"intro-1", "plot-1", "plot-2", "aside-1-hide", "plot-3", "summary-1", "table-1", "table-2",
			]);

			await start(editorPage);
			await dragRow(editorPage, "plot-3", "table-2", "lower", "right");
			assert.deepEqual(await state(editorPage), {
				pages: ["intro-1", "plot-1", "plot-2", "aside-1-hide", "table-1", "table-2", "table-3", "summary-1"],
				current: "table-3",
				undos: 1,
				redos: 0,
			});
		});
	});
}

test("the line of the place follows the halves of the rows and of the list, and a gray row and the heading of another file give no place", async (t) => {
	await withEditor(t, "kennedy", async (editorPage) => {
		await startDrag(editorPage, "table-1");
		const moveTo = async (id, half, side) => {
			await hover(editorPage, await pointAt(editorPage, id, half, side));
			return dropLine(editorPage);
		};
		assert.deepEqual(await moveTo("plot-3", "lower", "right"), { label: "step 4 of Plot", step: true });
		assert.deepEqual(await moveTo("intro-1", "lower", "left"), { label: "slide", step: false });
		assert.deepEqual(await moveTo("plot-1", "lower", "left"), { label: "step 2 of Plot", step: true });
		assert.deepEqual(await moveTo("plot-3", "upper", "left"), { label: "step 3 of Plot", step: true });
		assert.deepEqual(await moveTo("intro-1", "upper", "right"), { label: "slide", step: false });
		// The place where the slide already is changes nothing.
		assert.equal(await moveTo("table-2", "lower", "left"), null);
		assert.equal(await moveTo("results-1", "upper", "left"), null);
		assert.equal(
			await editorPage.evaluate(() => document.querySelector(".slide-nav-list").classList.contains("slide-nav-dragging")),
			true
		);

		// Released over a gray row, the drag changes nothing.
		await editorPage.mouse.up();
		assert.deepEqual(await state(editorPage), { pages: NAMES, current: "intro-1", undos: 0, redos: 0 });
		assert.equal(await dropLine(editorPage), null);
		assert.equal(
			await editorPage.evaluate(() => document.querySelector(".slide-nav-list").classList.contains("slide-nav-dragging")),
			false
		);
	});
});

test("a gray row does not drag, and a row released over the canvas, over the Format panel or over a gray row adds no cell and moves no page", async (t) => {
	await withEditor(t, "kennedy", async (editorPage) => {
		assert.equal(await rowOf(editorPage, "results-1").getAttribute("draggable"), null);
		assert.equal(await rowOf(editorPage, "table-1").getAttribute("draggable"), "true");
		await editorPage.evaluate(() => {
			window.drags = [];
			document.addEventListener("dragstart", (evt) => window.drags.push(evt.target.getAttribute("data-page-id")), true);
		});
		await dragRow(editorPage, "results-1", "plot-1", "upper", "left");
		assert.deepEqual(await state(editorPage), { pages: NAMES, current: "intro-1", undos: 0, redos: 0 });

		const cells = await cellCount(editorPage);
		const centerOf = (selector) =>
			editorPage.evaluate((query) => {
				const rect = document.querySelector(query).getBoundingClientRect();
				return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
			}, selector);
		await dragTo(editorPage, "table-1", await centerOf(".geDiagramContainer"));
		await dragTo(editorPage, "table-1", await centerOf(".geFormatContainer"));
		await dragRow(editorPage, "table-1", "appendix-1", "upper", "left");
		assert.deepEqual(await editorPage.evaluate(() => window.drags), ["table-1", "table-1", "table-1"]);
		assert.equal(await cellCount(editorPage), cells);
		assert.deepEqual(await state(editorPage), { pages: NAMES, current: "intro-1", undos: 0, redos: 0 });
	});
});

test("in the theme min, a drag near the bottom edge of the list scrolls the list", async (t) => {
	await withEditor(t, "min", async (editorPage) => {
		const edge = await editorPage.evaluate(() => {
			const list = document.querySelector(".slide-nav-list");
			const rect = list.getBoundingClientRect();
			return { x: rect.left + list.clientWidth / 4, y: rect.bottom - 10, scrollTop: list.scrollTop };
		});
		await startDrag(editorPage, "intro-1");
		for (let count = 0; count < 4; count++) {
			await hover(editorPage, edge);
		}
		const scrollTop = await editorPage.evaluate(() => document.querySelector(".slide-nav-list").scrollTop);
		assert.ok(scrollTop > edge.scrollTop, `the list scrolled from ${edge.scrollTop} to ${scrollTop}`);

		// Released over the canvas, the drag ends without a drop.
		const canvas = await editorPage.locator(".geDiagramContainer").boundingBox();
		await hover(editorPage, { x: canvas.x + canvas.width / 2, y: canvas.y + canvas.height / 2 });
		await editorPage.mouse.up();
		assert.deepEqual((await state(editorPage)).pages, NAMES);
	});
});

test("Cancel and Escape in the dialog of the warning and Cancel in the dialog of the name leave the pages and the file as they were", async (t) => {
	await withEditor(t, "kennedy", async (editorPage) => {
		const data = await editorPage.evaluate(() => window.testUi.getFileData(true));
		await dragRow(editorPage, "table-1", "plot-3", "lower", "right");
		await pressInDialog(editorPage, "Cancel");
		await dragRow(editorPage, "table-1", "plot-3", "lower", "right");
		await editorPage.keyboard.press("Escape");
		await editorPage.waitForFunction(() => document.querySelector(".geDialog") === null);
		await dragRow(editorPage, "plot-2", "summary-1", "upper", "left");
		await pressInDialog(editorPage, "Cancel");
		assert.deepEqual(await state(editorPage), { pages: NAMES, current: "intro-1", undos: 0, redos: 0 });
		assert.equal(await editorPage.evaluate(() => window.testUi.getFileData(true)), data);
	});
});

test("a step that drops as a slide takes the name typed in the dialog, and its row shows no number until the save", async (t) => {
	await withEditor(t, "kennedy", async (editorPage) => {
		await dragRow(editorPage, "plot-2", "summary-1", "upper", "left");
		await dialog(editorPage).locator("input").fill("results-2024");
		await pressInDialog(editorPage, "Move");
		assert.deepEqual((await state(editorPage)).pages, [
			"intro-1", "plot-1", "aside-1-hide", "plot-2", "table-1", "table-2", "results-2024-1", "summary-1",
		]);
		assert.equal(await numberOf(editorPage, "plot-2"), "");
		assert.equal(await numberOf(editorPage, "table-1"), "3");
		assert.equal(await numberOf(editorPage, "summary-1"), "4");
	});
});

test("a merge that changes the pages while the dialog of the warning is open keeps the pages of the merge after Move", async (t) => {
	await withEditor(t, "kennedy", async (editorPage) => {
		await dragRow(editorPage, "table-1", "plot-3", "lower", "right");
		await sendLoaded(editorPage, {
			action: "merge",
			xml: drawing(page("agent-1", cells("agent-1")), ...NAMES.map((name) => page(name, cells(name)))),
		});
		await dialog(editorPage).getByRole("button", { name: "Move", exact: true }).click();
		assert.match(await dialog(editorPage).textContent(), /changed in the meantime, so nothing changed/);
		await dialog(editorPage).locator("button").first().click();
		assert.deepEqual((await state(editorPage)).pages, ["agent-1", ...NAMES]);
	});
});

test("a click on a row after a drag selects its page, and the arrow keys move among the rows", async (t) => {
	await withEditor(t, "kennedy", async (editorPage) => {
		await dragRow(editorPage, "table-1", "plot-1", "upper", "left");
		await rowOf(editorPage, "plot-2").click();
		assert.equal((await state(editorPage)).current, "plot-2");
		await editorPage.locator(".slide-nav-list").press("ArrowDown");
		assert.equal((await state(editorPage)).current, "aside-1-hide");
		await editorPage.locator(".slide-nav-list").press("ArrowUp");
		await editorPage.locator(".slide-nav-list").press("ArrowUp");
		assert.equal((await state(editorPage)).current, "plot-1");
	});
});

test("an outline that arrives during a drag builds the rows once the drag ends", async (t) => {
	await withEditor(t, "kennedy", async (editorPage) => {
		const extra = {
			...DECK,
			version: outlineVersion + 1,
			sections: [
				...DECK.sections,
				{ file: "sections/3-extra.drawio.xml", number: 3, name: "extra", pages: [{ id: "extra-1", name: "extra-1" }] },
			],
		};
		const point = await pointAt(editorPage, "plot-1", "upper", "left");
		await startDrag(editorPage, "table-1");
		await hover(editorPage, point);
		await sendOutline(editorPage, extra);
		assert.equal(await rowOf(editorPage, "extra-1").count(), 0);
		assert.notEqual(await dropLine(editorPage), null);

		// Released over the canvas, the drag ends without a drop.
		const canvas = await editorPage.locator(".geDiagramContainer").boundingBox();
		await hover(editorPage, { x: canvas.x + canvas.width / 2, y: canvas.y + canvas.height / 2 });
		await editorPage.mouse.up();
		await rowOf(editorPage, "extra-1").waitFor();
		assert.deepEqual((await state(editorPage)).pages, NAMES);
	});
});

test("a drop changes no page of the text of the file apart from the order and the names, and its undo gives back the text byte for byte", async (t) => {
	await withEditor(t, "kennedy", async (editorPage) => {
		// Each page shown once and an edit give the text in the form of the editor.
		await editorPage.evaluate(() => {
			const ui = window.testUi;
			for (const each of ui.pages.slice()) {
				ui.selectPage(each);
			}
			ui.selectPage(ui.pages[0]);
			const graph = ui.editor.graph;
			graph.model.setValue(graph.model.getCell("title-intro-1"), "Edited");
		});
		const before = await documentText(editorPage);
		await dragRow(editorPage, "table-1", "plot-1", "lower", "left");
		await pressInDialog(editorPage, "Move");
		const dropped = await documentText(editorPage);

		const diagrams = (text) =>
			Object.fromEntries(
				[...text.matchAll(/<diagram\b[^>]*\bid="([^"]+)"[^>]*>[\s\S]*?<\/diagram>/g)].map(([whole, id]) => [
					id,
					whole.replace(/\bname="[^"]*"/, ""),
				])
			);
		assert.deepEqual(diagrams(dropped), diagrams(before));
		assert.deepEqual(
			[...dropped.matchAll(/<diagram\b[^>]*\bid="([^"]+)"/g)].map(([, id]) => id),
			["intro-1", "plot-1", "table-1", "table-2", "plot-2", "aside-1-hide", "plot-3", "summary-1"]
		);

		await editorPage.evaluate(() => window.testUi.undo());
		assert.equal(await documentText(editorPage), before);
	});
});

test("in a drawing without an outline, a drop in the right half moves the row as a slide and renames no page", async (t) => {
	const launched = await browserStarts;
	if (launched === undefined) {
		t.skip("no headless browser starts on this machine");
		return;
	}
	const server = await serveEditor();
	t.after(() => server.close());
	const editorPage = await openEditor(launched, `http://127.0.0.1:${server.address().port}`, "kennedy");
	t.after(() => editorPage.close());
	await start(editorPage, false);
	await dragRow(editorPage, "plot-3", "table-2", "lower", "right");
	assert.deepEqual(await state(editorPage), {
		pages: ["intro-1", "plot-1", "plot-2", "aside-1-hide", "table-1", "table-2", "plot-3", "summary-1"],
		current: "plot-3",
		undos: 1,
		redos: 0,
	});
	assert.deepEqual(editorPage.errors, []);
});

test("without slide-moves.js, no row drags", async (t) => {
	const launched = await browserStarts;
	if (launched === undefined) {
		t.skip("no headless browser starts on this machine");
		return;
	}
	const server = await serveEditor();
	t.after(() => server.close());
	const baseUrl = `http://127.0.0.1:${server.address().port}`;
	const editorPage = await launched.newPage({ viewport: { width: 1400, height: 1400 } });
	t.after(() => editorPage.close());
	await editorPage.addInitScript(openerBridge);
	await editorPage.goto(editorAddress(baseUrl, "kennedy"));
	await editorPage.waitForFunction(() => typeof window.Draw === "object" && window.Draw.loadPlugin);
	await editorPage.evaluate((settings) => {
		window.drawSlidesCodeSettings = settings;
	}, SETTINGS);
	for (const plugin of PLUGINS.filter((name) => name !== "slide-moves.js")) {
		await editorPage.addScriptTag({ url: `${baseUrl}/slides/${plugin}` });
	}
	await editorPage.addScriptTag({
		content:
			"Draw.loadPlugin(function (ui) { window.testUi = ui; window.loads = 0;" +
			" ui.addListener('embedLoaded', function () { window.loads++; }); });",
	});
	await editorPage.waitForFunction(() => window.testUi !== undefined);
	await start(editorPage);
	assert.equal(await rowOf(editorPage, "table-1").getAttribute("draggable"), null);
	assert.deepEqual((await state(editorPage)).pages, NAMES);
});
