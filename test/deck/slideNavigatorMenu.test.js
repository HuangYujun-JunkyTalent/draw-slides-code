// The menu of a row of the Slides list, through slide-navigator.plugin.js, slide-moves.js,
// insert-slide.plugin.js and the plugins that they use in the draw.io editor of the submodule,
// driven headless with the mouse and the keys of the browser of the build: the items of a slide, a
// step, a hidden page and a gray row in the four themes, the change of each item as one step of
// the undo history, the dialogs of a name and of a warning, the links that a warning names, the
// keys that open the menu, the presses that close it, and a drawing without an outline.
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { page, drawing } = require("./deckHelpers");
const { slidePlugins } = require("./editorServer");
const {
	LIST_PLUGIN_NAMES,
	LIST_SETTINGS,
	EXAMPLE_NAMES: NAMES,
	EXAMPLE_FILE: FILE,
	exampleCells: cells,
	outlineOf,
	useBrowser,
	start,
	withEditor: withListEditor,
	state,
	pageIds,
	documentText,
	rowOf,
	dialog,
	pressInDialog,
	sendOutline,
	selection,
	selectRows,
} = require("./slideListHarness");

useBrowser();

/** A cell that links to the page of the id, as Edit Link › Page writes it. */
function linkCell(id) {
	return (
		`<UserObject label="" link="data:page/id,${id}" id="link-to-${id}">` +
		'<mxCell style="rounded=0;" vertex="1" parent="1">' +
		'<mxGeometry x="1300" y="900" width="200" height="100" as="geometry" /></mxCell></UserObject>'
	);
}

/** The layout of the template that Insert slide inserts. */
const LAYOUT = {
	name: "title-and-body-1",
	xml: page("layout-id", cells("layout")).replace('name="layout-id"', 'name="title-and-body-1"'),
};

const SETTINGS = { ...LIST_SETTINGS, templates: [{ name: "slides", pages: [LAYOUT] }] };

const PLUGINS = slidePlugins([...LIST_PLUGIN_NAMES, "insert-slide.plugin.js"]);

/** Opens the editor with the plugins of the list and of Insert slide, and the templates of Insert slide, and runs the test. */
function withEditor(t, theme, run, options = {}) {
	return withListEditor(t, theme, run, { plugins: PLUGINS, settings: SETTINGS, ...options });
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

/**
 * Turns the wheel at the point and gives whether a menu of the list still showed once the
 * listeners of the window in the capture phase had run, as a listener added after the menu opened
 * sees it.  The browser runs the listeners of a turn of the wheel at its next frame, after
 * `mouse.wheel` of Playwright returns, so the test waits for the listener.
 */
async function showsInDispatchOfWheel(editorPage, point) {
	await editorPage.evaluate(() => {
		window.wheelSeen = null;
		window.addEventListener(
			"wheel",
			() => {
				const menu = window.testUi.currentMenu;
				window.wheelSeen = { shows: menu != null && menu.isMenuShowing() };
			},
			{ capture: true, once: true }
		);
	});
	await editorPage.mouse.move(point.x, point.y);
	await editorPage.mouse.wheel(0, 100);
	await editorPage.waitForFunction(() => window.wheelSeen !== null);
	return editorPage.evaluate(() => window.wheelSeen.shows);
}

/** Waits for two frames of the page, after which the handlers of a scroll that ended have run. */
function twoFrames(editorPage) {
	return editorPage.evaluate(
		() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
	);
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

const SLIDE_ITEMS = [
	"Insert slide after",
	"Duplicate slide",
	"Rename slide…",
	"Hide slide",
	"Move up",
	"Move down",
	"Make steps of the slide before",
	"Delete slide",
	"Collapse steps",
	"Slide tab",
];
const STEP_ITEMS = [
	"Duplicate step",
	"Rename slide…",
	"Move step up",
	"Move step down",
	"Split into a new slide here…",
	"Hide step",
	"Delete step",
	"Slide tab",
];
// The hidden page aside-1-hide of the example deck lies between two steps of plot, so the list
// indents it as a hidden step.
const HIDDEN_STEP_ITEMS = ["Show step", "Duplicate hidden step", "Delete hidden step", "Slide tab"];
const HIDDEN_SLIDE_ITEMS = ["Show slide", "Duplicate hidden slide", "Delete hidden slide", "Slide tab"];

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
			assert.deepEqual(await shown("aside-1-hide"), HIDDEN_STEP_ITEMS);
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
				"Slide tab",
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
		row: "plot-3",
		labels: ["Rename slide…"],
		name: ["plot", "plots"],
		warning: 'This renames the main slide "plot" and all its steps.',
		ids: NAMES,
		names: ["intro-1", "plots-1", "plots-2", "aside-1-hide", "plots-3", "table-1", "table-2", "summary-1"],
		current: "plots-3",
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
		labels: ["Show step"],
		warning: ['The name "plot" would start slides', "Show"],
		ids: NAMES,
		names: ["intro-1", "plot-1", "plot-2", "aside-1", "plot-1", "table-1", "table-2", "summary-1"],
		current: "aside-1",
	},
	{
		row: "aside-1-hide",
		labels: ["Duplicate hidden step"],
		ids: ["intro-1", "plot-1", "plot-2", "aside-1-hide", null, "plot-3", "table-1", "table-2", "summary-1"],
		names: ["intro-1", "plot-1", "plot-2", "aside-1-hide", "aside-new-1-hide", "plot-3", "table-1", "table-2", "summary-1"],
		current: "aside-new-1-hide",
	},
	{
		row: "aside-1-hide",
		labels: ["Delete hidden step"],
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
				const warning = dialog(editorPage).locator(".slide-nav-dialog-warning");
				assert.deepEqual(await warning.allTextContents(), item.warning === undefined ? [] : [item.warning], message);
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

test("Delete slide, Delete step and Delete hidden slide are disabled when their pages are every page of the file, and Cancel in a warning leaves the pages", async (t) => {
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
		assert.ok((await menuItems(editorPage)).includes("-Delete hidden slide"));
		await editorPage.keyboard.press("Escape");

		await start(editorPage);
		await openMenuOf(editorPage, "aside-1-hide");
		await choose(editorPage, "Show step");
		await pressInDialog(editorPage, "Cancel");
		assert.deepEqual(await state(editorPage), { pages: NAMES, current: "aside-1-hide", undos: 0, redos: 0 });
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
		assert.match(text, /The slide "results-1" of 2-results\.drawio\.xml links to the slide "table-1", which the deck would no longer show\./);
		assert.match(text, /The slide "summary-1" links to the slide "table-2", which the deck would no longer show\./);
		assert.doesNotMatch(text, /appendix/);
		assert.doesNotMatch(text, /The slide "table-1" links/);
		await pressInDialog(editorPage, "Cancel");
		assert.deepEqual((await state(editorPage)).pages, NAMES);

		await openMenuOf(editorPage, "table-1");
		await choose(editorPage, "Hide slide");
		const hideText = await dialog(editorPage).textContent();
		assert.match(hideText, /The slide "summary-1" links to the slide "table-2"/);
		assert.doesNotMatch(hideText, /The slide "table-1" links/);
		await pressInDialog(editorPage, "Hide");
		assert.deepEqual((await state(editorPage)).pages.slice(5, 7), ["table-1-hide", "table-2-hide"]);
	});
});

/** The `<diagram>` element of the page of the name in the text of the last autosave, with its cells. */
async function diagramOf(editorPage, name) {
	const text = await documentText(editorPage);
	return text.match(new RegExp(`<diagram\\b[^>]*name="${name}"[\\s\\S]*?</diagram>`))[0];
}

function idOf(diagram) {
	return diagram.match(/\bid="([^"]+)"/)[1];
}

test("a copy keeps the attributes of the <diagram> of its page, and a link between two pages of a duplicated slide leads between their copies", async (t) => {
	await withEditor(t, "kennedy", async (editorPage) => {
		const attributes = 'alt="Summary" viewBox="0 0 1920 1080 1"';
		const file = drawing(
			...NAMES.map((name) => {
				const made = page(name, cells(name, name === "plot-1" ? linkCell("plot-3") : ""));
				return ["summary-1", "plot-2"].includes(name) ? made.replace(`name="${name}"`, `name="${name}" ${attributes}`) : made;
			})
		);
		await start(editorPage, file, outlineOf(NAMES));

		// The right click selects the page of the row, so each copy is a copy of the current page.
		for (const [row, item, copy] of [
			["summary-1", "Duplicate slide", "summary-new-1"],
			["plot-2", "Duplicate step", "plot-3"],
		]) {
			await openMenuOf(editorPage, row);
			await choose(editorPage, item);
			const copied = await diagramOf(editorPage, copy);
			assert.match(copied, /alt="Summary"/, item);
			assert.match(copied, /viewBox="0 0 1920 1080 1"/, item);
			assert.notEqual(idOf(copied), row, item);
		}

		await start(editorPage, file, outlineOf(NAMES));
		await openMenuOf(editorPage, "plot-1");
		await choose(editorPage, "Duplicate slide");
		const copyOfStep3 = idOf(await diagramOf(editorPage, "plot-new-3"));
		assert.notEqual(copyOfStep3, "plot-3");
		assert.match(await diagramOf(editorPage, "plot-new-1"), new RegExp(`data:page/id,${copyOfStep3}"`));
		assert.match(await diagramOf(editorPage, "plot-1"), /data:page\/id,plot-3"/);
	});
});

test("Split into a new slide here keeps its dialog open while the name gives no change, such as the name of the slide", async (t) => {
	await withEditor(t, "kennedy", async (editorPage) => {
		await openMenuOf(editorPage, "plot-2");
		await choose(editorPage, "Split into a new slide here…");
		await dialog(editorPage).locator("input").fill("plot");
		await dialog(editorPage).getByRole("button", { name: "Split", exact: true }).click();
		assert.equal(await dialog(editorPage).count(), 1);
		assert.deepEqual((await state(editorPage)).pages, NAMES);

		await dialog(editorPage).locator("input").fill("detail");
		await pressInDialog(editorPage, "Split");
		assert.deepEqual((await state(editorPage)).pages.slice(2, 5), ["detail-1", "aside-1-hide", "detail-2"]);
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
		assert.deepEqual(await editorPage.evaluate(() => window.sent.filter((sent) => sent.event === "drawSlidesCodeOpenSlide")), [
			{ event: "drawSlidesCodeOpenSlide", file: "sections/2-results.drawio.xml", pageId: "results-1", pageName: "results-1" },
		]);
	});
});

test("Collapse steps and Expand steps fold and unfold the step rows of the slide, and the submenu Slide tab holds the page items of draw.io", async (t) => {
	await withEditor(t, "kennedy", async (editorPage) => {
		await openMenuOf(editorPage, "plot-1");
		await choose(editorPage, "Collapse steps");
		assert.equal(await rowOf(editorPage, "plot-2").count(), 0);
		await openMenuOf(editorPage, "plot-1");
		assert.ok((await menuItems(editorPage)).includes("Expand steps"));
		await choose(editorPage, "Expand steps");
		assert.equal(await rowOf(editorPage, "plot-2").count(), 1);

		await openMenuOf(editorPage, "plot-2");
		await itemOf(editorPage, "Slide tab").hover();
		const submenu = await editorPage.evaluate(() =>
			[...document.querySelectorAll("div.mxPopupMenu")]
				.map((div) => [...div.querySelectorAll("tr[role=menuitem]")].map((row) => row.cells[1].textContent))
				.find((labels) => !labels.includes("Slide tab"))
		);
		assert.deepEqual(submenu, ["Rename…", "Duplicate", "Remove"]);
		await choose(editorPage, "Slide tab", "Duplicate");
		const after = await state(editorPage);
		assert.equal(after.pages.length, NAMES.length + 1);
		assert.equal(after.pages[3], "Copy of plot-2");
	});
});

test("the row of the first page of a hidden slide offers the items of a hidden slide, which act on every page of the hidden slide, and a page indented under it offers the items of a hidden step", async (t) => {
	const names = ["intro-1", "aside-1-hide", "aside-2-hide", "summary-1"];
	await withEditor(
		t,
		"kennedy",
		async (editorPage) => {
			await openMenuOf(editorPage, "aside-1-hide");
			assert.deepEqual(await menuItems(editorPage), HIDDEN_SLIDE_ITEMS);
			await editorPage.keyboard.press("Escape");
			await openMenuOf(editorPage, "aside-2-hide");
			assert.deepEqual(await menuItems(editorPage), HIDDEN_STEP_ITEMS);
			await editorPage.keyboard.press("Escape");
			await openMenuOf(editorPage, "aside-1-hide");
			await choose(editorPage, "Show slide");
			assert.deepEqual((await state(editorPage)).pages, ["intro-1", "aside-1", "aside-2", "summary-1"]);
		},
		{ file: drawing(...names.map((name) => page(name, cells(name)))), outline: outlineOf(names) }
	);
});

test("the menu of a slide whose only later row is a hidden last step offers Collapse steps", async (t) => {
	const names = ["intro-1", "intro-2-hide", "end-1"];
	await withEditor(
		t,
		"kennedy",
		async (editorPage) => {
			await openMenuOf(editorPage, "intro-1");
			assert.ok((await menuItems(editorPage)).includes("Collapse steps"));
		},
		{ file: drawing(...names.map((name) => page(name, cells(name)))), outline: outlineOf(names) }
	);
});

test("Rename slide is disabled on a step whose slide starts in the section file before", async (t) => {
	const current = "sections/2-results.drawio.xml";
	const names = ["plot-2", "plot-3", "table-1"];
	await withEditor(
		t,
		"kennedy",
		async (editorPage) => {
			await openMenuOf(editorPage, "plot-2");
			assert.ok((await menuItems(editorPage)).includes("-Rename slide…"));
		},
		{
			file: drawing(...names.map((name) => page(name, cells(name)))),
			outline: {
				currentFile: current,
				sections: [
					{ file: "sections/1-opening.drawio.xml", number: 1, name: "opening", pages: ["title-1", "plot-1"].map((id) => ({ id, name: id })) },
					{ file: current, number: 2, name: "results", pages: names.map((id) => ({ id, name: id })) },
				],
			},
		}
	);
});

for (const theme of ["kennedy", "min"]) {
	test(`in the theme ${theme}, the dialog of Rename slide on a step of a long slide name without hyphens breaks the warning inside its box, and holds the field and the buttons`, async (t) => {
		// A name of 154 letters without hyphens, which breaks only inside a word, and whose warning
		// takes more lines than a dialog of a fixed height holds.
		const long = "scalarizationwithsequencesofweightsguaranteesparetooptimalityfortheconvexcase".repeat(2);
		const names = ["intro-1", `${long}-1`, `${long}-2`, "summary-1"];
		await withEditor(
			t,
			theme,
			async (editorPage) => {
				await openMenuOf(editorPage, `${long}-2`);
				await choose(editorPage, "Rename slide…");
				const boxes = await editorPage.evaluate(() => {
					const box = document.querySelector(".geDialog").getBoundingClientRect();
					const inside = (element) => {
						const rect = element.getBoundingClientRect();
						return rect.top >= box.top && rect.bottom <= box.bottom && rect.right <= box.right;
					};
					const note = document.querySelector(".geDialog .slide-nav-dialog-warning");
					return {
						wraps: note.scrollWidth <= note.clientWidth,
						warning: inside(note),
						field: inside(document.querySelector(".geDialog input")),
						buttons: Array.from(document.querySelectorAll(".geDialog button")).map(inside),
					};
				});
				assert.ok(boxes.buttons.length >= 2);
				assert.deepEqual(boxes, { wraps: true, warning: true, field: true, buttons: boxes.buttons.map(() => true) });
			},
			{ file: drawing(...names.map((name) => page(name, cells(name)))), outline: outlineOf(names) }
		);
	});
}

test("in a drawing without an outline, the menu leaves out the items that rename pages", async (t) => {
	await withEditor(t, "kennedy", async (editorPage) => {
		await openMenuOf(editorPage, "plot-2");
		assert.deepEqual(await menuItems(editorPage), ["Delete step", "Slide tab"]);
		await editorPage.keyboard.press("Escape");
		await openMenuOf(editorPage, "table-1");
		assert.deepEqual(await menuItems(editorPage), [
			"Insert slide after",
			"Duplicate slide",
			"Move up",
			"Move down",
			"Delete slide",
			"Collapse steps",
			"Slide tab",
		]);
	}, { outline: null });
});

test("without slide-moves.js, a right click on a row opens no menu of the list", async (t) => {
	await withEditor(
		t,
		"kennedy",
		async (editorPage) => {
			await openMenuOf(editorPage, "plot-1");
			assert.equal(await menuItems(editorPage), null);
		},
		{ plugins: PLUGINS.filter((name) => !name.endsWith("slide-moves.js")) }
	);
});

test("the menu closes as the menus of the systems close: at a press outside that an element stops, a turn of the wheel over the list or the drawing and not over the menu, a blur or a resize of the window, and when its row leaves the list, and it opens off the pointer and stays open while the list scrolls to its row", async (t) => {
	await withEditor(t, "kennedy", async (editorPage) => {
		const openAtEdge = async (id) => {
			await rowOf(editorPage, id).scrollIntoViewIfNeeded();
			const box = await rowOf(editorPage, id).boundingBox();
			const point = { x: box.x + 3, y: box.y + box.height / 2 };
			await editorPage.mouse.click(point.x, point.y, { button: "right" });
			assert.notEqual(await menuItems(editorPage), null);
			return point;
		};

		// The pointer rests outside the menu, and a click where it was pressed closes the menu.
		const point = await openAtEdge("plot-1");
		const menuBox = await editorPage.locator("div.mxPopupMenu").first().boundingBox();
		const inside = point.x >= menuBox.x && point.x <= menuBox.x + menuBox.width && point.y >= menuBox.y && point.y <= menuBox.y + menuBox.height;
		assert.equal(inside, false);
		await editorPage.mouse.click(point.x, point.y);
		assert.equal(await menuItems(editorPage), null);

		await editorPage.evaluate(() => {
			const format = document.querySelector(".geFormatContainer");
			for (const name of ["pointerdown", "mousedown"]) {
				format.addEventListener(name, (evt) => evt.stopPropagation());
			}
		});
		await openAtEdge("plot-1");
		const format = await editorPage.locator(".geFormatContainer").boundingBox();
		await editorPage.mouse.click(format.x + format.width / 2, format.y + format.height - 20);
		assert.equal(await menuItems(editorPage), null);

		// A turn of the wheel over the menu keeps it, and a turn over the list or over the drawing
		// closes it in its dispatch.
		await openAtEdge("plot-1");
		const shown = await editorPage.locator("div.mxPopupMenu").first().boundingBox();
		assert.equal(await showsInDispatchOfWheel(editorPage, { x: shown.x + shown.width / 2, y: shown.y + 8 }), true);
		assert.notEqual(await menuItems(editorPage), null);
		const list = await editorPage.locator(".slide-nav-list").boundingBox();
		assert.equal(await showsInDispatchOfWheel(editorPage, { x: list.x + 3, y: list.y + list.height - 10 }), false);
		assert.equal(await menuItems(editorPage), null);
		await openAtEdge("plot-1");
		const canvas = await editorPage.locator(".geDiagramContainer").boundingBox();
		assert.equal(
			await showsInDispatchOfWheel(editorPage, { x: canvas.x + canvas.width / 2, y: canvas.y + canvas.height / 2 }),
			false
		);
		assert.equal(await menuItems(editorPage), null);

		// A right click on a row half out of view selects its page, and the list scrolls to the row
		// by itself, which keeps the menu.
		await editorPage.evaluate(() => {
			const element = document.querySelector(".slide-nav-list");
			const row = document.querySelector('.slide-nav-row[data-page-id="summary-1"]');
			element.scrollTop = row.offsetTop + row.offsetHeight / 2 - element.clientHeight;
		});
		const before = await editorPage.evaluate(() => document.querySelector(".slide-nav-list").scrollTop);
		const half = await rowOf(editorPage, "summary-1").boundingBox();
		const list0 = await editorPage.locator(".slide-nav-list").boundingBox();
		await editorPage.mouse.click(half.x + 3, Math.min(half.y + 10, list0.y + list0.height - 5), { button: "right" });
		await editorPage.waitForFunction(
			(start) => document.querySelector(".slide-nav-list").scrollTop !== start,
			before
		);
		await twoFrames(editorPage);
		assert.notEqual(await menuItems(editorPage), null);
		await editorPage.keyboard.press("Escape");

		for (const name of ["blur", "resize"]) {
			await openAtEdge("plot-1");
			await editorPage.evaluate((type) => window.dispatchEvent(new Event(type)), name);
			assert.equal(await menuItems(editorPage), null, name);
		}

		// A new outline keeps the menu while its row stays, and a removal of its page closes it in
		// the task of the change of the model.
		await openAtEdge("plot-2");
		await sendOutline(editorPage, outlineOf());
		assert.notEqual(await menuItems(editorPage), null);
		const showsAfterRemoval = await editorPage.evaluate(() => {
			window.testUi.removePage(window.testUi.getPageById("plot-2"));
			const menu = window.testUi.currentMenu;
			return menu != null && menu.isMenuShowing();
		});
		assert.equal(showsAfterRemoval, false);
		assert.equal(await editorPage.locator("div.mxPopupMenu").count(), 0);
	}, { height: 520 });
});

test("a right click on a row of a selection keeps the selection and opens the menu of the selection, whose items act on every selected row as one step of the undo history", async (t) => {
	await withEditor(t, "kennedy", async (editorPage) => {
		const SELECTION_ITEMS = [
			"-3 rows selected",
			"Duplicate selected rows",
			"Hide selected rows",
			"Show selected rows",
			"Delete selected rows",
		];
		const results = [
			{
				label: "Hide selected rows",
				names: ["intro-1-hide", "plot-1", "plot-2", "aside-1-hide", "plot-3", "table-1-hide", "table-2-hide", "summary-1"],
			},
			{
				label: "Delete selected rows",
				names: ["plot-1", "plot-2", "plot-3", "summary-1"],
			},
			{
				label: "Duplicate selected rows",
				names: [
					"intro-1", "intro-new-1", "plot-1", "plot-2", "aside-1-hide", "aside-new-1-hide", "plot-3",
					"table-1", "table-2", "table-new-1", "table-new-2", "summary-1",
				],
			},
		];
		for (const result of results) {
			await start(editorPage);
			await selectRows(editorPage, "intro-1", "aside-1-hide", "table-1");
			await openMenuOf(editorPage, "aside-1-hide");
			assert.deepEqual(await menuItems(editorPage), SELECTION_ITEMS, result.label);
			assert.deepEqual((await selection(editorPage)).selected, ["intro-1", "aside-1-hide", "table-1"], result.label);
			assert.equal((await state(editorPage)).current, "aside-1-hide", result.label);
			await choose(editorPage, result.label);
			if (await dialog(editorPage).count() > 0) {
				await pressInDialog(editorPage, result.label.split(" ")[0]);
			}
			const after = await state(editorPage);
			assert.deepEqual([after.pages, after.undos], [result.names, 1], result.label);
			await editorPage.evaluate(() => window.testUi.undo());
			assert.deepEqual((await state(editorPage)).pages, NAMES, result.label);
		}

		await start(editorPage);
		await selectRows(editorPage, "intro-1", "table-1");
		await openMenuOf(editorPage, "plot-1");
		assert.deepEqual(await menuItems(editorPage), SLIDE_ITEMS);
		assert.deepEqual((await selection(editorPage)).selected, ["plot-1"]);
		await editorPage.keyboard.press("Escape");

		await selectRows(editorPage, "intro-1", "table-1");
		await editorPage.locator(".slide-nav-list").press("ContextMenu");
		assert.deepEqual(await menuItems(editorPage), ["-2 rows selected", "Duplicate selected rows", "Hide selected rows", "-Show selected rows", "Delete selected rows"]);
	});
});
