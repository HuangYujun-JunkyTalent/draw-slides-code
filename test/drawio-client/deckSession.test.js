// The outline of the saved deck that the session of a deck sends each editor of a section file,
// through the stand-in of VS Code and clients that record what they receive.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const { loadTsModule, useStandIn } = require("../loadTsModule");
const standIn = require("../vscodeStandIn");
const { folderWith, page, drawing } = require("../deck/deckHelpers");

useStandIn("vscode", standIn.vscode);
const { DeckSessions, SLIDE_PLUGINS } = loadTsModule("DrawioClient/deckSession.ts");
const { Uri } = standIn.vscode;

/** A client that records the outlines it receives, and whose `init` sends the event init of draw.io. */
function recordingClient() {
	const listeners = [];
	return {
		received: [],
		onInit: {
			sub: (listener) => {
				listeners.push(listener);
				return { dispose: () => listeners.splice(listeners.indexOf(listener), 1) };
			},
		},
		init: () => listeners.forEach((listener) => listener()),
		updateDeckOutline(outline) {
			this.received.push(JSON.parse(JSON.stringify(outline)));
		},
	};
}

/** A panel whose `dispose` tells its listeners. */
function panel() {
	const listeners = [];
	return {
		onDidDispose: (listener) => {
			listeners.push(listener);
			return { dispose: () => {} };
		},
		dispose: () => listeners.forEach((listener) => listener()),
	};
}

/** Waits until the session has read the outline again after the delay of 0 ms of the tests. */
const settled = () => new Promise((resolve) => setTimeout(resolve, 20));

/** A deck of the section files, each a name and its page names, with the files given besides. */
function deckWith(sections, others = {}) {
	return folderWith({
		"package.json": "{}",
		...Object.fromEntries(
			Object.entries(sections).map(([name, pages]) => [
				`sections/${name}`,
				drawing(...pages.map((pageName) => page(pageName))),
			])
		),
		...others,
	});
}

/** Opens an editor of the file of the deck in the session, and returns its client and its panel. */
function openEditor(sessions, deck, file, options = { isReadOnly: false }) {
	const client = recordingClient();
	const editorPanel = panel();
	sessions.open(Uri.file(path.join(deck, file)), Uri.file(deck), client, editorPanel, options);
	return { client, panel: editorPanel };
}

test("each editor of a section file receives the saved deck at its init, in the order of the section numbers, and a template of the deck receives nothing", () => {
	standIn.resetState();
	const deck = deckWith(
		{
			"10-end.drawio.xml": ["thanks-1"],
			"2-results.drawio.xml": ["plot-1", "plot-2", "aside-1-hide"],
		},
		{ "templates/slides.drawio.xml": drawing(page("layout-1")) }
	);
	const sessions = new DeckSessions(() => {}, 0);
	const results = openEditor(sessions, deck, "sections/2-results.drawio.xml");
	const end = openEditor(sessions, deck, "sections/10-end.drawio.xml");
	const template = openEditor(sessions, deck, "templates/slides.drawio.xml");

	assert.deepEqual(results.client.received, []);
	results.client.init();
	end.client.init();
	template.client.init();

	const sections = [
		{
			file: "sections/2-results.drawio.xml",
			number: 2,
			name: "results",
			pages: [
				{ id: "plot-1", name: "plot-1" },
				{ id: "plot-2", name: "plot-2" },
				{ id: "aside-1-hide", name: "aside-1-hide" },
			],
		},
		{
			file: "sections/10-end.drawio.xml",
			number: 10,
			name: "end",
			pages: [{ id: "thanks-1", name: "thanks-1" }],
		},
	];
	assert.deepEqual(results.client.received, [
		{ version: 1, sections, unsaved: [], currentFile: "sections/2-results.drawio.xml" },
	]);
	assert.deepEqual(end.client.received, [
		{ version: 1, sections, unsaved: [], currentFile: "sections/10-end.drawio.xml" },
	]);
	assert.deepEqual(template.client.received, []);
});

test("the outline holds the disk and names a section file with unsaved changes, and a save sends the saved pages", async () => {
	standIn.resetState();
	const deck = deckWith({
		"1-opening.drawio.xml": ["title-1"],
		"2-results.drawio.xml": ["plot-1"],
	});
	const sessions = new DeckSessions(() => {}, 0);
	const { client } = openEditor(sessions, deck, "sections/1-opening.drawio.xml");
	client.init();
	const file = path.join(deck, "sections/2-results.drawio.xml");
	const document = await standIn.vscode.workspace.openTextDocument(Uri.file(file));

	// An autosave of the editor of the second file makes its document dirty.
	const edit = new standIn.vscode.WorkspaceEdit();
	const text = drawing(page("plot-1"), page("plot-2"));
	edit.replace(
		document.uri,
		new standIn.vscode.Range(document.positionAt(0), document.positionAt(document.text.length)),
		text
	);
	await standIn.vscode.workspace.applyEdit(edit);
	await settled();
	assert.equal(client.received.length, 2);
	assert.deepEqual(client.received[1].unsaved, ["sections/2-results.drawio.xml"]);
	assert.equal(client.received[1].version, 2);
	assert.deepEqual(
		client.received[1].sections[1].pages.map((onePage) => onePage.name),
		["plot-1"]
	);

	// A second autosave keeps the outline, so nothing is sent.
	await standIn.vscode.workspace.applyEdit(edit);
	await settled();
	assert.equal(client.received.length, 2);

	// The save writes the file, which the watcher of the files reports as well.
	await document.save();
	standIn.state().watchers[0].fire("change", document.uri);
	await settled();
	assert.equal(client.received.length, 3);
	assert.deepEqual(client.received[2].unsaved, []);
	assert.deepEqual(
		client.received[2].sections[1].pages.map((onePage) => onePage.name),
		["plot-1", "plot-2"]
	);

	// A change of the file outside VS Code that keeps the pages sends nothing.
	fs.appendFileSync(file, "\n");
	standIn.state().watchers[0].fire("change", document.uri);
	await settled();
	assert.equal(client.received.length, 3);
});

test("an editor that starts while the deck has changed gives the new outline to every editor of the deck", async () => {
	standIn.resetState();
	const deck = deckWith({
		"1-opening.drawio.xml": ["title-1"],
		"2-results.drawio.xml": ["plot-1"],
	});
	const sessions = new DeckSessions(() => {}, 0);
	const first = openEditor(sessions, deck, "sections/1-opening.drawio.xml");
	first.client.init();
	const file = path.join(deck, "sections/2-results.drawio.xml");
	fs.writeFileSync(file, drawing(page("plot-1"), page("plot-2")));
	standIn.state().watchers[0].fire("change", Uri.file(file));
	const second = openEditor(sessions, deck, "sections/2-results.drawio.xml");
	second.client.init();
	await settled();
	assert.deepEqual(
		[first.client, second.client].map((client) =>
			client.received.map((outline) => [outline.version, outline.sections[1].pages.length])
		),
		[
			[
				[1, 1],
				[2, 2],
			],
			[[2, 2]],
		]
	);
});

test("a document closed with unsaved changes, a section file added or deleted and a deck that does not read send a new outline", async () => {
	standIn.resetState();
	const deck = deckWith({ "1-opening.drawio.xml": ["title-1"] });
	const logged = [];
	const sessions = new DeckSessions((line) => logged.push(line), 0);
	const { client } = openEditor(sessions, deck, "sections/1-opening.drawio.xml");
	const dirty = standIn.textDocument(path.join(deck, "sections/1-opening.drawio.xml"), "<mxfile/>", true);
	standIn.state().textDocuments.push(dirty);
	client.init();
	assert.deepEqual(client.received[0].unsaved, ["sections/1-opening.drawio.xml"]);

	standIn.state().textDocuments = [];
	standIn.fireDocumentEvent("close", dirty);
	await settled();
	assert.deepEqual(client.received[1].unsaved, []);

	const added = path.join(deck, "sections/2-more.drawio.xml");
	fs.writeFileSync(added, drawing(page("more-1")));
	standIn.state().watchers[0].fire("create", Uri.file(added));
	await settled();
	assert.deepEqual(
		client.received[2].sections.map((section) => section.file),
		["sections/1-opening.drawio.xml", "sections/2-more.drawio.xml"]
	);

	const twice = path.join(deck, "sections/1-again.drawio.xml");
	fs.writeFileSync(twice, drawing(page("again-1")));
	standIn.state().watchers[0].fire("create", Uri.file(twice));
	await settled();
	assert.deepEqual(client.received[3].sections, []);
	assert.equal(
		client.received[3].problem,
		"1-again.drawio.xml and 1-opening.drawio.xml both carry the section number 1"
	);
	assert.equal(logged.length, 1);

	fs.unlinkSync(twice);
	standIn.state().watchers[0].fire("delete", Uri.file(twice));
	await settled();
	assert.equal(client.received[4].problem, undefined);
	assert.equal(client.received[4].sections.length, 2);
	assert.deepEqual(
		client.received.map((outline) => outline.version),
		[1, 2, 3, 4, 5]
	);
});

test("a reload of the webview receives the outline again, and the last editor of the deck closes its watch", () => {
	standIn.resetState();
	const deck = deckWith({ "1-opening.drawio.xml": ["title-1"] });
	const sessions = new DeckSessions(() => {}, 0);
	const first = openEditor(sessions, deck, "sections/1-opening.drawio.xml");
	const second = openEditor(sessions, deck, "sections/1-opening.drawio.xml");
	first.client.init();
	first.client.init();
	assert.deepEqual(
		first.client.received.map((outline) => outline.version),
		[1, 1]
	);
	assert.equal(standIn.state().watchers.length, 2);

	first.panel.dispose();
	assert.equal(standIn.state().watchers.some((watcher) => watcher.disposed), false);
	second.panel.dispose();
	assert.equal(standIn.state().watchers.every((watcher) => watcher.disposed), true);
	assert.deepEqual(standIn.state().documentListeners, { save: [], close: [], change: [] });
});

test("the editor of an export, a drawing outside a deck and a file of another scheme take no part", () => {
	standIn.resetState();
	const deck = deckWith({ "1-opening.drawio.xml": ["title-1"] });
	const sessions = new DeckSessions(() => {}, 0);
	const exported = openEditor(sessions, deck, "sections/1-opening.drawio.xml", {
		isReadOnly: false,
		isExport: true,
	});
	const outside = recordingClient();
	sessions.open(Uri.file(path.join(deck, "x.drawio")), undefined, outside, panel(), {});
	const remote = recordingClient();
	sessions.open(
		new Uri("vsls", path.join(deck, "sections/1-opening.drawio.xml")),
		Uri.file(deck),
		remote,
		panel(),
		{}
	);
	exported.client.init();
	outside.init();
	remote.init();
	assert.deepEqual([exported.client.received, outside.received, remote.received], [[], [], []]);
	assert.equal(standIn.state().watchers.length, 0);
});

test("a deck of one multi-page file is section 1, and the editor loads the rules of the names before the plugin that inserts a slide", () => {
	standIn.resetState();
	const deck = folderWith({
		"package.json": "{}",
		"slides.drawio.xml": drawing(page("title-1"), page("plot-1")),
	});
	const sessions = new DeckSessions(() => {}, 0);
	const { client } = openEditor(sessions, deck, "slides.drawio.xml");
	client.init();
	assert.deepEqual(client.received[0].sections, [
		{
			file: "slides.drawio.xml",
			number: 1,
			name: "slides",
			pages: [
				{ id: "title-1", name: "title-1" },
				{ id: "plot-1", name: "plot-1" },
			],
		},
	]);
	assert.equal(client.received[0].currentFile, "slides.drawio.xml");
	assert.ok(
		SLIDE_PLUGINS.indexOf("slide-name-rules.js") <
			SLIDE_PLUGINS.indexOf("insert-slide.plugin.js")
	);
	assert.ok(
		SLIDE_PLUGINS.indexOf("slide-name-rules.js") < SLIDE_PLUGINS.indexOf("deck-numbering.js") &&
			SLIDE_PLUGINS.indexOf("deck-numbering.js") <
				SLIDE_PLUGINS.indexOf("slide-numbers.plugin.js")
	);
});

test("the editor loads the list of graph hooks before the plugins that add hooks, and the Slides list after the hooks, the numbering and the rules of the list markers", () => {
	const at = (plugin) => {
		assert.ok(SLIDE_PLUGINS.includes(plugin), plugin);
		return SLIDE_PLUGINS.indexOf(plugin);
	};
	for (const plugin of [
		"deck-color-links.plugin.js",
		"single-page.plugin.js",
		"deck-pictures.plugin.js",
		"slide-navigator.plugin.js",
	]) {
		assert.ok(at("graph-hooks.js") < at(plugin), plugin);
	}
	for (const helper of ["slide-name-rules.js", "deck-numbering.js", "list-marker-rules.js", "slide-settings.js"]) {
		assert.ok(at(helper) < at("slide-navigator.plugin.js"), helper);
	}
});
