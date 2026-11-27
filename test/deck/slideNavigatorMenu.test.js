// The menu of a row of the Slides list, through slide-navigator.plugin.js, slide-moves.js,
// insert-slide.plugin.js and the plugins that they use in the draw.io editor of the submodule,
// driven headless with the mouse and the keys of the browser of the build: the items of a slide, a
// step, a hidden page and a gray row in the four themes, the change of each item as one step of
// the undo history, the dialogs of a name and of a warning, the links that a warning names, the
// keys that open the menu, the presses that close it, and a drawing without an outline.
const assert = require("node:assert/strict");
const { after, test } = require("node:test");
const { loadTsModule } = require("../loadTsModule");
const { page, drawing } = require("./deckHelpers");
const { serveEditor, openerBridge, editorAddress, slidePlugins } = require("./editorServer");

const browser = loadTsModule("deck/deckBrowser.ts");

const browserStarts = browser.launchBrowser().then(
	(launched) => launched,
	() => undefined
);

after(async () => {
	await (await browserStarts)?.close();
});

/** The plugins of the list, of its moves, of the undo history and of Insert slide, in the order of the extension. */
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
	"insert-slide.plugin.js",
]);

const NAMES = ["intro-1", "plot-1", "plot-2", "aside-1-hide", "plot-3", "table-1", "table-2", "summary-1"];

/** The cells of a page: a title of the name of the page and a box, with the cells given after them. */
function cells(name, more = "") {
	return (
		`<mxCell id="title-${name}" value="${name}" style="text;html=1;fontSize=60;" vertex="1" parent="1">` +
		'<mxGeometry x="100" y="100" width="1200" height="120" as="geometry" /></mxCell>' +
		`<mxCell id="box-${name}" value="" style="rounded=0;fillColor=#dae8fc;" vertex="1" parent="1">` +
		'<mxGeometry x="300" y="400" width="800" height="400" as="geometry" /></mxCell>' +
		more
	);
}

/** A cell that links to the page of the id, as Edit Link › Page writes it. */
function linkCell(id) {
	return (
		`<UserObject label="" link="data:page/id,${id}" id="link-to-${id}">` +
		'<mxCell style="rounded=0;" vertex="1" parent="1">' +
		'<mxGeometry x="1300" y="900" width="200" height="100" as="geometry" /></mxCell></UserObject>'
	);
}

const FILE = drawing(...NAMES.map((name) => page(name, cells(name))));

/** The layout of the template that Insert slide inserts. */
const LAYOUT = {
	name: "title-and-body-1",
	xml: page("layout-id", cells("layout")).replace('name="layout-id"', 'name="title-and-body-1"'),
};

const SETTINGS = {
	slideSize: { width: 1920, height: 1080 },
	undoHistorySize: 200,
	templates: [{ name: "slides", pages: [LAYOUT] }],
};

const CURRENT_FILE = "sections/1-talk.drawio.xml";

/** The outline of the section file of the editor and of a second file, whose rows are gray. */
function outlineOf(names, results = [{ id: "results-1", name: "results-1" }, { id: "appendix-1", name: "appendix-1" }]) {
	return {
		currentFile: CURRENT_FILE,
		unsaved: [],
		sections: [
			{ file: CURRENT_FILE, number: 1, name: "talk", pages: names.map((name) => ({ id: name, name })) },
			{ file: "sections/2-results.drawio.xml", number: 2, name: "results", pages: results },
		],
	};
}

/**
 * Opens the editor in the theme with the plugins, tall enough to show every row in the pane, and
 * keeps the events that the page sends its opener in `window.sentEvents` and the errors of the page.
 */
async function openEditor(launched, baseUrl, theme) {
	const editorPage = await launched.newPage({ viewport: { width: 1400, height: 1400 } });
	editorPage.errors = [];
	editorPage.on("pageerror", (error) => editorPage.errors.push(String(error)));
	await editorPage.addInitScript(openerBridge);
	await editorPage.addInitScript(() => {
		const bridge = window.opener;
		const post = bridge.postMessage;
		window.sentEvents = [];
		bridge.postMessage = (data) => {
			if (typeof data === "string" && data.includes('"event":"drawSlidesCode')) {
				window.sentEvents.push(JSON.parse(data));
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

/** Opens the editor in the theme, loads the file with the outline given, and runs the test. */
async function withEditor(t, theme, run, outline = outlineOf(NAMES)) {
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
	await start(editorPage, FILE, outline);
	await run(editorPage);
	assert.deepEqual(editorPage.errors, []);
}

/** Sends the editor an action of the embed protocol and waits for the event embedLoaded of it. */
async function sendLoaded(editorPage, message) {
	const loads = await editorPage.evaluate(() => window.loads);
	await editorPage.evaluate((data) => window.toEditor(data), message);
	await editorPage.waitForFunction((count) => window.loads > count, loads);
}

let outlineVersion = 1;

/**
 * Loads the file as the extension does, shows the page, which waits for its opener otherwise, and
 * sends a new version of the outline, or none when the outline given is null.
 */
async function start(editorPage, file = FILE, outline = outlineOf(NAMES)) {
	await sendLoaded(editorPage, { action: "load", xml: file, autosave: 1 });
	await editorPage.evaluate(() => {
		for (const element of [document.body, ...document.body.children]) {
			element.style.visibility = "visible";
		}
	});
	if (outline !== null) {
		outlineVersion += 1;
		await editorPage.evaluate((value) => {
			window.toEditor({ action: "drawSlidesCodeDeckOutline", outline: value });
		}, { ...outline, version: outlineVersion });
		await editorPage.waitForFunction(
			(version) => deckNumbering() !== null && deckNumbering().version >= version,
			outlineVersion
		);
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

function rowOf(editorPage, id) {
	return editorPage.locator(`.slide-nav-row[data-page-id="${id}"]`);
}

async function openMenuOf(editorPage, id) {
	await rowOf(editorPage, id).scrollIntoViewIfNeeded();
	await rowOf(editorPage, id).click({ button: "right" });
}

/**
 * The items of the menu that shows, each as its label, after "-" when it is disabled, or null
 * while no menu of the list shows.
 */
function menuItems(editorPage) {
	return editorPage.evaluate(() => {
		const menu = window.testUi.currentMenu;
		if (menu == null || !menu.isMenuShowing()) {
			return null;
		}
		return [...menu.tbody.children]
			.filter((row) => row.getAttribute("role") === "menuitem")
			.map((row) => (row.getAttribute("aria-disabled") === "true" ? "-" : "") + row.cells[1].textContent);
	});
}

/** The row of the item of the label among the menus that show. */
function itemOf(editorPage, label) {
	return editorPage
		.locator("div.mxPopupMenu tr[role=menuitem]")
		.filter({ hasText: new RegExp(`^${label.replace(/[.?*+()]/g, "\\$&")}$`) });
}

/** Clicks the item of the menu, or the item of the submenu that the first label opens. */
async function choose(editorPage, ...labels) {
	for (const label of labels.slice(0, -1)) {
		await itemOf(editorPage, label).hover();
	}
	await itemOf(editorPage, labels[labels.length - 1]).click();
}

function dialog(editorPage) {
	return editorPage.locator(".geDialog");
}

async function pressInDialog(editorPage, label) {
	await dialog(editorPage).getByRole("button", { name: label, exact: true }).click();
	await editorPage.waitForFunction(() => document.querySelector(".geDialog") === null);
}

const SLIDE_ITEMS = [
	"Insert slide after",
	"Duplicate slide",
	"Rename slide…",
	"Hide slide",
	"Move up",
	"Move down",
	"Make steps of the slide before",
	"Delete slide",
	"Hide steps",
	"Page",
];
const STEP_ITEMS = [
	"Duplicate step",
	"Move step up",
	"Move step down",
	"Split into a new slide here…",
	"Hide step",
	"Delete step",
	"Page",
];
const HIDDEN_ITEMS = ["Show page", "Duplicate page", "Delete page", "Page"];

for (const theme of ["kennedy", "simple", "min", "sketch"]) {
	test(`in the theme ${theme}, a right click on a slide, a step, a hidden page and a gray row shows the items of its kind and selects the page of a row of the drawing`, async (t) => {
		await withEditor(t, theme, async (editorPage) => {
			const shown = async (id) => {
				await openMenuOf(editorPage, id);
				const items = await menuItems(editorPage);
				await editorPage.keyboard.press("Escape");
				return items;
			};
			assert.deepEqual(await shown("plot-1"), SLIDE_ITEMS);
			assert.equal((await state(editorPage)).current, "plot-1");
			assert.deepEqual(await shown("plot-2"), STEP_ITEMS);
			assert.equal((await state(editorPage)).current, "plot-2");
			assert.deepEqual(await shown("aside-1-hide"), HIDDEN_ITEMS);
			assert.equal((await state(editorPage)).current, "aside-1-hide");
			assert.deepEqual(await shown("intro-1"), [
				"Insert slide after",
				"Duplicate slide",
				"Rename slide…",
				"Hide slide",
				"-Move up",
				"Move down",
				"-Make steps of the slide before",
				"Delete slide",
				"Page",
			]);
			assert.deepEqual(await shown("results-1"), ["Open at this slide"]);
			assert.equal((await state(editorPage)).current, "intro-1");
			assert.deepEqual((await state(editorPage)).undos, 0);
		});
	});
}

/**
 * The items that change the drawing, each with the row of its menu, the labels of the item, the
 * name typed in its dialog or the button of its warning, and the ids, the names and the current
 * page after it.
 */
const ITEMS = [
	{
		row: "plot-1",
		labels: ["Insert slide after", "title-and-body-1"],
		ids: ["intro-1", "plot-1", "plot-2", "aside-1-hide", "plot-3", null, "table-1", "table-2", "summary-1"],
		names: ["intro-1", "plot-1", "plot-2", "aside-1-hide", "plot-3", "title-and-body-new-1", "table-1", "table-2", "summary-1"],
		current: "title-and-body-new-1",
	},
	{
		row: "table-1",
		labels: ["Duplicate slide"],
		ids: ["intro-1", "plot-1", "plot-2", "aside-1-hide", "plot-3", "table-1", "table-2", null, null, "summary-1"],
		names: ["intro-1", "plot-1", "plot-2", "aside-1-hide", "plot-3", "table-1", "table-2", "table-new-1", "table-new-2", "summary-1"],
		current: "table-new-1",
	},
	{
		row: "table-1",
		labels: ["Rename slide…"],
		name: ["table", "tables"],
		ids: NAMES,
		names: ["intro-1", "plot-1", "plot-2", "aside-1-hide", "plot-3", "tables-1", "tables-2", "summary-1"],
		current: "tables-1",
	},
	{
		row: "table-1",
		labels: ["Hide slide"],
		ids: NAMES,
		names: ["intro-1", "plot-1", "plot-2", "aside-1-hide", "plot-3", "table-1-hide", "table-2-hide", "summary-1"],
		current: "table-1-hide",
	},
	{
		row: "table-1",
		labels: ["Move up"],
		ids: ["intro-1", "table-1", "table-2", "plot-1", "plot-2", "aside-1-hide", "plot-3", "summary-1"],
		names: ["intro-1", "table-1", "table-2", "plot-1", "plot-2", "aside-1-hide", "plot-3", "summary-1"],
		current: "table-1",
	},
	{
		row: "table-1",
		labels: ["Move down"],
		ids: ["intro-1", "plot-1", "plot-2", "aside-1-hide", "plot-3", "summary-1", "table-1", "table-2"],
		names: ["intro-1", "plot-1", "plot-2", "aside-1-hide", "plot-3", "summary-1", "table-1", "table-2"],
		current: "table-1",
	},
	{
		row: "table-1",
		labels: ["Make steps of the slide before"],
		warning: ['The slide name "table" disappears from the deck.', "Move"],
		ids: NAMES,
		names: ["intro-1", "plot-1", "plot-2", "aside-1-hide", "plot-3", "plot-4", "plot-5", "summary-1"],
		current: "plot-4",
	},
	{
		row: "table-1",
		labels: ["Delete slide"],
		ids: ["intro-1", "plot-1", "plot-2", "aside-1-hide", "plot-3", "summary-1"],
		names: ["intro-1", "plot-1", "plot-2", "aside-1-hide", "plot-3", "summary-1"],
	},
	{
		row: "plot-2",
		labels: ["Duplicate step"],
		ids: ["intro-1", "plot-1", "plot-2", null, "aside-1-hide", "plot-3", "table-1", "table-2", "summary-1"],
		names: ["intro-1", "plot-1", "plot-2", "plot-3", "aside-1-hide", "plot-4", "table-1", "table-2", "summary-1"],
		current: "plot-3",
	},
	{
		row: "plot-2",
		labels: ["Move step up"],
		ids: ["intro-1", "plot-2", "plot-1", "aside-1-hide", "plot-3", "table-1", "table-2", "summary-1"],
		names: ["intro-1", "plot-1", "plot-2", "aside-1-hide", "plot-3", "table-1", "table-2", "summary-1"],
		current: "plot-1",
	},
	{
		row: "plot-2",
		labels: ["Move step down"],
		ids: ["intro-1", "plot-1", "plot-3", "aside-1-hide", "plot-2", "table-1", "table-2", "summary-1"],
		names: ["intro-1", "plot-1", "plot-2", "aside-1-hide", "plot-3", "table-1", "table-2", "summary-1"],
		current: "plot-3",
	},
	{
		row: "plot-2",
		labels: ["Split into a new slide here…"],
		name: ["plot-new", "detail"],
		ids: NAMES,
		names: ["intro-1", "plot-1", "detail-1", "aside-1-hide", "detail-2", "table-1", "table-2", "summary-1"],
		current: "detail-1",
	},
	{
		row: "plot-2",
		labels: ["Hide step"],
		ids: NAMES,
		names: ["intro-1", "plot-1", "plot-2-hide", "aside-1-hide", "plot-2", "table-1", "table-2", "summary-1"],
		current: "plot-2-hide",
	},
	{
		row: "plot-2",
		labels: ["Delete step"],
		ids: ["intro-1", "plot-1", "aside-1-hide", "plot-3", "table-1", "table-2", "summary-1"],
		names: ["intro-1", "plot-1", "aside-1-hide", "plot-2", "table-1", "table-2", "summary-1"],
	},
	{
		row: "aside-1-hide",
		labels: ["Show page"],
		warning: ['The name "plot" would start slides', "Show"],
		ids: NAMES,
		names: ["intro-1", "plot-1", "plot-2", "aside-1", "plot-1", "table-1", "table-2", "summary-1"],
		current: "aside-1",
	},
	{
		row: "aside-1-hide",
		labels: ["Duplicate page"],
		ids: ["intro-1", "plot-1", "plot-2", "aside-1-hide", null, "plot-3", "table-1", "table-2", "summary-1"],
		names: ["intro-1", "plot-1", "plot-2", "aside-1-hide", "aside-new-1-hide", "plot-3", "table-1", "table-2", "summary-1"],
		current: "aside-new-1-hide",
	},
	{
		row: "aside-1-hide",
		labels: ["Delete page"],
		ids: ["intro-1", "plot-1", "plot-2", "plot-3", "table-1", "table-2", "summary-1"],
		names: ["intro-1", "plot-1", "plot-2", "plot-3", "table-1", "table-2", "summary-1"],
	},
];

test("in the theme kennedy, each item that changes the drawing gives the pages and the names of slideMoves() as one step of the undo history, and one undo restores them", async (t) => {
	await withEditor(t, "kennedy", async (editorPage) => {
		for (const item of ITEMS) {
			await start(editorPage);
			const message = item.labels.join(" › ") + " on " + item.row;
			await openMenuOf(editorPage, item.row);
			await choose(editorPage, ...item.labels);
			if (item.name !== undefined) {
				assert.equal(await dialog(editorPage).locator("input").inputValue(), item.name[0], message);
				await dialog(editorPage).locator("input").fill(item.name[1]);
				await pressInDialog(editorPage, item.labels[0].startsWith("Rename") ? "Rename" : "Split");
			} else if (item.warning !== undefined) {
				assert.match(await dialog(editorPage).textContent(), new RegExp(item.warning[0].replace(/[.]/g, "\\.")), message);
				await pressInDialog(editorPage, item.warning[1]);
			}
			assert.equal(await dialog(editorPage).count(), 0, message);
			const ids = await pageIds(editorPage);
			assert.deepEqual(
				ids.map((id) => (NAMES.includes(id) ? id : null)),
				item.ids,
				message
			);
			const after = await state(editorPage);
			assert.deepEqual(after.pages, item.names, message);
			if (item.current !== undefined) {
				assert.equal(after.current, item.current, message);
			}
			assert.deepEqual([after.undos, after.redos], [1, 0], message);

			await editorPage.evaluate(() => window.testUi.undo());
			assert.deepEqual(await pageIds(editorPage), NAMES, message);
			assert.deepEqual((await state(editorPage)).pages, NAMES, message);
		}
	});
});

test("Insert slide after inserts the layout after the last step of the slide, and the submenu Insert slide of the menu Insert still inserts after the current page", async (t) => {
	await withEditor(t, "kennedy", async (editorPage) => {
		await openMenuOf(editorPage, "plot-1");
		await choose(editorPage, "Insert slide after", "title-and-body-1");
		assert.equal((await state(editorPage)).pages[5], "title-and-body-new-1");

		await start(editorPage);
		await rowOf(editorPage, "plot-2").click();
		await editorPage.evaluate(() => {
			const ui = window.testUi;
			ui.showPopupMenu((menu, parent) => ui.menus.get("insert").funct(menu, parent), 600, 200, new MouseEvent("click"));
		});
		await choose(editorPage, "Insert slide", "title-and-body-1");
		assert.deepEqual((await state(editorPage)).pages, [
			"intro-1", "plot-1", "plot-2", "title-and-body-new-1", "aside-1-hide", "plot-3", "table-1", "table-2", "summary-1",
		]);
	});
});

test("Delete slide, Delete step and Delete page are disabled when their pages are every page of the file, and Cancel in a warning leaves the pages", async (t) => {
	await withEditor(t, "kennedy", async (editorPage) => {
		await start(editorPage, drawing(page("plot-1", cells("plot-1")), page("plot-2", cells("plot-2"))), outlineOf(["plot-1", "plot-2"]));
		await openMenuOf(editorPage, "plot-1");
		assert.ok((await menuItems(editorPage)).includes("-Delete slide"));
		await editorPage.keyboard.press("Escape");
		await openMenuOf(editorPage, "plot-2");
		assert.ok((await menuItems(editorPage)).includes("Delete step"));
		await editorPage.keyboard.press("Escape");

		await start(editorPage, drawing(page("aside-1-hide", cells("aside-1-hide"))), outlineOf(["aside-1-hide"]));
		await openMenuOf(editorPage, "aside-1-hide");
		assert.ok((await menuItems(editorPage)).includes("-Delete page"));
		await editorPage.keyboard.press("Escape");

		await start(editorPage);
		await openMenuOf(editorPage, "table-1");
		await choose(editorPage, "Make steps of the slide before");
		await pressInDialog(editorPage, "Cancel");
		assert.deepEqual(await state(editorPage), { pages: NAMES, current: "table-1", undos: 0, redos: 0 });
	});
});

test("Delete slide and Hide slide name the links of the drawing and of the other section files to the pages they take out of the deck, and leave out a link of a page that leaves with them", async (t) => {
	await withEditor(t, "kennedy", async (editorPage) => {
		const linked = drawing(
			...NAMES.map((name) =>
				page(name, cells(name, name === "summary-1" ? linkCell("table-2") : name === "table-1" ? linkCell("table-2") : ""))
			)
		);
		const outline = outlineOf(NAMES, [
			{ id: "results-1", name: "results-1", linkedPages: ["table-1"] },
			{ id: "appendix-1-hide", name: "appendix-1-hide", linkedPages: ["table-2"] },
		]);
		await start(editorPage, linked, outline);
		await openMenuOf(editorPage, "table-1");
		await choose(editorPage, "Delete slide");
		const text = await dialog(editorPage).textContent();
		assert.match(text, /The page "results-1" of 2-results\.drawio\.xml links to the page "table-1", which the deck would no longer show\./);
		assert.match(text, /The page "summary-1" links to the page "table-2", which the deck would no longer show\./);
		assert.doesNotMatch(text, /appendix/);
		assert.doesNotMatch(text, /The page "table-1" links/);
		await pressInDialog(editorPage, "Cancel");
		assert.deepEqual((await state(editorPage)).pages, NAMES);

		await openMenuOf(editorPage, "table-1");
		await choose(editorPage, "Hide slide");
		const hideText = await dialog(editorPage).textContent();
		assert.match(hideText, /The page "summary-1" links to the page "table-2"/);
		assert.doesNotMatch(hideText, /The page "table-1" links/);
		await pressInDialog(editorPage, "Hide");
		assert.deepEqual((await state(editorPage)).pages.slice(5, 7), ["table-1-hide", "table-2-hide"]);
	});
});

test("the key ContextMenu and Shift and F10 open the menu of the current row at the row, leave no contextmenu event to the webview, and Escape gives the focus back to the list", async (t) => {
	await withEditor(t, "kennedy", async (editorPage) => {
		await editorPage.evaluate(() => {
			window.leftMenus = 0;
			window.addEventListener("contextmenu", (evt) => {
				if (!evt.defaultPrevented) {
					window.leftMenus++;
				}
			});
		});
		await rowOf(editorPage, "plot-2").click();
		await editorPage.locator(".slide-nav-list").press("Shift+F10");
		assert.deepEqual(await menuItems(editorPage), STEP_ITEMS);
		const placed = await editorPage.evaluate(() => {
			const menu = window.testUi.currentMenu.div.getBoundingClientRect();
			const row = document.querySelector('.slide-nav-row[data-page-id="plot-2"]').getBoundingClientRect();
			return Math.abs(menu.left - row.left) < 2 && Math.abs(menu.top - row.top) < 2;
		});
		assert.equal(placed, true);
		await editorPage.keyboard.press("Escape");
		assert.equal(await menuItems(editorPage), null);
		assert.equal(await editorPage.evaluate(() => document.activeElement.classList.contains("slide-nav-list")), true);

		await rowOf(editorPage, "plot-1").click();
		await editorPage.locator(".slide-nav-list").press("ContextMenu");
		assert.deepEqual(await menuItems(editorPage), SLIDE_ITEMS);
		await editorPage.keyboard.press("Escape");
		assert.equal(await editorPage.evaluate(() => window.leftMenus), 0);
	});
});

test("a press in the diagram closes the menu, a right click on a heading opens none and leaves no contextmenu event to the webview, and Open at this slide asks the extension to open the gray row", async (t) => {
	await withEditor(t, "kennedy", async (editorPage) => {
		await editorPage.evaluate(() => {
			window.leftMenus = 0;
			window.addEventListener("contextmenu", (evt) => {
				if (!evt.defaultPrevented) {
					window.leftMenus++;
				}
			});
		});
		await openMenuOf(editorPage, "plot-1");
		assert.notEqual(await menuItems(editorPage), null);
		const canvas = await editorPage.locator(".geDiagramContainer").boundingBox();
		await editorPage.mouse.click(canvas.x + 20, canvas.y + canvas.height - 20);
		assert.equal(await menuItems(editorPage), null);

		await editorPage.locator(".slide-nav-section").first().click({ button: "right" });
		assert.equal(await menuItems(editorPage), null);
		assert.equal(await editorPage.evaluate(() => window.leftMenus), 0);

		await openMenuOf(editorPage, "results-1");
		await choose(editorPage, "Open at this slide");
		assert.deepEqual(await editorPage.evaluate(() => window.sentEvents.filter((sent) => sent.event === "drawSlidesCodeOpenSlide")), [
			{ event: "drawSlidesCodeOpenSlide", file: "sections/2-results.drawio.xml", pageId: "results-1", pageName: "results-1" },
		]);
	});
});

test("Hide steps and Show steps hide and show the steps of the slide, and the submenu Page holds the page items of draw.io", async (t) => {
	await withEditor(t, "kennedy", async (editorPage) => {
		await openMenuOf(editorPage, "plot-1");
		await choose(editorPage, "Hide steps");
		assert.equal(await rowOf(editorPage, "plot-2").count(), 0);
		await openMenuOf(editorPage, "plot-1");
		assert.ok((await menuItems(editorPage)).includes("Show steps"));
		await choose(editorPage, "Show steps");
		assert.equal(await rowOf(editorPage, "plot-2").count(), 1);

		await openMenuOf(editorPage, "plot-2");
		await itemOf(editorPage, "Page").hover();
		const submenu = await editorPage.evaluate(() =>
			[...document.querySelectorAll("div.mxPopupMenu")]
				.map((div) => [...div.querySelectorAll("tr[role=menuitem]")].map((row) => row.cells[1].textContent))
				.find((labels) => !labels.includes("Page"))
		);
		assert.equal(submenu.length, 3);
		await choose(editorPage, "Page", submenu.find((label) => label.startsWith("Duplicate")));
		const after = await state(editorPage);
		assert.equal(after.pages.length, NAMES.length + 1);
		assert.equal(after.pages[3], "Copy of plot-2");
	});
});

test("in a drawing without an outline, the menu leaves out the items that rename pages", async (t) => {
	await withEditor(t, "kennedy", async (editorPage) => {
		await openMenuOf(editorPage, "plot-2");
		assert.deepEqual(await menuItems(editorPage), ["Delete step", "Page"]);
		await editorPage.keyboard.press("Escape");
		await openMenuOf(editorPage, "table-1");
		assert.deepEqual(await menuItems(editorPage), [
			"Insert slide after",
			"Duplicate slide",
			"Move up",
			"Move down",
			"Delete slide",
			"Hide steps",
			"Page",
		]);
	}, null);
});

test("without slide-moves.js, a right click on a row opens no menu of the list", async (t) => {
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
	for (const plugin of PLUGINS.filter((name) => !name.endsWith("slide-moves.js"))) {
		await editorPage.addScriptTag({ url: `${baseUrl}/slides/${plugin}` });
	}
	await editorPage.addScriptTag({
		content:
			"Draw.loadPlugin(function (ui) { window.testUi = ui; window.loads = 0;" +
			" ui.addListener('embedLoaded', function () { window.loads++; }); });",
	});
	await editorPage.waitForFunction(() => window.testUi !== undefined);
	await start(editorPage);
	await openMenuOf(editorPage, "plot-1");
	assert.equal(await menuItems(editorPage), null);
});
