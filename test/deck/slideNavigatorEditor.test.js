// The Slides list on the left of the editor of a section file, through slide-navigator.plugin.js
// and the plugins that it uses in the draw.io editor of the submodule, driven headless through the
// browser of the build: its place in the four themes and in a narrow editor, the item Shapes of the
// menus, its rows, the gray rows of the other section files, a slide that runs on from the file
// before, the click on a row, the selection of a page that the extension asks for, and the
// previews with the numbers and the linked colors, which leave the file as it was.
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { loadTsModule } = require("../loadTsModule");
const fs = require("node:fs");
const path = require("node:path");
const { page, drawing, extensionRoot } = require("./deckHelpers");
const { serveEditor, openerBridge, editorAddress, slidePlugins, loadEditor } = require("./editorServer");
const { startBrowser, browserFor } = require("./testBrowser");


const browserStarts = startBrowser();

/**
 * The plugins of the list, the plugins whose hooks its previews apply, and the plugins that write
 * the pages as the editor of the extension does.
 */
const PLUGINS = slidePlugins([
	"deck-files.js",
	"graph-hooks.js",
	"slide-settings.js",
	"slide-name-rules.js",
	"deck-color-links.plugin.js",
	"single-page.plugin.js",
	"view-position.plugin.js",
	"page-attribute-order.plugin.js",
	"deck-pictures.plugin.js",
	"deck-numbering.js",
	"slide-moves.js",
	"slide-numbers.plugin.js",
	"slide-navigator.plugin.js",
]);

/** The settings of the deck: the size of a slide, and the color accent that a fill can link to. */
const SETTINGS = {
	slideSize: { width: 1920, height: 1080 },
	colors: [{ name: "accent", value: "#ff0000" }],
	colorLinks: {
		keys: Object.fromEntries(
			Object.entries(loadTsModule("deck/deckColors.ts").COLOR_LINK_KEYS).map(([key, { link }]) => [
				key,
				link,
			])
		),
		textAttribute: "data-deck-color",
	},
};

/** The cells of a page: a title that holds the tokens and a box. */
function cells(name) {
	return (
		`<mxCell id="title-${name}" value="${name} %slide%/%slides%" style="text;html=1;fontSize=60;" vertex="1" parent="1">` +
		'<mxGeometry x="100" y="100" width="1200" height="120" as="geometry" /></mxCell>' +
		`<mxCell id="box-${name}" value="" style="rounded=0;fillColor=#dae8fc;" vertex="1" parent="1">` +
		'<mxGeometry x="300" y="400" width="800" height="400" as="geometry" /></mxCell>'
	);
}

const SAVED_RESULTS = ["plot-1", "plot-2", "aside-1-hide", "plot-3", "table-1"];

/**
 * The section file of the editor: three steps of a slide with a hidden page among them, a slide of
 * one step, and a page that the saved file lacks.
 */
const FILE = drawing(...[...SAVED_RESULTS, "new-1"].map((name) => page(name, cells(name))));

/** The deck of three files whose second file the editor holds. */
const DECK = {
	version: 1,
	currentFile: "sections/2-results.drawio.xml",
	sections: [
		["sections/1-opening.drawio.xml", 1, "opening", ["title-1", "outline-1"]],
		["sections/2-results.drawio.xml", 2, "results", SAVED_RESULTS],
		["sections/3-backup-slides.drawio.xml", 3, "backup-slides", ["proof-1"]],
	].map(([file, number, name, pages]) => ({
		file,
		number,
		name,
		pages: pages.map((pageName) => ({ id: pageName, name: pageName })),
	})),
};

/**
 * Opens the editor in the theme with the plugins of the list, at the width, and returns the page.
 * The script `init`, when given, runs in the page before draw.io and the plugins.
 */
async function openEditor(launched, baseUrl, theme, width = 1400, init = null) {
	const editorPage = await launched.newPage({ viewport: { width, height: 900 } });
	await editorPage.addInitScript(openerBridge);
	if (init !== null) {
		await editorPage.addInitScript(init);
	}
	await loadEditor(editorPage, async () => {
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
	});
	return editorPage;
}

async function withEditor(t, theme, run, width, init) {
	const launched = await browserFor(t, browserStarts);
	if (launched === undefined) {
		return;
	}
	const server = await serveEditor();
	t.after(() => server.close());
	const baseUrl = `http://127.0.0.1:${server.address().port}`;
	const editorPage = await openEditor(launched, baseUrl, theme, width, init);
	t.after(() => editorPage.close());
	await run(editorPage, baseUrl);
}

/** Loads the file through the action load of the embed protocol, as the extension does. */
async function load(editorPage, file) {
	const loads = await editorPage.evaluate(() => window.loads);
	await editorPage.evaluate((xml) => {
		window.toEditor({ action: "load", xml, autosave: 1 });
	}, file);
	await editorPage.waitForFunction((count) => window.loads > count, loads);
	await editorPage.evaluate(() => {
		// draw.io in embed mode shows its page after the handshake with its opener, which the test
		// leaves out.
		for (const element of [document.body, ...document.body.children]) {
			element.style.visibility = "visible";
		}
	});
}

/** Sends the outline as the extension does, and waits until the plugins have numbered it. */
async function sendOutline(editorPage, given) {
	await editorPage.evaluate((value) => {
		window.toEditor({ action: "drawSlidesCodeDeckOutline", outline: value });
	}, given);
	await editorPage.waitForFunction(
		(version) => deckNumbering() !== null && deckNumbering().version >= version,
		given.version
	);
}

/**
 * The text that the editor writes for the file after a load and a look at each page, which keep the
 * stored text of each page, so that a later selection of a page changes nothing in it.
 */
async function textAfterLooks(editorPage, file) {
	await load(editorPage, file);
	return editorPage.evaluate(() => {
		const ui = window.testUi;
		for (const each of ui.pages.slice()) {
			ui.selectPage(each);
		}
		ui.selectPage(ui.pages[0]);
		return ui.getFileData(true);
	});
}

/**
 * Each item of the list: its kind, the number or the step, and its title. The kind of an item of
 * another section file starts with "other".
 */
function listItems(editorPage) {
	return editorPage.evaluate(() =>
		Array.from(document.querySelectorAll(".slide-nav-list > *")).map((item) => {
			const other = item.classList.contains("slide-nav-other") ? "other " : "";
			if (item.classList.contains("slide-nav-section")) {
				return [`${other}section`, item.textContent];
			}
			const kind = item.classList.contains("slide-nav-hidden")
				? "hidden"
				: item.classList.contains("slide-nav-step")
					? "step"
					: "slide";
			return [
				other + kind,
				item.querySelector(".slide-nav-number").textContent,
				(item.querySelector(".slide-nav-title") ?? item.querySelector(".slide-nav-body")).textContent,
			];
		})
	);
}

function currentRow(editorPage) {
	return editorPage.evaluate(() =>
		Array.from(document.querySelectorAll(".slide-nav-current")).map((row) =>
			row.getAttribute("data-page-id")
		)
	);
}

function currentPageName(editorPage) {
	return editorPage.evaluate(() => window.testUi.currentPage.getName());
}

/** Waits until the row of the page shows its preview as a PNG, up to the limit of Playwright. */
function previewDrawn(editorPage, id) {
	return editorPage.waitForFunction(
		(pageId) =>
			(
				document.querySelector(`.slide-nav-row[data-page-id="${pageId}"] .slide-nav-preview`)?.firstChild?.getAttribute("src") ?? ""
			).startsWith("data:image/png"),
		id
	);
}

/** Waits until each row with a preview shows a PNG. */
function previewsDrawn(editorPage) {
	return editorPage.waitForFunction(
		() => {
			const previews = Array.from(document.querySelectorAll(".slide-nav-row:not(.slide-nav-other) .slide-nav-preview"));
			return (
				previews.length > 0 &&
				previews.every((preview) =>
					(preview.firstChild?.getAttribute("src") ?? "").startsWith("data:image/png")
				)
			);
		},
		null,
		{ timeout: 30000 }
	);
}

/** The labels of the items that a menu which offers Shapes gets. */
function menuLabels(editorPage) {
	return editorPage.evaluate(() => {
		const labels = [];
		const menu = {
			showDisabled: true,
			hideShortcuts: true,
			addItem: (label) => {
				labels.push(label);
				return document.createElement("tr");
			},
			addCheckmark: () => undefined,
			addSeparator: () => undefined,
		};
		window.testUi.menus.addMenuItems(menu, ["toggleShapes", "format"], null);
		return labels;
	});
}

test("in the theme kennedy, the tab Slides of the pane on the left lists the pages with their numbers, steps and hidden pages, and a click selects a page without a change of the file", async (t) => {
	await withEditor(t, "kennedy", async (editorPage) => {
		await sendOutline(editorPage, DECK);
		const normal = await textAfterLooks(editorPage, FILE);
		await load(editorPage, normal);
		const fileData = () => editorPage.evaluate(() => window.testUi.getFileData(true));
		const before = await fileData();
		const autosaves = await editorPage.evaluate(() => window.autosaves);
		assert.equal(before, normal);

		// The strip of two tabs sits at the top of the pane of the shapes, with Slides chosen.
		assert.deepEqual(
			await editorPage.evaluate(() => {
				const pane = window.testUi.sidebarContainer;
				const panel = pane.querySelector(".slide-nav");
				return {
					tabs: Array.from(pane.querySelectorAll("[data-slide-nav-tab]")).map((tab) => [
						tab.textContent,
						tab.classList.contains("geActiveFormatTitle"),
					]),
					shown: panel.offsetWidth > 0 && panel.offsetHeight > 0,
				};
			}),
			{ tabs: [["Slides", true], ["Shapes", false]], shown: true }
		);
		assert.equal(await editorPage.locator(".slide-nav-header").textContent(), "");
		assert.deepEqual(await listItems(editorPage), [
			["other section", "1 Opening"],
			["other slide", "1", "Title"],
			["other slide", "2", "Outline"],
			["section", "2 Results"],
			["slide", "3", "Plot"],
			["step", "step 2", "Plot"],
			["hidden", "", "Aside (hidden)"],
			["step", "step 3", "Plot"],
			["slide", "4", "Table"],
			["slide", "", "New"],
			["other section", "3 Backup slides"],
			["other slide", "5", "Proof"],
		]);
		assert.deepEqual(await currentRow(editorPage), ["plot-1"]);
		assert.deepEqual(await menuLabels(editorPage), ["Shapes", "Slides", "Format"]);

		// The triangle of a slide hides its steps and shows them again.
		await editorPage.locator(".slide-nav-collapse").click();
		assert.deepEqual(
			(await listItems(editorPage)).map(([kind]) => kind).slice(3, 7),
			["section", "slide", "slide", "slide"]
		);
		await editorPage.locator(".slide-nav-collapse").click();
		assert.equal((await listItems(editorPage)).length, 12);

		await editorPage.locator('.slide-nav-row[data-page-id="table-1"]').click();
		assert.equal(await currentPageName(editorPage), "table-1");
		assert.deepEqual(await currentRow(editorPage), ["table-1"]);
		await editorPage.locator('.slide-nav-row[data-page-id="plot-2"]').click();
		assert.equal(await currentPageName(editorPage), "plot-2");
		await editorPage.locator(".slide-nav-list").press("ArrowDown");
		assert.equal(await currentPageName(editorPage), "aside-1-hide");
		await editorPage.locator(".slide-nav-list").press("ArrowUp");
		assert.equal(await currentPageName(editorPage), "plot-2");

		// On the canvas without a selected cell, the keys up and down step through the rows as well,
		// where the editor would scroll the page.
		const container = editorPage.locator(".geDiagramContainer");
		await container.focus();
		await container.press("ArrowDown");
		assert.equal(await currentPageName(editorPage), "aside-1-hide");
		assert.deepEqual(await currentRow(editorPage), ["aside-1-hide"]);
		await container.press("ArrowUp");
		await container.press("ArrowUp");
		assert.equal(await currentPageName(editorPage), "plot-1");
		await container.press("ArrowUp");
		assert.equal(await currentPageName(editorPage), "plot-1");

		// A switch of pages through the tabs of draw.io moves the frame of the list as well.
		await editorPage.evaluate(() => {
			const ui = window.testUi;
			ui.selectPage(ui.pages.find((each) => each.getName() === "new-1"));
		});
		assert.deepEqual(await currentRow(editorPage), ["new-1"]);

		await previewsDrawn(editorPage);

		// The tab Shapes shows the shapes, and the tab Slides the list again.
		await editorPage.locator('[data-slide-nav-tab="shapes"]').click();
		assert.equal(await editorPage.evaluate(() => document.querySelector(".slide-nav").offsetWidth), 0);
		await editorPage.evaluate(() => window.testUi.actions.get("toggleSlides").funct());
		assert.ok(await editorPage.evaluate(() => document.querySelector(".slide-nav").offsetWidth > 0));

		assert.equal(await fileData(), before);
		assert.equal(await editorPage.evaluate(() => window.autosaves), autosaves);

		// With a selected cell, the keys up and down on the canvas move the cell, as in draw.io.
		await editorPage.evaluate(() => {
			const ui = window.testUi;
			ui.selectPage(ui.pages.find((each) => each.getName() === "plot-1"));
			ui.editor.graph.setSelectionCell(ui.editor.graph.model.getCell("box-plot-1"));
		});
		await container.focus();
		await container.press("ArrowDown");
		await editorPage.waitForFunction(
			() => window.testUi.editor.graph.model.getCell("box-plot-1").geometry.y > 400
		);
		assert.equal(await currentPageName(editorPage), "plot-1");
	});
});

test("the previews draw detached copies of the pages, so a page never shown stays undecoded and the file keeps an empty page, with the pictures of the deck drawn small", async (t) => {
	await withEditor(t, "kennedy", async (editorPage, baseUrl) => {
		const file = drawing(
			page("first-1", cells("first-1")),
			'<diagram id="empty-1" name="empty-1"></diagram>',
			page(
				"picture-1",
				'<mxCell id="picture" value="" style="shape=image;image=assets/plot.png;" vertex="1" parent="1">' +
					'<mxGeometry x="100" y="100" width="400" height="300" as="geometry" /></mxCell>'
			)
		);
		// The deck serves its picture, a PNG of 128 by 128 pixels, and the test records each request.
		const pictureRequests = [];
		await editorPage.route(`${baseUrl}/deck/**`, (route) => {
			pictureRequests.push(route.request().url());
			return route.fulfill({
				contentType: "image/png",
				body: fs.readFileSync(path.join(extensionRoot, "docs", "logo.drawio.png")),
			});
		});
		await editorPage.evaluate(() => {
			// The test records the SVG of each preview after the pictures of the deck are written as
			// data and before draw.io converts the other images.
			window.previewSvgs = [];
			const editor = window.testUi.editor;
			const convertImages = editor.convertImages;
			editor.convertImages = function (svg) {
				window.previewSvgs.push(mxUtils.getXml(svg));
				return convertImages.apply(this, arguments);
			};
		});
		await load(editorPage, file);
		const before = await editorPage.evaluate(() => window.testUi.getFileData(true));
		const autosaves = await editorPage.evaluate(() => window.autosaves);

		await previewsDrawn(editorPage);
		assert.equal(await editorPage.evaluate(() => document.querySelectorAll(".slide-nav-preview").length), 3);
		assert.deepEqual(
			await editorPage.evaluate(() => window.testUi.pages.map((each) => each.root != null)),
			[true, false, false]
		);
		assert.equal(await editorPage.evaluate(() => window.testUi.getFileData(true)), before);
		// The empty page stays without a model, which a decode of the page would add.
		assert.match(before, /<diagram id="empty-1" name="empty-1" \/>/);
		assert.equal(await editorPage.evaluate(() => window.autosaves), autosaves);

		// The hook of deck-pictures.plugin.js gives the picture of the preview its address in the deck,
		// and the preview draws the picture as data at the size that it shows, smaller than the file.
		// The temporary graph of the preview loads the picture as well, as it draws its cells.
		assert.ok(pictureRequests.length > 0);
		assert.ok(pictureRequests.every((url) => url == `${baseUrl}/deck/assets/plot.png`));
		const pictureSize = await editorPage.evaluate(async () => {
			const xml = window.previewSvgs.find((each) => each.includes("<image"));
			const svg = mxUtils.parseXml(xml).documentElement;
			const href = svg.getElementsByTagName("image")[0].getAttribute("xlink:href");
			const image = new Image();
			image.src = href;
			await image.decode();
			return { isData: href.startsWith("data:image/png"), width: image.naturalWidth };
		});
		assert.ok(pictureSize.isData);
		assert.ok(pictureSize.width > 0 && pictureSize.width < 128, `width ${pictureSize.width}`);
		assert.match(before, /image=assets\/plot\.png;/);

		// A drawing that receives no outline shows its rows alone, with neither numbers nor a section.
		assert.deepEqual(await listItems(editorPage), [
			["slide", "", "First"],
			["slide", "", "Empty"],
			["slide", "", "Picture"],
		]);
	});
});

test("the preview of a slide with content past its edge has the size of one slide, as the page of the editor shows", async (t) => {
	await withEditor(t, "kennedy", async (editorPage) => {
		await editorPage.evaluate(() => {
			window.previewSvgs = [];
			const editor = window.testUi.editor;
			const convertImages = editor.convertImages;
			editor.convertImages = function (svg) {
				window.previewSvgs.push(mxUtils.getXml(svg));
				return convertImages.apply(this, arguments);
			};
		});
		// The box of the second page reaches past the right and the bottom edge of its slide.
		await load(
			editorPage,
			drawing(
				page("first-1", cells("first-1")),
				page(
					"past-1",
					'<mxCell id="past" value="past" style="rounded=0;" vertex="1" parent="1">' +
						'<mxGeometry x="1500" y="900" width="800" height="400" as="geometry" /></mxCell>'
				)
			)
		);
		await previewsDrawn(editorPage);

		const sizes = await editorPage.evaluate(() =>
			window.previewSvgs.map((xml) => {
				const svg = mxUtils.parseXml(xml).documentElement;
				return [svg.getAttribute("width"), svg.getAttribute("height")];
			})
		);
		assert.equal(sizes.length, 2);
		assert.deepEqual(sizes, [
			["1920px", "1080px"],
			["1920px", "1080px"],
		]);
	});
});

test("the preview of the current page is drawn again when the user leaves the page after an edit", async (t) => {
	await withEditor(t, "kennedy", async (editorPage) => {
		await load(editorPage, drawing(page("first-1", cells("first-1")), page("second-1", cells("second-1"))));
		await previewsDrawn(editorPage);
		const preview = () =>
			editorPage.evaluate(() =>
				document.querySelector('.slide-nav-row[data-page-id="first-1"] img').getAttribute("src")
			);
		const drawn = await preview();
		await editorPage.evaluate(() => {
			const graph = window.testUi.editor.graph;
			graph.getModel().setStyle(graph.getModel().getCell("box-first-1"), "rounded=0;fillColor=#ff0000;");
		});
		assert.equal(await preview(), drawn);
		await editorPage.evaluate(() => window.testUi.selectPage(window.testUi.pages[1]));
		await editorPage.waitForFunction(
			(old) =>
				document.querySelector('.slide-nav-row[data-page-id="first-1"] img').getAttribute("src") !== old,
			drawn,
			{ timeout: 30000 }
		);
	});
});

test("the previews of a drawing that opens are drawn while the clock of the page stands still, because a load is no edit that the previews wait after", async (t) => {
	await withEditor(t, "kennedy", async (editorPage) => {
		// The previews wait 2 seconds after a change by Date.now of the page, so a preview that
		// waited after the load would never be drawn, at any speed of the machine.  Date.now alone
		// stands still, because the clock of Playwright would also replace requestIdleCallback by one
		// whose idle periods are 0 ms, after which each preview waits its 2 seconds at most.
		await editorPage.evaluate(() => {
			const now = Date.now();
			Date.now = () => now;
		});
		await load(editorPage, drawing(page("first-1", cells("first-1")), page("second-1", cells("second-1"))));
		await previewsDrawn(editorPage);
	});
});

/**
 * A script that runs in the page before draw.io and passes every idle callback through a wrapper,
 * so that no idle callback that the list asked for before the test remains.  The wrapper numbers
 * each idle task in `window.idleTask` and gives its idle period the length that
 * `window.idlePeriods` names: "long", 50 ms, at the start; "short", 5 ms or less, from the first
 * such task, whose time `window.firstShortIdle` keeps; or "short after a graph", 5 ms or less for a
 * callback asked for in an idle task that drew the graph of a preview, which the test adds to
 * `window.graphTasks`, and 50 ms for any other.  A callback that timed out is passed on as one that
 * did not, so that the list waits by its bound of 2 seconds alone.  `window.shortTasks` keeps the
 * idle tasks with a short period.
 */
function idlePeriods() {
	const request = window.requestIdleCallback.bind(window);
	let tasks = 0;
	window.idleTask = null;
	window.idlePeriods = "long";
	window.graphTasks = new Set();
	window.shortTasks = new Set();
	window.requestIdleCallback = (run, options) => {
		const askedIn = window.idleTask;
		return request((deadline) => {
			const short =
				window.idlePeriods === "short" ||
				(window.idlePeriods === "short after a graph" && window.graphTasks.has(askedIn));
			window.idleTask = ++tasks;
			if (short) {
				window.firstShortIdle ??= performance.now();
				window.shortTasks.add(window.idleTask);
			}
			try {
				run({ didTimeout: false, timeRemaining: () => (short ? Math.min(5, deadline.timeRemaining()) : 50) });
			} finally {
				window.idleTask = null;
			}
		}, options);
	};
}

/**
 * Makes each call of createPageGraph and of getSvg of a preview name the idle task that it runs in,
 * with its time, in `window.previewCalls`, and keeps the graphs of the previews.
 */
function recordPreviewCalls(editorPage) {
	return editorPage.evaluate(() => {
		window.previewCalls = [];
		window.previewGraphs = [];
		const createPageGraph = window.testUi.createPageGraph;
		window.testUi.createPageGraph = function () {
			window.previewCalls.push({ call: "graph", task: window.idleTask, at: performance.now() });
			window.graphTasks.add(window.idleTask);
			const graph = createPageGraph.apply(this, arguments);
			window.previewGraphs.push(graph);
			return graph;
		};
		const getSvg = Graph.prototype.getSvg;
		Graph.prototype.getSvg = function () {
			window.previewCalls.push({ call: "svg", task: window.idleTask, at: performance.now() });
			return getSvg.apply(this, arguments);
		};
	});
}

test("a preview draws the graph of its page and its SVG in two idle tasks, and a page whose idle periods all end within 10 ms waits 2 seconds once before the previews", async (t) => {
	await withEditor(
		t,
		"kennedy",
		async (editorPage) => {
			await recordPreviewCalls(editorPage);
			await editorPage.evaluate(() => {
				window.idlePeriods = "short";
			});
			await load(editorPage, drawing(page("first-1", cells("first-1")), page("second-1", cells("second-1"))));
			await previewsDrawn(editorPage);
			const { calls, firstShortIdle, attached } = await editorPage.evaluate(() => ({
				calls: window.previewCalls,
				firstShortIdle: window.firstShortIdle,
				attached: window.previewGraphs.filter((graph) => graph.container.parentNode != null).length,
			}));
			assert.deepEqual(
				calls.map(({ call }) => call),
				["graph", "svg", "graph", "svg"]
			);
			for (const index of [0, 2]) {
				assert.ok(calls[index].task !== null && calls[index + 1].task > calls[index].task, JSON.stringify(calls));
			}
			assert.ok(
				calls[0].at - firstShortIdle >= 2000,
				`the first preview started ${calls[0].at - firstShortIdle} ms after the first short idle period`
			);
			// The wait ends once, so the SVG of the first preview and the second preview follow in the
			// next idle tasks, where a second wait would take 2 seconds.
			for (const index of [1, 2, 3]) {
				assert.ok(
					calls[index].at - calls[index - 1].at < 1500,
					`the ${calls[index].call} of call ${index} started ${calls[index].at - calls[index - 1].at} ms after the call before`
				);
			}
			// The graph of a preview leaves the document once its SVG is drawn.
			assert.equal(attached, 0);
		},
		undefined,
		idlePeriods
	);
});

test("the SVG of a preview waits for an idle period of 10 ms, as its graph does, where the idle period after the graph is shorter", async (t) => {
	await withEditor(
		t,
		"kennedy",
		async (editorPage) => {
			await recordPreviewCalls(editorPage);
			await editorPage.evaluate(() => {
				window.idlePeriods = "short after a graph";
			});
			await load(editorPage, drawing(page("first-1", cells("first-1")), page("second-1", cells("second-1"))));
			await previewsDrawn(editorPage);
			const { calls, shortTasks } = await editorPage.evaluate(() => ({
				calls: window.previewCalls,
				shortTasks: [...window.shortTasks],
			}));
			assert.deepEqual(
				calls.map(({ call }) => call),
				["graph", "svg", "graph", "svg"]
			);
			// Each SVG skips the short idle task that was asked for in the task of its graph, and runs in
			// a later one without a wait of 2 seconds.
			for (const index of [1, 3]) {
				assert.ok(
					shortTasks.some((task) => task > calls[index - 1].task && task < calls[index].task),
					JSON.stringify({ calls, shortTasks })
				);
				assert.ok(!shortTasks.includes(calls[index].task), JSON.stringify({ calls, shortTasks }));
				assert.ok(calls[index].at - calls[index - 1].at < 1500, JSON.stringify(calls));
			}
		},
		undefined,
		idlePeriods
	);
});

test("a preview whose graph, SVG or images fail leaves its row without a preview, and the list draws the previews of the other rows", async (t) => {
	await withEditor(t, "kennedy", async (editorPage) => {
		await editorPage.evaluate(() => {
			// The graph of the page first-1, the SVG of the page second-1 and the images of the SVG of the
			// page third-1 fail at every try, and the page counts the errors of the previews that the list
			// writes to the console.
			const getSvg = Graph.prototype.getSvg;
			Graph.prototype.getSvg = function () {
				if (this.model.getCell("title-second-1") != null) {
					throw new Error("a failure of the SVG");
				}
				return getSvg.apply(this, arguments);
			};
			const convertImages = window.testUi.editor.convertImages;
			window.testUi.editor.convertImages = function (svg) {
				if (mxUtils.getXml(svg).includes("third-1")) {
					throw new Error("a failure of the images");
				}
				return convertImages.apply(this, arguments);
			};
			const createPageGraph = window.testUi.createPageGraph;
			window.testUi.createPageGraph = function (page) {
				if (page.getId() === "first-1") {
					throw new Error("a failure of the graph");
				}
				return createPageGraph.apply(this, arguments);
			};
			const error = console.error;
			window.previewErrors = 0;
			console.error = function (text) {
				if (String(text).startsWith("slide-navigator.plugin.js: the preview of a page failed")) {
					window.previewErrors++;
				}
				return error.apply(this, arguments);
			};
		});
		await load(
			editorPage,
			drawing(...["first-1", "second-1", "third-1", "fourth-1"].map((name) => page(name, cells(name))))
		);
		// The list draws the rows one after another in their order, so the row of fourth-1 is drawn
		// after the three failures.
		await previewDrawn(editorPage, "fourth-1");
		assert.equal(await editorPage.evaluate(() => window.previewErrors), 3);
		assert.deepEqual(
			await editorPage.evaluate(() =>
				Array.from(document.querySelectorAll(".slide-nav-row:not(.slide-nav-other) .slide-nav-preview")).map((preview) =>
					(preview.firstChild?.getAttribute("src") ?? "").startsWith("data:image/png")
				)
			),
			[false, false, false, true]
		);
	});
});

test("the pages of a hidden slide after its first one and a hidden last step are indented as steps", async (t) => {
	await withEditor(t, "kennedy", async (editorPage) => {
		await load(
			editorPage,
			drawing(
				...["intro-1", "table-1-hide", "table-2-hide", "plot-1", "plot-2", "plot-3-hide", "aside-1-hide", "end-1"].map(
					(name) => page(name, cells(name))
				)
			)
		);
		const levels = await editorPage.evaluate(() =>
			Array.from(document.querySelectorAll(".slide-nav-row")).map(
				(row) => row.getAttribute("data-page-id") + (row.classList.contains("slide-nav-step") ? " step" : "")
			)
		);
		assert.deepEqual(levels, [
			"intro-1",
			"table-1-hide",
			"table-2-hide step",
			"plot-1",
			"plot-2 step",
			"plot-3-hide step",
			"aside-1-hide",
			"end-1",
		]);
		// The triangle of a slide hides its hidden last step with its steps, and a slide whose only
		// later row is a hidden step has a triangle too.
		await editorPage.locator('.slide-nav-row[data-page-id="plot-1"] .slide-nav-collapse').click();
		const collapsed = await editorPage.evaluate(() =>
			Array.from(document.querySelectorAll(".slide-nav-row")).map((row) => row.getAttribute("data-page-id"))
		);
		assert.deepEqual(collapsed, ["intro-1", "table-1-hide", "table-2-hide", "plot-1", "aside-1-hide", "end-1"]);
		await load(editorPage, drawing(...["intro-1", "intro-2-hide", "end-1"].map((name) => page(name, cells(name)))));
		await editorPage.locator('.slide-nav-row[data-page-id="intro-1"] .slide-nav-collapse').click();
		const alone = await editorPage.evaluate(() =>
			Array.from(document.querySelectorAll(".slide-nav-row")).map((row) => row.getAttribute("data-page-id"))
		);
		assert.deepEqual(alone, ["intro-1", "end-1"]);
	});
});

test("a hidden page of the drawing shows its preview faded under its gray title", async (t) => {
	await withEditor(t, "kennedy", async (editorPage) => {
		await load(editorPage, drawing(page("first-1", cells("first-1")), page("aside-1-hide", cells("aside-1-hide"))));
		await previewsDrawn(editorPage);
		const hidden = await editorPage.evaluate(() => {
			const row = document.querySelector('.slide-nav-row[data-page-id="aside-1-hide"]');
			const preview = row.querySelector(".slide-nav-preview");
			return {
				title: row.querySelector(".slide-nav-title").textContent,
				drawn: preview.firstChild.getAttribute("src").startsWith("data:image/png"),
				opacity: getComputedStyle(preview).opacity,
				border: getComputedStyle(preview).borderTopStyle,
			};
		});
		assert.deepEqual(hidden, { title: "Aside (hidden)", drawn: true, opacity: "0.4", border: "dashed" });

		// A title too long for the row takes the ellipsis, and the suffix stays whole inside the row.
		const long = "first-order-method-cones-of-the-feasible-set-1-hide";
		await load(editorPage, drawing(page("first-1", cells("first-1")), page(long, cells(long))));
		const fits = await editorPage.evaluate((id) => {
			const title = document.querySelector(`.slide-nav-row[data-page-id="${id}"] .slide-nav-title`);
			const name = title.querySelector(".slide-nav-hidden-name");
			const suffix = title.querySelector(".slide-nav-hidden-suffix").getBoundingClientRect();
			return {
				cut: name.scrollWidth > name.clientWidth,
				suffix: suffix.right <= title.getBoundingClientRect().right + 0.5,
			};
		}, long);
		assert.deepEqual(fits, { cut: true, suffix: true });
	});
});

test("the preview of a page whose background is another page of the file applies the hooks of the slide plugins to the graph of the page alone, as the editor draws the background", async (t) => {
	await withEditor(t, "kennedy", async (editorPage) => {
		await editorPage.evaluate(() => {
			window.hookedIds = [];
			const apply = window.applySlideGraphHooks;
			window.applySlideGraphHooks = function (graph, id) {
				if (graph !== window.testUi.editor.graph) {
					window.hookedIds.push(id);
				}
				return apply.apply(this, arguments);
			};
		});
		const background =
			'pageWidth="1920" pageHeight="1080" backgroundImage="{&quot;src&quot;:&quot;data:page/id,first-1&quot;}"';
		await load(
			editorPage,
			drawing(page("first-1", cells("first-1")), page("second-1", cells("second-1"), background))
		);
		await previewsDrawn(editorPage);
		const ids = await editorPage.evaluate(() => window.hookedIds);
		const count = (id) => ids.filter((each) => each === id).length;
		assert.ok(count("second-1") > 0, `the hooks reached the graphs of ${JSON.stringify(ids)}`);
		assert.equal(count("second-1"), count("first-1"), `the hooks reached the graphs of ${JSON.stringify(ids)}`);
	});
});

test("the preview of a page that a merge of the text changes waits for the pause after the merge, as after an edit of the drawing", async (t) => {
	await withEditor(t, "kennedy", async (editorPage) => {
		await load(editorPage, drawing(page("first-1", cells("first-1")), page("second-1", cells("second-1"))));
		await previewsDrawn(editorPage);
		const preview = () =>
			editorPage.evaluate(() =>
				document.querySelector('.slide-nav-row[data-page-id="second-1"] img').getAttribute("src")
			);
		const drawn = await preview();
		const loads = await editorPage.evaluate(() => window.loads);
		const merged = Date.now();
		await editorPage.evaluate(
			(xml) => window.toEditor({ action: "merge", xml }),
			drawing(page("first-1", cells("first-1")), page("second-1", cells("second-1").replace("#dae8fc", "#ff0000")))
		);
		await editorPage.waitForFunction((count) => window.loads > count, loads);
		await editorPage.waitForFunction(
			(old) =>
				document.querySelector('.slide-nav-row[data-page-id="second-1"] img').getAttribute("src") !== old,
			drawn,
			{ timeout: 30000 }
		);
		// The pause after a change is 2 seconds.
		assert.ok(Date.now() - merged >= 1500, `the preview changed ${Date.now() - merged} ms after the merge`);
		assert.notEqual(await preview(), drawn);
	});
});

test("in the theme min, the list is a window on the left, shown at the start, beside the window of the shapes, and the item Slides of the menus toggles it", async (t) => {
	await withEditor(t, "min", async (editorPage) => {
		await sendOutline(editorPage, DECK);
		await load(editorPage, FILE);
		const windows = () =>
			editorPage.evaluate(() => {
				const ui = window.testUi;
				const panel = document.querySelector(".slide-nav");
				const own = panel.closest(".mxWindow").getBoundingClientRect();
				const shapes = ui.sidebarWindow.window.div.getBoundingClientRect();
				return {
					inPane: ui.sidebarContainer.contains(panel),
					shown: panel.offsetWidth > 0 && panel.offsetHeight > 0,
					onTheLeft: own.left < 100,
					shapesToTheRight: shapes.left >= own.right,
				};
			});
		assert.deepEqual(await windows(), {
			inPane: false,
			shown: true,
			onTheLeft: true,
			shapesToTheRight: true,
		});
		assert.equal((await listItems(editorPage)).length, 12);
		assert.deepEqual(await menuLabels(editorPage), ["Shapes", "Slides", "Format"]);

		await editorPage.evaluate(() => window.testUi.actions.get("toggleSlides").funct());
		assert.equal((await windows()).shown, false);
		await editorPage.evaluate(() => window.testUi.actions.get("toggleSlides").funct());
		assert.equal((await windows()).shown, true);
	});
});

/** The deck of the other files beside the file of the editor, with steps and a hidden page in the first. */
const WIDE_DECK = {
	version: 1,
	currentFile: "sections/2-results.drawio.xml",
	sections: [
		["sections/1-opening.drawio.xml", 1, "opening", ["title-1", "intro-1", "intro-2", "note-1-hide"]],
		["sections/2-results.drawio.xml", 2, "results", SAVED_RESULTS],
		["sections/3-backup-slides.drawio.xml", 3, "backup-slides", ["proof-1"]],
	].map(([file, number, name, pages]) => ({
		file,
		number,
		name,
		pages: pages.map((pageName) => (pageName === "intro-2" ? { name: pageName } : { id: pageName, name: pageName })),
	})),
};

/** Whether the row of the page lies inside the visible part of the list. */
function rowInView(editorPage, pageId) {
	return editorPage.evaluate((id) => {
		const list = document.querySelector(".slide-nav-list").getBoundingClientRect();
		const row = document
			.querySelector(`.slide-nav-row:not(.slide-nav-other)[data-page-id="${id}"]`)
			.getBoundingClientRect();
		return row.top >= list.top && row.bottom <= list.bottom;
	}, pageId);
}

test("the rows of the other section files ask the extension for their saved pages and show their previews, faded for a hidden page, and a new outline asks again", async (t) => {
	await withEditor(t, "kennedy", async (editorPage) => {
		await editorPage.setViewportSize({ width: 1400, height: 2000 });
		await sendOutline(editorPage, WIDE_DECK);
		await load(editorPage, FILE);
		const asked = () =>
			editorPage.evaluate(() =>
				window.sent
					.filter((sent) => sent.event === "drawSlidesCodeSectionPages")
					.map((sent) => [sent.file, [...sent.pageIds].sort()])
			);
		await editorPage.waitForFunction(
			() => window.sent.filter((sent) => sent.event === "drawSlidesCodeSectionPages").length >= 2
		);
		// The rows in view of each file in one request, without the page intro-2, which has no id.
		assert.deepEqual((await asked()).sort(), [
			["sections/1-opening.drawio.xml", ["intro-1", "note-1-hide", "title-1"]],
			["sections/3-backup-slides.drawio.xml", ["proof-1"]],
		]);
		const answer = (file, names) =>
			editorPage.evaluate(
				([sentFile, pages]) => window.toEditor({ action: "drawSlidesCodeSectionPages", file: sentFile, pages }),
				[file, names.map((name) => ({ id: name, diagram: page(name, cells(name)) }))]
			);
		await answer("sections/1-opening.drawio.xml", ["title-1", "intro-1", "note-1-hide"]);
		await answer("sections/3-backup-slides.drawio.xml", ["proof-1"]);
		await editorPage.waitForFunction(
			() =>
				["title-1", "intro-1", "note-1-hide", "proof-1"].every((id) =>
					(
						document
							.querySelector(`.slide-nav-other[data-page-id="${id}"] .slide-nav-preview img`)
							?.getAttribute("src") ?? ""
					).startsWith("data:image/png")
				),
			null,
			{ timeout: 30000 }
		);
		assert.equal(
			await editorPage.evaluate(
				() => getComputedStyle(document.querySelector('.slide-nav-other[data-page-id="note-1-hide"] .slide-nav-preview')).opacity
			),
			"0.4"
		);
		// The previews of the other files draw the numbers of their pages in the saved deck.
		assert.deepEqual(
			await editorPage.evaluate(() => {
				const graph = new Graph(document.createElement("div"));
				const cell = graph.insertVertex(graph.getDefaultParent(), null, "%slide%/%slides%", 0, 0, 10, 10);
				window.applySlideGraphHooks(graph, "proof-1", "sections/3-backup-slides.drawio.xml");
				const label = graph.cellRenderer.getLabelValue(graph.view.getState(cell));
				graph.destroy();
				return [label];
			}),
			// A backup slide counts on after the main slides.
			["5/4-5"]
		);
		// No autosave: the previews of other files leave the drawing as it is.
		assert.equal(await editorPage.evaluate(() => window.autosaves), 0);

		await editorPage.evaluate(() => {
			window.sent = [];
		});
		await sendOutline(editorPage, { ...WIDE_DECK, version: 2 });
		await editorPage.waitForFunction(
			() => window.sent.filter((sent) => sent.event === "drawSlidesCodeSectionPages").length >= 2
		);
		assert.equal((await asked()).length, 2);

		// With the revisions of the saved pages in the outline, a new outline asks again only for the
		// rows of a file whose pages changed on disk.  The answers give each title a new mark, so that
		// each preview is drawn again, and the wait for the four new images ends after the list has
		// kept what each preview shows, which it keeps before it shows the image.
		const withRevisions = (version, revisions) => ({
			...WIDE_DECK,
			version,
			sections: WIDE_DECK.sections.map((section, index) => ({ ...section, revision: revisions[index] })),
		});
		const OTHER_IDS = ["title-1", "intro-1", "note-1-hide", "proof-1"];
		const sources = () =>
			editorPage.evaluate(
				(ids) =>
					ids.map(
						(id) =>
							document
								.querySelector(`.slide-nav-other[data-page-id="${id}"] .slide-nav-preview img`)
								?.getAttribute("src") ?? ""
					),
				OTHER_IDS
			);
		const answerMarked = async (mark) => {
			const before = await sources();
			const marked = (file, names) =>
				editorPage.evaluate(
					([sentFile, pages]) => window.toEditor({ action: "drawSlidesCodeSectionPages", file: sentFile, pages }),
					[file, names.map((name) => ({ id: name, diagram: page(name, cells(name).replace(`value="${name} `, `value="${name} ${mark} `)) }))]
				);
			await marked("sections/1-opening.drawio.xml", ["title-1", "intro-1", "note-1-hide"]);
			await marked("sections/3-backup-slides.drawio.xml", ["proof-1"]);
			await editorPage.waitForFunction(
				([ids, old]) =>
					ids.every((id, index) => {
						const src =
							document.querySelector(`.slide-nav-other[data-page-id="${id}"] .slide-nav-preview img`)?.getAttribute("src") ?? "";
						return src.startsWith("data:image/png") && src !== old[index];
					}),
				[OTHER_IDS, before],
				{ timeout: 30000 }
			);
		};
		await answerMarked("v2");
		await editorPage.evaluate(() => {
			window.sent = [];
		});
		await sendOutline(editorPage, withRevisions(3, ["aaaaaaaaaaaa", "bbbbbbbbbbbb", "cccccccccccc"]));
		await editorPage.waitForFunction(
			() => window.sent.filter((sent) => sent.event === "drawSlidesCodeSectionPages").length >= 2
		);
		await answerMarked("v3");
		await editorPage.evaluate(() => {
			window.sent = [];
		});
		// An outline of the same revisions asks for nothing, and the next outline, which changes the
		// revision of the third file alone, asks for its row alone, so the requests after both name
		// that row once.
		await sendOutline(editorPage, withRevisions(4, ["aaaaaaaaaaaa", "bbbbbbbbbbbb", "cccccccccccc"]));
		await sendOutline(editorPage, withRevisions(5, ["aaaaaaaaaaaa", "bbbbbbbbbbbb", "dddddddddddd"]));
		await editorPage.waitForFunction(() => window.sent.some((sent) => sent.event === "drawSlidesCodeSectionPages"));
		// The list posts the requests of one pass over the rows in one task, so the wait is the means
		// of a check that no later pass asks for more.
		await editorPage.waitForTimeout(500);
		assert.deepEqual(await asked(), [["sections/3-backup-slides.drawio.xml", ["proof-1"]]]);

		// The numbers of a saved page come from the section file of the preview, so a page of
		// another file draws its own numbers also when a page of the drawing has its id.
		assert.deepEqual(
			await editorPage.evaluate((shared) => {
				const labelOf = (id, file) => {
					const graph = new Graph(document.createElement("div"));
					const cell = graph.insertVertex(graph.getDefaultParent(), null, "%slide%/%slides%", 0, 0, 10, 10);
					window.applySlideGraphHooks(graph, id, file);
					const label = graph.cellRenderer.getLabelValue(graph.view.getState(cell));
					graph.destroy();
					return label;
				};
				return [
					labelOf("proof-1", "sections/3-backup-slides.drawio.xml"),
					labelOf("proof-1", "sections/1-opening.drawio.xml"),
					labelOf(shared, null) === labelOf(shared, "sections/3-backup-slides.drawio.xml"),
				];
			}, SAVED_RESULTS[0]),
			["5/4-5", "%slide%/%slides%", false]
		);
	});
});

test("a new outline that comes while the first preview of a page draws has the page drawn again with its new numbers", async (t) => {
	await withEditor(t, "kennedy", async (editorPage) => {
		await sendOutline(editorPage, DECK);
		// A page of the first section file before the drawing renumbers each slide of the drawing.
		const renumbered = {
			...DECK,
			version: 2,
			sections: DECK.sections.map((section, index) =>
				index === 0 ? { ...section, pages: [...section.pages, { id: "extra-1", name: "extra-1" }] } : section
			),
		};
		await editorPage.evaluate((outline) => {
			// The outline comes right after the graph of the first preview of plot-2, while the preview
			// draws, and each graph of plot-2 keeps the version of the numbering it drew.
			window.versionsOfPlot2 = [];
			const createPageGraph = window.testUi.createPageGraph;
			window.testUi.createPageGraph = function (copy) {
				const graph = createPageGraph.apply(this, arguments);
				if (copy.getId() === "plot-2") {
					window.versionsOfPlot2.push(deckNumbering().version);
					if (window.versionsOfPlot2.length === 1) {
						window.toEditor({ action: "drawSlidesCodeDeckOutline", outline });
					}
				}
				return graph;
			};
		}, renumbered);
		await load(editorPage, FILE);
		await editorPage.waitForFunction(() => window.versionsOfPlot2.includes(2), null, { timeout: 15000 });
		assert.equal(await editorPage.evaluate(() => window.versionsOfPlot2[0]), 1);
	});
});

test("a new outline that changes the revision of another section file while a preview of its page draws has the list ask for the page again", async (t) => {
	await withEditor(t, "kennedy", async (editorPage) => {
		await editorPage.setViewportSize({ width: 1400, height: 2000 });
		const withRevisions = (version, revisions) => ({
			...WIDE_DECK,
			version,
			sections: WIDE_DECK.sections.map((section, index) => ({ ...section, revision: revisions[index] })),
		});
		await sendOutline(editorPage, withRevisions(1, ["aaaaaaaaaaaa", "bbbbbbbbbbbb", "cccccccccccc"]));
		await load(editorPage, FILE);
		await editorPage.waitForFunction(() =>
			window.sent.some(
				(sent) => sent.event === "drawSlidesCodeSectionPages" && sent.file === "sections/3-backup-slides.drawio.xml"
			)
		);
		await editorPage.evaluate((outline) => {
			// The outline, which changes the revision of the third file, comes right after the graph of
			// the preview of proof-1, while the preview draws.
			window.outlineSent = false;
			const createPageGraph = window.testUi.createPageGraph;
			window.testUi.createPageGraph = function (copy) {
				const graph = createPageGraph.apply(this, arguments);
				if (!window.outlineSent && copy.getId() === "proof-1") {
					window.outlineSent = true;
					window.sent = [];
					window.toEditor({ action: "drawSlidesCodeDeckOutline", outline });
				}
				return graph;
			};
		}, withRevisions(2, ["aaaaaaaaaaaa", "bbbbbbbbbbbb", "dddddddddddd"]));
		await editorPage.evaluate(
			(diagram) =>
				window.toEditor({
					action: "drawSlidesCodeSectionPages",
					file: "sections/3-backup-slides.drawio.xml",
					pages: [{ id: "proof-1", diagram }],
				}),
			page("proof-1", cells("proof-1"))
		);
		await editorPage.waitForFunction(() => window.outlineSent);
		await editorPage.waitForFunction(
			() =>
				window.sent.some(
					(sent) =>
						sent.event === "drawSlidesCodeSectionPages" &&
						sent.file === "sections/3-backup-slides.drawio.xml" &&
						sent.pageIds.includes("proof-1")
				),
			null,
			{ timeout: 15000 }
		);
	});
});

test("the rows of the other section files are gray with a box for the preview of each page with an id, a click on one asks the extension for its file and page, and the selection that the extension sends waits for the load and goes by the id and else by the name", async (t) => {
	await withEditor(t, "kennedy", async (firstPage, baseUrl) => {
		const normal = await textAfterLooks(firstPage, FILE);
		// A second editor, whose file is not loaded yet.
		const editorPage = await openEditor((await browserStarts).launched, baseUrl, "kennedy");
		t.after(() => editorPage.close());
		await editorPage.setViewportSize({ width: 1400, height: 500 });
		await sendOutline(editorPage, WIDE_DECK);
		// The selection that reaches the editor before its file waits for the load.
		await editorPage.evaluate(() =>
			window.toEditor({ action: "drawSlidesCodeSelectPage", pageId: "table-1", pageName: "table-1" })
		);
		assert.equal(await editorPage.evaluate(() => window.testUi.currentPage?.getName() ?? null), null);
		await load(editorPage, normal);
		assert.equal(await currentPageName(editorPage), "table-1");
		assert.deepEqual(await currentRow(editorPage), ["table-1"]);
		assert.ok(await rowInView(editorPage, "table-1"));
		const fileData = () => editorPage.evaluate(() => window.testUi.getFileData(true));
		const before = await fileData();
		const autosaves = await editorPage.evaluate(() => window.autosaves);
		assert.equal(before, normal);

		assert.deepEqual((await listItems(editorPage)).slice(0, 5), [
			["other section", "1 Opening"],
			["other slide", "1", "Title"],
			["other slide", "2", "Intro"],
			["other step", "step 2", "Intro"],
			["other hidden", "", "Note (hidden)"],
		]);
		assert.deepEqual(
			await editorPage.evaluate(() =>
				Array.from(document.querySelectorAll(".slide-nav-other")).map((item) => [
					getComputedStyle(item).color,
					item.querySelector(".slide-nav-preview") === null,
				])
			),
			// The headings of the files and the page intro-2, which has no id, have no preview.
			[true, false, false, true, false, true, false].map((isWithout) => ["rgb(128, 128, 128)", isWithout])
		);

		// The triangle of a slide of another file collapses its steps.
		await editorPage.locator(".slide-nav-other .slide-nav-collapse").click();
		assert.deepEqual(
			(await listItems(editorPage)).slice(2, 4).map(([kind, number]) => [kind, number]),
			[
				["other slide", "2"],
				["other hidden", ""],
			]
		);
		await editorPage.locator(".slide-nav-other .slide-nav-collapse").click();

		// A click on a gray row sends its file and its page, and leaves the drawing as it is.
		await editorPage.locator('.slide-nav-other[data-page-id="proof-1"]').click();
		await editorPage.locator(".slide-nav-other.slide-nav-step").click();
		assert.deepEqual(
			(await editorPage.evaluate(() => window.sent)).filter((sent) => sent.event === "drawSlidesCodeOpenSlide"),
			[
				{
					event: "drawSlidesCodeOpenSlide",
					file: "sections/3-backup-slides.drawio.xml",
					pageId: "proof-1",
					pageName: "proof-1",
				},
				{ event: "drawSlidesCodeOpenSlide", file: "sections/1-opening.drawio.xml", pageName: "intro-2" },
			]
		);
		assert.equal(await currentPageName(editorPage), "table-1");

		// The selection of a loaded drawing goes by the id, and by the name when no page has the id.
		await editorPage.evaluate(() =>
			window.toEditor({ action: "drawSlidesCodeSelectPage", pageId: "plot-1", pageName: "plot-1" })
		);
		assert.equal(await currentPageName(editorPage), "plot-1");
		assert.ok(await rowInView(editorPage, "plot-1"));
		await editorPage.evaluate(() =>
			window.toEditor({ action: "drawSlidesCodeSelectPage", pageId: "gone", pageName: "plot-3" })
		);
		assert.equal(await currentPageName(editorPage), "plot-3");
		await editorPage.evaluate(() => window.toEditor({ action: "drawSlidesCodeSelectPage", pageName: "new-1" }));
		assert.equal(await currentPageName(editorPage), "new-1");
		assert.ok(await rowInView(editorPage, "new-1"));
		// A page that the drawing lacks leaves the current page.
		await editorPage.evaluate(() =>
			window.toEditor({ action: "drawSlidesCodeSelectPage", pageId: "proof-1", pageName: "proof-1" })
		);
		assert.equal(await currentPageName(editorPage), "new-1");

		// A new outline keeps the place of a list that the user has scrolled.
		await editorPage.evaluate(() => {
			document.querySelector(".slide-nav-list").scrollTop = 0;
		});
		assert.equal(await rowInView(editorPage, "new-1"), false);
		await sendOutline(editorPage, {
			...WIDE_DECK,
			version: 2,
			outOfForm: ["sections/2-results.drawio.xml"],
		});
		const headerText = await editorPage.locator(".slide-nav-header").textContent();
		assert.match(
			headerText,
			/2-results\.drawio\.xml is not in the form that the editor writes, so the first edit of a slide writes that slide in that form\. DrawSlidesCode: Normalize Section Files writes the form\./
		);
		assert.equal(await editorPage.evaluate(() => document.querySelector(".slide-nav-list").scrollTop), 0);

		assert.equal(await fileData(), before);
		assert.equal(await editorPage.evaluate(() => window.autosaves), autosaves);
	});
});

/** An outline of version 1 whose sections are each a file, a number, a name and the names of its pages. */
function outlineOf(currentFile, sections) {
	return {
		version: 1,
		currentFile,
		sections: sections.map(([file, number, name, pages]) => ({
			file,
			number,
			name,
			pages: pages.map((pageName) => ({ id: pageName, name: pageName })),
		})),
	};
}

/** The cells of a page whose box links its fill to the color accent of the deck. */
function linkedCells(name) {
	return cells(name).replace("fillColor=#dae8fc;", "fillColor=#dae8fc;deckFillColor=accent;");
}

test("a slide whose steps run on from the section file before shows them under its gray row, the previews draw the numbers and the linked colors, and a merge of the pages builds the rows again", async (t) => {
	await withEditor(t, "kennedy", async (editorPage) => {
		await editorPage.evaluate(() => {
			window.previewSvgs = [];
			const editor = window.testUi.editor;
			const convertImages = editor.convertImages;
			editor.convertImages = function (svg) {
				window.previewSvgs.push(mxUtils.getXml(svg));
				return convertImages.apply(this, arguments);
			};
		});
		await sendOutline(
			editorPage,
			outlineOf("sections/2-results.drawio.xml", [
				["sections/1-opening.drawio.xml", 1, "opening", ["title-1", "plot-1"]],
				["sections/2-results.drawio.xml", 2, "results", ["plot-2", "plot-3", "table-1"]],
			])
		);
		const file = drawing(
			page("plot-2", cells("plot-2")),
			page("plot-3", cells("plot-3")),
			page("table-1", linkedCells("table-1"))
		);
		await load(editorPage, file);
		const before = await editorPage.evaluate(() => window.testUi.getFileData(true));

		assert.deepEqual(await listItems(editorPage), [
			["other section", "1 Opening"],
			["other slide", "1", "Title"],
			["other slide", "2", "Plot"],
			["section", "2 Results"],
			["step", "step 2", "Plot"],
			["step", "step 3", "Plot"],
			["slide", "3", "Table"],
		]);
		// The triangle of the gray row of the slide collapses its steps in the file of the editor.
		await editorPage.locator(".slide-nav-other .slide-nav-collapse").click();
		assert.deepEqual((await listItems(editorPage)).map(([kind]) => kind), [
			"other section",
			"other slide",
			"other slide",
			"section",
			"slide",
		]);
		await editorPage.locator(".slide-nav-other .slide-nav-collapse").click();

		await previewsDrawn(editorPage);
		const svgs = await editorPage.evaluate(() => window.previewSvgs);
		assert.ok(svgs.some((svg) => svg.includes("plot-2 2/3")));
		assert.ok(svgs.some((svg) => svg.includes("table-1 3/3")));
		assert.ok(svgs.every((svg) => !svg.includes("%slide%")));
		assert.ok(svgs.some((svg) => svg.includes('fill="#ff0000"')));
		assert.equal(await editorPage.evaluate(() => window.testUi.getFileData(true)), before);
		assert.match(before, /table-1 %slide%\/%slides%/);

		// A merge of the file that renames a page builds the rows again.
		await editorPage.evaluate(() => {
			const ui = window.testUi;
			ui.pages[2].node.setAttribute("name", "summary-1");
			ui.editor.fireEvent(new mxEventObject("pagesPatched"));
		});
		assert.deepEqual((await listItems(editorPage)).at(-1), ["slide", "3", "Summary"]);
	});
});

/** The state of the pane on the left: its width, the chosen tab, and whether the list and the item Shapes show. */
function paneState(editorPage) {
	return editorPage.evaluate(() => {
		const ui = window.testUi;
		const active = ui.sidebarContainer.querySelector("[data-slide-nav-tab].geActiveFormatTitle");
		return {
			open: ui.hsplitPosition > 0,
			tab: active?.getAttribute("data-slide-nav-tab"),
			list: document.querySelector(".slide-nav").offsetWidth > 0,
			shapesChecked: ui.actions.get("toggleShapes").isSelected(),
		};
	});
}

/**
 * Waits until the pane has slid in or out, over Editor.transitionDelay of draw.io, which clears the
 * transform of the pane at the end of its transition.
 */
function paneSettles(editorPage) {
	return editorPage.waitForFunction(() => !window.testUi.sidebarContainer.style.transform);
}

/** Runs the action, which the item of the menus and the shortcut run, and waits for the pane to settle. */
async function runAction(editorPage, name) {
	await editorPage.evaluate((key) => window.testUi.actions.get(key).funct(), name);
	await paneSettles(editorPage);
}

test("in the pane, the item Shapes chooses the tab Shapes while the list shows, hides the pane while the shapes show, and shows the pane with the shapes while it is hidden", async (t) => {
	await withEditor(t, "kennedy", async (editorPage) => {
		await load(editorPage, FILE);
		assert.deepEqual(await paneState(editorPage), {
			open: true,
			tab: "slides",
			list: true,
			shapesChecked: false,
		});
		await runAction(editorPage, "toggleShapes");
		assert.deepEqual(await paneState(editorPage), {
			open: true,
			tab: "shapes",
			list: false,
			shapesChecked: true,
		});
		await runAction(editorPage, "toggleShapes");
		assert.equal((await paneState(editorPage)).open, false);
		await runAction(editorPage, "toggleShapes");
		assert.deepEqual(await paneState(editorPage), {
			open: true,
			tab: "shapes",
			list: false,
			shapesChecked: true,
		});
		await runAction(editorPage, "toggleSlides");
		assert.deepEqual(await paneState(editorPage), {
			open: true,
			tab: "slides",
			list: true,
			shapesChecked: false,
		});
	});
});

for (const theme of ["kennedy", "simple"]) {
	test(`in the theme ${theme}, the list shows in an editor narrower than the width at which draw.io opens its pane hidden`, async (t) => {
		await withEditor(
			t,
			theme,
			async (editorPage) => {
				await load(editorPage, FILE);
				assert.deepEqual(await paneState(editorPage), {
					open: true,
					tab: "slides",
					list: true,
					shapesChecked: false,
				});
			},
			760
		);
	});
}

test("in a narrow editor, a sideways scroll of the page or of the pane, which the wide menu bar and footer of draw.io allow, goes back to the left edge", async (t) => {
	await withEditor(
		t,
		"kennedy",
		async (editorPage) => {
			await load(editorPage, FILE);
			const room = await editorPage.evaluate(() => [
				document.scrollingElement.scrollWidth - document.scrollingElement.clientWidth,
				window.testUi.sidebarContainer.scrollWidth - window.testUi.sidebarContainer.clientWidth,
			]);
			// The editor of this width leaves room to scroll both, without which the test checks nothing.
			assert.ok(room[0] > 0 && room[1] > 0, `room to scroll: ${room}`);
			await editorPage.evaluate(() => {
				document.scrollingElement.scrollLeft = 100;
				window.testUi.sidebarContainer.scrollLeft = 100;
			});
			// The scroll event comes at the next frame, and its listener scrolls back.
			await editorPage.waitForFunction(
				() => document.scrollingElement.scrollLeft === 0 && window.testUi.sidebarContainer.scrollLeft === 0
			);
			assert.deepEqual(
				await editorPage.evaluate(() => [
					document.scrollingElement.scrollLeft,
					window.testUi.sidebarContainer.scrollLeft,
				]),
				[0, 0]
			);
		},
		420
	);
});

test("in the theme kennedy, the list stays shown when the editor narrows below the width at which draw.io hides its pane", async (t) => {
	await withEditor(t, "kennedy", async (editorPage) => {
		await load(editorPage, FILE);
		await editorPage.setViewportSize({ width: 820, height: 900 });
		await editorPage.waitForFunction(() => window.testUi.lastWindowWidth === 820);
		// A pane that draw.io hid would be out of view once its transition ends.
		await paneSettles(editorPage);
		assert.deepEqual(await paneState(editorPage), {
			open: true,
			tab: "slides",
			list: true,
			shapesChecked: false,
		});
	});
});

test("in the theme simple the list is the tab Slides of the pane on the left, and in the theme sketch a window on the left beside the window of the shapes", async (t) => {
	await withEditor(t, "simple", async (editorPage) => {
		await sendOutline(editorPage, DECK);
		await load(editorPage, FILE);
		assert.deepEqual(await paneState(editorPage), {
			open: true,
			tab: "slides",
			list: true,
			shapesChecked: false,
		});
		assert.equal((await listItems(editorPage)).length, 12);
	});
	await withEditor(t, "sketch", async (editorPage) => {
		await sendOutline(editorPage, DECK);
		await load(editorPage, FILE);
		assert.deepEqual(
			await editorPage.evaluate(() => {
				const ui = window.testUi;
				const panel = document.querySelector(".slide-nav");
				const own = panel.closest(".mxWindow").getBoundingClientRect();
				const shapes = ui.sidebarWindow.window.div;
				return {
					inPane: ui.sidebarContainer.contains(panel),
					shown: panel.offsetWidth > 0 && panel.offsetHeight > 0,
					onTheLeft: own.left < 100,
					shapesToTheRight: parseInt(shapes.style.left, 10) >= own.right,
				};
			}),
			{ inPane: false, shown: true, onTheLeft: true, shapesToTheRight: true }
		);
		assert.equal((await listItems(editorPage)).length, 12);
	});
});
