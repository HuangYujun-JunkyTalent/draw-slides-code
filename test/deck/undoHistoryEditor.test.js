// The undo history of the editor of a section file, through undo-history.plugin.js and the plugins
// of the Slides list in the draw.io editor of the submodule, driven headless through the browser of
// the build: the page changes that stay out of the history, the page that an undo and a redo show,
// the size of the history and its setting, the undo of a move, a rename and a removal of pages
// after a merge, the pages and the cells after a merge of a text without an edit, and the keys of
// undo in a text field and on a checkbox.
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { page } = require("./deckHelpers");
const {
	LIST_SETTINGS: SETTINGS,
	EXAMPLE_NAMES: NAMES,
	EXAMPLE_FILE: FILE,
	exampleCells: cells,
	useBrowser,
	sendLoaded,
	load,
	withEditor: withListEditor,
	state,
	documentText,
} = require("./slideListHarness");

useBrowser();

/** Opens the editor in a page of the height 900, loads the example deck without an outline, and runs the test. */
function withEditor(t, theme, run) {
	return withListEditor(t, theme, run, { height: 900, outline: null });
}

/** Merges a text into the drawing as the extension merges a change of the document. */
function merge(editorPage, xml) {
	return sendLoaded(editorPage, { action: "merge", xml });
}

/** Gives the title of the page of the name a new value, as one edit. */
function editTitle(editorPage, name, value) {
	return editorPage.evaluate(
		([pageName, text]) => {
			const graph = window.testUi.editor.graph;
			graph.model.setValue(graph.model.getCell(`title-${pageName}`), text);
		},
		[name, value]
	);
}

/** The value of the title of the page of the name, from the cells of the page, which a page holds once shown. */
function titleOf(editorPage, name) {
	return editorPage.evaluate((pageName) => {
		const find = (cell, id) =>
			cell.id === id ? cell : (cell.children || []).map((child) => find(child, id)).find(Boolean);
		const title = find(window.testUi.getPageById(pageName).root, `title-${pageName}`);
		return title ? title.value : null;
	}, name);
}

/** Selects the page of the name through the API of draw.io, as its menus do. */
function selectPage(editorPage, name) {
	return editorPage.evaluate((pageName) => {
		const ui = window.testUi;
		ui.selectPage(ui.getPageById(pageName));
	}, name);
}

/** Clicks the empty canvas, which gives the keys to draw.io, and presses the keys there. */
async function pressOnCanvas(editorPage, keys) {
	const point = await editorPage.evaluate(() => {
		const rect = window.testUi.editor.graph.container.getBoundingClientRect();
		return { x: rect.right - 40, y: rect.bottom - 40 };
	});
	await editorPage.mouse.click(point.x, point.y);
	await editorPage.keyboard.press(keys);
}

/**
 * The drop of the slide `table` into the slide `plot` after its step 1, as the Slides list makes it:
 * a move of the two pages and four new names in one update, which is one edit.
 */
function dropTableIntoPlot(editorPage) {
	return editorPage.evaluate(() => {
		const ui = window.testUi;
		const model = ui.editor.graph.model;
		const byId = (id) => ui.getPageById(id);
		model.beginUpdate();
		try {
			ui.movePages(ui.getPageIndex(byId("table-1")), ui.getPageIndex(byId("table-2")), 2);
			model.execute(new RenamePage(ui, byId("table-1"), "plot-2"));
			model.execute(new RenamePage(ui, byId("table-2"), "plot-3"));
			model.execute(new RenamePage(ui, byId("plot-2"), "plot-4"));
			model.execute(new RenamePage(ui, byId("plot-3"), "plot-5"));
		} finally {
			model.endUpdate();
		}
	});
}

const AFTER_DROP = ["intro-1", "plot-1", "plot-2", "plot-3", "plot-4", "aside-1-hide", "plot-5", "summary-1"];

for (const theme of ["kennedy", "min"]) {
	test(`in the theme ${theme}, the clicks on rows and on a page tab take no step of the history, and one Ctrl+Z on the canvas takes back an edit on another page and shows that page`, async (t) => {
		await withEditor(t, theme, async (editorPage) => {
			await selectPage(editorPage, "intro-1");
			await editTitle(editorPage, "intro-1", "Edited");
			for (const id of ["plot-2", "table-1", "summary-1"]) {
				await editorPage.locator(`.slide-nav-row[data-page-id="${id}"]`).click();
			}
			await editorPage.locator(".geTabContainer .geTab", { hasText: "plot-3" }).first().click();
			assert.deepEqual(await state(editorPage), { pages: NAMES, current: "plot-3", undos: 1, redos: 0 });

			await pressOnCanvas(editorPage, "Control+z");
			assert.deepEqual(await state(editorPage), { pages: NAMES, current: "intro-1", undos: 0, redos: 1 });
			assert.equal(await titleOf(editorPage, "intro-1"), "intro-1");

			// A page change after the undo keeps the redo, which shows the page of the edit again.
			await editorPage.locator('.slide-nav-row[data-page-id="table-2"]').click();
			assert.deepEqual(await state(editorPage), { pages: NAMES, current: "table-2", undos: 0, redos: 1 });
			await pressOnCanvas(editorPage, "Control+Shift+z");
			assert.deepEqual(await state(editorPage), { pages: NAMES, current: "intro-1", undos: 1, redos: 0 });
			assert.equal(await titleOf(editorPage, "intro-1"), "Edited");
		});
	});

	test(`in the theme ${theme}, Ctrl+Z, Ctrl+Shift+Z and Ctrl+Y in a text field undo the typing and reach no listener on the window, while Ctrl+Z on the canvas undoes in draw.io`, async (t) => {
		await withEditor(t, theme, async (editorPage) => {
			await editorPage.evaluate(() => {
				// The stand-in of the listener of the webview of VS Code on the window, which sends the
				// keys of undo and redo to the workbench.
				window.reachedWindow = [];
				window.addEventListener("keydown", (evt) => {
					if (evt.ctrlKey && /^[zy]$/i.test(evt.key)) {
						window.reachedWindow.push(evt.key);
					}
				});
			});
			await editTitle(editorPage, "intro-1", "Edited");
			// A text field of the page, as the Format panel and the dialogs of draw.io hold them, above
			// the editor in every theme.
			await editorPage.evaluate(() => {
				const field = document.createElement("input");
				field.type = "text";
				field.id = "test-field";
				field.value = "12";
				field.style.cssText = "position: fixed; left: 300px; top: 300px; z-index: 100000;";
				document.body.appendChild(field);
			});
			const field = editorPage.locator("#test-field");
			await field.click();
			await field.press("End");
			await editorPage.keyboard.type("77");
			await editorPage.keyboard.press("Control+z");
			assert.equal(await field.inputValue(), "12");
			await editorPage.keyboard.press("Control+Shift+z");
			assert.equal(await field.inputValue(), "1277");
			await editorPage.keyboard.press("Control+z");
			await editorPage.keyboard.press("Control+y");
			assert.equal(await field.inputValue(), "1277");
			assert.deepEqual(await editorPage.evaluate(() => window.reachedWindow), []);
			assert.equal(await titleOf(editorPage, "intro-1"), "Edited");

			await pressOnCanvas(editorPage, "Control+z");
			assert.equal(await titleOf(editorPage, "intro-1"), "intro-1");
			assert.deepEqual(await editorPage.evaluate(() => window.reachedWindow), []);
		});
	});
}

for (const theme of ["kennedy", "min"]) {
	test(`in the theme ${theme}, Ctrl+Z and Ctrl+Shift+Z on the checkbox Fill of the Format panel undo and redo its click in draw.io and reach no listener on the window`, async (t) => {
		await withEditor(t, theme, async (editorPage) => {
			await editorPage.evaluate(() => {
				window.reachedWindow = [];
				window.addEventListener("keydown", (evt) => {
					if (evt.ctrlKey && /^[zy]$/i.test(evt.key)) {
						window.reachedWindow.push(evt.key);
					}
				});
				const ui = window.testUi;
				const graph = ui.editor.graph;
				ui.selectPage(ui.getPageById("intro-1"));
				graph.setSelectionCell(graph.model.getCell("box-intro-1"));
			});
			const fill = editorPage
				.locator(".geFormatContainer input[type=checkbox]:visible")
				.filter({ has: editorPage.locator("xpath=..", { hasText: /^Fill/ }) })
				.first();
			const style = () => editorPage.evaluate(() => window.testUi.editor.graph.model.getCell("box-intro-1").style);
			const before = await style();
			await fill.click();
			const clicked = await style();
			assert.notEqual(clicked, before);
			assert.equal(await editorPage.evaluate(() => document.activeElement.type), "checkbox");

			await editorPage.keyboard.press("Control+z");
			assert.equal(await style(), before);
			await editorPage.keyboard.press("Control+Shift+z");
			assert.equal(await style(), clicked);
			assert.deepEqual(await editorPage.evaluate(() => window.reachedWindow), []);
		});
	});
}

test("a merge of the text before an edit, as Edit > Undo of VS Code sends it, gives the drawing the pages of a deleted slide and a cell as the text holds them, and the next autosave keeps them", async (t) => {
	await withEditor(t, "kennedy", async (editorPage) => {
		await editTitle(editorPage, "intro-1", "Edited");
		const edited = await documentText(editorPage);

		// Delete slide of the menu on the slide table: the removal of its two pages in one edit.
		await editorPage.evaluate(() => {
			const ui = window.testUi;
			const model = ui.editor.graph.model;
			model.beginUpdate();
			try {
				ui.removePage(ui.getPageById("table-1"));
				ui.removePage(ui.getPageById("table-2"));
			} finally {
				model.endUpdate();
			}
		});
		assert.deepEqual((await state(editorPage)).pages, NAMES.filter((name) => !name.startsWith("table-")));
		await merge(editorPage, edited);
		assert.deepEqual((await state(editorPage)).pages, NAMES);

		await selectPage(editorPage, "intro-1");
		await editTitle(editorPage, "intro-1", "Edited again");
		assert.match(await documentText(editorPage), /name="table-1"/);
		await merge(editorPage, edited);
		assert.equal(await titleOf(editorPage, "intro-1"), "Edited");
		assert.equal(await documentText(editorPage), edited);
	});
});

test("a switch to a page in the form of the editor writes no text of the file and sends no autosave, and the first switch to a page out of that form sends the file in that form", async (t) => {
	await withEditor(t, "kennedy", async (editorPage) => {
		const visits = await editorPage.evaluate(() => {
			const ui = window.testUi;
			const getFileData = ui.getFileData;
			let calls = 0;
			ui.getFileData = function () {
				calls++;
				return getFileData.apply(this, arguments);
			};
			// Shows every page and then the first page again, as clicks on the rows of the list do.
			const visit = () => {
				const autosaves = window.autosaves;
				const before = calls;
				for (const each of ui.pages.slice(1)) {
					ui.selectPage(each);
				}
				ui.selectPage(ui.pages[0]);
				return {
					autosaves: window.autosaves - autosaves,
					written: calls - before,
					sameAsFile: window.lastXml === getFileData.call(ui, true),
				};
			};
			const first = visit();
			const second = visit();
			const graph = ui.editor.graph;
			graph.model.setValue(graph.model.getCell("title-intro-1"), "Intro");
			const edited = visit();
			return { first, second, edited };
		});
		// The example file is out of the form of the editor, so the first visit sends each of the
		// seven other pages in that form.
		assert.deepEqual(visits, {
			first: { autosaves: 7, written: 7, sameAsFile: true },
			second: { autosaves: 0, written: 0, sameAsFile: true },
			edited: { autosaves: 0, written: 0, sameAsFile: true },
		});
		assert.match(await documentText(editorPage), /value="Intro"/);
		assert.deepEqual(await state(editorPage), { pages: NAMES, current: "intro-1", undos: 1, redos: 0 });
	});
});

test("the autosave of an edit writes the text of the current page alone and sends the text that draw.io writes, after page operations, a merge and a load", async (t) => {
	await withEditor(t, "kennedy", async (editorPage) => {
		await editorPage.evaluate(() => {
			// Counts the models of pages that the text of each autosave writes, through the wrapper of
			// the plugin, which hands each page it writes again to the function of draw.io.
			const getPrettyXml = mxUtils.getPrettyXml;
			window.modelsWritten = 0;
			mxUtils.getPrettyXml = function (node) {
				if (node != null && node.nodeName === "mxGraphModel") {
					window.modelsWritten++;
				}
				return getPrettyXml.apply(this, arguments);
			};
		});
		// Moves a cell of the current page, and gives the models that the autosave wrote, and whether
		// the autosave is the text that draw.io writes without the kept texts, through an argument
		// more than the autosave passes.
		const edit = () =>
			editorPage.evaluate(
				() =>
					new Promise((done) => {
						const ui = window.testUi;
						const graph = ui.editor.graph;
						const before = window.lastXml;
						const written = window.modelsWritten;
						graph.moveCells([graph.getChildVertices(graph.getDefaultParent())[0]], 1, 0);
						const models = window.modelsWritten - written;
						const wait = () =>
							window.lastXml !== before
								? done({ models, same: window.lastXml === ui.getFileData(true, null) })
								: setTimeout(wait, 1);
						wait();
					})
			);
		const check = async (label, operation, argument) => {
			await editorPage.evaluate(operation, argument);
			assert.equal((await edit()).same, true, `${label}: the autosave is the text of draw.io`);
			assert.deepEqual(await edit(), { models: 1, same: true }, `${label}: the next edit`);
		};
		await check("a first edit", () => {});
		await check("a switch", () => window.testUi.selectPage(window.testUi.pages[3]));
		await check("a switch back", () => window.testUi.selectPage(window.testUi.pages[0]));
		await check("a new name of another page", () => {
			const ui = window.testUi;
			ui.editor.graph.model.execute(new RenamePage(ui, ui.pages[2], "renamed-1"));
		});
		await check("a move of a page", () => window.testUi.movePages(4, 4, 1));
		await check("an undo", () => window.testUi.actions.get("undo").funct());
		await check("a redo", () => window.testUi.actions.get("redo").funct());
		await check("a duplicate of a page", () => window.testUi.duplicatePage(window.testUi.pages[1]));
		await check("a removal of a page", () => window.testUi.removePage(window.testUi.pages[5]));
		await check("a background color", () => window.testUi.setBackgroundColor("#eeeeee"));
		await check("an inserted page", () => {
			const ui = window.testUi;
			ui.insertPage();
			ui.selectPage(ui.pages[0]);
		});

		// A merge of a change of a page that is not shown, as the extension merges a change of the document.
		const { text, other } = await editorPage.evaluate(() => {
			const ui = window.testUi;
			return { text: ui.getFileData(true, null), other: ui.pages[4].getId() };
		});
		const merged = text.replace(
			new RegExp(`(<diagram[^>]*id="${other}"[\\s\\S]*?<mxGeometry[^>]*?x=")(\\d+)`),
			(all, head, x) => head + (Number(x) + 7)
		);
		assert.notEqual(merged, text);
		await merge(editorPage, merged);
		await check("a merge of another page", () => {});
		await check("a switch to the merged page", (id) => window.testUi.selectPage(window.testUi.getPageById(id)), other);
		await load(editorPage, FILE);
		await check("a load of the file again", () => {});
		await check("a switch after the load", () => window.testUi.selectPage(window.testUi.pages[2]));
	});
});

test("the history keeps an edit through 250 page changes, keeps 200 edits of 210, and follows a new size of the setting", async (t) => {
	await withEditor(t, "kennedy", async (editorPage) => {
		await editTitle(editorPage, "intro-1", "Edited");
		await editorPage.evaluate((names) => {
			const ui = window.testUi;
			for (let i = 0; i < 250; i++) {
				ui.selectPage(ui.getPageById(names[1 + (i % (names.length - 1))]));
			}
		}, NAMES);
		assert.deepEqual(await state(editorPage), { pages: NAMES, current: "table-1", undos: 1, redos: 0 });

		await selectPage(editorPage, "plot-2");
		for (let i = 1; i <= 210; i++) {
			await editTitle(editorPage, "plot-2", `Edit ${i}`);
		}
		assert.deepEqual(await state(editorPage), { pages: NAMES, current: "plot-2", undos: 200, redos: 0 });

		// A smaller size keeps the newest edits, and the undo of all of them stops at the edit 160.
		await editorPage.evaluate((settings) => {
			window.toEditor({ action: "drawSlidesCodeSettings", settings });
		}, { ...SETTINGS, undoHistorySize: 50 });
		assert.deepEqual(await state(editorPage), { pages: NAMES, current: "plot-2", undos: 50, redos: 0 });
		await editorPage.evaluate(() => {
			const manager = window.testUi.editor.undoManager;
			while (manager.canUndo()) {
				manager.undo();
			}
		});
		assert.equal(await titleOf(editorPage, "plot-2"), "Edit 160");
		assert.equal(await editorPage.evaluate(() => window.testUi.editor.undoManager.size), 50);

		// A larger size keeps the history, and new edits fill it up to the size.
		await editorPage.evaluate((settings) => {
			window.toEditor({ action: "drawSlidesCodeSettings", settings });
		}, { ...SETTINGS, undoHistorySize: 60 });
		for (let i = 0; i < 70; i++) {
			await editTitle(editorPage, "plot-2", `Again ${i}`);
		}
		assert.deepEqual(await state(editorPage), { pages: NAMES, current: "plot-2", undos: 60, redos: 0 });
	});
});

test("the undo of Insert slide and of Duplicate Page from another page removes the new page and shows the page before", async (t) => {
	await withEditor(t, "kennedy", async (editorPage) => {
		await selectPage(editorPage, "plot-1");
		// Insert slide of insert-slide.plugin.js: a copy of a layout after the current page, selected.
		await editorPage.evaluate((xml) => {
			const ui = window.testUi;
			const diagram = mxUtils.parseXml(xml).documentElement;
			diagram.removeAttribute("id");
			const copy = ui.updatePageRoot(new DiagramPage(diagram));
			copy.setName("layout-new-1");
			ui.selectPage(ui.insertPage(copy, ui.getSelectedPageIndex() + 1));
		}, page("layout-1", cells("layout")));
		const inserted = [...NAMES.slice(0, 2), "layout-new-1", ...NAMES.slice(2)];
		assert.deepEqual(await state(editorPage), { pages: inserted, current: "layout-new-1", undos: 1, redos: 0 });
		await editorPage.locator('.slide-nav-row[data-page-id="summary-1"]').click();
		await pressOnCanvas(editorPage, "Control+z");
		assert.deepEqual(await state(editorPage), { pages: NAMES, current: "plot-1", undos: 0, redos: 1 });
		await pressOnCanvas(editorPage, "Control+Shift+z");
		assert.deepEqual(await state(editorPage), { pages: inserted, current: "layout-new-1", undos: 1, redos: 0 });

		await selectPage(editorPage, "table-1");
		await editorPage.evaluate(() => window.testUi.actions.get("duplicatePage").funct());
		assert.equal((await state(editorPage)).pages.length, NAMES.length + 2);
		await editorPage.locator('.slide-nav-row[data-page-id="intro-1"]').click();
		await pressOnCanvas(editorPage, "Control+z");
		assert.deepEqual(await state(editorPage), { pages: inserted, current: "table-1", undos: 1, redos: 1 });
	});
});

test("an undo after a merge that removed the page of the edit runs without an error and leaves a page of the file shown", async (t) => {
	await withEditor(t, "kennedy", async (editorPage) => {
		await selectPage(editorPage, "plot-2");
		await editTitle(editorPage, "plot-2", "Edited");
		await selectPage(editorPage, "table-1");
		const text = await documentText(editorPage);
		await merge(editorPage, text.replace(/\s*<diagram\b[^>]*name="plot-2"[\s\S]*?<\/diagram>/, ""));
		const withoutPlot2 = NAMES.filter((name) => name !== "plot-2");
		assert.deepEqual(await state(editorPage), { pages: withoutPlot2, current: "table-1", undos: 1, redos: 0 });
		await pressOnCanvas(editorPage, "Control+z");
		assert.deepEqual(await state(editorPage), { pages: withoutPlot2, current: "table-1", undos: 0, redos: 1 });
	});
});

test("the undo and the redo of a drop of pages go by the ids of the pages after a merge that adds or removes a page", async (t) => {
	await withEditor(t, "kennedy", async (editorPage) => {
		await dropTableIntoPlot(editorPage);
		assert.deepEqual((await state(editorPage)).pages, AFTER_DROP);
		const dropped = await documentText(editorPage);

		// A page added at the start, as an agent adds a slide in the text.
		await merge(editorPage, dropped.replace(/(<mxfile[^>]*>\n)/, `$1    ${page("agent-1", cells("agent-1"))}\n`));
		assert.deepEqual((await state(editorPage)).pages, ["agent-1", ...AFTER_DROP]);
		await editorPage.evaluate(() => window.testUi.undo());
		assert.deepEqual((await state(editorPage)).pages, ["agent-1", ...NAMES]);
		await editorPage.evaluate(() => window.testUi.redo());
		assert.deepEqual((await state(editorPage)).pages, ["agent-1", ...AFTER_DROP]);
		assert.deepEqual(
			await editorPage.evaluate(() => window.testUi.pages.map((each) => each.getId())),
			["agent-1", "intro-1", "plot-1", "table-1", "table-2", "plot-2", "aside-1-hide", "plot-3", "summary-1"]
		);

		// The first page removed.
		await load(editorPage, FILE);
		await dropTableIntoPlot(editorPage);
		await merge(editorPage, (await documentText(editorPage)).replace(/\s*<diagram\b[^>]*name="intro-1"[\s\S]*?<\/diagram>/, ""));
		await editorPage.evaluate(() => window.testUi.undo());
		assert.deepEqual((await state(editorPage)).pages, NAMES.slice(1));
		await editorPage.evaluate(() => window.testUi.redo());
		assert.deepEqual((await state(editorPage)).pages, AFTER_DROP.slice(1));
	});
});

test("the undo of a removal of the pages of a slide puts them back by the ids of their neighbours after a merge that adds a page", async (t) => {
	await withEditor(t, "kennedy", async (editorPage) => {
		await editorPage.evaluate(() => {
			const ui = window.testUi;
			const model = ui.editor.graph.model;
			model.beginUpdate();
			try {
				ui.removePage(ui.getPageById("table-1"));
				ui.removePage(ui.getPageById("table-2"));
			} finally {
				model.endUpdate();
			}
		});
		const removed = await documentText(editorPage);
		await merge(editorPage, removed.replace(/(<mxfile[^>]*>\n)/, `$1    ${page("agent-1", cells("agent-1"))}\n`));
		await editorPage.evaluate(() => window.testUi.undo());
		assert.deepEqual((await state(editorPage)).pages, ["agent-1", ...NAMES]);
		await editorPage.evaluate(() => window.testUi.redo());
		assert.deepEqual(
			(await state(editorPage)).pages,
			["agent-1", ...NAMES.filter((name) => !name.startsWith("table-"))]
		);
	});
});

test("a merge of the text before a drop, as Edit > Undo of VS Code sends it, gives the pages the order and the names of that text, and the redo of draw.io makes the drop again", async (t) => {
	await withEditor(t, "kennedy", async (editorPage) => {
		const before = (await state(editorPage)).pages;
		await editTitle(editorPage, "intro-1", "Edited");
		const edited = await documentText(editorPage);
		await dropTableIntoPlot(editorPage);
		assert.deepEqual((await state(editorPage)).pages, AFTER_DROP);

		await merge(editorPage, edited);
		assert.deepEqual(await state(editorPage), { pages: before, current: "intro-1", undos: 2, redos: 0 });
		assert.equal(await documentText(editorPage), edited);

		// The undo of the drop then changes no page, and its redo makes the drop again.
		await editorPage.evaluate(() => window.testUi.undo());
		assert.deepEqual((await state(editorPage)).pages, before);
		await editorPage.evaluate(() => window.testUi.redo());
		assert.deepEqual((await state(editorPage)).pages, AFTER_DROP);
	});
});
