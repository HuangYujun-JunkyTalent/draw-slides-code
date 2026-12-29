const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { after, test } = require("node:test");
const { loadTsModule, useStandIn } = require("../loadTsModule");
const standIn = require("../vscodeStandIn");
const { extensionRoot, folderWith, pathIn, page, drawing } = require("./deckHelpers");

/** The tabs of the one group of editors, in front of which stands the first. The stand-in of the other tests knows the active tab alone. */
let tabs = [];
/** What runs when tabs close, such as another program that writes a file in the meantime. */
let whileTabsClose = () => {};
Object.defineProperties(standIn.vscode.window.tabGroups, {
	all: { get: () => [{ tabs }] },
	close: {
		value: (closed) => {
			standIn.state().executed.push([
				"closeTabs",
				...closed.map((tab) => tab.input.uri.fsPath),
			]);
			tabs = tabs.filter((tab) => !closed.includes(tab));
			whileTabsClose();
			return Promise.resolve(true);
		},
	},
});

useStandIn("vscode", standIn.vscode);
const { DeckSetUpFeature } = loadTsModule("features/DeckSetUpFeature/DeckSetUpFeature.ts");
const { DeckBuildFeature } = loadTsModule("features/DeckBuildFeature/DeckBuildFeature.ts");
const { DeckFileFeature } = loadTsModule("features/DeckFileFeature/DeckFileFeature.ts");

const setUp = new DeckSetUpFeature(standIn.log, extensionRoot);
const builds = new DeckBuildFeature(standIn.log, extensionRoot);
const deckFiles = new DeckFileFeature(standIn.log, extensionRoot, builds);
after(() => {
	setUp.dispose();
	builds.dispose();
	deckFiles.dispose();
});

const { Uri, TabInputCustom, TabInputText } = standIn.vscode;
const { runCommand, messagesOf, lastMessageOf, loggedText } = standIn;

const drawingEditor = "drawSlidesCode.textEditor";

/** Starts the record of the stand-in again, with the drawings and texts of the tabs, the first of which is active. */
function resetState({ open = [], ...options }) {
	tabs = open.map((file, index) => ({
		input: file.endsWith(".jsonc")
			? new TabInputText(Uri.file(file))
			: new TabInputCustom(Uri.file(file), drawingEditor),
		isActive: index === 0,
		group: { viewColumn: 1 },
	}));
	standIn.resetState({ activeTab: tabs[0]?.input, ...options });
}

/** The files that the commands opened, each with the editor that shows it. */
const openedFiles = () =>
	standIn
		.state()
		.executed.filter(([command]) => /openWith|showTextDocument/.test(command))
		.map(([command, target, viewType]) =>
			command === "vscode.openWith" ? [target.fsPath, viewType] : [target, "text"]
		);

/** Two decks with settings files, and a third without one, in one folder. */
const twoDecks = () =>
	folderWith({
		"a.drawslides.jsonc": '{ "title": "First" }',
		"a.drawslides.xml": drawing(page("a-1")),
		"b.drawslides.jsonc": '{ "slides": "parts" }',
		"parts/1-b.drawslides.xml": drawing(page("b-1"), page("b-2")),
		"parts/2-b.drawslides.xml": drawing(page("b-3")),
		"c.drawslides.xml": drawing(page("c-1")),
	});

const folderDeck = (files = {}) =>
	folderWith({
		"package.json": JSON.stringify({ config: { title: "Old talk" } }),
		".vscode/settings.json": `{
  "drawSlidesCode.slides": true,
  // ours
  "drawSlidesCode.colors": { "accent": "#B30000" }
}
`,
		"sections/1-a.drawio.xml": drawing(page("a-1")),
		"sections/2-b.drawio.xml": drawing(page("b-1")),
		"templates/slides.drawio.xml": drawing(page("layout-1")),
		...files,
	});

test("a command takes the deck of the drawing or of the settings file in the active editor, in an empty window as well", async () => {
	const folder = twoDecks();
	for (const [file, summary] of [
		["a.drawslides.xml", /a\.drawslides\.xml: 1 slides/],
		["a.drawslides.jsonc", /a\.drawslides\.xml: 1 slides/],
		["parts/2-b.drawslides.xml", /3 pages assembled from parts: /],
		["b.drawslides.jsonc", /3 pages assembled from parts: /],
		["c.drawslides.xml", /c\.drawslides\.xml: 1 slides/],
	]) {
		resetState({ open: [path.join(folder, file)] });
		await runCommand("drawSlidesCode.outlineDeck");
		assert.deepEqual(messagesOf("error", "quickPick"), [], file);
		assert.match(loggedText(), summary, file);
	}
});

test("a folder with several decks asks for the deck, and a cancelled pick runs nothing", async () => {
	const folder = twoDecks();
	resetState({
		workspaceFolders: [folder],
		answers: { quickPick: [(items) => items[1]] },
	});
	await runCommand("drawSlidesCode.outlineDeck");
	const [pick] = messagesOf("quickPick");
	assert.deepEqual(
		[...pick.buttons].map(({ label, description }) => [label, description]),
		[["a", "a.drawslides.jsonc"], ["b", "b.drawslides.jsonc"], ["c", "c.drawslides.xml"]]
	);
	assert.match(loggedText(), /3 pages assembled from parts: /);
	resetState({ workspaceFolders: [folder] });
	await runCommand("drawSlidesCode.outlineDeck", Uri.file(folder));
	assert.equal(messagesOf("quickPick").length, 1);
	assert.equal(loggedText(), "");
});

/** A folder with a presentation of its package.json and one with a settings file. */
const mixedDecks = () => folderDeck({ "b.drawslides.jsonc": "{}", "b.drawslides.xml": drawing(page("b-1")) });

test("a folder with a presentation of its own and one of a settings file asks for the deck of a build, and the move takes the one of the folder", async () => {
	const folder = mixedDecks();
	resetState({ workspaceFolders: [folder], answers: { quickPick: [(items) => items[1]] } });
	await runCommand("drawSlidesCode.outlineDeck");
	assert.deepEqual(
		[...messagesOf("quickPick")[0].buttons].map(({ label, description }) => [label, description]),
		[["b", "b.drawslides.jsonc"], [path.basename(folder), "sections"]]
	);
	assert.match(loggedText(), /2 pages assembled from sections: /);
	for (const options of [
		{ workspaceFolders: [folder] },
		{ open: [path.join(folder, "sections/1-a.drawio.xml")] },
		{ workspaceFolders: [folder], target: Uri.file(folder) },
	]) {
		resetState({ ...options, answers: { input: ["talk"] } });
		await runCommand("drawSlidesCode.moveToDeckFile", options.target);
		assert.deepEqual(messagesOf("quickPick", "error"), []);
		assert.match(messagesOf("information")[0].text, /^Move the presentation in .* to talk\.drawslides\.jsonc\?$/);
	}
	resetState({ workspaceFolders: [folder], answers: { input: ["talk"], information: ["Move"] } });
	await runCommand("drawSlidesCode.moveToDeckFile");
	resetState({ workspaceFolders: [folder] });
	await runCommand("drawSlidesCode.outlineDeck");
	assert.deepEqual(
		[...messagesOf("quickPick")[0].buttons].map(({ label }) => label),
		["b", "talk"]
	);
});

test("Open the Settings of the Deck and Open the Slides of the Deck leave the other presentations alone on a drawing of none", async () => {
	const folder = twoDecks();
	fs.writeFileSync(path.join(folder, "figure.drawio"), "");
	const figure = path.join(folder, "figure.drawio");
	const before = fs.readdirSync(folder);
	for (const [command, workspaceFolders, target] of [
		["drawSlidesCode.openDeckSettings", [folder], undefined],
		["drawSlidesCode.openDeckSettings", [folder], Uri.file(figure)],
		["drawSlidesCode.openDeckSettings", [], undefined],
		["drawSlidesCode.openDeckSlides", [folder], undefined],
	]) {
		resetState({ workspaceFolders, open: [figure] });
		await runCommand(command, target);
		assert.deepEqual(openedFiles(), []);
		assert.deepEqual(messagesOf("quickPick"), []);
		assert.match(lastMessageOf("error").text, /stopped: .*figure\.drawio belongs to no presentation\./);
	}
	assert.deepEqual(fs.readdirSync(folder), before);
	// A command of the build runs on the presentations of the workspace folder from there.
	resetState({ workspaceFolders: [folder], open: [figure] });
	await runCommand("drawSlidesCode.outlineDeck");
	assert.equal(messagesOf("quickPick").length, 1);
	// Without a drawing in the active editor, the commands take the workspace folder as well.
	resetState({ workspaceFolders: [folder], answers: { quickPick: [(items) => items[0]] } });
	await runCommand("drawSlidesCode.openDeckSettings");
	assert.deepEqual(openedFiles(), [[path.join(folder, "a.drawslides.jsonc"), "text"]]);
});

test("Open the Settings of the Deck opens .vscode/settings.json of a workspace folder without package.json whose drawings load as slides", async () => {
	const folder = folderDeck();
	fs.rmSync(path.join(folder, "package.json"));
	const open = [path.join(folder, "sections/1-a.drawio.xml")];
	resetState({ workspaceFolders: [folder], open, settings: { "drawSlidesCode.slides": true } });
	await runCommand("drawSlidesCode.openDeckSettings");
	assert.deepEqual(openedFiles(), [[path.join(folder, ".vscode/settings.json"), "text"]]);
	resetState({ workspaceFolders: [folder], open });
	await runCommand("drawSlidesCode.openDeckSettings");
	assert.deepEqual(openedFiles(), []);
	assert.match(lastMessageOf("error").text, /belongs to no presentation/);
});

test("a drawing takes no package.json above its workspace folder, and a file or a folder outside the disk gives no deck", async () => {
	const outside = folderDeck({ "inner/figure.drawio": "", "inner/a.drawslides.xml": drawing(page("a-1")) });
	const inner = path.join(outside, "inner");
	resetState({ workspaceFolders: [inner], open: [path.join(inner, "figure.drawio")] });
	await runCommand("drawSlidesCode.outlineDeck");
	assert.match(loggedText(), /1 pages assembled from a\.drawslides\.xml: /);

	const folder = twoDecks();
	const elsewhere = (file) => new Uri("vsls", path.join(folder, file));
	resetState({});
	standIn.state().activeTab = new TabInputCustom(elsewhere("a.drawslides.xml"), drawingEditor);
	await runCommand("drawSlidesCode.outlineDeck");
	assert.match(lastMessageOf("error").text, /neither is open/);
	resetState({ workspaceFolders: [elsewhere("")] });
	await runCommand("drawSlidesCode.outlineDeck");
	assert.match(lastMessageOf("error").text, /neither is open/);
	assert.equal(loggedText(), "");

	const empty = folderWith({});
	resetState({ answers: { saveDialog: [new Uri("vsls", path.join(empty, "talk.drawslides.xml"))] } });
	await runCommand("drawSlidesCode.newDeck");
	assert.match(lastMessageOf("error").text, /is no file on the disk of this machine/);
	assert.deepEqual(fs.readdirSync(empty), []);
});

test("a command without an open file or folder says what it runs on, and one on a file without a deck gives the reason", async () => {
	resetState({});
	await runCommand("drawSlidesCode.outlineDeck");
	assert.match(lastMessageOf("error").text, /Open a slide file, a settings file \*\.drawslides\.jsonc or the folder/);
	const folder = twoDecks();
	fs.writeFileSync(path.join(folder, "c.drawslides.jsonc"), '{ "slides": "parts" }');
	resetState({ open: [path.join(folder, "c.drawslides.xml")] });
	await runCommand("drawSlidesCode.openDeckSettings");
	assert.match(lastMessageOf("error").text, /belongs to no deck, because the slides of c\.drawslides\.jsonc/);
});

test("New Slide Deck writes both files where the user says and opens the slides, without a folder and without trust", async () => {
	const folder = folderWith({});
	resetState({
		trusted: false,
		answers: { saveDialog: [path.join(folder, "talk.drawslides.xml")], information: ["Open Settings"] },
	});
	await runCommand("drawSlidesCode.newDeck");
	assert.deepEqual(fs.readdirSync(folder).sort(), ["talk.drawslides.jsonc", "talk.drawslides.xml"]);
	assert.deepEqual(openedFiles(), [
		[path.join(folder, "talk.drawslides.xml"), drawingEditor],
		[path.join(folder, "talk.drawslides.jsonc"), "text"],
	]);
	assert.match(lastMessageOf("information").text, /^The presentation talk is started, /);

	resetState({
		workspaceFolders: [folder],
		answers: { saveDialog: [path.join(folder, "talk.drawslides.xml")] },
	});
	await runCommand("drawSlidesCode.newDeck");
	assert.equal(
		standIn.state().dialogs[0].defaultUri.fsPath,
		path.join(folder, "talk.drawslides.xml")
	);
	// A filter of the whole ending makes VS Code add the ending to a name that has it.
	assert.deepEqual([...standIn.state().dialogs[0].filters["Slide deck"]], ["xml"]);
	assert.match(lastMessageOf("error").text, /^New Slide Deck stopped: .* exist already/);
	assert.deepEqual(openedFiles(), []);

	resetState({});
	await runCommand("drawSlidesCode.newDeck");
	assert.deepEqual(standIn.state().messages, []);
});

test("Open the Settings of the Deck opens the settings file, creates a missing one, and opens .vscode/settings.json of a folder deck", async () => {
	const folder = twoDecks();
	const settingsOf = async (file) => {
		resetState({ open: [file] });
		await runCommand("drawSlidesCode.openDeckSettings");
		return openedFiles();
	};
	assert.deepEqual(await settingsOf(path.join(folder, "parts/1-b.drawslides.xml")), [
		[path.join(folder, "b.drawslides.jsonc"), "text"],
	]);
	const created = path.join(folder, "c.drawslides.jsonc");
	assert.deepEqual(await settingsOf(path.join(folder, "c.drawslides.xml")), [[created, "text"]]);
	assert.equal(fs.readFileSync(created, "utf8"), '{\n  "title": "c"\n}\n');
	const old = folderDeck();
	assert.deepEqual(await settingsOf(path.join(old, "sections/1-a.drawio.xml")), [
		[path.join(old, ".vscode/settings.json"), "text"],
	]);
	fs.rmSync(path.join(old, ".vscode"), { recursive: true });
	assert.deepEqual(await settingsOf(path.join(old, "sections/1-a.drawio.xml")), []);
	assert.deepEqual([...lastMessageOf("information").buttons], ["Set Up the Presentation"]);
	assert.ok(!fs.existsSync(path.join(old, ".vscode")));
	const none = folderWith({ "package.json": "{}", "figure.drawio": "" });
	assert.deepEqual(await settingsOf(path.join(none, "figure.drawio")), []);
	assert.match(lastMessageOf("error").text, /holds no presentation, and the drawing belongs to none/);
});

test("Open the Slides of the Deck shows the slide file that a tab holds, or else the first", async () => {
	const folder = twoDecks();
	const settings = path.join(folder, "b.drawslides.jsonc");
	const first = path.join(folder, "parts/1-b.drawslides.xml");
	const second = path.join(folder, "parts/2-b.drawslides.xml");
	resetState({ open: [settings] });
	await runCommand("drawSlidesCode.openDeckSlides", Uri.file(settings));
	assert.deepEqual(openedFiles(), [[first, drawingEditor]]);
	resetState({ open: [settings, second] });
	await runCommand("drawSlidesCode.openDeckSlides");
	assert.deepEqual(openedFiles(), [[second, drawingEditor]]);
});

test("the move asks for the name and for the renames, and shows the open drawings under their new names", async () => {
	const folder = folderDeck();
	const section = path.join(folder, "sections/1-a.drawio.xml");
	const text = fs.readFileSync(section, "utf8");
	const problems = [];
	resetState({
		workspaceFolders: [folder],
		open: [section, path.join(folder, "templates/slides.drawio.xml")],
		answers: {
			input: [
				(message, { validateInput }) => {
					problems.push(validateInput("a/b"), validateInput("talk"));
					return "talk";
				},
			],
			information: ["Move and Rename"],
		},
	});
	await runCommand("drawSlidesCode.moveToDeckFile");
	assert.deepEqual(messagesOf("error"), []);
	assert.match(problems[0], /slash/);
	assert.equal(problems[1], undefined);
	const [question, done] = messagesOf("information");
	assert.equal(question.modal, true);
	assert.deepEqual([...question.buttons], ["Move and Rename", "Move"]);
	assert.match(question.detail, /the words and 1 setting of the presentation/);
	assert.match(question.detail, /3 files, the ending \.drawslides\.xml/);
	const renamed = path.join(folder, "sections/1-a.drawslides.xml");
	assert.equal(fs.readFileSync(renamed, "utf8"), text);
	assert.match(
		fs.readFileSync(path.join(folder, "talk.drawslides.jsonc"), "utf8"),
		/"title": "Old talk",\n  "slides": "sections",\n  \/\/ ours\n  "drawSlidesCode\.colors"/
	);
	// The tabs close before the files move, and the active one opens last.
	assert.equal(standIn.state().executed[0][0], "closeTabs");
	assert.deepEqual(openedFiles(), [
		[path.join(folder, "templates/slides.drawslides.xml"), drawingEditor],
		[renamed, drawingEditor],
	]);
	assert.match(done.text, /has the settings file talk\.drawslides\.jsonc now, and 3 drawings got a new name/);
	assert.match(loggedText(), /drawSlidesCode\.slides stays in \.vscode\/settings\.json/);
	resetState({ open: [renamed] });
	await runCommand("drawSlidesCode.moveToDeckFile");
	assert.match(lastMessageOf("information").text, /has the settings file .* already, so there is nothing to move/);
});

test("a move that fails after the tabs closed opens the drawings again under their old names", async (t) => {
	const folder = folderDeck();
	const drawings = ["sections/1-a.drawio.xml", "sections/2-b.drawio.xml"].map((file) => path.join(folder, file));
	resetState({
		workspaceFolders: [folder],
		open: drawings,
		answers: { input: ["talk"], information: ["Move and Rename"] },
	});
	whileTabsClose = () => fs.writeFileSync(path.join(folder, "talk.drawslides.jsonc"), "mine");
	t.after(() => (whileTabsClose = () => {}));
	await runCommand("drawSlidesCode.moveToDeckFile");
	assert.match(lastMessageOf("error").text, /stopped: nothing is moved, because .*talk\.drawslides\.jsonc exists already/);
	assert.equal(standIn.state().executed[0][0], "closeTabs");
	assert.deepEqual(openedFiles(), [
		[drawings[1], drawingEditor],
		[drawings[0], drawingEditor],
	]);
	assert.ok(drawings.every((file) => fs.existsSync(file)));
	assert.equal(fs.readFileSync(path.join(folder, "talk.drawslides.jsonc"), "utf8"), "mine");
});

/** A label without a formula, which the language check sends to its server. */
const LABEL =
	'<mxCell id="t" parent="1" style="text;html=1;" value="teh plan" vertex="1"><mxGeometry width="90" height="30" as="geometry" /></mxCell>';

/**
 * A server that answers the language check with one issue while `finds` is set. While `holds` is
 * set, it keeps its answer back until `release` runs.
 */
async function languageServer(t) {
	const server = { finds: true, holds: false, release: undefined };
	const listening = http.createServer((request, response) => {
		const answer = () =>
			response.end(
				JSON.stringify({
					matches: server.finds
						? [{ message: "Typing error.", offset: 0, length: 3, replacements: [{ value: "the" }], rule: { category: { id: "TYPOS" } } }]
						: [],
				})
			);
		request.resume();
		request.on("end", () => (server.holds ? (server.release = answer) : answer()));
	});
	await new Promise((resolve) => listening.listen(0, "127.0.0.1", resolve));
	t.after(() => listening.close());
	server.address = `http://127.0.0.1:${listening.address().port}`;
	return server;
}

/** The files in the Problems view that have a problem, relative to the folder. */
function filesWithProblems(folder) {
	const files = [];
	builds.problems.forEach((uri, list) => list.length > 0 && files.push(pathIn(folder, uri.fsPath)));
	return files.filter((file) => !file.startsWith("..")).sort();
}

test("two decks of one folder check their language apart, each with its problems", async (t) => {
	const [first, second] = [await languageServer(t), await languageServer(t)];
	const settings = ({ address }) => JSON.stringify({ "drawSlidesCode.languageTool": address });
	const folder = folderWith({
		"a.drawslides.jsonc": settings(first),
		"a.drawslides.xml": drawing(page("a-1", LABEL)),
		"b.drawslides.jsonc": settings(second),
		"b.drawslides.xml": drawing(page("b-1", LABEL)),
	});
	const fileOf = (name) => Uri.file(path.join(folder, `${name}.drawslides.xml`));
	const check = (name) => runCommand("drawSlidesCode.checkDeck", fileOf(name));
	resetState({});
	first.holds = true;
	const running = check("a");
	// The deck a is busy, and the deck b of the same folder is not.
	await check("a");
	assert.match(lastMessageOf("warning").text, /^a has a check running\./);
	await check("b");
	assert.equal(messagesOf("warning").length, 1);
	assert.deepEqual(filesWithProblems(folder), ["b.drawslides.xml"]);
	while (first.release === undefined) {
		await new Promise((resolve) => setTimeout(resolve, 5));
	}
	first.holds = false;
	first.release();
	await running;
	assert.deepEqual(filesWithProblems(folder), ["a.drawslides.xml", "b.drawslides.xml"]);
	first.finds = false;
	await check("a");
	assert.deepEqual(filesWithProblems(folder), ["b.drawslides.xml"]);
});

test("a watch belongs to one deck of a folder", async (t) => {
	const { address } = await languageServer(t);
	// The watch of a settings file that does not read waits for its next change, without a browser.
	const folder = folderWith({
		"a.drawslides.jsonc": "{ ",
		"a.drawslides.xml": drawing(page("a-1")),
		"b.drawslides.jsonc": JSON.stringify({ "drawSlidesCode.languageTool": address }),
		"b.drawslides.xml": drawing(page("b-1", LABEL)),
	});
	const settings = (name) => path.join(folder, `${name}.drawslides.jsonc`);
	resetState({});
	await runCommand("drawSlidesCode.watchDeck", Uri.file(settings("a")));
	const [item] = standIn.state().statusBarItems;
	assert.deepEqual([...item.command.arguments], [settings("a")]);
	await runCommand("drawSlidesCode.checkDeck", Uri.file(settings("a")));
	assert.match(lastMessageOf("warning").text, /^a is watched/);
	await runCommand("drawSlidesCode.checkDeck", Uri.file(settings("b")));
	assert.equal(messagesOf("warning").length, 1);
	assert.match(lastMessageOf("information").text, /^The check found 1 issue in b/);
	await runCommand("drawSlidesCode.stopWatchingDeck", settings("a"));
	while (!item.disposed) {
		await new Promise((resolve) => setTimeout(resolve, 5));
	}
});

test("the problems of a deck follow its drawings through a move, and the next check replaces them", async (t) => {
	const server = await languageServer(t);
	for (const [button, ending] of [["Move and Rename", ".drawslides.xml"], ["Move", ".drawio.xml"]]) {
		const folder = folderDeck({
			"sections/1-a.drawio.xml": drawing(page("a-1", LABEL)),
			".vscode/settings.json": JSON.stringify({ "drawSlidesCode.languageTool": server.address }),
		});
		resetState({ workspaceFolders: [folder], answers: { input: ["talk"], information: [undefined, button] } });
		await runCommand("drawSlidesCode.checkDeck");
		assert.deepEqual(filesWithProblems(folder), ["sections/1-a.drawio.xml"]);
		await runCommand("drawSlidesCode.moveToDeckFile");
		assert.deepEqual(messagesOf("error"), []);
		assert.deepEqual(filesWithProblems(folder), [`sections/1-a${ending}`]);
		// The next check also clears the problems of a section file that has left the deck since.
		fs.rmSync(path.join(folder, `sections/1-a${ending}`));
		await runCommand("drawSlidesCode.checkDeck");
		assert.deepEqual(messagesOf("error"), []);
		assert.deepEqual(filesWithProblems(folder), []);
	}
});

test("the move keeps the names of the drawings when the user says so or when a new name is taken, and a cancelled move writes nothing", async () => {
	const folder = folderDeck({ "sections/1-a.drawslides.xml.bak": "" });
	const names = () => fs.readdirSync(folder, { recursive: true }).sort();
	const before = names();
	for (const answers of [{}, { input: ["talk"] }]) {
		resetState({ workspaceFolders: [folder], answers });
		await runCommand("drawSlidesCode.moveToDeckFile");
		assert.deepEqual(names(), before);
	}
	resetState({
		workspaceFolders: [folder],
		answers: { input: ["talk"], information: ["Move"] },
	});
	await runCommand("drawSlidesCode.moveToDeckFile");
	assert.deepEqual(names(), [...before, "talk.drawslides.jsonc"].sort());

	const taken = folderDeck({ "templates/slides.drawslides.xml": "mine" });
	resetState({ workspaceFolders: [taken], answers: { input: ["talk"], information: ["Move"] } });
	await runCommand("drawSlidesCode.moveToDeckFile");
	const [question] = messagesOf("information");
	assert.deepEqual([...question.buttons], ["Move"]);
	assert.match(question.detail, /keep their names, because .*slides\.drawslides\.xml exists already/);
	assert.ok(fs.existsSync(path.join(taken, "talk.drawslides.jsonc")));
	assert.equal(fs.readFileSync(path.join(taken, "templates/slides.drawslides.xml"), "utf8"), "mine");
});

test("the set-up of a folder with a settings file of a deck names the file and writes nothing", async () => {
	const folder = twoDecks();
	const before = fs.readdirSync(folder, { recursive: true });
	resetState({ workspaceFolders: [folder] });
	await runCommand("drawSlidesCode.setUpDeck");
	assert.match(lastMessageOf("information").text, /holds a\.drawslides\.jsonc and b\.drawslides\.jsonc, and a presentation with such a settings file needs no set-up/);
	assert.deepEqual(fs.readdirSync(folder, { recursive: true }), before);
});

test("the colors of a TeX file go into the settings file of the deck", async () => {
	const folder = twoDecks();
	const tex = path.join(folder, "colors.tex");
	fs.writeFileSync(tex, "\\definecolor{accent}{HTML}{B30000}\n");
	const settings = path.join(folder, "a.drawslides.jsonc");
	resetState({
		open: [path.join(folder, "a.drawslides.xml")],
		answers: { openDialog: [[tex]], information: ["Import"] },
	});
	await runCommand("drawSlidesCode.importColorsFromTex");
	assert.deepEqual(messagesOf("error"), []);
	const text = fs.readFileSync(settings, "utf8");
	assert.match(text, /"title": "First"/);
	assert.match(text, /"accent": "#B30000"/);
	resetState({
		open: [path.join(folder, "c.drawslides.xml")],
		answers: { openDialog: [[tex]], information: ["Import"] },
	});
	await runCommand("drawSlidesCode.importColorsFromTex");
	assert.deepEqual(messagesOf("error"), []);
	assert.match(fs.readFileSync(path.join(folder, "c.drawslides.jsonc"), "utf8"), /"accent": "#B30000"/);
	assert.ok(!fs.existsSync(path.join(folder, ".vscode")));
	assert.equal(fs.readFileSync(path.join(folder, "b.drawslides.jsonc"), "utf8"), '{ "slides": "parts" }');
});

test("the move refuses an untrusted workspace, unsaved changes and a deck that is watched", async () => {
	const folder = folderDeck();
	const names = () => fs.readdirSync(folder, { recursive: true }).sort();
	const before = names();
	resetState({ trusted: false, workspaceFolders: [folder] });
	await runCommand("drawSlidesCode.moveToDeckFile");
	assert.match(lastMessageOf("error").text, /only in a trusted workspace/);
	for (const file of ["sections/2-b.drawio.xml", ".vscode/settings.json", "package.json"]) {
		resetState({
			workspaceFolders: [folder],
			answers: { input: ["talk"], information: ["Move"] },
			textDocuments: [standIn.textDocument(path.join(folder, file), "", true)],
		});
		await runCommand("drawSlidesCode.moveToDeckFile");
		assert.match(lastMessageOf("error").text, /has unsaved changes/);
	}
	// The command of this feature takes the place of the one above, so no test follows.
	const busy = new DeckFileFeature(standIn.log, extensionRoot, { isFree: () => false, followMove: () => {} });
	resetState({ workspaceFolders: [folder] });
	await runCommand("drawSlidesCode.moveToDeckFile");
	assert.deepEqual(standIn.state().inputs, []);
	busy.dispose();
	assert.deepEqual(names(), before);
});
