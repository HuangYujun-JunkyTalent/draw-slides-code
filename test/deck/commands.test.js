const assert = require("node:assert/strict");
const childProcess = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { after, test } = require("node:test");
const { loadTsModule, useStandIn } = require("../loadTsModule");
const standIn = require("../vscodeStandIn");
const { extensionRoot, folderWith, page, drawing } = require("./deckHelpers");
const { startBrowser, browserFor, lacks } = require("./testBrowser");

useStandIn("vscode", standIn.vscode);
const { DeckSetUpFeature } = loadTsModule(
	"features/DeckSetUpFeature/DeckSetUpFeature.ts"
);
const { DeckBuildFeature } = loadTsModule(
	"features/DeckBuildFeature/DeckBuildFeature.ts"
);

const setUp = new DeckSetUpFeature(standIn.log, extensionRoot);
const builds = new DeckBuildFeature(standIn.log, extensionRoot);
after(() => {
	setUp.dispose();
	builds.dispose();
});

const { Uri, TabInputCustom } = standIn.vscode;
const { runCommand, resetState, messagesOf, lastMessageOf, loggedText } =
	standIn;

/**
 * The deck `test/fixtures/constructs/deck/` holds a link to a page, to an address, with
 * `linkTarget="_self"`, to a hidden page, to an action of the editor and on an edge, and links in
 * a label. It also holds videos, present, missing, outside the deck and with a space, a `#` and an
 * accented letter in the name, with a wrong `fit` and wrong times of the bar, embedded pages,
 * present, missing and outside the deck, with files beside them, a picture of `assets/` and a
 * missing one, a link in a hidden layer, a page with a formula and typesetting off, an unknown
 * color, a repeated slide name, the steps 1, 2 and 4, a duplicated page id, a page ending in
 * `-hide`, and two backup slides with `%slide%/%slides%`. `expected-deck.json` is the deck of its
 * HTML file without the SVGs, and `expected-warnings.txt` the warnings of its build. Both come
 * from the build of the extension, and equal those of the Python build of the draw.io
 * presentation framework on the same deck.
 */
const FIXTURE = path.resolve(__dirname, "../fixtures/constructs");

/** Whether a headless browser starts on this machine, which the builds below need. */
const browserStarts = startBrowser({ keep: false });

function isGitInstalled() {
	return (
		childProcess.spawnSync("git", ["--version"], { stdio: "ignore" })
			.status === 0
	);
}

/** A new empty folder in the temporary folder of the system. */
function emptyFolder() {
	return fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "deck-")));
}

/** A copy of the fixture deck, with the third section file in CRLF line breaks. */
function fixtureCopy() {
	const folder = emptyFolder();
	fs.cpSync(FIXTURE, folder, { recursive: true });
	const third = path.join(folder, "deck/sections/3-backup-slides.drawio.xml");
	fs.writeFileSync(
		third,
		fs.readFileSync(third, "utf8").replace(/\n/g, "\r\n")
	);
	return path.join(folder, "deck");
}

/** The files of the folder, relative to it, with `.git/` as one entry. */
function listFiles(folder) {
	const walk = (relative) =>
		fs
			.readdirSync(path.join(folder, relative), { withFileTypes: true })
			.flatMap((entry) => {
				const child = path.join(relative, entry.name);
				if (entry.name === ".git") {
					return [".git/"];
				}
				return entry.isDirectory() ? walk(child) : [child];
			});
	return walk("")
		.map((file) => file.split(path.sep).join("/"))
		.sort();
}

/** A deck of one section file with two pages. */
function smallDeck(files = {}) {
	return folderWith({
		"package.json": JSON.stringify({ config: { title: "Small talk" } }),
		"sections/1-start.drawio.xml": drawing(
			page(
				"title-1",
				'<mxCell id="t" parent="1" style="text;html=1;" value="Hello" vertex="1"><mxGeometry x="10" y="10" width="400" height="80" as="geometry" /></mxCell>'
			),
			page("body-1")
		),
		...files,
	});
}

/** The deck of the HTML file, without the SVGs, and with the folders of `media/outside/` named `<hash>`. */
function deckSummary(htmlFile) {
	const json =
		/<script type="application\/json" id="deck">([\s\S]*?)<\/script>/.exec(
			fs.readFileSync(htmlFile, "utf8")
		)[1];
	const deck = JSON.parse(json.replace(/\\u003c/g, "<"));
	deck.pages.forEach((entry) => delete entry.svg);
	return JSON.parse(
		JSON.stringify(deck).replace(
			/media\/outside\/[0-9a-f]{8}\//g,
			"media/outside/<hash>/"
		)
	);
}

const settle = (milliseconds = 50) =>
	new Promise((resolve) => setTimeout(resolve, milliseconds));

async function until(condition, timeoutMs = 60000) {
	const end = Date.now() + timeoutMs;
	while (!condition()) {
		if (Date.now() > end) {
			throw new Error("timed out");
		}
		await settle(100);
	}
}

test("the set-up refuses an untrusted workspace and writes nothing", async () => {
	const folder = emptyFolder();
	resetState({ trusted: false, workspaceFolders: [folder] });
	await runCommand("drawSlidesCode.setUpDeck", Uri.file(folder));
	assert.equal(standIn.state().messages.length, 1);
	assert.match(lastMessageOf("error").text, /only in a trusted workspace/);
	assert.deepEqual(listFiles(folder), []);
});

test("the set-up starts a presentation in an empty folder from the templates of the extension, and opens its first section", async (t) => {
	if (!isGitInstalled()) {
		lacks(t, "git is not installed", "git --version did not run");
		return;
	}
	const folder = emptyFolder();
	resetState({
		workspaceFolders: [folder],
		answers: { input: ["My talk"], information: ["Set Up"] },
	});
	// VS Code reads the settings file that the set-up writes a moment later.
	const settingsRead = setTimeout(
		() => standIn.changeConfiguration("drawSlidesCode.slides", true),
		100
	);
	await runCommand("drawSlidesCode.setUpDeck");
	clearTimeout(settingsRead);
	const confirmation = messagesOf("information").find((shown) => shown.modal);
	assert.equal(confirmation.text, `Start a presentation in ${folder}?`);
	assert.match(
		confirmation.detail,
		/^The set-up writes:\n- sections\/1-<title>\.drawio\.xml: .*\n- package\.json: .*\n- drawslidescode\.cjs: .*\n- \.gitignore: .*\n- templates\/slides\.drawio\.xml: .*\n- \.vscode\/settings\.json: .*\n- \.git\/: .*$/
	);
	assert.deepEqual(listFiles(folder), [
		".git/",
		".gitignore",
		".vscode/settings.json",
		"drawslidescode.cjs",
		"package.json",
		"sections/1-my-talk.drawio.xml",
		"templates/slides.drawio.xml",
	]);
	const manifest = JSON.parse(
		fs.readFileSync(path.join(folder, "package.json"), "utf8")
	);
	assert.deepEqual(manifest.config, { title: "My talk" });
	assert.equal(manifest.scripts.build, "node drawslidescode.cjs build");
	// The section opens after VS Code has read the settings, so the editor loads the slide plugins.
	assert.deepEqual(standIn.state().executed[0], ["configurationChanged", "drawSlidesCode.slides"]);
	const [command, file, viewType] = standIn.state().executed[1];
	assert.equal(command, "vscode.openWith");
	assert.equal(file.fsPath, path.join(folder, "sections/1-my-talk.drawio.xml"));
	assert.equal(viewType, "drawSlidesCode.textEditor");
	assert.match(
		lastMessageOf("information").text,
		/is started, and its first section 1-my-talk\.drawio\.xml is open\./
	);
});

test("the set-up writes nothing when the title or the confirmation is cancelled", async () => {
	const folder = emptyFolder();
	resetState({ workspaceFolders: [folder], answers: { input: [undefined] } });
	await runCommand("drawSlidesCode.setUpDeck");
	resetState({
		workspaceFolders: [folder],
		answers: { input: ["Talk"], information: [undefined] },
	});
	await runCommand("drawSlidesCode.setUpDeck");
	assert.deepEqual(listFiles(folder), []);
	assert.equal(loggedText(), "");
});

test("the set-up writes the settings of a presentation without them, and then says that it is set up", async () => {
	const folder = smallDeck();
	resetState({ workspaceFolders: [folder], answers: { information: ["Set Up"] } });
	await runCommand("drawSlidesCode.setUpDeck");
	assert.match(
		messagesOf("information")[0].detail,
		/^The set-up writes:\n- \.vscode\/settings\.json: .*\n- templates\/slides\.drawio\.xml: .*$/
	);
	assert.ok(fs.existsSync(path.join(folder, ".vscode/settings.json")));
	assert.match(
		lastMessageOf("information").text,
		/is set up for the editor: the set-up wrote \.vscode\/settings\.json and templates\/slides\.drawio\.xml\.$/
	);
	resetState({ workspaceFolders: [folder] });
	await runCommand("drawSlidesCode.setUpDeck");
	assert.match(lastMessageOf("information").text, /is set up already/);
});

test("the set-up names the files in the way of a start, the launcher among them", async () => {
	const folder = folderWith({ "drawslidescode.cjs": "", "package.json": "{}" });
	resetState({ workspaceFolders: [folder] });
	await runCommand("drawSlidesCode.setUpDeck");
	assert.match(
		lastMessageOf("error").text,
		/holds no presentation, and the set-up starts one only in a folder without package\.json and drawslidescode\.cjs\./
	);
});

/** A presentation whose scripts run the Python build of the framework, with its settings. */
function frameworkDeck() {
	const manifest = JSON.stringify(
		{
			private: true,
			scripts: {
				build: "python3 '../tools/draw-io/build-slides.py' build",
				check: "python3 '../tools/draw-io/build-slides.py' check",
			},
			config: { title: "Old talk" },
		},
		null,
		2
	);
	return {
		manifest,
		folder: smallDeck({
			"package.json": manifest,
			".vscode/settings.json": '{ "drawSlidesCode.slides": true }\n',
		}),
	};
}

test("the set-up offers a presentation of the framework the move to the launcher, and the move keeps config", async () => {
	const { folder, manifest } = frameworkDeck();
	resetState({
		workspaceFolders: [folder],
		answers: {
			information: [
				(text) =>
					/Move them to the launcher/.test(text)
						? "Move to the Launcher"
						: undefined,
			],
		},
	});
	await runCommand("drawSlidesCode.setUpDeck", Uri.file(folder));
	await settle();
	const offer = messagesOf("information").find((shown) =>
		/Move them to the launcher/.test(shown.text)
	);
	assert.ok(offer.modal);
	assert.match(offer.detail, /drawslidescode\.cjs: copied from the extension/);
	assert.match(
		offer.detail,
		/script build: python3 '\.\.\/tools\/draw-io\/build-slides\.py' build -> node drawslidescode\.cjs build/
	);
	const moved = JSON.parse(
		fs.readFileSync(path.join(folder, "package.json"), "utf8")
	);
	assert.equal(moved.scripts.check, "node drawslidescode.cjs check");
	assert.deepEqual(moved.config, JSON.parse(manifest).config);
	assert.ok(fs.existsSync(path.join(folder, "drawslidescode.cjs")));
});

test("a declined move to the launcher changes nothing", async () => {
	const { folder, manifest } = frameworkDeck();
	resetState({ workspaceFolders: [folder], answers: { information: [undefined] } });
	await runCommand("drawSlidesCode.setUpDeck", Uri.file(folder));
	await settle();
	assert.ok(
		messagesOf("information").some((shown) =>
			/Move them to the launcher/.test(shown.text)
		)
	);
	assert.equal(
		fs.readFileSync(path.join(folder, "package.json"), "utf8"),
		manifest
	);
	assert.equal(fs.existsSync(path.join(folder, "drawslidescode.cjs")), false);
});

test("every command on a presentation refuses an untrusted workspace", async () => {
	const folder = smallDeck();
	for (const command of [
		"drawSlidesCode.buildDeck",
		"drawSlidesCode.buildDeckHtml",
		"drawSlidesCode.buildDeckPdf",
		"drawSlidesCode.watchDeck",
		"drawSlidesCode.checkDeck",
		"drawSlidesCode.outlineDeck",
		"drawSlidesCode.normalizeSections",
		"drawSlidesCode.splitDeck",
		"drawSlidesCode.joinDeck",
		"drawSlidesCode.importColorsFromTex",
		"drawSlidesCode.exportColorsToTex",
	]) {
		resetState({ trusted: false, workspaceFolders: [folder] });
		await runCommand(command);
		assert.equal(standIn.state().messages.length, 1, command);
		assert.match(
			lastMessageOf("error").text,
			/runs only in a trusted workspace/,
			command
		);
	}
	assert.deepEqual(listFiles(folder), [
		"package.json",
		"sections/1-start.drawio.xml",
	]);
});

test("the outline of a presentation goes to the output channel, which shows", async () => {
	const folder = smallDeck();
	resetState({ workspaceFolders: [folder] });
	await runCommand("drawSlidesCode.outlineDeck");
	const lines = loggedText().split("\n").slice(1).filter(Boolean);
	assert.match(lines[0], /^2 pages assembled from sections: 2 slides on 2 pages/);
	assert.equal(standIn.state().shown, 1);
});

test("the import of colors from TeX refuses unsaved settings, asks before it replaces the colors, and the export writes them back", async () => {
	const deck = folderWith({
		"package.json": "{}",
		".vscode/settings.json":
			'{\n  // The editor.\n  "drawSlidesCode.slides": true,\n  "drawSlidesCode.colors": {"old": "#000000"}\n}\n',
		"colors.tex":
			"% The accent.\n\\definecolor{accent}{HTML}{004D80}\n\\definecolor{warm}{rgb}{1,0.5,0}\n",
	});
	const settings = path.join(deck, ".vscode/settings.json");
	const tex = path.join(deck, "colors.tex");
	resetState({
		workspaceFolders: [deck],
		textDocuments: [{ uri: Uri.file(settings), isDirty: true }],
		answers: { openDialog: [[tex]] },
	});
	await runCommand("drawSlidesCode.importColorsFromTex");
	assert.match(
		lastMessageOf("error").text,
		/has unsaved changes, so Import Colors from TeX leaves it as it is/
	);
	resetState({
		workspaceFolders: [deck],
		answers: { openDialog: [[tex]], information: [undefined] },
	});
	await runCommand("drawSlidesCode.importColorsFromTex");
	assert.match(fs.readFileSync(settings, "utf8"), /"old": "#000000"/);
	resetState({
		workspaceFolders: [deck],
		answers: { openDialog: [[tex]], information: ["Import"] },
	});
	await runCommand("drawSlidesCode.importColorsFromTex");
	assert.match(
		messagesOf("information").find((shown) => shown.modal).text,
		/^Replace the colors of drawSlidesCode\.colors in .* with the 2 colors of colors\.tex\?$/
	);
	const text = fs.readFileSync(settings, "utf8");
	assert.match(text, /\/\/ The editor\.\n  "drawSlidesCode\.slides": true,/);
	assert.match(text, /"accent": "#004D80"/);
	assert.doesNotMatch(text, /"old"/);
	const back = path.join(deck, "back.tex");
	resetState({
		workspaceFolders: [deck],
		answers: { saveDialog: [back], information: ["Open File"] },
	});
	await runCommand("drawSlidesCode.exportColorsToTex");
	assert.match(
		fs.readFileSync(back, "utf8"),
		/^% Written by the command Export Colors to TeX of DrawSlidesCode from drawSlidesCode\.colors of \.vscode\/settings\.json\.\n% The accent\.\n\\definecolor\{accent\}\{HTML\}\{004D80\}\n/
	);
	await settle();
	assert.deepEqual(standIn.state().executed.at(-1), ["showTextDocument", back]);
});

test("the command Normalize Section Files writes the section files out of the form of the editor after a confirmation, and leaves a file with unsaved changes as it is", async (t) => {
	if (!(await browserFor(t, browserStarts))) {
		return;
	}
	const folder = smallDeck({
		"sections/2-more.drawio.xml": drawing(page("more-1")),
	});
	const first = path.join(folder, "sections/1-start.drawio.xml");
	const second = path.join(folder, "sections/2-more.drawio.xml");
	const firstText = fs.readFileSync(first, "utf8");
	const secondText = fs.readFileSync(second, "utf8");

	resetState({ workspaceFolders: [folder], answers: { warning: [undefined] } });
	await runCommand("drawSlidesCode.normalizeSections");
	const question = messagesOf("warning").find((shown) => shown.modal);
	assert.equal(
		question.text,
		`Write 2 section files of ${path.basename(
			folder
		)} in the form that the editor writes?`
	);
	assert.match(
		question.detail,
		/^sections.1-start\.drawio\.xml, sections.2-more\.drawio\.xml\. The editor would write this form for each page at its first edit/
	);
	assert.deepEqual(question.buttons, ["Write"]);
	assert.equal(fs.readFileSync(first, "utf8"), firstText);

	resetState({
		workspaceFolders: [folder],
		textDocuments: [{ uri: Uri.file(second), isDirty: true }],
		answers: { warning: ["Write"] },
	});
	await runCommand("drawSlidesCode.normalizeSections");
	const written = fs.readFileSync(first, "utf8");
	assert.notEqual(written, firstText);
	assert.match(written, /^<mxfile host="65bd71144e">\n    <diagram id="title-1" name="title-1">\n/);
	assert.match(written, /value="Hello"/);
	assert.equal(fs.readFileSync(second, "utf8"), secondText);
	assert.match(
		loggedText(),
		/sections.2-more\.drawio\.xml has unsaved changes, so it stays as it is/
	);
	assert.match(
		lastMessageOf("error").text,
		/^1 section file of .* written in the form of the editor, with 1 warning in the output\.$/
	);

	resetState({ workspaceFolders: [folder], answers: { warning: ["Write"] } });
	await runCommand("drawSlidesCode.normalizeSections");
	assert.equal(
		lastMessageOf("information").text,
		`1 section file of ${path.basename(folder)} written in the form of the editor.`
	);
	assert.notEqual(fs.readFileSync(second, "utf8"), secondText);

	resetState({ workspaceFolders: [folder] });
	await runCommand("drawSlidesCode.normalizeSections");
	assert.equal(messagesOf("warning").length, 0);
	assert.equal(
		lastMessageOf("information").text,
		`Every section file of ${path.basename(folder)} is in the form of the editor.`
	);
});

test("the commands Split the Presentation into Slide Files and Join the Slide Files into Section Files change the files after a confirmation that names them, and refuse a file with unsaved changes", async () => {
	const folder = smallDeck();
	const name = path.basename(folder);
	const section = path.join(folder, "sections/1-start.drawio.xml");

	resetState({ workspaceFolders: [folder], answers: { warning: [undefined] } });
	await runCommand("drawSlidesCode.splitDeck");
	const question = messagesOf("warning").find((shown) => shown.modal);
	assert.equal(question.text, `Write 3 files and remove 1 of ${name}, to split it into slide files?`);
	assert.equal(
		question.detail,
		"write slides.deck.txt\nwrite slides/title.drawio.xml\nwrite slides/body.drawio.xml\nremove sections/1-start.drawio.xml"
	);
	assert.deepEqual(question.buttons, ["Write"]);
	assert.deepEqual(listFiles(folder), ["package.json", "sections/1-start.drawio.xml"]);

	resetState({
		workspaceFolders: [folder],
		textDocuments: [{ uri: Uri.file(section), isDirty: true }],
		answers: { warning: ["Write"] },
	});
	await runCommand("drawSlidesCode.splitDeck");
	assert.match(lastMessageOf("error").text, /^sections.1-start\.drawio\.xml of .* has unsaved changes, so Split the Presentation into Slide Files changes nothing/);
	assert.deepEqual(listFiles(folder), ["package.json", "sections/1-start.drawio.xml"]);

	resetState({ workspaceFolders: [folder], answers: { warning: ["Write"] } });
	await runCommand("drawSlidesCode.splitDeck");
	assert.equal(
		lastMessageOf("information").text,
		`Split the Presentation into Slide Files on ${name}: 3 files written and 1 removed.`
	);
	assert.deepEqual(listFiles(folder), ["package.json", "slides.deck.txt", "slides/body.drawio.xml", "slides/title.drawio.xml"]);
	assert.equal(fs.readFileSync(path.join(folder, "slides.deck.txt"), "utf8"), "# start\ntitle\nbody\n");

	resetState({ workspaceFolders: [folder], answers: { warning: ["Write"] } });
	await runCommand("drawSlidesCode.splitDeck");
	assert.match(lastMessageOf("error").text, /stopped: .* is a deck of slide files already/);

	resetState({ workspaceFolders: [folder], answers: { warning: ["Write"] } });
	await runCommand("drawSlidesCode.joinDeck");
	assert.deepEqual(listFiles(folder), ["package.json", "sections/1-start.drawio.xml"]);
	assert.match(fs.readFileSync(section, "utf8"), /value="Hello"/);
});

test("a build with a browser path that does not start offers the installation and the setting", async () => {
	const folder = smallDeck();
	resetState({
		workspaceFolders: [folder],
		settings: { "drawSlidesCode.browserPath": "/nowhere/chrome" },
		answers: { error: ["Set the Browser Path"] },
	});
	await runCommand("drawSlidesCode.buildDeckPdf");
	const stop = lastMessageOf("error");
	assert.match(
		stop.text,
		/^Build the PDF of the Presentation on .* stopped: the browser \/nowhere\/chrome did not start/
	);
	assert.deepEqual(stop.buttons, ["Install Chromium", "Set the Browser Path"]);
	await settle();
	assert.deepEqual(standIn.state().executed[0], [
		"workbench.action.openSettings",
		"drawSlidesCode.browserPath",
	]);
});

test("the check names the refused connections of a LanguageTool server that does not answer", async () => {
	// No process without root privileges listens on port 1, so no other test or program can take the
	// port before the check connects, as a port that a server held and closed allows.
	const port = 1;
	const folder = smallDeck({
		".vscode/settings.json": JSON.stringify({
			"drawSlidesCode.languageTool": `http://localhost:${port}`,
		}),
	});
	resetState({ workspaceFolders: [folder] });
	await runCommand("drawSlidesCode.checkDeck");
	const stop = lastMessageOf("error").text;
	assert.ok(
		stop.includes(
			`stopped: LanguageTool did not answer at http://localhost:${port} (connect ECONNREFUSED `
		),
		stop
	);
	assert.equal(standIn.state().progress[0].cancellable, true);
});

test("the build of the deck of the active drawing writes the HTML file with the links, the videos, the pages and the warnings of the deck", async (t) => {
	if (!(await browserFor(t, browserStarts))) {
		return;
	}
	const deck = fixtureCopy();
	const section = path.join(deck, "sections/2-results.drawio.xml");
	resetState({
		workspaceFolders: [emptyFolder(), path.dirname(deck)],
		activeTab: new TabInputCustom(Uri.file(section), "drawSlidesCode.textEditor"),
		answers: { information: ["Open HTML File"] },
	});
	await runCommand("drawSlidesCode.buildDeckHtml");
	assert.equal(messagesOf("workspaceFolderPick").length, 0);
	const [progress] = standIn.state().progress;
	assert.equal(progress.title, "Building the HTML file of deck");
	assert.equal(progress.cancellable, true);
	assert.ok(progress.reports.includes("export of the pages 10/10"));
	const expectedWarnings = fs
		.readFileSync(path.join(FIXTURE, "expected-warnings.txt"), "utf8")
		.split("\n")
		.filter(Boolean);
	const warnings = loggedText()
		.split("\n")
		.filter((line) => line.startsWith("warning: "));
	// The section files of the fixture are written by hand, so the check of their form warns of
	// each, before the warnings that the Python build gave as well.
	const formWarnings = warnings.filter((line) =>
		/^warning: sections.3-backup-slides|^warning: sections.[12]-/.test(line)
	);
	assert.deepEqual(
		formWarnings.map((line) => line.replace(/(\.drawio\.xml).*$/, "$1")),
		[
			"1-intro.drawio.xml",
			"2-results.drawio.xml",
			"3-backup-slides.drawio.xml",
		].map((name) => `warning: ${path.normalize(`sections/${name}`)}`)
	);
	assert.match(formWarnings[0], /is not in the form that the editor writes/);
	assert.match(
		formWarnings[1],
		/: the draw.io editor does not open the file: pg-res: Duplicate page ID$/
	);
	// A system without the sandbox of Chromium adds a warning of its own.
	assert.deepEqual(
		warnings.filter(
			(line) =>
				!/without the sandbox$/.test(line) && !formWarnings.includes(line)
		),
		expectedWarnings
	);
	const done = lastMessageOf("information");
	assert.equal(
		done.text,
		`${path.normalize("build/deck.html")} of deck written, with ${warnings.length} warnings in the output.`
	);
	assert.deepEqual(done.buttons, ["Open HTML File", "Show Output"]);
	assert.deepEqual(
		deckSummary(path.join(deck, "build/deck.html")),
		JSON.parse(fs.readFileSync(path.join(FIXTURE, "expected-deck.json"), "utf8"))
	);
	await settle();
	assert.deepEqual(standIn.state().opened, [path.join(deck, "build/deck.html")]);
});

test("a cancel stops a build at a page", async (t) => {
	if (!(await browserFor(t, browserStarts))) {
		return;
	}
	const deck = fixtureCopy();
	resetState({ workspaceFolders: [deck], cancelAfter: 3 });
	await runCommand("drawSlidesCode.buildDeckHtml");
	assert.equal(
		lastMessageOf("information").text,
		"Build the HTML File of the Presentation on deck was cancelled."
	);
	assert.ok(!fs.existsSync(path.join(deck, "build/deck.html")));
	assert.match(loggedText(), /the build was cancelled/);
});

test("a watch writes the HTML file again after a save, keeps other builds out, and stops", async (t) => {
	if (!(await browserFor(t, browserStarts))) {
		return;
	}
	const deck = fixtureCopy();
	resetState({ workspaceFolders: [deck] });
	await runCommand("drawSlidesCode.watchDeck");
	assert.match(
		lastMessageOf("information").text,
		/^Watching deck: the HTML file is written again after every save/
	);
	const [item] = standIn.state().statusBarItems;
	assert.equal(item.shown, true);
	assert.deepEqual(item.command.arguments, [deck]);
	const htmlWrites = () =>
		loggedText()
			.split("\n")
			.filter((line) => line.includes("deck.html written")).length;
	await until(() => htmlWrites() === 1);
	await runCommand("drawSlidesCode.buildDeck");
	assert.match(
		lastMessageOf("warning").text,
		/^deck is watched, so the command leaves it to the watch\./
	);
	const section = path.join(deck, "sections/1-intro.drawio.xml");
	const later = new Date(Date.now() + 2000);
	fs.utimesSync(section, later, later);
	await until(() => htmlWrites() === 2);
	assert.equal(item.texts.at(-1), "$(eye) deck");
	await runCommand("drawSlidesCode.stopWatchingDeck");
	await until(() => item.disposed);
	assert.match(loggedText(), /Watch the Presentation: .* stopped\n$/);
});
