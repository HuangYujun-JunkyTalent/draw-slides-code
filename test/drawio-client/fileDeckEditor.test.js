// The editor of a drawing of a deck with a settings file, *.drawslides.jsonc: the deck and the
// settings that the page takes, the changes of the file that the editor follows, the writes of the
// Format panel, the folders that the webview reads, and what a folder deck and a plain drawing keep.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const { folderWith, page, drawing, extensionRoot } = require("../deck/deckHelpers");
const {
	Uri,
	Config,
	memento,
	resetWindow,
	editorWindow,
	writeOnDisk,
	deleteOnDisk,
	until,
	settled,
	standIn,
	RED_CELL,
	settingsText,
	talk,
	colorsOf,
	sentColors,
} = require("./fileDeckHarness");
const { loadTsModule } = require("../loadTsModule");

const { DrawioEditorService } = loadTsModule("DrawioEditorService.ts");

test("a drawing of a file deck loads the slide plugins without drawSlidesCode.slides, with the values of its settings file over those of VS Code", async (t) => {
	resetWindow({
		settings: {
			"drawSlidesCode.colors": { user: "#111111" },
			"drawSlidesCode.undoHistorySize": 33,
			"drawSlidesCode.languageTool": "http://user:1",
		},
	});
	const deck = talk(
		settingsText({
			words: ["antichain"],
			"drawSlidesCode.colors": { accent: "#B30000", 2024: "#000000" },
			"drawSlidesCode.slideSize": { width: 1280 },
			"drawSlidesCode.languageTool": "http://deck:2",
		})
	);
	const editor = await editorWindow().open(deck.slides);
	t.after(editor.close);
	assert.deepEqual(editor.deckFolders(), [deck.folder]);
	const settings = editor.settings();
	// The value of the file replaces that of VS Code whole.
	assert.deepEqual(colorsOf(settings), { accent: "#B30000" });
	// An object of the file takes the missing keys from the default of the manifest.
	assert.deepEqual(settings.slideSize, { width: 1280, height: 1080 });
	assert.equal(settings.languageTool, "http://deck:2");
	assert.deepEqual(settings.words, ["antichain"]);
	// VS Code gives a setting that the file leaves out.
	assert.equal(settings.undoHistorySize, 33);
	assert.ok(editor.scripts().length > 20);
});

test("a *.drawslides.xml without a settings file is a deck of its own, and a plain drawing loads no slide plugin and reads the settings of VS Code", async (t) => {
	resetWindow({ settings: { "drawSlidesCode.colors": { user: "#111111" } } });
	const deck = talk(undefined, { "plain.drawio.xml": drawing(page("a-1")) });
	const window = editorWindow();
	const slides = await window.open(deck.slides);
	t.after(slides.close);
	assert.deepEqual(colorsOf(slides.settings()), { user: "#111111" });
	const plain = await window.open(path.join(deck.folder, "plain.drawio.xml"));
	t.after(plain.close);
	assert.deepEqual(plain.scripts(), []);
	assert.deepEqual(plain.webview.options, { enableScripts: true });
	// A drawing outside the disk has no settings file.
	const remote = await window.open(new Uri("vscode-vfs", deck.slides));
	t.after(remote.close);
	assert.deepEqual(remote.scripts(), []);
});

test("a change of the settings file by another program, a save of its document and its deletion reach the page without a reload, and a file that does not read keeps the last values", async (t) => {
	const state = resetWindow();
	const deck = talk(settingsText({ "drawSlidesCode.colors": { accent: "#B30000" } }));
	const editor = await editorWindow().open(deck.slides);
	t.after(editor.close);
	editor.init();
	writeOnDisk(deck.settings, settingsText({ "drawSlidesCode.colors": { accent: "#00AA00" }, words: ["poset"] }));
	assert.deepEqual(sentColors(editor), { accent: "#00AA00" });
	assert.deepEqual(editor.sent("drawSlidesCodeSettings").at(-1).settings.words, ["poset"]);

	const document = await standIn.vscode.workspace.openTextDocument(Uri.file(deck.settings));
	document.text = settingsText({ "drawSlidesCode.colors": { accent: "#0000AA" } });
	await document.save();
	assert.deepEqual(sentColors(editor), { accent: "#0000AA" });

	const messages = editor.sent("drawSlidesCodeSettings").length;
	writeOnDisk(deck.settings, '{ "drawSlidesCode.colors": {');
	writeOnDisk(deck.settings, '{ "drawSlidesCode.colors": {');
	assert.equal(editor.sent("drawSlidesCodeSettings").length, messages);
	assert.deepEqual(editor.deckFolders(), [deck.folder]);
	const problems = state.log.filter((line) => line.includes("talk.drawslides.jsonc") && !line.startsWith("vscode"));
	assert.equal(problems.length, 1, problems.join(""));

	deleteOnDisk(deck.settings);
	assert.deepEqual(sentColors(editor), {});
	await settled();
	assert.equal(editor.webview.pages.length, 1);
});

test("an unknown key of the settings file gives one line in the log for all the drawings of the deck", async (t) => {
	const state = resetWindow();
	const deck = talk(settingsText({ colours: 1, slides: "sections" }), {
		"sections/1-a.drawslides.xml": drawing(page("a-1")),
		"sections/2-b.drawslides.xml": drawing(page("b-1")),
	});
	const window = editorWindow();
	for (const name of ["1-a", "2-b"]) {
		const editor = await window.open(path.join(deck.folder, `sections/${name}.drawslides.xml`));
		t.after(editor.close);
		assert.deepEqual(editor.deckFolders(), [deck.folder]);
	}
	assert.equal(state.log.filter((line) => line.includes("colours")).length, 1);
});

test("a settings file that appears and claims an open plain drawing gives it the page of a slide, and its deletion takes the page back", async (t) => {
	resetWindow();
	const folder = folderWith({ "deck/a.drawio.xml": drawing(page("a-1")) });
	const file = path.join(folder, "deck/a.drawio.xml");
	const settings = path.join(folder, "talk.drawslides.jsonc");
	const editor = await editorWindow().open(file);
	t.after(editor.close);
	assert.deepEqual(editor.scripts(), []);
	assert.deepEqual(editor.webview.options, { enableScripts: true });
	writeOnDisk(settings, settingsText({ slides: "deck", "drawSlidesCode.colors": { accent: "#B30000" } }));
	await until(() => editor.scripts().length > 0);
	assert.deepEqual(editor.deckFolders(), [folder]);
	assert.deepEqual(colorsOf(editor.settings()), { accent: "#B30000" });
	assert.deepEqual(
		editor.webview.options.localResourceRoots.map((root) => root.fsPath),
		[extensionRoot, folder]
	);
	editor.init();
	assert.equal(editor.sent("drawSlidesCodeDeckOutline").at(-1).outline.currentFile, "deck/a.drawio.xml");
	deleteOnDisk(settings);
	await until(() => editor.scripts().length === 0);
	assert.deepEqual(editor.webview.options, { enableScripts: true });
});

test("a new slide size of the settings file loads the page again, and the same change in VS Code leaves the page of a folder deck", async (t) => {
	resetWindow({ settings: { "drawSlidesCode.slides": true } });
	const deck = talk(settingsText({}));
	const folder = folderWith({
		"package.json": "{}",
		"sections/1-a.drawio.xml": drawing(page("a-1")),
	});
	const window = editorWindow();
	const editor = await window.open(deck.slides);
	t.after(editor.close);
	const ofFolder = await window.open(path.join(folder, "sections/1-a.drawio.xml"));
	t.after(ofFolder.close);
	assert.deepEqual(ofFolder.deckFolders(), [folder]);
	writeOnDisk(deck.settings, settingsText({ "drawSlidesCode.slideSize": { width: 800, height: 600 } }));
	await until(() => editor.webview.pages.length === 2);
	assert.deepEqual(editor.settings().slideSize, { width: 800, height: 600 });
	standIn.changeConfiguration("drawSlidesCode.slideSize", { width: 640, height: 480 });
	await settled();
	assert.equal(ofFolder.webview.pages.length, 1);
	assert.equal(editor.webview.pages.length, 2);
});

test("an edit of the Format panel writes the settings file, keeps its comments and its line ends, and the next edit reads the edit before it", async (t) => {
	resetWindow();
	const text = [
		"{",
		"\t// The title of the talk.",
		'\t"title": "My talk",',
		'\t"drawSlidesCode.colors": {',
		"\t\t// The main color.",
		'\t\t"accent": "#B30000"',
		"\t}",
		"}",
		"",
	].join("\r\n");
	const deck = talk(text);
	const editor = await editorWindow().open(deck.slides);
	t.after(editor.close);
	editor.init();
	editor.receive({ event: "drawSlidesCodeEditColor", operation: "set", name: "blue", value: "#0000FF" });
	editor.receive({ event: "drawSlidesCodeEditColor", operation: "rename", name: "blue", newName: "sky" });
	editor.receive({ event: "drawSlidesCodeEditColor", operation: "set", name: "accent", value: "#00AA00" });
	await until(() => sentColors(editor)?.accent === "#00AA00" && fs.readFileSync(deck.slides, "utf8").includes("#00AA00"));
	assert.deepEqual(sentColors(editor), { accent: "#00AA00", sky: "#0000FF" });
	const written = fs.readFileSync(deck.settings, "utf8");
	assert.match(written, /\/\/ The title of the talk\.\r\n\t"title": "My talk",\r\n/);
	assert.match(written, /\t\t\/\/ The main color\.\r\n\t\t"accent": "#00AA00",\r\n/);
	assert.match(written, /"sky": "#0000FF"/);
	assert.equal(written.replace(/\r\n/g, "").includes("\n"), false);
	assert.match(fs.readFileSync(deck.slides, "utf8"), /fillColor=#00AA00;deckFillColor=accent;/);
	// The section wrote the new value itself, so no question follows it.
	await settled();
	assert.deepEqual(standIn.messagesOf("information", "warning", "error"), []);

	editor.receive({
		event: "drawSlidesCodeEditStyle",
		operation: "set",
		kind: "ellipse",
		name: "ellipse1",
		style: "strokeWidth=3;",
	});
	await until(() => editor.sent("drawSlidesCodeSettings").at(-1).settings.styles.length === 1);
	assert.match(fs.readFileSync(deck.settings, "utf8"), /"drawSlidesCode\.deckStyles": \{/);
	assert.equal(editor.webview.pages.length, 1);
});

test("the first edit creates a missing settings file, with the colors that VS Code gave the drawing", async (t) => {
	resetWindow({ settings: { "drawSlidesCode.colors": { user: "#111111" } } });
	const deck = talk(undefined);
	const editor = await editorWindow().open(deck.slides);
	t.after(editor.close);
	editor.init();
	editor.receive({ event: "drawSlidesCodeEditColor", operation: "set", name: "accent", value: "#B30000" });
	await until(() => sentColors(editor)?.accent);
	assert.equal(
		fs.readFileSync(deck.settings, "utf8"),
		[
			"{",
			'  "drawSlidesCode.colors": {',
			'    "user": "#111111",',
			'    "accent": "#B30000"',
			"  }",
			"}",
			"",
		].join("\n")
	);
	assert.deepEqual(sentColors(editor), { user: "#111111", accent: "#B30000" });
});

test("a color and a style sent at once both reach a settings file that the first of them creates", async (t) => {
	resetWindow();
	const deck = talk(undefined);
	const editor = await editorWindow().open(deck.slides);
	t.after(editor.close);
	editor.receive({ event: "drawSlidesCodeEditColor", operation: "set", name: "accent", value: "#B30000" });
	editor.receive({ event: "drawSlidesCodeEditStyle", operation: "set", kind: "ellipse", name: "e1", style: "strokeWidth=3;" });
	const written = () => fs.existsSync(deck.settings) && fs.readFileSync(deck.settings, "utf8");
	await until(() => written() && written().includes("e1"));
	assert.deepEqual(JSON.parse(written()), {
		"drawSlidesCode.colors": { accent: "#B30000" },
		"drawSlidesCode.deckStyles": { ellipse: { e1: "strokeWidth=3;" } },
	});
	assert.deepEqual(standIn.messagesOf("warning", "error"), []);
});

test("an edit leaves a settings file that does not read as it is", async (t) => {
	resetWindow({ settings: { "drawSlidesCode.colors": { user: "#111111" } } });
	for (const text of ['{ "drawSlidesCode.colors": {', "[1]", '{ "title": "x" "y" }']) {
		const deck = talk(text);
		const editor = await editorWindow().open(deck.slides);
		t.after(editor.close);
		const shown = standIn.messagesOf("warning").length;
		editor.receive({ event: "drawSlidesCodeEditColor", operation: "set", name: "accent", value: "#B30000" });
		await until(() => standIn.messagesOf("warning").length > shown);
		assert.equal(fs.readFileSync(deck.settings, "utf8"), text);
		assert.ok(standIn.lastMessageOf("warning").text.includes(deck.settings), standIn.lastMessageOf("warning").text);
	}
});

test("an edit is refused while the settings file has unsaved changes", async (t) => {
	resetWindow();
	const text = settingsText({ "drawSlidesCode.colors": { accent: "#B30000" } });
	const deck = talk(text);
	const document = await standIn.vscode.workspace.openTextDocument(Uri.file(deck.settings));
	document.isDirty = true;
	const editor = await editorWindow().open(deck.slides);
	t.after(editor.close);
	editor.receive({ event: "drawSlidesCodeEditColor", operation: "set", name: "accent", value: "#00AA00" });
	editor.receive({ event: "drawSlidesCodeEditStyle", operation: "set", kind: "ellipse", name: "e1", style: "strokeWidth=3;" });
	await until(() => standIn.messagesOf("warning").length === 2);
	assert.deepEqual(standIn.messagesOf("warning").map(({ text }) => text).sort(), [
		`${deck.settings} has changes that are not saved, so drawSlidesCode.colors stays as it is.`,
		`${deck.settings} has changes that are not saved, so drawSlidesCode.deckStyles stays as it is.`,
	]);
	assert.equal(fs.readFileSync(deck.settings, "utf8"), text);
	assert.match(fs.readFileSync(deck.slides, "utf8"), /fillColor=#B30000/);
});

test("a new value typed in the settings file asks once, and Write writes it into the linked shapes of that deck alone", async (t) => {
	resetWindow({ answers: { information: ["Write"] } });
	const text = settingsText({ "drawSlidesCode.colors": { accent: "#B30000" } });
	const deck = talk(text, {
		"other.drawslides.xml": drawing(page("other-1", RED_CELL)),
		"other.drawslides.jsonc": text,
	});
	const other = path.join(deck.folder, "other.drawslides.xml");
	const window = editorWindow();
	const editor = await window.open(deck.slides);
	t.after(editor.close);
	const otherEditor = await window.open(other);
	t.after(otherEditor.close);
	otherEditor.init();
	writeOnDisk(deck.settings, settingsText({ "drawSlidesCode.colors": { accent: "#00AA00" } }));
	await until(() => fs.readFileSync(deck.slides, "utf8").includes("#00AA00"));
	assert.equal(standIn.messagesOf("information").length, 1);
	assert.match(standIn.lastMessageOf("information").text, /accent a new value\. .* in 1 drawing file of the deck/);
	assert.match(fs.readFileSync(other, "utf8"), /fillColor=#B30000/);
	assert.equal(sentColors(otherEditor), undefined);
});

test("two decks of one folder keep their outlines, their colors and their styles apart", async (t) => {
	resetWindow();
	const deck = talk(settingsText({ "drawSlidesCode.colors": { accent: "#B30000" } }), {
		"other.drawslides.xml": drawing(page("other-1")),
		"other.drawslides.jsonc": settingsText({ "drawSlidesCode.colors": { accent: "#0000FF" } }),
	});
	const window = editorWindow();
	const first = await window.open(deck.slides);
	t.after(first.close);
	const second = await window.open(path.join(deck.folder, "other.drawslides.xml"));
	t.after(second.close);
	first.init();
	second.init();
	const outlineOf = (editor) => editor.sent("drawSlidesCodeDeckOutline").at(-1).outline;
	assert.deepEqual(outlineOf(first).sections.map(({ file }) => file), ["talk.drawslides.xml"]);
	assert.deepEqual(outlineOf(second).sections.map(({ file }) => file), ["other.drawslides.xml"]);
	assert.deepEqual(colorsOf(first.settings()), { accent: "#B30000" });
	assert.deepEqual(colorsOf(second.settings()), { accent: "#0000FF" });
	first.receive({ event: "drawSlidesCodeEditStyle", operation: "set", kind: "ellipse", name: "e1", style: "strokeWidth=3;" });
	await until(() => first.sent("drawSlidesCodeSettings").length === 1);
	await settled();
	assert.equal(second.sent("drawSlidesCodeSettings").length, 0);
	assert.equal(second.sent("drawSlidesCodeStyleUse").length, 0);
});

test("the outline follows the settings file from a slide file to a slides folder and the section files there", async (t) => {
	resetWindow();
	const folder = folderWith({
		"talk.drawslides.jsonc": settingsText({ slides: "1-a.drawslides.xml" }),
		"1-a.drawslides.xml": drawing(page("a-1")),
		"2-b.drawslides.xml": drawing(page("b-1")),
	});
	const editor = await editorWindow().open(path.join(folder, "1-a.drawslides.xml"));
	t.after(editor.close);
	editor.init();
	const files = () =>
		editor.sent("drawSlidesCodeDeckOutline").at(-1).outline.sections.map(({ file }) => file);
	assert.deepEqual(files(), ["1-a.drawslides.xml"]);
	writeOnDisk(path.join(folder, "talk.drawslides.jsonc"), settingsText({ slides: "." }));
	await until(() => files().length === 2);
	assert.deepEqual(files(), ["1-a.drawslides.xml", "2-b.drawslides.xml"]);
	writeOnDisk(path.join(folder, "3-c.drawslides.xml"), drawing(page("c-1")));
	await until(() => files().length === 3);
	assert.equal(editor.webview.pages.length, 1);
});

test("Insert slide offers the pages of the template of the extension to a deck without a template, and those of the deck otherwise", async (t) => {
	resetWindow();
	const deck = talk(settingsText({}));
	const editor = await editorWindow().open(deck.slides);
	t.after(editor.close);
	editor.init();
	assert.deepEqual(editor.settings().templates.map(({ name }) => name), ["slide-format.drawio.xml"]);
	assert.ok(editor.settings().templates[0].pages.length > 5);
	fs.mkdirSync(path.join(deck.folder, "templates"));
	writeOnDisk(path.join(deck.folder, "templates/own.drawslides.xml"), drawing(page("layout-1")));
	const names = () => editor.sent("drawSlidesCodeTemplates").at(-1)?.templates.map(({ name }) => name);
	await until(() => names()?.[0] === "own.drawslides.xml");
	writeOnDisk(deck.settings, settingsText({ "drawSlidesCode.templates": [] }));
	await until(() => names()?.length === 0);
	assert.equal(editor.webview.pages.length, 1);
});

test("an untrusted window loads no slide plugin and neither the plugins nor the libraries of the settings file, until the user trusts it", async (t) => {
	resetWindow({ trusted: false, answers: { warning: [{ action: async () => {} }] } });
	const deck = talk(
		settingsText({
			"drawSlidesCode.colorNames": { B30000: "Red" },
			"drawSlidesCode.customLibraries": [{ entryId: "x", libName: "Own", xml: "<mxlibrary>[]</mxlibrary>" }],
			"drawSlidesCode.plugins": [{ file: "own.js" }],
		}),
		{ "own.js": "// own" }
	);
	const editor = await editorWindow().open(deck.slides);
	t.after(editor.close);
	assert.deepEqual(editor.scripts(), []);
	assert.deepEqual(editor.webview.options, { enableScripts: true });
	assert.equal(standIn.messagesOf("warning").length, 0);
	const configuration = async () => JSON.stringify(await editor.configuration());
	assert.doesNotMatch(await configuration(), /Own/);
	assert.match(await configuration(), /"colorNames":\{"B30000":"Red"\}/);
	standIn.grantTrust();
	await until(() => editor.scripts().length > 0);
	assert.deepEqual(editor.deckFolders(), [deck.folder]);
	assert.equal(standIn.messagesOf("warning").length, 1);
	assert.match(standIn.lastMessageOf("warning").text, /own\.js/);
	assert.match(await configuration(), /Own/);
});

test("the webview reads the deck folder of a file deck outside the workspace folders, and keeps the options of VS Code inside them", async (t) => {
	const deck = talk(settingsText({ slides: "sections" }), {
		"sections/1-a.drawslides.xml": drawing(page("a-1")),
	});
	const file = path.join(deck.folder, "sections/1-a.drawslides.xml");
	const rootsIn = async (workspaceFolders) => {
		resetWindow({ workspaceFolders });
		const editor = await editorWindow().open(file);
		t.after(editor.close);
		return editor.webview.options.localResourceRoots?.map((root) => root.fsPath);
	};
	const sections = path.join(deck.folder, "sections");
	assert.deepEqual(await rootsIn([]), [extensionRoot, deck.folder]);
	assert.deepEqual(await rootsIn([sections]), [sections, extensionRoot, deck.folder]);
	assert.equal(await rootsIn([deck.folder]), undefined);
	assert.equal(await rootsIn([path.dirname(deck.folder)]), undefined);
});

test("a setting of the settings file outranks the same option of drawSlidesCode.config in the configuration of draw.io", async (t) => {
	resetWindow({
		settings: {
			"drawSlidesCode.config": { customFonts: ["User"], defaultEdgeStyle: { rounded: "1" }, zoomWheel: true },
		},
	});
	const deck = talk(settingsText({ "drawSlidesCode.customFonts": ["Deck"] }));
	const window = editorWindow();
	const editor = await window.open(deck.slides);
	t.after(editor.close);
	const config = await editor.configuration();
	assert.deepEqual(config.customFonts, ["Deck"]);
	assert.deepEqual(config.defaultEdgeStyle, { rounded: "1" });
	assert.equal(config.zoomWheel, true);
	writeOnDisk(deck.settings, settingsText({ "drawSlidesCode.defaultEdgeStyle": { rounded: "0" } }));
	assert.equal(editor.webview.pages.length, 2);
	const changed = await editor.configuration();
	assert.deepEqual(changed.customFonts, ["User"]);
	assert.deepEqual(changed.defaultEdgeStyle, { rounded: "0" });
});

test("the editor of an export takes the settings of the deck and follows no change", async (t) => {
	resetWindow();
	const deck = talk(settingsText({ "drawSlidesCode.colors": { accent: "#B30000" } }));
	const editor = await editorWindow().open(deck.slides, { isReadOnly: false, isExport: true });
	t.after(editor.close);
	assert.deepEqual(colorsOf(editor.settings()), { accent: "#B30000" });
	writeOnDisk(deck.settings, settingsText({ "drawSlidesCode.slideSize": { width: 800, height: 600 } }));
	await settled();
	assert.equal(editor.webview.pages.length, 1);
});

test("a closed editor leaves no watcher and no listener behind", async () => {
	const state = resetWindow();
	const deck = talk(settingsText({}));
	const editor = await editorWindow().open(deck.slides);
	assert.ok(state.watchers.some(({ disposed }) => !disposed));
	editor.close();
	assert.deepEqual(state.watchers.filter(({ disposed }) => !disposed).map(({ pattern }) => pattern), []);
	assert.deepEqual(state.documentListeners, { save: [], close: [], change: [] });
	assert.deepEqual(state.trustListeners, []);
});

test("the context key of the button of the settings holds the open drawings of decks", async () => {
	const state = resetWindow();
	const deck = talk(settingsText({ slides: "all.drawio" }), {
		"all.drawio": drawing(page("a-1")),
		"figure.drawio.xml": drawing(page("f-1")),
	});
	const [slide, figure] = ["all.drawio", "figure.drawio.xml"].map((file) => path.join(deck.folder, file));
	const config = new Config(memento);
	const service = new DrawioEditorService(config, undefined);
	const last = () =>
		state.executed.filter(([command, key]) => command === "setContext" && key === "drawSlidesCode.deckDrawings").at(-1)[2];
	assert.deepEqual([...last()], []);
	const editorOf = (file) => ({ uri: Uri.file(file), isActive: false, config: config.getDiagramConfig(Uri.file(file)) });
	const editor = editorOf(slide);
	service.openedEditors.add(editor);
	service.openedEditors.add(editorOf(figure));
	assert.deepEqual([...last()], [slide]);
	// The settings file that takes another drawing moves the button.
	writeOnDisk(deck.settings, settingsText({ slides: "figure.drawio.xml" }));
	await until(() => last()[0] === figure);
	assert.deepEqual([...last()], [figure]);
	service.dispose();
});

test("an export of a *.drawslides.xml takes the name of the deck with the ending of the format", async () => {
	resetWindow();
	const deck = talk(undefined, { "talk.svg": "<svg/>" });
	const service = new DrawioEditorService(new Config(memento), undefined);
	await assert.rejects(service.exportFile({ source: Uri.file(deck.slides), format: "svg" }), /talk\.svg" already exists/);
	service.dispose();
});
