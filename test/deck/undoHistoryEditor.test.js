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

	test(`in the theme ${theme}, the undo keys of the system in a text field, Cmd+Z and Cmd+Shift+Z on macOS and Ctrl+Z, Ctrl+Shift+Z and Ctrl+Y elsewhere, undo the typing and reach no listener on the window, while Ctrl+Z on the canvas undoes in draw.io`, async (t) => {
		await withEditor(t, theme, async (editorPage) => {
			await editorPage.evaluate(() => {
				// The stand-in of the listener of the webview of VS Code on the window, which sends the
				// keys of undo and redo to the workbench.
				window.reachedWindow = [];
				window.addEventListener("keydown", (evt) => {
					if ((evt.ctrlKey || evt.metaKey) && /^[zy]$/i.test(evt.key)) {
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
			// The browser undoes the typing of a field with Cmd on macOS and with Ctrl elsewhere, and
			// takes Ctrl+Y as redo off macOS alone.
			await editorPage.keyboard.press("ControlOrMeta+z");
			assert.equal(await field.inputValue(), "12");
			await editorPage.keyboard.press("ControlOrMeta+Shift+z");
			assert.equal(await field.inputValue(), "1277");
			if (process.platform !== "darwin") {
				await editorPage.keyboard.press("Control+z");
				await editorPage.keyboard.press("Control+y");
				assert.equal(await field.inputValue(), "1277");
			}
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

test("showing pages, a move of pages and the load write no text of the file and send no autosave, and an edit writes the edited page alone in the form of the editor", async (t) => {
	await withEditor(t, "kennedy", async (editorPage) => {
		const result = await editorPage.evaluate(() => {
			const ui = window.testUi;
			const graph = ui.editor.graph;
			const getFileData = ui.getFileData;
			let calls = 0;
			ui.getFileData = function () {
				calls++;
				return getFileData.apply(this, arguments);
			};
			// The text of each page in the file, by the id of the page.
			const pageTexts = (xml) => {
				const texts = {};
				for (const each of xml.split("<diagram ").slice(1)) {
					texts[each.match(/id="([^"]+)"/)[1]] = each.replace(/<\/mxfile>\s*$/, "");
				}
				return texts;
			};
			const loaded = pageTexts(getFileData.call(ui, true));
			// Shows every page and then the first page again, as clicks on the rows of the list do.
			const visit = () => {
				const autosaves = window.autosaves;
				const before = calls;
				for (const each of ui.pages.slice(1)) {
					ui.selectPage(each);
				}
				ui.selectPage(ui.pages[0]);
				return { autosaves: window.autosaves - autosaves, written: calls - before };
			};
			// The ids of the pages whose text differs from their text at the load.
			const changed = () => {
				const now = pageTexts(window.lastXml);
				return Object.keys(now).filter((id) => now[id] !== loaded[id]).sort();
			};
			const first = visit();
			const second = visit();
			graph.model.setValue(graph.model.getCell("title-intro-1"), "Intro");
			const edited = { autosaves: window.autosaves, changed: changed() };
			ui.selectPage(ui.pages[1]);
			ui.movePage(1, 3);
			const moved = { order: ui.pages.map((each) => each.getId()).join(" "), changed: changed() };
			graph.model.setValue(graph.model.getCell("title-plot-1"), "Plot");
			const editedShown = { changed: changed() };
			return { first, second, edited, moved, editedShown, stored: loaded["plot-2"] };
		});
		// The example file is out of the form of the editor, as a file that another program wrote.
		assert.match(result.stored, /<mxGraphModel pageWidth="1920" pageHeight="1080">/);
		assert.deepEqual(result.first, { autosaves: 0, written: 0 });
		assert.deepEqual(result.second, { autosaves: 0, written: 0 });
		assert.deepEqual(result.edited, { autosaves: 1, changed: ["intro-1"] });
		assert.deepEqual(result.moved, { order: "intro-1 plot-2 aside-1-hide plot-1 plot-3 table-1 table-2 summary-1", changed: ["intro-1"] });
		assert.deepEqual(result.editedShown, { changed: ["intro-1", "plot-1"] });
		const text = await documentText(editorPage);
		assert.match(text, /value="Intro"/);
		assert.match(text, /value="Plot"/);
		assert.match(text, /<mxCell id="title-plot-2" value="plot-2" style="text;html=1;fontSize=60;" vertex="1" parent="1">/);
	});
});

test("a merged text out of the form of the editor keeps its form, on the page shown and on another page, through page switches and an edit of a third page", async (t) => {
	await withEditor(t, "kennedy", async (editorPage) => {
		const merged = FILE.replace('value="plot-2"', 'value="Merged"').replace('value="intro-1"', 'value="Shown"');
		await merge(editorPage, merged);
		const result = await editorPage.evaluate(() => {
			const ui = window.testUi;
			const graph = ui.editor.graph;
			const autosaves = window.autosaves;
			ui.selectPage(ui.pages.find((each) => each.getId() == "plot-2"));
			ui.selectPage(ui.pages[0]);
			const switched = window.autosaves - autosaves;
			ui.selectPage(ui.pages.find((each) => each.getId() == "plot-3"));
			graph.model.setValue(graph.model.getCell("title-plot-3"), "Plot");
			return { switched, xml: window.lastXml };
		});
		assert.equal(result.switched, 0);
		assert.match(result.xml, /<mxCell id="title-intro-1" value="Shown" style="text;html=1;fontSize=60;" vertex="1" parent="1">/);
		assert.match(result.xml, /<mxCell id="title-plot-2" value="Merged" style="text;html=1;fontSize=60;" vertex="1" parent="1">/);
		assert.match(result.xml, /value="Plot"/);
	});
});

/** The model start tag of the stored text of the example file, which the form of the editor writes with more attributes. */
const STORED_MODEL = /<mxGraphModel pageWidth="1920" pageHeight="1080">/;

/** The text of each page of the last autosave, by the id of the page. */
function autosavedPages(editorPage) {
	return editorPage.evaluate(() => {
		const texts = {};
		for (const each of window.lastXml.split("<diagram ").slice(1)) {
			texts[each.match(/id="([^"]+)"/)[1]] = each.replace(/<\/mxfile>\s*$/, "");
		}
		return texts;
	});
}

test("an edit of another page keeps the stored text of the page shown at the load", async (t) => {
	await withEditor(t, "kennedy", async (editorPage) => {
		await selectPage(editorPage, "plot-1");
		await editTitle(editorPage, "plot-1", "Plot");
		const pages = await autosavedPages(editorPage);
		assert.match(pages["intro-1"], STORED_MODEL);
		assert.doesNotMatch(pages["plot-1"], STORED_MODEL);
	});
});

test("a page left through an edit that changes the pages, such as an inserted page after a move of pages, keeps its stored text", async (t) => {
	await withEditor(t, "kennedy", async (editorPage) => {
		const autosaves = await editorPage.evaluate(() => {
			const ui = window.testUi;
			ui.selectPage(ui.getPageById("plot-2"));
			// A move of pages marks the shown page as changed for draw.io, which then writes it from its
			// cells when an edit leaves the page.
			ui.movePage(5, 6);
			const before = window.autosaves;
			ui.insertPage();
			return window.autosaves - before;
		});
		assert.equal(autosaves, 1);
		const pages = await autosavedPages(editorPage);
		assert.match(pages["plot-2"], STORED_MODEL);
		assert.match(pages["intro-1"], STORED_MODEL);
	});
});

test("a merge that draw.io refuses, such as a text with two pages of one id, leaves none of its text to the next write", async (t) => {
	await withEditor(t, "kennedy", async (editorPage) => {
		const refused = FILE.replace('value="plot-2"', 'value="Refused"').replace('id="table-2"', 'id="table-1"');
		// draw.io answers the merge in the task of the message.
		await editorPage.evaluate((xml) => window.toEditor({ action: "merge", xml }), refused);
		await editorPage.evaluate(() => {
			const ui = window.testUi;
			ui.selectPage(ui.getPageById("plot-2"));
			ui.movePage(5, 6);
		});
		assert.doesNotMatch(await editorPage.evaluate(() => window.lastXml), /value="Refused"/);
		assert.match((await autosavedPages(editorPage))["plot-2"], STORED_MODEL);
	});
});

test("a drop that moves and renames the shown page keeps the stored text of every page", async (t) => {
	await withEditor(t, "kennedy", async (editorPage) => {
		await selectPage(editorPage, "table-1");
		const before = await editorPage.evaluate(() => window.autosaves);
		await dropTableIntoPlot(editorPage);
		assert.equal(await editorPage.evaluate(() => window.autosaves), before + 1);
		const pages = await autosavedPages(editorPage);
		assert.equal(Object.keys(pages).length, 8);
		for (const [id, text] of Object.entries(pages)) {
			assert.match(text, STORED_MODEL, id);
		}
		assert.deepEqual((await state(editorPage)).pages, AFTER_DROP);
	});
});

test("each of two edits in a row of one page, and an edit after a switch away and back, reaches the text of the file", async (t) => {
	await withEditor(t, "kennedy", async (editorPage) => {
		const values = await editorPage.evaluate(() => {
			const ui = window.testUi;
			const model = ui.editor.graph.model;
			const valueIn = (id) => (window.lastXml.match(new RegExp(`<mxCell id="${id}" [^>]*`)) || [""])[0].match(/value="([^"]*)"/)?.[1];
			const seen = [];
			model.setValue(model.getCell("title-intro-1"), "First");
			seen.push(valueIn("title-intro-1"));
			model.setValue(model.getCell("title-intro-1"), "Second");
			seen.push(valueIn("title-intro-1"));
			ui.selectPage(ui.getPageById("plot-1"));
			ui.selectPage(ui.getPageById("intro-1"));
			model.setValue(model.getCell("title-intro-1"), "Third");
			seen.push(valueIn("title-intro-1"));
			return seen;
		});
		assert.deepEqual(values, ["First", "Second", "Third"]);
	});
});

test("the undo of an edit of a page out of the form of the editor gives the file its stored text back, also after a switch of pages, a second edit and a removal of the page", async (t) => {
	await withEditor(t, "kennedy", async (editorPage) => {
		const result = await editorPage.evaluate(() => {
			const ui = window.testUi;
			const model = ui.editor.graph.model;
			const loaded = ui.getFileData(true);
			const undo = () => ui.actions.get("undo").funct();
			ui.selectPage(ui.getPageById("plot-2"));
			model.setValue(model.getCell("title-plot-2"), "Edited");
			const edited = window.lastXml;
			undo();
			const undone = window.lastXml === loaded;
			model.setValue(model.getCell("title-plot-2"), "Edited");
			ui.selectPage(ui.getPageById("intro-1"));
			model.setValue(model.getCell("title-intro-1"), "Intro");
			ui.selectPage(ui.getPageById("plot-2"));
			model.setValue(model.getCell("title-plot-2"), "Again");
			undo();
			undo();
			undo();
			const switched = window.lastXml === loaded;
			ui.removePage(ui.getPageById("plot-2"));
			const removed = !window.lastXml.includes('id="plot-2"');
			undo();
			return { edited: edited !== loaded, undone, switched, removed, restored: window.lastXml === loaded };
		});
		assert.deepEqual(result, { edited: true, undone: true, switched: true, removed: true, restored: true });
	});
});

test("a merged change of another page, as a text editor beside the drawing sends it, keeps the stored text of an edited page out of the form of the editor, so the undo of the edit gives the page its text back, also after a switch of pages", async (t) => {
	for (const switched of [false, true]) {
		await withEditor(t, "kennedy", async (editorPage) => {
			const before = await editorPage.evaluate((switchAway) => {
				const ui = window.testUi;
				const model = ui.editor.graph.model;
				const texts = {};
				for (const each of ui.getFileData(true).split("<diagram ").slice(1)) {
					texts[each.match(/id="([^"]+)"/)[1]] = each.replace(/<\/mxfile>\s*$/, "");
				}
				ui.selectPage(ui.getPageById("plot-2"));
				model.setValue(model.getCell("title-plot-2"), "Edited");
				if (switchAway) {
					ui.selectPage(ui.getPageById("intro-1"));
				}
				return texts["plot-2"];
			}, switched);
			// The document holds the text that the extension writes, which a change of the title of
			// another page in a text editor beside the drawing sends back as a merge.
			await merge(editorPage, (await documentText(editorPage)).replace('value="table-1"', 'value="Merged"'));
			await editorPage.evaluate(() => window.testUi.actions.get("undo").funct());
			const pages = await autosavedPages(editorPage);
			assert.equal(pages["plot-2"], before, `switched: ${switched}`);
			assert.match(pages["table-1"], /value="Merged"/);
		});
	}
});

test("a merge of the text that the editor writes for every page, as Normalize Section Files sends it for an open file, stays in the file after a switch of pages and an edit, on the pages looked at before and on the page shown", async (t) => {
	await withEditor(t, "kennedy", async (editorPage) => {
		// The text of the file in the form of the editor: each page written from its cells.
		const normal = await editorPage.evaluate(() => {
			const ui = window.testUi;
			const file = mxUtils.createXmlDocument().createElement("mxfile");
			for (const each of ui.pages) {
				ui.selectPage(each);
				const node = each.node.cloneNode(false);
				node.appendChild(ui.editor.getGraphXml(true));
				file.appendChild(node);
			}
			ui.selectPage(ui.getPageById("plot-2"));
			ui.selectPage(ui.getPageById("intro-1"));
			return mxUtils.getPrettyXml(file);
		});
		const squeezed = (text) => text.replace(/<\/mxfile>\s*$/, "").replace(/\s+/g, " ").trim();
		const normalPages = {};
		for (const each of normal.split("<diagram ").slice(1)) {
			normalPages[each.match(/id="([^"]+)"/)[1]] = squeezed(each);
		}
		await merge(editorPage, normal);
		await selectPage(editorPage, "plot-2");
		await selectPage(editorPage, "summary-1");
		await editTitle(editorPage, "summary-1", "Edited");
		const pages = await autosavedPages(editorPage);
		for (const id of ["intro-1", "plot-2", "table-1"]) {
			assert.equal(squeezed(pages[id]), normalPages[id], id);
			assert.doesNotMatch(pages[id], STORED_MODEL, id);
		}
	});
});

test("a merged text that changes the form of a page alone, such as the order of the attributes of a cell, stays in the file after an edit of another page", async (t) => {
	await withEditor(t, "kennedy", async (editorPage) => {
		const before = '<mxCell id="title-plot-2" value="plot-2" style="text;html=1;fontSize=60;" vertex="1" parent="1">';
		const after = '<mxCell id="title-plot-2" style="text;html=1;fontSize=60;" value="plot-2" vertex="1" parent="1">';
		assert.ok(FILE.includes(before));
		await merge(editorPage, FILE.replace(before, after));
		await editTitle(editorPage, "intro-1", "Intro");
		const text = await documentText(editorPage);
		assert.ok(text.includes(after));
		assert.ok(!text.includes(before));
		assert.match(text, /value="Intro"/);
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
		// more than the autosave passes.  An autosave that does not come within 5 seconds gives null.
		const edit = () =>
			editorPage.evaluate(
				() =>
					new Promise((done) => {
						const ui = window.testUi;
						const graph = ui.editor.graph;
						const before = window.lastXml;
						const written = window.modelsWritten;
						const deadline = Date.now() + 5000;
						graph.moveCells([graph.getChildVertices(graph.getDefaultParent())[0]], 1, 0);
						const models = window.modelsWritten - written;
						const wait = () => {
							if (window.lastXml !== before) {
								done({ models, same: window.lastXml === ui.getFileData(true, null) });
							} else if (Date.now() > deadline) {
								done(null);
							} else {
								setTimeout(wait, 1);
							}
						};
						wait();
					})
			);
		const check = async (label, operation, argument) => {
			await editorPage.evaluate(operation, argument);
			assert.equal((await edit())?.same, true, `${label}: the autosave is the text of draw.io`);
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
