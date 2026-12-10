// The paste of cells onto another slide, through paste-in-place.plugin.js in the draw.io editor of
// the submodule, driven headless through the browser of the build: the keys and the menu paste
// cells copied or cut on another slide at their own coordinates wherever the mouse pointer is, a
// paste onto the slide of the copy keeps the paste at the pointer, and Paste here keeps its point.
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { slidePlugins } = require("./editorServer");
const { LIST_PLUGIN_NAMES, useBrowser, withEditor } = require("./slideListHarness");

useBrowser();

const PLUGINS = slidePlugins([...LIST_PLUGIN_NAMES, "paste-in-place.plugin.js"]);

function run(t, body) {
	return withEditor(t, "kennedy", body, { outline: null, plugins: PLUGINS });
}

/** Selects the page of the name through the API of draw.io, as its menus do. */
function selectPage(editorPage, name) {
	return editorPage.evaluate((pageName) => {
		const ui = window.testUi;
		ui.selectPage(ui.getPageById(pageName));
	}, name);
}

/** Selects the box of the page of the name. */
function selectBox(editorPage, name) {
	return editorPage.evaluate((pageName) => {
		const graph = window.testUi.editor.graph;
		graph.setSelectionCell(graph.model.getCell(`box-${pageName}`));
	}, name);
}

/** Moves the mouse pointer to a point inside the canvas, away from the cells of the page. */
async function pointAtCanvas(editorPage) {
	const point = await editorPage.evaluate(() => {
		const rect = window.testUi.editor.graph.container.getBoundingClientRect();
		return { x: rect.right - 60, y: rect.bottom - 60 };
	});
	await editorPage.mouse.move(point.x, point.y);
}

/** The geometries of the selected cells, which a paste selects. */
function selectedGeometries(editorPage) {
	return editorPage.evaluate(() => {
		const graph = window.testUi.editor.graph;
		return graph.getSelectionCells().map((cell) => {
			const geo = cell.geometry;
			return { id: cell.id, x: geo.x, y: geo.y };
		});
	});
}

/** Waits until the selection holds a cell other than the box of the page of the name, the pasted cell. */
function waitForPaste(editorPage, name) {
	return editorPage.waitForFunction((pageName) => {
		const cells = window.testUi.editor.graph.getSelectionCells();
		return cells.length === 1 && cells[0].id !== `box-${pageName}`;
	}, name);
}

const KEY = process.platform === "darwin" ? "Meta" : "Control";

/**
 * Presses the shortcut of the key with Ctrl, or Cmd on macOS, and waits until draw.io has taken
 * away the hidden input that it shows for the shortcut. The editor shows the input when Ctrl or Cmd
 * goes down and takes it away in a timer after the key goes up, and ignores a shortcut that comes
 * before the timer has run, as a person never types, so a shortcut pressed at once after another
 * would be lost.
 */
async function pressShortcut(editorPage, key) {
	await editorPage.keyboard.press(`${KEY}+${key}`);
	await editorPage.waitForFunction(() => window.testUi.clipboardElt.parentNode == null);
}

test("the keys paste a box copied on another slide at its own coordinates, with the pointer over the canvas, and twice in a row", async (t) => {
	await run(t, async (editorPage) => {
		await selectPage(editorPage, "intro-1");
		await selectBox(editorPage, "intro-1");
		await pointAtCanvas(editorPage);
		await pressShortcut(editorPage, "c");

		await selectPage(editorPage, "summary-1");
		await pointAtCanvas(editorPage);
		await pressShortcut(editorPage, "v");
		await waitForPaste(editorPage, "summary-1");
		const [pasted] = await selectedGeometries(editorPage);
		assert.deepEqual({ x: pasted.x, y: pasted.y }, { x: 300, y: 400 });

		// A paste on a third slide is again in place, also after the paste above.
		await selectPage(editorPage, "table-1");
		await pointAtCanvas(editorPage);
		await pressShortcut(editorPage, "v");
		await waitForPaste(editorPage, "table-1");
		const [again] = await selectedGeometries(editorPage);
		assert.deepEqual({ x: again.x, y: again.y }, { x: 300, y: 400 });
	});
});

test("the menu item Paste pastes a box cut on another slide at its own coordinates", async (t) => {
	await run(t, async (editorPage) => {
		await selectPage(editorPage, "intro-1");
		await selectBox(editorPage, "intro-1");
		await editorPage.evaluate(() => window.testUi.actions.get("cut").funct());
		await selectPage(editorPage, "plot-1");
		await pointAtCanvas(editorPage);
		await editorPage.evaluate(() => window.testUi.actions.get("paste").funct());
		await waitForPaste(editorPage, "plot-1");
		const [pasted] = await selectedGeometries(editorPage);
		assert.deepEqual({ x: pasted.x, y: pasted.y }, { x: 300, y: 400 });
	});
});

test("a paste onto the slide of the copy keeps the paste at the pointer of draw.io", async (t) => {
	await run(t, async (editorPage) => {
		await selectPage(editorPage, "intro-1");
		await selectBox(editorPage, "intro-1");
		await pointAtCanvas(editorPage);
		await pressShortcut(editorPage, "c");
		await pressShortcut(editorPage, "v");
		await waitForPaste(editorPage, "intro-1");
		const [pasted] = await selectedGeometries(editorPage);
		assert.notDeepEqual({ x: pasted.x, y: pasted.y }, { x: 300, y: 400 });
	});
});

test("Paste here on another slide keeps the point of the context menu", async (t) => {
	await run(t, async (editorPage) => {
		await selectPage(editorPage, "intro-1");
		await selectBox(editorPage, "intro-1");
		await editorPage.evaluate(() => window.testUi.actions.get("copy").funct());
		await selectPage(editorPage, "summary-1");
		await editorPage.evaluate(() => window.testUi.pasteFromClipboard(new mxPoint(1000, 600)));
		await waitForPaste(editorPage, "summary-1");
		const [pasted] = await selectedGeometries(editorPage);
		assert.deepEqual({ x: pasted.x, y: pasted.y }, { x: 1000, y: 600 });
	});
});
