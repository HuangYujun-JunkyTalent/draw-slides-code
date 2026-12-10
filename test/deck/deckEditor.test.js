// The document of the editor of the main file of a deck of slide files, through the stand-in of
// VS Code and a client of draw.io that records what it loads and merges: the load of the joined
// drawing, an edit, a save that writes the changed, the new and the removed slide files and the
// main file, a rename, a change of the files on disk with and without unsaved changes, a revert, a
// backup of hot exit, and a deck that the reading refuses.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const { loadTsModule, useStandIn } = require("../loadTsModule");
const standIn = require("../vscodeStandIn");
const { folderWith, page } = require("./deckHelpers");

useStandIn("vscode", standIn.vscode);
const { DrawioDeckDocument, OVERWRITE } = loadTsModule("DrawioEditorProviderDeck.ts");
const { DeckDrawings, DeckSessions } = loadTsModule("DrawioClient/deckSession.ts");
const { formatDrawioXml, withExtensionHost } = loadTsModule("utils/formatDrawioXml.ts");
const files = loadTsModule("deck/deckFiles.ts");
const { Uri } = standIn.vscode;

/** The text of a slide file of the pages, each a page name, in the form that the editor writes. */
function slideFile(...names) {
	const pages = names.map((name) => page(name, `<mxCell id="${name}-text" value="${name}" vertex="1" parent="1"><mxGeometry as="geometry"/></mxCell>`));
	return formatDrawioXml(withExtensionHost(`<mxfile pages="${pages.length}">${pages.join("")}</mxfile>`), "\n", "\n");
}

const MAIN = "# opening\ntitle\n\n# results\nplot\ntable\n";

/** A deck of the main file and the slide files of a title, a plot of two steps and a table. */
function exampleDeck(mainText = MAIN, slides = { title: ["title-1"], plot: ["plot-1", "plot-2"], table: ["table-1"] }) {
	return folderWith({
		"package.json": "{}",
		"slides.deck.txt": mainText,
		...Object.fromEntries(Object.entries(slides).map(([slide, names]) => [`slides/${slide}.drawio.xml`, slideFile(...names)])),
	});
}

/** An event of a client, whose `fire` calls its listeners. */
function clientEvent() {
	const listeners = [];
	return {
		sub: (listener) => {
			listeners.push(listener);
			return { dispose: () => listeners.splice(listeners.indexOf(listener), 1) };
		},
		fire: (...args) => listeners.forEach((listener) => listener(...args)),
	};
}

/**
 * A client of draw.io that holds the XML it loaded or merged last, records each load and merge,
 * sends the event init at `init`, and the change of an edit at `edit`, which gives the XML of the
 * client to a function and takes its result.
 */
function recordingClient() {
	const onInit = clientEvent();
	const onChange = clientEvent();
	const onSave = clientEvent();
	const client = {
		xml: undefined,
		loaded: [],
		merged: [],
		onInit,
		onChange,
		onSave,
		loadXmlLike: async (xml) => {
			client.loaded.push(xml);
			client.xml = xml;
		},
		mergeXmlLike: async (xml) => {
			client.merged.push(xml);
			client.xml = xml;
		},
		getXml: async () => client.xml,
		init: () => onInit.fire(),
		edit: (change) => {
			client.xml = change(client.xml);
			onChange.fire({ newXml: client.xml });
		},
	};
	return client;
}

/** Waits for the steps of the document that a timer of 0 ms or an event started. */
const settled = () => new Promise((resolve) => setTimeout(resolve, 30));

/** Opens the document of the main file of the deck, with an editor whose client has sent init. */
async function openDeck(deck, { backupId, drawings = new DeckDrawings() } = {}) {
	const document = await DrawioDeckDocument.open(Uri.file(path.join(deck, "slides.deck.txt")), backupId, drawings, 0);
	const changes = [];
	const saveRequests = [];
	document.onDidChangeContent(() => changes.push("change"));
	document.onDidRequestSave(() => saveRequests.push("save"));
	const client = recordingClient();
	if (document.problem === undefined) {
		document.setClient(client);
		client.init();
		await settled();
	}
	return { document, client, changes, saveRequests };
}

const pageNames = (xml) => files.readPagesOfText(xml, 1, "", "x").map((one) => one.pageName);
const read = (deck, file) => fs.readFileSync(path.join(deck, file), "utf8");
const exists = (deck, file) => fs.existsSync(path.join(deck, file));
/** Fires the watcher of the deck whose pattern ends as given, for the file, as VS Code does after a change on disk. */
function fireWatcher(deck, file, kind = "change") {
	const watcher = standIn
		.state()
		.watchers.filter((each) => !each.disposed)
		.find((each) => (file.startsWith("slides/") ? each.pattern.pattern.startsWith("slides/") : each.pattern.pattern === "slides.deck.txt"));
	watcher.fire(kind, Uri.file(path.join(deck, file)));
}

test("the editor of a main file loads every page of its slide files in the order of the main file, and a save without an edit writes nothing", async () => {
	standIn.resetState();
	const deck = exampleDeck();
	const { document, client } = await openDeck(deck);
	assert.equal(document.problem, undefined);
	assert.equal(client.loaded.length, 1);
	assert.deepEqual(pageNames(client.loaded[0]), ["title-1", "plot-1", "plot-2", "table-1"]);
	assert.equal(document.isDirty, false);
	await document.save();
	assert.deepEqual(standIn.state().written, []);
	assert.deepEqual(
		standIn.state().watchers.map((watcher) => watcher.pattern.pattern),
		["slides.deck.txt", "slides/*.drawio.xml"]
	);
});

test("an edit marks the deck as having unsaved changes, and a save writes the slide file of the edited page alone", async () => {
	standIn.resetState();
	const deck = exampleDeck();
	const mainBefore = read(deck, "slides.deck.txt");
	const { document, client, changes } = await openDeck(deck);
	client.edit((xml) => xml.replace('value="plot-2"', 'value="a new label"'));
	assert.equal(document.isDirty, true);
	assert.deepEqual(changes, ["change"]);
	await document.save();
	assert.deepEqual(standIn.state().written, [path.join(deck, "slides/plot.drawio.xml")]);
	assert.match(read(deck, "slides/plot.drawio.xml"), /value="a new label"/);
	assert.deepEqual(pageNames(read(deck, "slides/plot.drawio.xml")), ["plot-1", "plot-2"]);
	assert.equal(read(deck, "slides.deck.txt"), mainBefore);
	assert.equal(document.isDirty, false);
	await document.save();
	assert.equal(standIn.state().written.length, 1);
});

test("a save writes a new slide file and the main file, and removes the slide file of a slide that left the deck", async () => {
	standIn.resetState();
	const deck = exampleDeck();
	const { document, client } = await openDeck(deck);
	// The second step of the plot becomes a slide of its own, and the table leaves the deck.
	client.edit((xml) =>
		xml
			.replace('name="plot-2"', 'name="detail-1"')
			.replace(/\n {4}<diagram id="table-1"[\s\S]*?<\/diagram>/, "")
	);
	await document.save();
	assert.deepEqual(standIn.state().written, [
		path.join(deck, "slides/detail.drawio.xml"),
		path.join(deck, "slides/plot.drawio.xml"),
		path.join(deck, "slides.deck.txt"),
	]);
	assert.deepEqual(standIn.state().deleted, [path.join(deck, "slides/table.drawio.xml")]);
	assert.equal(read(deck, "slides.deck.txt"), "# opening\ntitle\n\n# results\nplot\ndetail\n");
	assert.deepEqual(pageNames(read(deck, "slides/detail.drawio.xml")), ["detail-1"]);
	assert.deepEqual(pageNames(read(deck, "slides/plot.drawio.xml")), ["plot-1"]);
	assert.equal(exists(deck, "slides/table.drawio.xml"), false);
	assert.deepEqual(
		files.readLocationFiles(files.deckSlidesLocation(deck)).flatMap((found) => found.pages.map((one) => one.pageName)),
		["title-1", "plot-1", "detail-1"]
	);
});

test("a renamed slide takes a file of its new name at the save and keeps its section, also as the first slide of the section", async () => {
	standIn.resetState();
	const deck = exampleDeck();
	const { document, client } = await openDeck(deck);
	client.edit((xml) => xml.replace('name="plot-1"', 'name="chart-1"').replace('name="plot-2"', 'name="chart-2"'));
	await document.save();
	assert.equal(read(deck, "slides.deck.txt"), "# opening\ntitle\n\n# results\nchart\ntable\n");
	assert.deepEqual(pageNames(read(deck, "slides/chart.drawio.xml")), ["chart-1", "chart-2"]);
	assert.equal(exists(deck, "slides/plot.drawio.xml"), false);
	assert.equal(document.isDirty, false);
});

test("a drawing that does not split, and a new slide whose file exists outside the deck, stop the save with a message and keep the unsaved changes", async () => {
	standIn.resetState();
	const deck = exampleDeck();
	fs.writeFileSync(path.join(deck, "slides/notes.drawio.xml"), slideFile("notes-1"));
	const { document, client } = await openDeck(deck);
	client.edit((xml) => xml.replace('name="plot-2"', 'name="table-2"').replace('name="title-1"', 'name="table-9"'));
	await assert.rejects(document.save(), /is not saved.*the slide name table starts the slides 1 and 3/);
	assert.equal(document.isDirty, true);
	assert.deepEqual(standIn.state().written, []);
	assert.match(standIn.lastMessageOf("error").text, /keeps the unsaved changes/);

	client.edit((xml) => xml.replace('name="table-2"', 'name="notes-2"').replace('name="table-9"', 'name="title-1"'));
	await assert.rejects(document.save(), /slides\/notes\.drawio\.xml exists already outside the deck/);
	assert.deepEqual(standIn.state().written, []);
	assert.deepEqual(pageNames(read(deck, "slides/notes.drawio.xml")), ["notes-1"]);

	client.edit((xml) => xml.replace('name="notes-2"', 'name="Plot-2"').replace('name="plot-1"', 'name="Plot-1"'));
	await assert.rejects(document.save(), /the slide Plot is new, and its name differs only in case from the slide plot/);
	assert.deepEqual(standIn.state().written, []);
});

test("a change of a slide file on disk reaches a deck without unsaved changes as a merge, and leaves it without unsaved changes", async () => {
	standIn.resetState();
	const deck = exampleDeck();
	const { document, client } = await openDeck(deck);
	fs.writeFileSync(path.join(deck, "slides/table.drawio.xml"), slideFile("table-1").replace('value="table-1"', 'value="from an agent"'));
	fireWatcher(deck, "slides/table.drawio.xml");
	await settled();
	assert.equal(client.merged.length, 1);
	assert.match(client.merged[0], /value="from an agent"/);
	assert.deepEqual(pageNames(client.merged[0]), ["title-1", "plot-1", "plot-2", "table-1"]);
	// The change of draw.io that the merge gives leaves the deck without unsaved changes.
	client.edit((xml) => xml);
	assert.equal(document.isDirty, false);
	await document.save();
	assert.deepEqual(standIn.state().written, []);

	fs.writeFileSync(path.join(deck, "slides.deck.txt"), "# opening\ntitle\ntable\n\n# results\nplot\n");
	fireWatcher(deck, "slides.deck.txt");
	await settled();
	assert.deepEqual(pageNames(client.merged[1]), ["title-1", "table-1", "plot-1", "plot-2"]);
	assert.deepEqual(standIn.messagesOf("warning", "error"), []);
});

test("a change on disk of a slide that the deck holds no unsaved change of merges with the unsaved changes of the other slides", async () => {
	standIn.resetState();
	const deck = exampleDeck();
	const { document, client } = await openDeck(deck);
	client.edit((xml) => xml.replace('value="plot-1"', 'value="edited in the deck"'));
	fs.writeFileSync(path.join(deck, "slides/table.drawio.xml"), slideFile("table-1").replace('value="table-1"', 'value="from an agent"'));
	fireWatcher(deck, "slides/table.drawio.xml");
	await settled();
	assert.equal(client.merged.length, 1);
	assert.match(client.merged[0], /value="edited in the deck"/);
	assert.match(client.merged[0], /value="from an agent"/);
	assert.equal(document.isDirty, true);
	await document.save();
	assert.deepEqual(standIn.state().written, [path.join(deck, "slides/plot.drawio.xml")]);
	assert.match(read(deck, "slides/table.drawio.xml"), /value="from an agent"/);
	assert.match(read(deck, "slides/plot.drawio.xml"), /value="edited in the deck"/);
	assert.deepEqual(standIn.messagesOf("warning", "error"), []);
});

test("a change on disk of a slide that the deck holds an unsaved change of keeps the drawing, says so, and a save overwrites the file without a question", async () => {
	standIn.resetState();
	const deck = exampleDeck();
	const { document, client } = await openDeck(deck);
	client.edit((xml) => xml.replace('value="table-1"', 'value="edited in the deck"'));
	fs.writeFileSync(path.join(deck, "slides/table.drawio.xml"), slideFile("table-1").replace('value="table-1"', 'value="from an agent"'));
	fireWatcher(deck, "slides/table.drawio.xml");
	await settled();
	assert.deepEqual(client.merged, []);
	assert.match(
		standIn.lastMessageOf("warning").text,
		/^slides\/table\.drawio\.xml changed on disk while the editor of slides\.deck\.txt holds unsaved changes of it\. The editor keeps its slides, and a save overwrites the file on disk\.$/
	);
	await document.save();
	assert.equal(standIn.messagesOf("warning").length, 1);
	assert.match(read(deck, "slides/table.drawio.xml"), /value="edited in the deck"/);
	assert.equal(document.isDirty, false);
});

test("a save asks before it replaces a file that changed on disk without a message, and a save without the answer Overwrite writes nothing", async () => {
	standIn.resetState();
	const deck = exampleDeck();
	const { document, client } = await openDeck(deck);
	client.edit((xml) => xml.replace('value="table-1"', 'value="edited in the deck"'));
	fs.writeFileSync(path.join(deck, "slides/table.drawio.xml"), slideFile("table-1").replace('value="table-1"', 'value="unseen"'));
	await assert.rejects(document.save(), /was canceled/);
	const question = standIn.lastMessageOf("warning");
	assert.equal(question.modal, true);
	assert.equal(question.text, "slides/table.drawio.xml changed on disk after the editor of slides.deck.txt read it.");
	assert.deepEqual(standIn.state().written, []);
	assert.equal(document.isDirty, true);
	standIn.state().answers.warning = [OVERWRITE];
	await document.save();
	assert.match(read(deck, "slides/table.drawio.xml"), /value="edited in the deck"/);
});

test("a save writes again a slide file that left the disk, and stops at a write that fails with a record that lets the next save write the rest", async () => {
	standIn.resetState();
	const deck = exampleDeck();
	const { document, client } = await openDeck(deck);
	client.edit((xml) => xml.replace('name="plot-2"', 'name="detail-1"'));
	standIn.state().answers.writeFile = [true, false];
	await assert.rejects(document.save(), /stopped at slides\/plot\.drawio\.xml.*keeps every slide/);
	assert.equal(document.isDirty, true);
	assert.deepEqual(pageNames(read(deck, "slides/detail.drawio.xml")), ["detail-1"]);
	assert.deepEqual(pageNames(read(deck, "slides/plot.drawio.xml")), ["plot-1", "plot-2"]);
	await document.save();
	assert.deepEqual(pageNames(read(deck, "slides/plot.drawio.xml")), ["plot-1"]);
	assert.equal(read(deck, "slides.deck.txt"), "# opening\ntitle\n\n# results\nplot\ndetail\ntable\n");
	assert.equal(standIn.messagesOf("warning").length, 0);
});

test("a change that brings the drawing back to the files as saved asks for a save, which writes nothing", async () => {
	standIn.resetState();
	const deck = exampleDeck();
	const { document, client, saveRequests } = await openDeck(deck);
	const loaded = client.xml;
	client.edit((xml) => xml.replace('value="plot-1"', 'value="x"'));
	client.edit(() => loaded);
	assert.deepEqual(saveRequests, ["save"]);
	await document.save();
	assert.deepEqual(standIn.state().written, []);
	assert.equal(document.isDirty, false);
});

test("a revert loads the files again, and a backup of hot exit opens again with its unsaved changes", async () => {
	standIn.resetState();
	const deck = exampleDeck();
	const { document, client } = await openDeck(deck);
	client.edit((xml) => xml.replace('value="plot-1"', 'value="unsaved"'));
	const backupFile = path.join(folderWith({}), "backup.json");
	const backup = await document.backup(Uri.file(backupFile));
	await document.revert();
	assert.equal(document.isDirty, false);
	assert.doesNotMatch(client.loaded[client.loaded.length - 1], /value="unsaved"/);
	document.dispose();

	const restored = await openDeck(deck, { backupId: backup.id });
	assert.equal(restored.document.isDirty, true);
	assert.match(restored.client.loaded[0], /value="unsaved"/);
	await restored.document.save();
	assert.deepEqual(standIn.state().written.slice(1), [path.join(deck, "slides/plot.drawio.xml")]);
	assert.match(read(deck, "slides/plot.drawio.xml"), /value="unsaved"/);
	await backup.delete();
	assert.equal(fs.existsSync(backupFile), false);
});

test("a deck that the reading refuses opens without a drawing and with the problem, and reads once its files are fixed", async () => {
	standIn.resetState();
	const deck = exampleDeck("title\nplot\nmissing\n", { title: ["title-1"], plot: ["plot-1"] });
	const { document } = await openDeck(deck);
	assert.equal(document.problem, "slides.deck.txt names the slide missing, whose file slides/missing.drawio.xml does not exist");
	const reads = [];
	document.onDidRead(() => reads.push(document.problem));
	fs.writeFileSync(path.join(deck, "slides/missing.drawio.xml"), slideFile("missing-1"));
	fireWatcher(deck, "slides/missing.drawio.xml", "create");
	await settled();
	assert.deepEqual(reads, [undefined]);
	const client = recordingClient();
	document.setClient(client);
	client.init();
	await settled();
	assert.deepEqual(pageNames(client.loaded[0]), ["title-1", "plot-1", "missing-1"]);
});

test("the editor of the main file receives one section per heading of its drawing, with the main file as its file, and the outline follows the unsaved drawing", async () => {
	standIn.resetState();
	const deck = exampleDeck();
	const drawings = new DeckDrawings();
	const { document, client } = await openDeck(deck, { drawings });
	const sessions = new DeckSessions(() => {}, 0, 30_000, drawings);
	const outlines = [];
	const onInit = clientEvent();
	const sessionClient = {
		onInit,
		updateDeckOutline: (outline) => outlines.push(JSON.parse(JSON.stringify(outline))),
		selectDeckPage: () => {},
	};
	const panel = { onDidDispose: () => ({ dispose: () => {} }) };
	sessions.open(Uri.file(path.join(deck, "slides.deck.txt")), Uri.file(deck), sessionClient, panel, {});
	onInit.fire();
	const summary = (outline) => outline.sections.map((section) => [section.file, section.number, section.name, section.pages.map((one) => one.name)]);
	assert.equal(outlines[0].currentFile, "slides.deck.txt");
	assert.deepEqual(summary(outlines[0]), [
		["slides.deck.txt", 1, "opening", ["title-1"]],
		["slides.deck.txt", 2, "results", ["plot-1", "plot-2", "table-1"]],
	]);
	// The table moves before the title, and takes the section of the title, which comes after it.
	client.edit((xml) => {
		const table = /\n {4}<diagram id="table-1"[\s\S]*?<\/diagram>/.exec(xml)[0];
		return xml.replace(table, "").replace(/\n {4}<diagram id="title-1"/, `${table}\n    <diagram id="title-1"`);
	});
	await settled();
	assert.deepEqual(summary(outlines[outlines.length - 1]), [
		["slides.deck.txt", 1, "opening", ["table-1", "title-1"]],
		["slides.deck.txt", 2, "results", ["plot-1", "plot-2"]],
	]);
	client.edit((xml) => xml.replace('name="table-1"', 'name="plot-9"'));
	await settled();
	assert.match(outlines[outlines.length - 1].problem, /the slide name plot starts the slides 1 and 3/);
	document.dispose();
});

test("the provider shows the problem of a deck in place of the drawing, starts the editor once the files read, and saves at a request of the drawing", async () => {
	standIn.resetState();
	const { DrawioEditorProviderDeck } = loadTsModule("DrawioEditorProviderDeck.ts");
	const deck = exampleDeck("title\nplot\n", { title: ["title-1"] });
	const client = recordingClient();
	const created = [];
	const provider = new DrawioEditorProviderDeck({
		createDrawioEditorInWebview: async (panel, document, options) => {
			created.push([document.kind, options]);
			return { drawioClient: client };
		},
	});
	const disposals = [];
	const panel = { active: true, webview: { html: "" }, onDidDispose: (listener) => disposals.push(listener) };
	const document = await provider.openCustomDocument(Uri.file(path.join(deck, "slides.deck.txt")), {}, {});
	const changes = [];
	provider.onDidChangeCustomDocument((event) => changes.push(event.document === document));
	await provider.resolveCustomEditor(document, panel, {});
	assert.match(panel.webview.html, /slides\.deck\.txt does not open as a deck\./);
	assert.match(panel.webview.html, /slides\/plot\.drawio\.xml does not exist/);
	assert.match(standIn.lastMessageOf("error").text, /^slides\.deck\.txt does not open as a deck: slides\.deck\.txt names the slide plot/);
	assert.deepEqual(created, []);

	fs.writeFileSync(path.join(deck, "slides/plot.drawio.xml"), slideFile("plot-1"));
	fireWatcher(deck, "slides/plot.drawio.xml", "create");
	await new Promise((resolve) => setTimeout(resolve, 200));
	assert.deepEqual(created, [["deck", { isReadOnly: false }]]);
	client.init();
	await settled();
	assert.deepEqual(pageNames(client.loaded[0]), ["title-1", "plot-1"]);
	client.edit((xml) => xml.replace('value="plot-1"', 'value="x"'));
	assert.deepEqual(changes, [true]);
	client.onSave.fire();
	assert.deepEqual(standIn.state().executed.filter(([command]) => command === "workbench.action.files.save"), [["workbench.action.files.save"]]);
	await provider.saveCustomDocument(document, {});
	assert.match(read(deck, "slides/plot.drawio.xml"), /value="x"/);
	disposals.forEach((listener) => listener());
	document.dispose();
});
