// The drag of the rows of the Slides list, through slide-navigator.plugin.js, slide-moves.js and the
// plugins that they use in the draw.io editor of the submodule, driven headless with the mouse of
// the browser of the build: the drops of a slide, a step and a hidden page at a slide place and at
// a step place with their renames, the line of the place, the dialog of the name of a new slide and
// the dialog of a warning, the one step of the undo history of a drop, the gray rows, the drops
// outside the list, the scrolling of the list, the rows built once a drag ends, the text of the
// file after a drop, and a drawing without an outline.
//
// Playwright intercepts each drag of Chromium and dispatches the events of the drag itself, so no
// native drag starts here: a change of the start of a drag, such as of the layout in dragstart,
// needs a check in VS Code as well.
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { page, drawing } = require("./deckHelpers");
const {
	LIST_PLUGINS: PLUGINS,
	EXAMPLE_NAMES: NAMES,
	exampleCells: cells,
	outlineOf,
	useBrowser,
	sendLoaded,
	sendOutline,
	start,
	withEditor,
	state,
	pageIds,
	documentText,
	rowOf,
	dialog,
	pressInDialog,
	selection,
	selectRows,
} = require("./slideListHarness");

useBrowser();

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

/**
 * The label of the line of the place, whether the line is indented as a step, the lit half of the
 * bar above the list, and the ids of the rows outlined as the slide that a step joins, or null
 * without a line.
 */
function dropLine(editorPage) {
	return editorPage.evaluate(() => {
		const line = document.querySelector(".slide-nav-list > .slide-nav-drop-line");
		if (line === null) {
			return null;
		}
		const lit = document.querySelector(".slide-nav-drop-hint > .slide-nav-hint-on");
		const list = document.querySelector(".slide-nav-list");
		return {
			label: line.textContent,
			step: parseFloat(line.style.left) > 10,
			hint: lit === null ? null : lit.textContent,
			tint: list.classList.contains("slide-nav-drop-step") ? "right" : list.classList.contains("slide-nav-drop-slide") ? "left" : null,
			outlined: [...document.querySelectorAll(".slide-nav-drop-target")].map((row) => row.getAttribute("data-page-id")),
		};
	});
}

const AS_SLIDE = "\u25C0 Drop as a slide";
const AS_STEP = "Drop as a step \u25B6";
const PLOT_ROWS = ["plot-1", "plot-2", "plot-3"];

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
		const asStep = (label, outlined) => ({ label, step: true, hint: AS_STEP, tint: "right", outlined });
		const asSlide = (label) => ({ label, step: false, hint: AS_SLIDE, tint: "left", outlined: [] });
		assert.equal(
			await editorPage.evaluate(() => getComputedStyle(document.querySelector(".slide-nav-drop-hint")).display),
			"flex"
		);
		assert.deepEqual(await moveTo("plot-3", "lower", "right"), asStep("step 4 of Plot", PLOT_ROWS));
		assert.deepEqual(await moveTo("intro-1", "lower", "left"), asSlide("slide after Intro"));
		// Over the steps of a slide, the left half also gives a step, and the bar and the tint say so.
		assert.deepEqual(await moveTo("plot-1", "lower", "left"), asStep("step 2 of Plot", PLOT_ROWS));
		assert.deepEqual(await moveTo("plot-3", "upper", "left"), asStep("step 3 of Plot", PLOT_ROWS));
		assert.deepEqual(await moveTo("intro-1", "lower", "right"), asStep("step 2 of Intro", ["intro-1"]));
		assert.deepEqual(await moveTo("intro-1", "upper", "right"), asSlide("slide, first"));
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
		assert.deepEqual(
			await editorPage.evaluate(() => [
				getComputedStyle(document.querySelector(".slide-nav-drop-hint")).display,
				document.querySelectorAll(".slide-nav-drop-target").length,
			]),
			["none", 0]
		);
		assert.equal(
			await editorPage.evaluate(() => document.querySelector(".slide-nav-list").classList.contains("slide-nav-dragging")),
			false
		);
	});
});

/** The top and the height of the label of the line of the place. */
function labelBox(editorPage) {
	return editorPage.evaluate(() => {
		const label = document.querySelector(".slide-nav-list > .slide-nav-drop-line > .slide-nav-drop-label");
		const box = label.getBoundingClientRect();
		return { top: box.top, height: box.height };
	});
}

/**
 * Asserts that the label of the line at the point lies below the bar, as high as a label away from
 * the bar, and in the same place after the dragovers of a second hover, which measure the label
 * that the first one placed.
 */
async function assertSteadyLabel(editorPage, point) {
	const bar = await editorPage.evaluate(() => document.querySelector(".slide-nav-drop-hint").getBoundingClientRect().bottom);
	const first = await labelBox(editorPage);
	await hover(editorPage, point);
	const second = await labelBox(editorPage);
	assert.ok(first.height >= 16, `the label is ${first.height} px high, as high as its text`);
	assert.ok(first.top >= bar, `the label at ${first.top} lies below the bar, which ends at ${bar}`);
	assert.deepEqual(second, first, "the label keeps its place at the next dragovers");
}

for (const outline of [outlineOf(), null]) {
	test(`${outline === null ? "without" : "with"} an outline, the bar of the two halves gets room at the top of the list during a drag, so that it covers neither the first item nor the line and the label of the first place`, async (t) => {
		await withEditor(
			t,
			"kennedy",
			async (editorPage) => {
				await startDrag(editorPage, "table-1");
				const point = await pointAt(editorPage, "intro-1", "upper", "left");
				await hover(editorPage, point);
				const seen = await editorPage.evaluate(() => {
					const bottomOf = (element) => element.getBoundingClientRect().bottom;
					const topOf = (element) => element.getBoundingClientRect().top;
					const list = document.querySelector(".slide-nav-list");
					const line = list.querySelector(".slide-nav-drop-line");
					return {
						bar: bottomOf(document.querySelector(".slide-nav-drop-hint")),
						first: topOf(list.querySelector(".slide-nav-list > :not(.slide-nav-drop-line)")),
						line: line === null ? null : topOf(line),
						label: line === null ? null : topOf(line.querySelector(".slide-nav-drop-label")),
					};
				});
				assert.notEqual(seen.line, null);
				for (const part of ["first", "line", "label"]) {
					assert.ok(seen[part] >= seen.bar, `the ${part} at ${seen[part]} lies below the bar, which ends at ${seen.bar}`);
				}
				await assertSteadyLabel(editorPage, point);

				// The end of the drag takes the room back.
				await editorPage.mouse.up();
				assert.equal(await editorPage.evaluate(() => document.querySelector(".slide-nav-list").style.paddingTop), "");
			},
			{ outline }
		);
	});
}

test("in a scrolled list, the label of a place whose line lies just below the bar stays below the line at its height", async (t) => {
	await withEditor(
		t,
		"kennedy",
		async (editorPage) => {
			await editorPage.evaluate(() => {
				document.querySelector(".slide-nav-list").scrollTop = 300;
			});
			await startDrag(editorPage, "table-2");
			await editorPage.waitForFunction(() => document.querySelector(".slide-nav-list").style.paddingTop !== "");
			// The top of the row of plot-3, and so the line of the place above it, lies 34 px below the top of the list.
			const point = await editorPage.evaluate(() => {
				const list = document.querySelector(".slide-nav-list");
				const rowOfPlot = () => document.querySelector('.slide-nav-row[data-page-id="plot-3"]').getBoundingClientRect();
				list.scrollTop += rowOfPlot().top - (list.getBoundingClientRect().top + 34);
				return { x: list.getBoundingClientRect().left + list.clientWidth * 0.25, y: rowOfPlot().top + 32 };
			});
			await hover(editorPage, point);
			assert.equal((await dropLine(editorPage)).label, "step 3 of Plot");
			await assertSteadyLabel(editorPage, point);
			await editorPage.mouse.up();
		},
		{ height: 700 }
	);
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

test("a slide carries its hidden last step in a drag, and the gap below a slide whose steps the list hides comes after that hidden step", async (t) => {
	const names = ["intro-1", "plot-1", "plot-2", "plot-3-hide", "summary-1"];
	await withEditor(
		t,
		"kennedy",
		async (editorPage) => {
			await dragRow(editorPage, "plot-1", "summary-1", "lower", "left");
			assert.deepEqual((await state(editorPage)).pages, ["intro-1", "summary-1", "plot-1", "plot-2", "plot-3-hide"]);
			await editorPage.evaluate(() => window.testUi.actions.get("undo").funct());
			await editorPage.locator('.slide-nav-row[data-page-id="plot-1"] .slide-nav-collapse').click();
			await dragRow(editorPage, "intro-1", "plot-1", "lower", "left");
			assert.deepEqual((await state(editorPage)).pages, ["plot-1", "plot-2", "plot-3-hide", "intro-1", "summary-1"]);
		},
		{ file: drawing(...names.map((name) => page(name, cells(name)))), outline: outlineOf(names) }
	);
});

test("the gap below a collapsed slide with a hidden page between its steps comes after its last step", async (t) => {
	await withEditor(t, "kennedy", async (editorPage) => {
		await editorPage.locator('.slide-nav-row[data-page-id="plot-1"] .slide-nav-collapse').click();
		await dragRow(editorPage, "intro-1", "plot-1", "lower", "left");
		assert.deepEqual((await state(editorPage)).pages, ["plot-1", "plot-2", "aside-1-hide", "plot-3", "intro-1", "table-1", "table-2", "summary-1"]);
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

test("a slide dropped above the slides before it shows no number until the save, and the slides that it passed keep theirs", async (t) => {
	await withEditor(t, "kennedy", async (editorPage) => {
		await dragRow(editorPage, "summary-1", "plot-1", "upper", "left");
		assert.deepEqual((await state(editorPage)).pages, [
			"intro-1", "summary-1", "plot-1", "plot-2", "aside-1-hide", "plot-3", "table-1", "table-2",
		]);
		assert.equal(await numberOf(editorPage, "intro-1"), "1");
		assert.equal(await numberOf(editorPage, "summary-1"), "");
		assert.equal(await numberOf(editorPage, "plot-1"), "2");
		assert.equal(await numberOf(editorPage, "table-1"), "3");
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
			...outlineOf(),
			sections: [
				...outlineOf().sections,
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
		// Each page shown once and an edit of the first page, which writes that page alone in the form of
		// the editor, so that the drop runs on a file whose other pages keep their stored text.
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
	await withEditor(
		t,
		"kennedy",
		async (editorPage) => {
			await dragRow(editorPage, "plot-3", "table-2", "lower", "right");
			assert.deepEqual(await state(editorPage), {
				pages: ["intro-1", "plot-1", "plot-2", "aside-1-hide", "table-1", "table-2", "plot-3", "summary-1"],
				current: "plot-3",
				undos: 1,
				redos: 0,
			});
		},
		{ outline: null }
	);
});

test("without slide-moves.js, no row drags", async (t) => {
	await withEditor(
		t,
		"kennedy",
		async (editorPage) => {
			assert.equal(await rowOf(editorPage, "table-1").getAttribute("draggable"), null);
			assert.deepEqual((await state(editorPage)).pages, NAMES);
		},
		{ plugins: PLUGINS.filter((name) => name !== "slide-moves.js") }
	);
});

test("a click with Ctrl adds and removes a row, a click with Shift selects the rows from the anchor, Shift with an arrow key extends them, and a click without a key or a page tab selects one row", async (t) => {
	await withEditor(t, "kennedy", async (editorPage) => {
		await selectRows(editorPage, "plot-1", "table-1");
		assert.deepEqual(await selection(editorPage), { selected: ["plot-1", "table-1"], tinted: ["plot-1", "table-1"] });
		assert.equal((await state(editorPage)).current, "table-1");

		await rowOf(editorPage, "table-1").click({ modifiers: ["ControlOrMeta"] });
		assert.deepEqual(await selection(editorPage), { selected: ["plot-1"], tinted: [] });
		assert.equal((await state(editorPage)).current, "plot-1");

		await rowOf(editorPage, "intro-1").click();
		await rowOf(editorPage, "table-1").click({ modifiers: ["Shift"] });
		const range = ["intro-1", "plot-1", "plot-2", "aside-1-hide", "plot-3", "table-1"];
		assert.deepEqual(await selection(editorPage), { selected: range, tinted: range });
		assert.equal((await state(editorPage)).current, "table-1");

		await editorPage.locator(".slide-nav-list").press("Shift+ArrowDown");
		assert.deepEqual((await selection(editorPage)).selected, [...range, "table-2"]);
		assert.equal((await state(editorPage)).current, "table-2");

		await editorPage.locator(".slide-nav-list").press("ArrowDown");
		assert.deepEqual(await selection(editorPage), { selected: ["summary-1"], tinted: [] });

		await rowOf(editorPage, "plot-1").click({ modifiers: ["ControlOrMeta"] });
		await editorPage.evaluate(() => window.testUi.selectPage(window.testUi.pages[0]));
		assert.deepEqual(await selection(editorPage), { selected: ["intro-1"], tinted: [] });
		assert.deepEqual((await state(editorPage)).undos, 0);
	});
});

test("a drag of a row of a selection moves every selected row as one step of the undo history, and a drag of another row moves that row alone", async (t) => {
	await withEditor(t, "kennedy", async (editorPage) => {
		await selectRows(editorPage, "intro-1", "table-1");
		await rowOf(editorPage, "summary-1").scrollIntoViewIfNeeded();
		await startDrag(editorPage, "table-1");
		await hover(editorPage, await pointAt(editorPage, "summary-1", "lower", "left"));
		assert.equal((await dropLine(editorPage)).label, "2 rows as slides after Summary");
		assert.deepEqual(
			await editorPage.evaluate(() => [...document.querySelectorAll(".slide-nav-dragged")].map((row) => row.getAttribute("data-page-id"))),
			["intro-1", "table-1"]
		);
		await editorPage.mouse.up();
		const moved = ["plot-1", "plot-2", "aside-1-hide", "plot-3", "summary-1", "intro-1", "table-1", "table-2"];
		assert.deepEqual(await state(editorPage), { pages: moved, current: "table-1", undos: 1, redos: 0 });
		assert.deepEqual((await selection(editorPage)).selected, ["intro-1", "table-1"]);

		await editorPage.evaluate(() => window.testUi.undo());
		assert.deepEqual(await pageIds(editorPage), NAMES);

		await start(editorPage);
		await selectRows(editorPage, "intro-1", "table-1");
		await dragRow(editorPage, "summary-1", "plot-1", "upper", "left");
		assert.deepEqual((await state(editorPage)).pages, [
			"intro-1", "summary-1", "plot-1", "plot-2", "aside-1-hide", "plot-3", "table-1", "table-2",
		]);
	});
});

test("selected steps that drop at a slide place become one new slide under the name typed in the dialog", async (t) => {
	await withEditor(t, "kennedy", async (editorPage) => {
		await selectRows(editorPage, "plot-2", "plot-3");
		await dragRow(editorPage, "plot-3", "summary-1", "lower", "left");
		assert.equal(await dialog(editorPage).locator("input").inputValue(), "plot-new");
		await dialog(editorPage).locator("input").fill("detail");
		await pressInDialog(editorPage, "Move");
		assert.deepEqual(await state(editorPage), {
			pages: ["intro-1", "plot-1", "aside-1-hide", "table-1", "table-2", "summary-1", "detail-1", "detail-2"],
			current: "detail-2",
			undos: 1,
			redos: 0,
		});
	});
});
