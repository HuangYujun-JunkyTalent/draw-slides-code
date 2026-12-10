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
const { DeckSessions, SLIDE_PLUGINS, SLIDE_PLUGIN_USERS } = loadTsModule("DrawioClient/deckSession.ts");
const { Uri } = standIn.vscode;

/** An event of a client, whose `fire` calls its listeners and whose `listeners` a test reads. */
function clientEvent() {
	const listeners = [];
	return {
		listeners,
		sub: (listener) => {
			listeners.push(listener);
			return { dispose: () => listeners.splice(listeners.indexOf(listener), 1) };
		},
		fire: (...args) => listeners.forEach((listener) => listener(...args)),
	};
}

/**
 * A client that records the outlines and the selections of pages it receives, in `received`,
 * `selected` and, both in their order, `messages`. Its `init` sends the event init of draw.io, and
 * its `openSlide` a click on a row of another section file in the Slides list.
 */
function recordingClient() {
	const onInit = clientEvent();
	const onOpenSlide = clientEvent();
	const onSectionPages = clientEvent();
	return {
		received: [],
		selected: [],
		messages: [],
		pages: [],
		onInit,
		onOpenSlide,
		onSectionPages,
		init: () => onInit.fire(),
		openSlide: (file, page) => onOpenSlide.fire({ file, page }),
		askPages: (file, pageIds) => onSectionPages.fire({ file, pageIds }),
		sendSectionPages(file, pages) {
			this.pages.push({ file, pages });
		},
		updateDeckOutline(outline) {
			this.received.push(JSON.parse(JSON.stringify(outline)));
			this.messages.push(["outline", outline.version]);
		},
		selectDeckPage(page) {
			this.selected.push(page);
			this.messages.push(["select", page]);
		},
	};
}

/** A panel whose `dispose` tells its listeners, and which counts its reveals. */
function panel() {
	const listeners = [];
	return {
		revealed: 0,
		onDidDispose: (listener) => {
			listeners.push(listener);
			return { dispose: () => {} };
		},
		reveal() {
			this.revealed += 1;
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
	for (const section of results.client.received[0].sections) {
		assert.match(section.revision, /^[0-9a-f]{12}$/);
	}
	const withoutRevisions = (outline) => ({
		...outline,
		sections: outline.sections.map(({ revision, ...section }) => section),
	});
	results.client.received = results.client.received.map(withoutRevisions);
	end.client.received = end.client.received.map(withoutRevisions);
	assert.deepEqual(results.client.received, [
		{ version: 1, sections, currentFile: "sections/2-results.drawio.xml" },
	]);
	assert.deepEqual(end.client.received, [
		{ version: 1, sections, currentFile: "sections/10-end.drawio.xml" },
	]);
	assert.deepEqual(template.client.received, []);
});

test("the outline follows the unsaved edits of a document, and a request of the Slides list receives its unsaved pages", async () => {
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
	assert.equal(client.received[1].version, 2);
	assert.equal(client.received[1].unsaved, undefined);
	assert.deepEqual(
		client.received[1].sections[1].pages.map((onePage) => onePage.name),
		["plot-1", "plot-2"]
	);
	client.askPages("sections/2-results.drawio.xml", ["plot-2"]);
	assert.deepEqual(client.pages[0].pages.map((each) => each.id), ["plot-2"]);

	// A second autosave keeps the outline, so nothing is sent.
	await standIn.vscode.workspace.applyEdit(edit);
	await settled();
	assert.equal(client.received.length, 2);

	// The save writes the same pages, so nothing is sent either.
	await document.save();
	standIn.state().watchers[0].fire("change", document.uri);
	await settled();
	assert.equal(client.received.length, 2);

	// A change of the file outside VS Code that keeps the text of the pages sends nothing.
	fs.appendFileSync(file, "\n");
	standIn.state().watchers[0].fire("change", document.uri);
	await settled();
	assert.equal(client.received.length, 2);

	// A change of the cells of a page outside VS Code, such as by an agent or by git, keeps the
	// names and gives the section a new revision, so that the Slides list asks for its pages again.
	fs.writeFileSync(
		file,
		fs.readFileSync(file, "utf8").replace('<mxCell id="1" parent="0" /></root>', '<mxCell id="1" parent="0" /><mxCell id="2" value="Changed" vertex="1" parent="1" /></root>')
	);
	standIn.state().watchers[0].fire("change", document.uri);
	await settled();
	assert.equal(client.received.length, 3);
	assert.deepEqual(client.received[2].sections[1].pages, client.received[1].sections[1].pages);
	assert.match(client.received[2].sections[1].revision, /^[0-9a-f]{12}$/);
	assert.notEqual(client.received[2].sections[1].revision, client.received[1].sections[1].revision);
	assert.equal(client.received[2].sections[0].revision, client.received[1].sections[0].revision);
});

test("a request of the Slides list for more than 100 pages of another section file receives the first 100 ids asked, and the log names the rest", () => {
	standIn.resetState();
	const names = Array.from({ length: 150 }, (_, index) => `slide${index}-1`);
	const deck = folderWith({
		"package.json": "{}",
		"sections/1-opening.drawio.xml": drawing(page("title-1")),
		"sections/2-many.drawio.xml": drawing(...names.map((name) => page(name))),
	});
	const lines = [];
	const sessions = new DeckSessions((line) => lines.push(line), 0);
	const { client } = openEditor(sessions, deck, "sections/1-opening.drawio.xml");
	client.init();
	client.askPages("sections/2-many.drawio.xml", names);
	assert.deepEqual(
		client.pages[0].pages.map((each) => each.id),
		names.slice(0, 100)
	);
	assert.ok(lines.some((line) => /asked for 150 pages of .*2-many\.drawio\.xml, and receives the first 100/.test(line)), lines.join("\n"));
	client.askPages("sections/2-many.drawio.xml", "slide0-1");
	assert.equal(client.pages.length, 1);
	assert.ok(lines.some((line) => /with the ids "slide0-1", which are no list/.test(line)), lines.join("\n"));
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
	const dirty = standIn.textDocument(
		path.join(deck, "sections/1-opening.drawio.xml"),
		drawing(page("title-1"), page("title-2")),
		true
	);
	standIn.state().textDocuments.push(dirty);
	client.init();
	assert.deepEqual(client.received[0].sections[0].pages.map((onePage) => onePage.name), ["title-1", "title-2"]);

	standIn.state().textDocuments = [];
	standIn.fireDocumentEvent("close", dirty);
	await settled();
	assert.deepEqual(client.received[1].sections[0].pages.map((onePage) => onePage.name), ["title-1"]);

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
	// The watchers of the section files, of the multi-page file, of the main file, of the slide
	// files and of the cache of the forms.
	assert.equal(standIn.state().watchers.length, 5);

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
	// The editor of an export neither asks to open a slide nor receives a selection.
	assert.deepEqual(
		[exported.client, outside, remote].map((client) => [
			client.onOpenSlide.listeners.length,
			client.onInit.listeners.length,
		]),
		[
			[0, 0],
			[0, 0],
			[0, 0],
		]
	);
});

test("each page of the outline names the pages that the links of its cells and of its labels lead to, each once", () => {
	standIn.resetState();
	const label =
		'<mxCell id="label" value="See &lt;a href=&quot;data:page/id,plot-1&quot;&gt;the plot&lt;/a&gt;" ' +
		'style="text;html=1;" vertex="1" parent="1"><mxGeometry as="geometry" /></mxCell>';
	const cell =
		'<UserObject label="" link="data:page/id,table-1" id="to-table"><mxCell vertex="1" parent="1">' +
		'<mxGeometry as="geometry" /></mxCell></UserObject>' +
		'<UserObject label="" link="data:page/id,plot-1" id="to-plot"><mxCell vertex="1" parent="1">' +
		'<mxGeometry as="geometry" /></mxCell></UserObject>';
	const deck = folderWith({
		"package.json": "{}",
		"sections/1-talk.drawio.xml": drawing(page("plot-1"), page("table-1")),
		"sections/2-end.drawio.xml": drawing(page("thanks-1", label + cell), page("plain-1")),
	});
	const sessions = new DeckSessions(() => {}, 0);
	const { client } = openEditor(sessions, deck, "sections/1-talk.drawio.xml");
	client.init();
	assert.deepEqual(client.received[0].sections[1].pages, [
		{ id: "thanks-1", name: "thanks-1", linkedPages: ["plot-1", "table-1"] },
		{ id: "plain-1", name: "plain-1" },
	]);
});

test("the extension and the Slides list read the links to pages with one plain script, which the editor loads as a script", () => {
	const text =
		'<UserObject link="data:page/id,table-1"/><mxCell value="&lt;a href=&quot;data:page/id,plot-1&quot;&gt;" />' +
		"<UserObject link='data:page/id,table-1'/>";
	const script = fs.readFileSync(
		path.resolve(__dirname, "../../drawio-custom-plugins/slides/page-links.js"),
		"utf8"
	);
	const inEditor = new Function("module", `${script}\nreturn [pageLinkTargets, PAGE_LINK_PREFIX];`)(undefined);
	const required = require("../../drawio-custom-plugins/slides/page-links.js");
	assert.deepEqual(inEditor[0](text), ["table-1", "plot-1"]);
	assert.deepEqual(required.pageLinkTargets(text), ["table-1", "plot-1"]);
	assert.equal(inEditor[1], "data:page/id,");
	assert.equal(required.PAGE_LINK_PREFIX, "data:page/id,");
});

test("a deck of one multi-page file is section 1", () => {
	standIn.resetState();
	const deck = folderWith({
		"package.json": "{}",
		"slides.drawio.xml": drawing(page("title-1"), page("plot-1")),
	});
	const sessions = new DeckSessions(() => {}, 0);
	const { client } = openEditor(sessions, deck, "slides.drawio.xml");
	client.init();
	assert.deepEqual(client.received[0].sections.map(({ revision, ...section }) => section), [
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
});

test("a deck of slide files gives each slide file of its main file as a file of the section of its heading, and the main file and its folder are watched", async () => {
	standIn.resetState();
	const deck = folderWith({
		"package.json": "{}",
		"slides.deck.txt": "# opening\ntitle\n\n# results\nplot\ntable\n",
		"slides/title.drawio.xml": drawing(page("title-1")),
		"slides/plot.drawio.xml": drawing(page("plot-1"), page("plot-2-hide")),
		"slides/table.drawio.xml": drawing(page("table-1")),
		"templates/slides.drawio.xml": drawing(page("layout-1")),
	});
	const sessions = new DeckSessions(() => {}, 0);
	const plot = openEditor(sessions, deck, "slides/plot.drawio.xml");
	const template = openEditor(sessions, deck, "templates/slides.drawio.xml");
	plot.client.init();
	template.client.init();
	assert.deepEqual(plot.client.received[0].sections.map(({ revision, ...section }) => section), [
		{ file: "slides/title.drawio.xml", number: 1, name: "opening", pages: [{ id: "title-1", name: "title-1" }] },
		{
			file: "slides/plot.drawio.xml",
			number: 2,
			name: "results",
			pages: [
				{ id: "plot-1", name: "plot-1" },
				{ id: "plot-2-hide", name: "plot-2-hide" },
			],
		},
		{ file: "slides/table.drawio.xml", number: 2, name: "results", pages: [{ id: "table-1", name: "table-1" }] },
	]);
	assert.equal(plot.client.received[0].currentFile, "slides/plot.drawio.xml");
	assert.deepEqual(template.client.received, []);
	assert.deepEqual(
		standIn.state().watchers.map((watcher) => watcher.pattern.pattern),
		["sections/*.drawio.xml", "slides.drawio.xml", "slides.deck.txt", "slides/*.drawio.xml", "build/slide-file-forms.json"]
	);

	const main = standIn.textDocument(path.join(deck, "slides.deck.txt"), "# opening\ntitle\ntable\n\n# results\nplot\n", true);
	standIn.state().textDocuments.push(main);
	standIn.fireDocumentEvent("change", { document: main, contentChanges: [] });
	await settled();
	assert.deepEqual(
		plot.client.received[1].sections.map((section) => [section.file, section.number]),
		[
			["slides/title.drawio.xml", 1],
			["slides/table.drawio.xml", 1],
			["slides/plot.drawio.xml", 2],
		]
	);

	fs.writeFileSync(path.join(deck, "slides/table.drawio.xml"), drawing(page("plot-3")));
	standIn.state().watchers[3].fire("change", Uri.file(path.join(deck, "slides/table.drawio.xml")));
	await settled();
	assert.deepEqual(plot.client.received[2].sections, []);
	assert.match(plot.client.received[2].problem, /^slides\/table\.drawio\.xml holds the page plot-3, of the slide plot/);
});

test("the editor loads each plain script of the slides before the plugins that use its globals, and each plugin of the folder once", () => {
	const at = (plugin) => {
		assert.ok(SLIDE_PLUGINS.includes(plugin), plugin);
		return SLIDE_PLUGINS.indexOf(plugin);
	};
	for (const [script, users] of Object.entries(SLIDE_PLUGIN_USERS)) {
		for (const user of users) {
			assert.ok(at(script) < at(user), `${script} before ${user}`);
		}
	}
	assert.equal(new Set(SLIDE_PLUGINS).size, SLIDE_PLUGINS.length);
	const folder = path.resolve(__dirname, "../../drawio-custom-plugins/slides");
	for (const plugin of SLIDE_PLUGINS) {
		assert.ok(fs.existsSync(path.join(folder, plugin)), plugin);
	}
});

/** The calls of `vscode.openWith`, each with the path of the file and the editor. */
function openedWith() {
	return standIn
		.state()
		.executed.filter(([command]) => command === "vscode.openWith")
		.map(([, uri, editor]) => [uri.fsPath, editor]);
}

test("a click on a row of another section file reveals its open editor and selects the page there by its id and its name", () => {
	standIn.resetState();
	const deck = deckWith({
		"1-opening.drawio.xml": ["title-1"],
		"2-results.drawio.xml": ["plot-1", "plot-2"],
	});
	const sessions = new DeckSessions(() => {}, 0);
	const opening = openEditor(sessions, deck, "sections/1-opening.drawio.xml");
	const results = openEditor(sessions, deck, "sections/2-results.drawio.xml");
	opening.client.init();
	results.client.init();

	opening.client.openSlide("sections/2-results.drawio.xml", { pageId: "plot-2", pageName: "plot-2" });
	assert.equal(results.panel.revealed, 1);
	assert.deepEqual(results.client.selected, [{ pageId: "plot-2", pageName: "plot-2" }]);

	// A page without an id goes by its name alone.
	opening.client.openSlide("sections/2-results.drawio.xml", { pageName: "plot-1" });
	assert.equal(results.panel.revealed, 2);
	assert.deepEqual(results.client.selected[1], { pageName: "plot-1" });

	// The click from the other side reaches the first editor.
	results.client.openSlide("sections/1-opening.drawio.xml", { pageId: "title-1", pageName: "title-1" });
	assert.equal(opening.panel.revealed, 1);
	assert.deepEqual(opening.client.selected, [{ pageId: "title-1", pageName: "title-1" }]);
	assert.deepEqual(openedWith(), []);
});

test("a request of the Slides list for pages of another section file receives their saved diagrams, and a file outside the outline receives nothing", () => {
	standIn.resetState();
	const deck = deckWith({
		"1-opening.drawio.xml": ["title-1"],
		"2-results.drawio.xml": ["plot-1", "plot-2", "table-1"],
	});
	const logged = [];
	const sessions = new DeckSessions((line) => logged.push(line), 0);
	const opening = openEditor(sessions, deck, "sections/1-opening.drawio.xml");
	opening.client.init();

	opening.client.askPages("sections/2-results.drawio.xml", ["table-1", "plot-1", "gone-1", 7]);
	assert.equal(opening.client.pages.length, 1);
	const { file, pages } = opening.client.pages[0];
	assert.equal(file, "sections/2-results.drawio.xml");
	// The pages come in the order of the file, each as the text of its diagram there.
	assert.deepEqual(pages.map((each) => each.id), ["plot-1", "table-1"]);
	const saved = fs.readFileSync(path.join(deck, "sections/2-results.drawio.xml"), "utf8");
	for (const each of pages) {
		assert.ok(each.diagram.startsWith(`<diagram`) && each.diagram.endsWith("</diagram>"));
		assert.ok(saved.includes(each.diagram));
	}

	opening.client.askPages("../outside.drawio.xml", ["x-1"]);
	opening.client.askPages("sections/2-results.drawio.xml", "plot-1");
	assert.equal(opening.client.pages.length, 1);
	assert.equal(logged.filter((line) => line.startsWith("The Slides list asked for pages")).length, 2);
});

test("a click on a row of a section file that no editor holds opens the file, which selects the page at its init after the outline, once", async () => {
	standIn.resetState();
	const deck = deckWith({
		"1-opening.drawio.xml": ["title-1"],
		"3-end.drawio.xml": ["thanks-1", "questions-1"],
	});
	const sessions = new DeckSessions(() => {}, 0);
	const opening = openEditor(sessions, deck, "sections/1-opening.drawio.xml");
	opening.client.init();
	const end = path.join(deck, "sections/3-end.drawio.xml");

	opening.client.openSlide("sections/3-end.drawio.xml", { pageId: "questions-1", pageName: "questions-1" });
	assert.deepEqual(openedWith(), [[end, "drawSlidesCode.textEditor"]]);

	// The editor that VS Code opens joins the session before its page sends init.
	const opened = openEditor(sessions, deck, "sections/3-end.drawio.xml");
	assert.deepEqual(opened.client.messages, []);
	opened.client.init();
	assert.deepEqual(opened.client.messages, [
		["outline", 1],
		["select", { pageId: "questions-1", pageName: "questions-1" }],
	]);

	// A reload of the webview receives the outline again and no selection.
	opened.client.init();
	assert.deepEqual(opened.client.messages.slice(2), [["outline", 1]]);
	assert.equal(opened.panel.revealed, 0);

	// An editor that has joined and not sent init yet is revealed and selects the page at its init.
	opened.panel.dispose();
	opening.client.openSlide("sections/3-end.drawio.xml", { pageId: "thanks-1", pageName: "thanks-1" });
	const again = openEditor(sessions, deck, "sections/3-end.drawio.xml");
	opening.client.openSlide("sections/3-end.drawio.xml", { pageId: "questions-1", pageName: "questions-1" });
	assert.equal(again.panel.revealed, 1);
	assert.equal(openedWith().length, 2);
	again.client.init();
	assert.deepEqual(again.client.selected, [{ pageId: "questions-1", pageName: "questions-1" }]);
});

test("a click opens no file that the saved deck does not name, and an editor that opens after the time limit selects nothing", async () => {
	standIn.resetState();
	const deck = deckWith(
		{
			"1-opening.drawio.xml": ["title-1"],
			"2-results.drawio.xml": ["plot-1"],
		},
		{ "templates/slides.drawio.xml": drawing(page("layout-1")) }
	);
	const logged = [];
	const sessions = new DeckSessions((line) => logged.push(line), 0, 10);
	const opening = openEditor(sessions, deck, "sections/1-opening.drawio.xml");
	opening.client.init();

	for (const file of ["templates/slides.drawio.xml", "../outside.drawio.xml", "sections/9-none.drawio.xml", 7]) {
		opening.client.openSlide(file, { pageName: "x" });
	}
	opening.client.openSlide("sections/2-results.drawio.xml", { pageId: 3 });
	assert.deepEqual(openedWith(), []);
	assert.equal(logged.length, 5);

	opening.client.openSlide("sections/2-results.drawio.xml", { pageId: "plot-1", pageName: "plot-1" });
	assert.equal(openedWith().length, 1);
	await new Promise((resolve) => setTimeout(resolve, 40));
	const late = openEditor(sessions, deck, "sections/2-results.drawio.xml");
	late.client.init();
	assert.deepEqual(late.client.selected, []);
	assert.equal(late.client.received.length, 1);
});

test("a click on a row of a file open in two editors selects the page in the editor that is left after the other closes", () => {
	standIn.resetState();
	const deck = deckWith({
		"1-opening.drawio.xml": ["title-1"],
		"2-results.drawio.xml": ["plot-1", "plot-2"],
	});
	const sessions = new DeckSessions(() => {}, 0);
	const opening = openEditor(sessions, deck, "sections/1-opening.drawio.xml");
	const first = openEditor(sessions, deck, "sections/2-results.drawio.xml");
	const second = openEditor(sessions, deck, "sections/2-results.drawio.xml");
	opening.client.init();
	first.client.init();
	second.client.init();
	second.panel.dispose();

	opening.client.openSlide("sections/2-results.drawio.xml", { pageId: "plot-2", pageName: "plot-2" });
	assert.equal(first.panel.revealed, 1);
	assert.deepEqual(first.client.selected, [{ pageId: "plot-2", pageName: "plot-2" }]);
	assert.deepEqual(openedWith(), []);
});

test("the outline names the section files that the last build found out of the form of the editor, by the texts that the cache of the forms records", async () => {
	standIn.resetState();
	const deck = deckWith({
		"1-opening.drawio.xml": ["title-1"],
		"2-results.drawio.xml": ["plot-1"],
	});
	const hash = (file) =>
		require("node:crypto")
			.createHash("sha256")
			.update(fs.readFileSync(path.join(deck, file), "utf8"))
			.digest("hex");
	const writeCache = (files) => {
		fs.mkdirSync(path.join(deck, "build"), { recursive: true });
		fs.writeFileSync(
			path.join(deck, "build", "slide-file-forms.json"),
			JSON.stringify({ key: "any", files })
		);
	};
	writeCache({
		[hash("sections/1-opening.drawio.xml")]: { pages: ["title-1"] },
		[hash("sections/2-results.drawio.xml")]: { pages: [] },
	});
	const sessions = new DeckSessions(() => {}, 0);
	const results = openEditor(sessions, deck, "sections/2-results.drawio.xml");
	results.client.init();
	assert.deepEqual(results.client.received[0].outOfForm, ["sections/1-opening.drawio.xml"]);

	// A build that finds every file in the form writes the cache, and the outline names none.
	writeCache({
		[hash("sections/1-opening.drawio.xml")]: { pages: [] },
		[hash("sections/2-results.drawio.xml")]: { pages: [] },
	});
	standIn
		.state()
		.watchers.find((watcher) => watcher.pattern.pattern === "build/slide-file-forms.json")
		.fire("change", Uri.file(path.join(deck, "build", "slide-file-forms.json")));
	await settled();
	assert.equal(results.client.received.length, 2);
	assert.equal(results.client.received[1].outOfForm, undefined);
});
