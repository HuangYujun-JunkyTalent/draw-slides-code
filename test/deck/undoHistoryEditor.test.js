// The undo history of the editor of a section file, through undo-history.plugin.js and the plugins
// of the Slides list in the draw.io editor of the submodule, driven headless through the browser of
// the build: the page changes that stay out of the history, the page that an undo and a redo show,
// the size of the history and its setting, the undo of a move, a rename and a removal of pages
// after a merge, the pages after a merge of a text without a move, and the keys of undo in a text
// field.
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

/** The plugins of the Slides list, which the clicks on its rows need, and the plugin of the history. */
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

/**
 * Opens the editor in the theme with the plugins, and keeps the XML of the last autosave in
 * `window.lastXml`, which the extension formats into the document.
 */
async function openEditor(launched, baseUrl, theme) {
	const editorPage = await launched.newPage({ viewport: { width: 1400, height: 900 } });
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
	await load(editorPage, FILE);
	await run(editorPage);
	assert.deepEqual(editorPage.errors, []);
}

/** Sends the editor an action of the embed protocol and waits for the event embedLoaded of it. */
async function sendLoaded(editorPage, message) {
	const loads = await editorPage.evaluate(() => window.loads);
	await editorPage.evaluate((data) => window.toEditor(data), message);
	await editorPage.waitForFunction((count) => window.loads > count, loads);
}

/** Loads the file as the extension does, and shows the page, which waits for its opener otherwise. */
async function load(editorPage, xml) {
	await sendLoaded(editorPage, { action: "load", xml, autosave: 1 });
	await editorPage.evaluate(() => {
		for (const element of [document.body, ...document.body.children]) {
			element.style.visibility = "visible";
		}
	});
}

/** Merges a text into the drawing as the extension merges a change of the document. */
function merge(editorPage, xml) {
	return sendLoaded(editorPage, { action: "merge", xml });
}

/** The text of the document after the last autosave, formatted as the extension writes it. */
async function documentText(editorPage) {
	const xml = await editorPage.evaluate(() => window.lastXml);
	return formatDrawioXml(withExtensionHost(xml), "\n", "end\n");
}

/** The names of the pages in their order, the current page, and the steps of the history before and after the current one. */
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
