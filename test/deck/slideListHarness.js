// The editor of a section file with the plugins of the Slides list, of its moves and of the undo
// history, in the draw.io editor of the submodule, driven headless through the browser of the
// build, which the tests of the drag, of the menu of a row and of the undo history share: the
// example deck, the start of the browser and of the editor, the load of a file and of an outline,
// the state of the pages, of the rows and of the dialogs, and a selection of several rows.
const assert = require("node:assert/strict");
const { loadTsModule } = require("../loadTsModule");
const { page, drawing } = require("./deckHelpers");
const { serveEditor, openerBridge, editorAddress, slidePlugins, loadEditor } = require("./editorServer");
const { startBrowser, browserFor } = require("./testBrowser");

const { formatDrawioXml, withExtensionHost } = loadTsModule("utils/formatDrawioXml.ts");

/** The plugins of the Slides list, of its moves and of the undo history. */
const LIST_PLUGIN_NAMES = [
	"deck-files.js",
	"graph-hooks.js",
	"slide-settings.js",
	"slide-name-rules.js",
	"page-links.js",
	"single-page.plugin.js",
	"view-position.plugin.js",
	"page-attribute-order.plugin.js",
	"deck-numbering.js",
	"slide-moves.js",
	"slide-numbers.plugin.js",
	"undo-history.plugin.js",
	"slide-navigator.plugin.js",
];

/** The plugins of LIST_PLUGIN_NAMES in the order in which the extension loads them. */
const LIST_PLUGINS = slidePlugins(LIST_PLUGIN_NAMES);

const LIST_SETTINGS = { slideSize: { width: 1920, height: 1080 }, undoHistorySize: 200 };

/** The pages of the example deck: a slide of three steps with a hidden page between them, and three other slides. */
const EXAMPLE_NAMES = ["intro-1", "plot-1", "plot-2", "aside-1-hide", "plot-3", "table-1", "table-2", "summary-1"];

/** The cells of a page: a title of the name of the page and a box, with the cells given after them. */
function exampleCells(name, more = "") {
	return (
		`<mxCell id="title-${name}" value="${name}" style="text;html=1;fontSize=60;" vertex="1" parent="1">` +
		'<mxGeometry x="100" y="100" width="1200" height="120" as="geometry" /></mxCell>' +
		`<mxCell id="box-${name}" value="" style="rounded=0;fillColor=#dae8fc;" vertex="1" parent="1">` +
		'<mxGeometry x="300" y="400" width="800" height="400" as="geometry" /></mxCell>' +
		more
	);
}

const EXAMPLE_FILE = drawing(...EXAMPLE_NAMES.map((name) => page(name, exampleCells(name))));

const CURRENT_FILE = "sections/1-talk.drawio.xml";

/** The outline of the section file of the editor, of the pages of the names, and of a second file, whose rows are gray. */
function outlineOf(
	names = EXAMPLE_NAMES,
	results = [
		{ id: "results-1", name: "results-1" },
		{ id: "appendix-1", name: "appendix-1" },
	]
) {
	return {
		currentFile: CURRENT_FILE,
		sections: [
			{ file: CURRENT_FILE, number: 1, name: "talk", pages: names.map((name) => ({ id: name, name })) },
			{ file: "sections/2-results.drawio.xml", number: 2, name: "results", pages: results },
		],
	};
}

let browserStarts = null;

/** Starts the browser of the build once for the test file, closes it after the tests of the file, and gives what `startBrowser` gives. */
function useBrowser() {
	if (browserStarts === null) {
		browserStarts = startBrowser();
	}
	return browserStarts;
}

/**
 * Opens the editor in the theme with the plugins and the settings, in a page of the height, and
 * keeps the XML of the last autosave in `window.lastXml` and the errors of the page.  The bridge of
 * `openerBridge` keeps the events of the slide plugins in `window.sent`.
 */
async function openEditor(launched, baseUrl, theme, { plugins = LIST_PLUGINS, settings = LIST_SETTINGS, height = 1400 } = {}) {
	const editorPage = await launched.newPage({ viewport: { width: 1400, height } });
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
	await loadEditor(editorPage, async () => {
		await editorPage.goto(editorAddress(baseUrl, theme));
		await editorPage.waitForFunction(() => typeof window.Draw === "object" && window.Draw.loadPlugin);
		await editorPage.evaluate((given) => {
			window.drawSlidesCodeSettings = given;
			window.mediaPluginDeckFolders = ["/deck"];
		}, settings);
		for (const plugin of plugins) {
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

let outlineVersion = 1;

/** Sends the outline under a new version as the extension does, and waits until the plugins have numbered it. */
async function sendOutline(editorPage, outline) {
	outlineVersion += 1;
	await editorPage.evaluate((value) => {
		window.toEditor({ action: "drawSlidesCodeDeckOutline", outline: value });
	}, { ...outline, version: outlineVersion });
	await editorPage.waitForFunction(
		(version) => deckNumbering() !== null && deckNumbering().version >= version,
		outlineVersion
	);
}

/** Loads the file and sends the outline, or none when the outline is null. */
async function start(editorPage, file = EXAMPLE_FILE, outline = outlineOf()) {
	await load(editorPage, file);
	if (outline !== null) {
		await sendOutline(editorPage, outline);
	}
}

/**
 * Opens the editor in the theme with the options of `openEditor`, loads the file and the outline of
 * the options, which default to the example deck, runs the test, and checks that the page threw no
 * error.  The test is skipped when no browser starts, and fails on CI.
 */
async function withEditor(t, theme, run, { file = EXAMPLE_FILE, outline = outlineOf(), ...options } = {}) {
	const launched = await browserFor(t, useBrowser());
	if (launched === undefined) {
		return;
	}
	const server = await serveEditor();
	t.after(() => server.close());
	const editorPage = await openEditor(launched, `http://127.0.0.1:${server.address().port}`, theme, options);
	t.after(() => editorPage.close());
	await start(editorPage, file, outline);
	await run(editorPage);
	assert.deepEqual(editorPage.errors, []);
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

function dialog(editorPage) {
	return editorPage.locator(".geDialog");
}

async function pressInDialog(editorPage, label) {
	await dialog(editorPage).getByRole("button", { name: label, exact: true }).click();
	await editorPage.waitForFunction(() => document.querySelector(".geDialog") === null);
}

/** The page ids of the selected rows of the list, and of the rows tinted as a selection of several rows. */
function selection(editorPage) {
	return editorPage.evaluate(() => {
		const idsOf = (selector) => [...document.querySelectorAll(selector)].map((row) => row.getAttribute("data-page-id"));
		return {
			selected: idsOf('.slide-nav-row[aria-selected="true"]'),
			tinted: idsOf(".slide-nav-row.slide-nav-selected"),
		};
	});
}

/**
 * Clicks the row of the first id, and the rows of the other ids with Ctrl, which selects all of them.
 * macOS takes Ctrl and a click as a right click, so the rows take Cmd there.
 */
async function selectRows(editorPage, first, ...others) {
	await rowOf(editorPage, first).scrollIntoViewIfNeeded();
	await rowOf(editorPage, first).click();
	for (const id of others) {
		await rowOf(editorPage, id).scrollIntoViewIfNeeded();
		await rowOf(editorPage, id).click({ modifiers: ["ControlOrMeta"] });
	}
}

module.exports = {
	LIST_PLUGIN_NAMES,
	LIST_PLUGINS,
	LIST_SETTINGS,
	EXAMPLE_NAMES,
	EXAMPLE_FILE,
	exampleCells,
	outlineOf,
	useBrowser,
	openEditor,
	sendLoaded,
	load,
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
};
