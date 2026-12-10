// The preview of a rubber band of selection, through selection-preview.plugin.js in the draw.io
// editor of the submodule, driven headless through the browser of the build: while the mouse
// drags, the cells that the release would select carry an outline, Alt turns to the cells that the
// rectangle touches, Shift marks the selected cells that the release would take out, a cell that
// the rectangle touches and does not contain carries a dashed rectangle on its box, and the
// outlines and the rectangles go away at the release and at Escape, after which the selection is
// the one of the preview.
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { slidePlugins } = require("./editorServer");
const { page, drawing } = require("./deckHelpers");
const { EXAMPLE_NAMES, LIST_PLUGIN_NAMES, exampleCells, useBrowser, withEditor } = require("./slideListHarness");

useBrowser();

const PLUGINS = slidePlugins([...LIST_PLUGIN_NAMES, "selection-preview.plugin.js"]);

function run(t, body, file = undefined) {
	return withEditor(t, "kennedy", body, { file, outline: null, plugins: PLUGINS });
}

/**
 * The rectangles on the boxes of the touched cells, by the id of their cell, each as its box in the
 * coordinates of the slide, rounded.
 */
function touchedBoxes(editorPage) {
	return editorPage.evaluate(() => {
		const graph = window.testUi.editor.graph;
		const { scale, translate } = graph.view;
		const boxes = {};
		for (const node of graph.view.getOverlayPane().querySelectorAll("[data-selection-preview-touched]")) {
			const box = node.getBBox();
			boxes[node.getAttribute("data-selection-preview-touched")] = [
				box.x / scale - translate.x,
				box.y / scale - translate.y,
				box.width / scale,
				box.height / scale,
			].map(Math.round);
		}
		return boxes;
	});
}

/** Waits until the cells with a rectangle on their box are the ones given, and gives their boxes. */
async function waitForTouched(editorPage, expected) {
	await editorPage
		.waitForFunction(
			(wanted) =>
				JSON.stringify(
					[...window.testUi.editor.graph.view.getOverlayPane().querySelectorAll("[data-selection-preview-touched]")]
						.map((node) => node.getAttribute("data-selection-preview-touched"))
						.sort()
				) === JSON.stringify(wanted),
			[...expected].sort(),
			{ timeout: 5000 }
		)
		.catch(() => undefined);
	const boxes = await touchedBoxes(editorPage);
	assert.deepEqual(Object.keys(boxes).sort(), [...expected].sort());
	return boxes;
}

/**
 * Keeps in `window.outlines` the outlines of cells that the page shows, by the id of their cell,
 * each with its color and whether it is dashed, through the highlight and the destroy of
 * mxCellHighlight, which draw the outlines.
 */
function watchOutlines(editorPage) {
	return editorPage.evaluate(() => {
		window.outlines = {};
		const highlight = mxCellHighlight.prototype.highlight;
		mxCellHighlight.prototype.highlight = function (state) {
			if (this.watchedId !== undefined) {
				delete window.outlines[this.watchedId];
			}
			if (state != null) {
				this.watchedId = state.cell.id;
				window.outlines[state.cell.id] = { color: this.highlightColor, dashed: this.dashed };
			}
			return highlight.apply(this, arguments);
		};
		const destroy = mxCellHighlight.prototype.destroy;
		mxCellHighlight.prototype.destroy = function () {
			if (this.watchedId !== undefined) {
				delete window.outlines[this.watchedId];
			}
			return destroy.apply(this, arguments);
		};
	});
}

/** The ids of the cells with an outline, sorted, each followed by `dashed` when its outline is dashed. */
function outlined(editorPage) {
	return editorPage.evaluate(() =>
		Object.keys(window.outlines)
			.sort()
			.map((id) => (window.outlines[id].dashed ? `${id} dashed` : id))
	);
}

/** Waits until the cells with an outline are the ones given, in the form of `outlined`. */
async function waitForOutlined(editorPage, expected) {
	await editorPage
		.waitForFunction(
			(wanted) =>
				JSON.stringify(
					Object.keys(window.outlines)
						.sort()
						.map((id) => (window.outlines[id].dashed ? `${id} dashed` : id))
				) === JSON.stringify(wanted),
			[...expected].sort(),
			{ timeout: 5000 }
		)
		.catch(() => undefined);
	assert.deepEqual(await outlined(editorPage), [...expected].sort());
}

/** The point of the window at the point of the slide. */
function windowPoint(editorPage, x, y) {
	return editorPage.evaluate(
		([slideX, slideY]) => {
			const graph = window.testUi.editor.graph;
			const { scale, translate } = graph.view;
			const rect = graph.container.getBoundingClientRect();
			return {
				x: rect.left + (slideX + translate.x) * scale - graph.container.scrollLeft,
				y: rect.top + (slideY + translate.y) * scale - graph.container.scrollTop,
			};
		},
		[x, y]
	);
}

/** Presses the mouse at the first point of the slide and drags it to the second, without a release. */
async function dragOpen(editorPage, from, to) {
	const start = await windowPoint(editorPage, from.x, from.y);
	const end = await windowPoint(editorPage, to.x, to.y);
	await editorPage.mouse.move(start.x, start.y);
	await editorPage.mouse.down();
	await editorPage.mouse.move(end.x, end.y, { steps: 8 });
}

function selectedIds(editorPage) {
	return editorPage.evaluate(() =>
		window.testUi.editor.graph
			.getSelectionCells()
			.map((cell) => cell.id)
			.sort()
	);
}

// The cells of the slide intro-1 of the example deck: a title from (100, 100) to (1300, 220), and a
// box from (300, 400) to (1100, 800).  The canvas of the test shows the slide from about x = 64 to
// x = 1335, so each point of a drag lies on the canvas.
const AROUND_BOX = [
	{ x: 1320, y: 850 },
	{ x: 250, y: 350 },
];
const AROUND_BOTH = [
	{ x: 80, y: 60 },
	{ x: 1320, y: 850 },
];
const ACROSS_BOX = [
	{ x: 250, y: 350 },
	{ x: 700, y: 600 },
];

test("a rubber band outlines the cells inside it while it is dragged, and the release selects them", async (t) => {
	await run(t, async (editorPage) => {
		await watchOutlines(editorPage);
		await dragOpen(editorPage, ...AROUND_BOX);
		await waitForOutlined(editorPage, ["box-intro-1"]);
		const [outline] = await editorPage.evaluate(() => Object.values(window.outlines));
		assert.deepEqual(outline, { color: "#29b6f2", dashed: false });
		await waitForTouched(editorPage, []);

		// The rectangle grows over the title, and the outlines follow.
		const both = await windowPoint(editorPage, AROUND_BOTH[0].x, AROUND_BOTH[0].y);
		await editorPage.mouse.move(both.x, both.y, { steps: 4 });
		await waitForOutlined(editorPage, ["box-intro-1", "title-intro-1"]);

		await editorPage.mouse.up();
		await waitForOutlined(editorPage, []);
		assert.deepEqual(await selectedIds(editorPage), ["box-intro-1", "title-intro-1"]);
	});
});

test("a rubber band marks a selected cell outside it with a dashed outline, and the release replaces the selection", async (t) => {
	await run(t, async (editorPage) => {
		await editorPage.evaluate(() => {
			const graph = window.testUi.editor.graph;
			graph.setSelectionCell(graph.model.getCell("title-intro-1"));
		});
		await watchOutlines(editorPage);
		await dragOpen(editorPage, ...AROUND_BOX);
		await waitForOutlined(editorPage, ["box-intro-1", "title-intro-1 dashed"]);

		await editorPage.mouse.up();
		await waitForOutlined(editorPage, []);
		assert.deepEqual(await selectedIds(editorPage), ["box-intro-1"]);
	});
});

test("Alt outlines the cells that the rubber band touches, at the press of the key without a move", async (t) => {
	await run(t, async (editorPage) => {
		await watchOutlines(editorPage);
		await dragOpen(editorPage, ...ACROSS_BOX);
		await waitForOutlined(editorPage, []);

		await editorPage.keyboard.down("Alt");
		await waitForOutlined(editorPage, ["box-intro-1"]);
		await editorPage.keyboard.up("Alt");
		await waitForOutlined(editorPage, []);

		await editorPage.mouse.up();
		assert.deepEqual(await selectedIds(editorPage), []);
	});
});

test("Shift marks a selected cell of the rubber band with a dashed outline, and the release takes it out of the selection", async (t) => {
	await run(t, async (editorPage) => {
		await editorPage.evaluate(() => {
			const graph = window.testUi.editor.graph;
			graph.setSelectionCell(graph.model.getCell("box-intro-1"));
		});
		await watchOutlines(editorPage);
		await editorPage.keyboard.down("Shift");
		await dragOpen(editorPage, ...AROUND_BOTH);
		await waitForOutlined(editorPage, ["box-intro-1 dashed", "title-intro-1"]);
		await waitForTouched(editorPage, []);
		const colors = await editorPage.evaluate(() => window.outlines["box-intro-1"].color);
		assert.equal(colors, "#e0443e");

		await editorPage.mouse.up();
		await editorPage.keyboard.up("Shift");
		await waitForOutlined(editorPage, []);
		assert.deepEqual(await selectedIds(editorPage), ["title-intro-1"]);
	});
});

test("Escape closes the rubber band with its outlines and leaves the selection as it was", async (t) => {
	await run(t, async (editorPage) => {
		await watchOutlines(editorPage);
		await dragOpen(editorPage, ...AROUND_BOX);
		await waitForOutlined(editorPage, ["box-intro-1"]);

		await editorPage.keyboard.press("Escape");
		await waitForOutlined(editorPage, []);
		await editorPage.mouse.up();
		assert.deepEqual(await selectedIds(editorPage), []);
	});
});

test("a rubber band that touches a cell and does not contain it draws a dashed rectangle on the box of the cell, and Alt and the release take it away", async (t) => {
	await run(t, async (editorPage) => {
		await watchOutlines(editorPage);
		await dragOpen(editorPage, ...ACROSS_BOX);
		const boxes = await waitForTouched(editorPage, ["box-intro-1"]);
		assert.deepEqual(boxes["box-intro-1"], [300, 400, 800, 400]);
		assert.deepEqual(await outlined(editorPage), []);
		// The shape draws a white rectangle that only takes the mouse, and the visible one in the color.
		const strokes = await editorPage.evaluate(() =>
			[...document.querySelectorAll("[data-selection-preview-touched] rect")].map((rect) => rect.getAttribute("stroke"))
		);
		assert.ok(strokes.includes("#f08705"), `the strokes ${strokes} hold no #f08705`);

		await editorPage.keyboard.down("Alt");
		await waitForOutlined(editorPage, ["box-intro-1"]);
		await waitForTouched(editorPage, []);
		await editorPage.keyboard.up("Alt");
		await waitForTouched(editorPage, ["box-intro-1"]);

		await editorPage.mouse.up();
		await waitForTouched(editorPage, []);
		assert.deepEqual(await selectedIds(editorPage), []);
	});
});

test("the rectangle of a touched rotated shape lies on the bounding box of its rotation", async (t) => {
	// A square of 100 turned by 45 degrees about its center (750, 930) has a bounding box of about
	// 141 by 141 around the center.
	const turned =
		'<mxCell id="turned" value="" style="rounded=0;rotation=45;" vertex="1" parent="1">' +
		'<mxGeometry x="700" y="880" width="100" height="100" as="geometry" /></mxCell>';
	const file = drawing(
		...EXAMPLE_NAMES.map((name) => page(name, exampleCells(name, name === "intro-1" ? turned : "")))
	);
	await run(
		t,
		async (editorPage) => {
			await watchOutlines(editorPage);
			await dragOpen(editorPage, { x: 600, y: 850 }, { x: 760, y: 1050 });
			const boxes = await waitForTouched(editorPage, ["turned"]);
			const [x, y, width, height] = boxes.turned;
			for (const [value, wanted] of [
				[x, 679],
				[y, 859],
				[width, 141],
				[height, 141],
			]) {
				assert.ok(Math.abs(value - wanted) <= 2, `${boxes.turned} is not about [679, 859, 141, 141]`);
			}
			await editorPage.mouse.up();
		},
		file
	);
});
