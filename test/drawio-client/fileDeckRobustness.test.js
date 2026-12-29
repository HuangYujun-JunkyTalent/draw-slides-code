// The editor of a drawing of a deck with a settings file when that file does not read or holds a
// wrong value, when another deck or another program works on the same files, when a drawing is
// opened through a symbolic link, and when a setting that the page reads once changes.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const { folderWith, linked, page, drawing, extensionRoot } = require("../deck/deckHelpers");
const {
	Uri,
	resetWindow,
	editorWindow,
	writeOnDisk,
	until,
	settled,
	standIn,
	RED_CELL,
	settingsText,
	talk,
	colorsOf,
	sentColors,
} = require("./fileDeckHarness");

const BROKEN = '{ "slides": "sections" "x": 1 }';
const COLORS = "drawSlidesCode.colors";
const ACCENT = { [COLORS]: { accent: "#B30000" } };

/** The lines of the log that the extension wrote about its settings files, without the messages of draw.io. */
const logged = (part) =>
	standIn.state().log.filter((line) => line.includes(part) && !line.startsWith("vscode"));

/** The files of the outline that the editor received last. */
const outlineFiles = (editor) =>
	editor.sent("drawSlidesCodeDeckOutline").at(-1)?.outline.sections.map(({ file }) => file);

const editColor = (editor, edit) => editor.receive({ event: "drawSlidesCodeEditColor", ...edit });
const editStyle = (editor, edit) => editor.receive({ event: "drawSlidesCodeEditStyle", ...edit });

test("a change of drawSlidesCode.templates while the page of the drawing loads reaches the page", async (t) => {
	resetWindow();
	const deck = talk(settingsText({}));
	const editor = await editorWindow().open(deck.slides);
	t.after(editor.close);
	editor.init();
	assert.deepEqual(editor.settings().templates.map(({ name }) => name), ["slide-format.drawio.xml"]);
	// The new size of the slides loads the page again, which reads the templates first.
	const size = { "drawSlidesCode.slideSize": { width: 900, height: 500 } };
	writeOnDisk(deck.settings, settingsText(size));
	writeOnDisk(deck.settings, settingsText({ ...size, "drawSlidesCode.templates": [] }));
	await until(() => editor.settings().slideSize.width === 900);
	await settled();
	assert.deepEqual(editor.templateNames(), []);
	// A page that was not ready for the message gets the templates when it is.
	const count = editor.sent("drawSlidesCodeTemplates").length;
	editor.init();
	assert.deepEqual(editor.sent("drawSlidesCodeTemplates").slice(count).map(({ templates }) => templates), [[]]);
});

/** A cell that links to the style e1 of the deck. */
const STYLED_CELL =
	'<mxCell id="dot" parent="1" style="ellipse;strokeWidth=3;deckStyle=e1;" value="" vertex="1">' +
	'<mxGeometry width="10" height="10" as="geometry" /></mxCell>';

/** A deck talk whose settings file names the slides folder `sections`, with two section files of the ending. */
function sectionDeck(ending = ".drawslides.xml", values = ACCENT) {
	const folder = folderWith({
		"talk.drawslides.jsonc": settingsText({ slides: "sections", ...values }),
		[`sections/1-a${ending}`]: drawing(page("a-1", RED_CELL)),
		[`sections/2-b${ending}`]: drawing(page("b-1", RED_CELL)),
	});
	return {
		folder,
		settings: path.join(folder, "talk.drawslides.jsonc"),
		sections: ["1-a", "2-b"].map((name) => path.join(folder, "sections", name + ending)),
	};
}

for (const ending of [".drawslides.xml", ".drawio.xml"]) {
	test(`a section file *${ending} opened while the settings file does not read has its deck by the last good reading, and an edit is refused`, async (t) => {
		resetWindow();
		const deck = sectionDeck(ending);
		const window = editorWindow();
		const first = await window.open(deck.sections[0]);
		t.after(first.close);
		writeOnDisk(deck.settings, BROKEN);
		const second = await window.open(deck.sections[1]);
		t.after(second.close);
		second.init();
		assert.deepEqual(second.deckFolders(), [deck.folder]);
		assert.deepEqual(colorsOf(second.settings()), { accent: "#B30000" });
		assert.equal(logged("does not read").length, 1);
		assert.deepEqual(outlineFiles(second), ["1-a", "2-b"].map((name) => `sections/${name}${ending}`));
		editColor(second, { operation: "set", name: "accent", value: "#00AA00" });
		await until(() => standIn.messagesOf("warning").length === 1);
		assert.ok(standIn.lastMessageOf("warning").text.includes(deck.settings));
		assert.deepEqual(fs.readdirSync(path.join(deck.folder, "sections")).length, 2);
		assert.equal(fs.readFileSync(deck.settings, "utf8"), BROKEN);
	});
}

test("a drawing keeps its deck while the settings file of another name does not read, until a settings file in a nearer folder claims it", async (t) => {
	resetWindow();
	const deck = sectionDeck();
	const editor = await editorWindow().open(deck.sections[0]);
	t.after(editor.close);
	editor.init();
	writeOnDisk(deck.settings, BROKEN);
	await settled();
	assert.equal(editor.webview.pages.length, 1);
	assert.deepEqual(editor.deckFolders(), [deck.folder]);
	// Another settings file of the same folder does not take the drawing over.
	writeOnDisk(path.join(deck.folder, "other.drawslides.jsonc"), settingsText({}));
	await settled();
	assert.deepEqual(editor.deckFolders(), [deck.folder]);
	writeOnDisk(path.join(deck.folder, "sections/near.drawslides.jsonc"), settingsText({ slides: "1-a.drawslides.xml" }));
	await until(() => editor.deckFolders()[0] === path.join(deck.folder, "sections"));
});

test("the log names a settings file that never read once, for all the drawings below its folder, and once more after it broke again", async (t) => {
	resetWindow();
	const deck = sectionDeck();
	const text = fs.readFileSync(deck.settings, "utf8");
	fs.writeFileSync(deck.settings, BROKEN);
	const window = editorWindow();
	for (const section of deck.sections) {
		const editor = await window.open(section);
		t.after(editor.close);
	}
	assert.deepEqual(logged("does not read").map((line) => line.startsWith(deck.settings)), [true]);
	writeOnDisk(deck.settings, text);
	assert.equal(logged("does not read").length, 1);
	writeOnDisk(deck.settings, BROKEN);
	assert.equal(logged("does not read").length, 2);
});

test("the log names a settings file that does not read once when the folder of the deck is opened through a symbolic link", async (t) => {
	resetWindow();
	const deck = sectionDeck();
	const alias = path.join(folderWith({ "note.txt": "" }), "alias");
	if (!linked(t, deck.folder, alias, "junction")) {
		return;
	}
	fs.writeFileSync(deck.settings, BROKEN);
	const editor = await editorWindow().open(path.join(alias, "sections/1-a.drawslides.xml"));
	t.after(editor.close);
	assert.deepEqual(
		logged("does not read").map((line) => line.startsWith(path.join(alias, "talk.drawslides.jsonc"))),
		[true]
	);
});

test("a value of a wrong type in the settings file is left out with a line in the log, and the drawing opens", async () => {
	const cases = [
		["drawSlidesCode.presetColors", {}, "drawSlidesCode.presetColors holds {}, where a list was expected"],
		["drawSlidesCode.presetColors", null, "drawSlidesCode.presetColors holds null, where a list was expected"],
		["drawSlidesCode.presetColors", ["111111", 5], "drawSlidesCode.presetColors[1] holds 5, where a text was expected"],
		["drawSlidesCode.listStyles", { bulleted: "x" }, 'drawSlidesCode.listStyles.bulleted holds "x", where a list was expected'],
		["drawSlidesCode.listStyles", { bulleted: {} }, "drawSlidesCode.listStyles.bulleted holds {}, where a list was expected"],
		["drawSlidesCode.listMarkers", [["disc"]], 'drawSlidesCode.listMarkers[0] holds ["disc"], where a list of 2 items was expected'],
		["drawSlidesCode.colorNames", null, "drawSlidesCode.colorNames holds null, where an object was expected"],
		["drawSlidesCode.slideSize", { width: "800" }, 'drawSlidesCode.slideSize.width holds "800", where a number was expected'],
		["drawSlidesCode.templates", null, "drawSlidesCode.templates holds null, where a list was expected"],
		["drawSlidesCode.languageTool", 5, "drawSlidesCode.languageTool holds 5, where a text was expected"],
	];
	for (const [setting, value, line] of cases) {
		resetWindow();
		const deck = talk(settingsText({ [setting]: value, ...ACCENT }));
		const editor = await editorWindow().open(deck.slides);
		assert.deepEqual(colorsOf(editor.settings()), { accent: "#B30000" }, line);
		assert.deepEqual(editor.settings().slideSize, { width: 1920, height: 1080 });
		assert.equal(editor.settings().templates.length, 1);
		assert.deepEqual(logged(`${deck.settings}: ${line}`).length, 1, standIn.loggedText());
		editor.close();
	}
	const deck = talk(settingsText({ "drawSlidesCode.presetColors": ["111111", 5] }));
	const editor = await editorWindow().open(deck.slides);
	assert.deepEqual(editor.settings().presetColors, ["111111"]);
	editor.close();
});

test("a value of a wrong type saved together with a new slide size leaves the page with the new size and the outline", async (t) => {
	resetWindow();
	const deck = sectionDeck();
	const editor = await editorWindow().open(deck.sections[0]);
	t.after(editor.close);
	editor.init();
	const size = { slides: "sections", "drawSlidesCode.slideSize": { width: 1000, height: 500 } };
	writeOnDisk(deck.settings, settingsText({ ...size, "drawSlidesCode.presetColors": {} }));
	await until(() => editor.webview.pages.length === 2);
	writeOnDisk(deck.settings, settingsText(size));
	await settled();
	assert.deepEqual(editor.settings().slideSize, { width: 1000, height: 500 });
	editor.init();
	writeOnDisk(path.join(deck.folder, "sections/3-c.drawslides.xml"), drawing(page("c-1")));
	await until(() => outlineFiles(editor).length === 3);
});

test("a library of the settings file that does not load is left out with a line in the log, and draw.io receives its configuration", async (t) => {
	resetWindow();
	const deck = talk(
		settingsText({
			"drawSlidesCode.customLibraries": [
				{ entryId: "a", libName: "Number", file: 5 },
				{ entryId: "a", libName: "Missing", file: "none.xml" },
				{ entryId: "a", libName: "Nothing" },
				{ entryId: "a", libName: "Own", xml: "<mxlibrary>[]</mxlibrary>" },
			],
		})
	);
	const editor = await editorWindow().open(deck.slides);
	t.after(editor.close);
	const text = JSON.stringify(await editor.configuration());
	assert.match(text, /Own/);
	assert.doesNotMatch(text, /Number|Missing|Nothing/);
	for (const name of ["Number", "Missing", "Nothing"]) {
		assert.equal(logged(`The library "${name}" of drawSlidesCode.customLibraries does not load`).length, 1);
	}
});

test("Apply in the Configuration dialog keeps the user settings of the options that the dialog hid, also after the settings file dropped them", async (t) => {
	for (const [option, value] of [
		["presetColors", ["222222"]],
		["customColorSchemes", [[{ fill: "#222222" }]]],
		["colorNames", { 222222: "Dark" }],
	]) {
		const setting = `drawSlidesCode.${option}`;
		const state = resetWindow({ settings: { [setting]: value } });
		const deck = talk(settingsText({ [setting]: value }));
		const editor = await editorWindow().open(deck.slides);
		t.after(editor.close);
		const { config, excludedKeys } = (await editor.configuration()).configurationEditor;
		assert.ok(excludedKeys.includes(option));
		const apply = async () => {
			state.settingUpdates = [];
			editor.receive({ event: "configuration", config: { ...config, zoomWheel: true } });
			await until(() => state.settingUpdates.length > 0);
			await settled();
			return state.settingUpdates;
		};
		const expected = [{ key: "drawSlidesCode.config", value: { zoomWheel: true }, target: 1 }];
		assert.deepEqual(await apply(), expected);
		writeOnDisk(deck.settings, settingsText({}));
		assert.deepEqual(await apply(), expected);
	}
});

test("the page loads again when the settings file starts or stops to outrank an option of drawSlidesCode.config whose own setting keeps its value", async (t) => {
	resetWindow({ settings: { "drawSlidesCode.config": { simpleLabels: true } } });
	const deck = talk(settingsText({}));
	const editor = await editorWindow().open(deck.slides);
	t.after(editor.close);
	assert.equal((await editor.configuration()).simpleLabels, true);
	writeOnDisk(deck.settings, settingsText({ "drawSlidesCode.simpleLabels": false }));
	assert.equal(editor.webview.pages.length, 2);
	assert.equal((await editor.configuration()).simpleLabels, false);
	writeOnDisk(deck.settings, settingsText({}));
	assert.equal(editor.webview.pages.length, 3);
});

test("a new address of LanguageTool and a new plugin load the page of a file deck again, and a reload for another reason asks for no plugin again", async (t) => {
	resetWindow({ answers: { warning: [undefined, undefined, undefined] } });
	const values = { "drawSlidesCode.languageTool": "http://one:1" };
	const deck = talk(settingsText(values), { "own.js": "// own" });
	const editor = await editorWindow().open(deck.slides);
	t.after(editor.close);
	values["drawSlidesCode.languageTool"] = "http://two:2";
	writeOnDisk(deck.settings, settingsText(values));
	await until(() => editor.webview.pages.length === 2);
	assert.equal(editor.settings().languageTool, "http://two:2");
	assert.equal(standIn.messagesOf("warning").length, 0);
	values["drawSlidesCode.plugins"] = [{ file: "own.js" }];
	writeOnDisk(deck.settings, settingsText(values));
	await until(() => editor.webview.pages.length === 3);
	assert.equal(standIn.messagesOf("warning").length, 1);
	values["drawSlidesCode.slideSize"] = { width: 800, height: 600 };
	writeOnDisk(deck.settings, settingsText(values));
	await until(() => editor.webview.pages.length === 4);
	assert.equal(standIn.messagesOf("warning").length, 1);
});

test("a folder deck keeps its page after a new slide size and a new address of LanguageTool, and takes no template of the extension", async (t) => {
	resetWindow({ settings: { "drawSlidesCode.slides": true } });
	const folder = folderWith({ "package.json": "{}", "sections/1-a.drawio.xml": drawing(page("a-1")) });
	const editor = await editorWindow().open(path.join(folder, "sections/1-a.drawio.xml"));
	t.after(editor.close);
	assert.deepEqual(editor.deckFolders(), [folder]);
	assert.deepEqual(editor.settings().templates, []);
	standIn.changeConfiguration("drawSlidesCode.slideSize", { width: 640, height: 480 });
	standIn.changeConfiguration("drawSlidesCode.languageTool", "http://two:2");
	await settled();
	assert.equal(editor.webview.pages.length, 1);
	// The setting did reach the window, whose next editor has it.
	standIn.changeConfiguration("drawSlidesCode.simpleLabels", true);
	assert.equal(editor.webview.pages.length, 2);
	assert.deepEqual(editor.settings().slideSize, { width: 1920, height: 1080 });
});

test("a folder deck outside the workspace folders keeps the options of VS Code for its webview", async (t) => {
	resetWindow({ settings: { "drawSlidesCode.slides": true } });
	const folder = folderWith({ "package.json": "{}", "sections/1-a.drawio.xml": drawing(page("a-1")) });
	const editor = await editorWindow().open(path.join(folder, "sections/1-a.drawio.xml"));
	t.after(editor.close);
	assert.deepEqual(editor.webview.options, { enableScripts: true });
});

test("a text of the settings file ends no script of the page and reaches the plugins as written", async (t) => {
	resetWindow();
	const words = ["</script><script>window.taken = true</script>", "<!--", "$&", "$'", "$$additionalCode$$"];
	const deck = talk(settingsText({ words, "drawSlidesCode.languageTool": "</script>" }));
	const editor = await editorWindow().open(deck.slides);
	t.after(editor.close);
	assert.doesNotMatch(editor.webview.text, /<\/script|<!--/i);
	assert.deepEqual(editor.settings().words, words);
	assert.equal(editor.settings().languageTool, "</script>");
});

test("an edit in one deck leaves the templates that the settings file of another deck claims", async (t) => {
	resetWindow();
	const styles = { "drawSlidesCode.deckStyles": { ellipse: { e1: "strokeWidth=3;" } } };
	const cells = RED_CELL + STYLED_CELL;
	const folder = folderWith({
		"a.drawslides.xml": drawing(page("a-1", cells)),
		"a.drawslides.jsonc": settingsText({ ...ACCENT, ...styles }),
		"b.drawslides.xml": drawing(page("b-1", cells)),
		"b.drawslides.jsonc": settingsText({ ...ACCENT, ...styles }),
		"templates/t.drawslides.xml": drawing(page("t-1", cells)),
	});
	const read = (name) => fs.readFileSync(path.join(folder, name), "utf8");
	const template = read("templates/t.drawslides.xml");
	const window = editorWindow();
	const second = await window.open(path.join(folder, "b.drawslides.xml"));
	t.after(second.close);
	editColor(second, { operation: "set", name: "accent", value: "#00AA00" });
	editColor(second, { operation: "rename", name: "accent", newName: "main" });
	editStyle(second, { operation: "rename", kind: "ellipse", name: "e1", newName: "e2" });
	await until(() => /deckStyle=e2/.test(read("b.drawslides.xml")));
	assert.match(read("b.drawslides.xml"), /fillColor=#00AA00;deckFillColor=main;/);
	assert.equal(read("templates/t.drawslides.xml"), template);
	const first = await window.open(path.join(folder, "a.drawslides.xml"));
	t.after(first.close);
	editColor(first, { operation: "set", name: "accent", value: "#0000AA" });
	await until(() => /#0000AA/.test(read("templates/t.drawslides.xml")));
});

test("an edit of a style reaches the open drawings of its deck alone", async (t) => {
	resetWindow();
	const styles = settingsText({ "drawSlidesCode.deckStyles": { ellipse: { e1: "strokeWidth=3;" } }, slides: "." });
	const cells = drawing(page("a-1", STYLED_CELL));
	const folder = folderWith({
		"one/one.drawslides.jsonc": styles,
		"one/1-a.drawslides.xml": cells,
		"one/2-b.drawslides.xml": cells,
		"one/other.drawio": cells,
		"one/other.drawslides.jsonc": settingsText({ slides: "other.drawio" }),
	});
	const window = editorWindow();
	const [first, second, other] = await Promise.all(
		["1-a.drawslides.xml", "2-b.drawslides.xml", "other.drawio"].map((name) => window.open(path.join(folder, "one", name)))
	);
	[first, second, other].forEach((editor) => t.after(editor.close));
	assert.deepEqual(other.deckFolders(), first.deckFolders());
	editStyle(first, { operation: "rename", kind: "ellipse", name: "e1", newName: "e2" });
	await until(() => second.sent("drawSlidesCodeStyleUse").length === 1);
	assert.equal(first.sent("drawSlidesCodeStyleUse").length, 1);
	assert.equal(other.sent("drawSlidesCodeStyleUse").length, 0);
});

test("the first write of a style keeps the styles that VS Code gave the drawing", async (t) => {
	resetWindow({ settings: { "drawSlidesCode.deckStyles": { ellipse: { user: "strokeWidth=5;" } } } });
	const deck = talk(undefined);
	const editor = await editorWindow().open(deck.slides);
	t.after(editor.close);
	editStyle(editor, { operation: "set", kind: "ellipse", name: "e1", style: "strokeWidth=3;" });
	await until(() => fs.existsSync(deck.settings));
	assert.deepEqual(JSON.parse(fs.readFileSync(deck.settings, "utf8")), {
		"drawSlidesCode.deckStyles": { ellipse: { user: "strokeWidth=5;", e1: "strokeWidth=3;" } },
	});
});

test("a color that VS Code gives takes its uses in the other settings into the settings file with the edit", async (t) => {
	resetWindow({
		settings: {
			[COLORS]: { accent: "#B30000", user: "#111111" },
			"drawSlidesCode.listStyles": { bulleted: [{ indent: "26px", marker: "disc", color: "accent" }] },
			"drawSlidesCode.customColorSchemes": [[{ fill: "user" }]],
			"drawSlidesCode.deckStyles": { ellipse: { e1: "fillColor=#B30000;deckFillColor=accent;" } },
		},
	});
	const deck = talk(settingsText({ title: "Talk" }));
	const editor = await editorWindow().open(deck.slides);
	t.after(editor.close);
	editor.init();
	editColor(editor, { operation: "rename", name: "accent", newName: "main" });
	await until(() => sentColors(editor)?.main);
	const written = JSON.parse(fs.readFileSync(deck.settings, "utf8"));
	assert.deepEqual(written, {
		title: "Talk",
		[COLORS]: { main: "#B30000", user: "#111111" },
		"drawSlidesCode.listStyles": { bulleted: [{ indent: "26px", marker: "disc", color: "main" }] },
		"drawSlidesCode.deckStyles": { ellipse: { e1: "fillColor=#B30000;deckFillColor=main;" } },
	});
	assert.deepEqual(logged("does not define"), []);
});

test("Write takes the templates of the deck, also when the page loaded again or the drawing closed while the question was open", async () => {
	for (const change of ["none", "slide size", "close"]) {
		let answer;
		resetWindow({ answers: { information: [() => new Promise((resolve) => (answer = resolve))] } });
		const deck = talk(settingsText(ACCENT), { "templates/t.drawslides.xml": drawing(page("t-1", RED_CELL)) });
		const editor = await editorWindow().open(deck.slides);
		editor.init();
		const size = change === "slide size" ? { "drawSlidesCode.slideSize": { width: 800, height: 600 } } : {};
		writeOnDisk(deck.settings, settingsText({ [COLORS]: { accent: "#00AA00" }, ...size }));
		await until(() => answer);
		await settled();
		if (change === "close") {
			editor.close();
		}
		assert.match(standIn.lastMessageOf("information").text, /in 2 drawing files of the deck/);
		answer("Write");
		await settled();
		for (const file of [deck.slides, path.join(deck.folder, "templates/t.drawslides.xml")]) {
			assert.match(fs.readFileSync(file, "utf8"), /#00AA00/, `${change}: ${file}`);
		}
		editor.close();
	}
});

test("an edit after a change of the settings file by another program goes into the text on the disk, also when VS Code still holds the old text", async (t) => {
	resetWindow();
	const deck = talk(settingsText(ACCENT));
	const document = await standIn.vscode.workspace.openTextDocument(Uri.file(deck.settings));
	const editor = await editorWindow().open(deck.slides);
	t.after(editor.close);
	editor.init();
	writeOnDisk(deck.settings, settingsText({ title: "New", ...ACCENT }));
	editColor(editor, { operation: "set", name: "sky", value: "#0000FF" });
	editColor(editor, { operation: "set", name: "sea", value: "#0000AA" });
	await until(() => sentColors(editor)?.sea);
	assert.deepEqual(JSON.parse(fs.readFileSync(deck.settings, "utf8")), {
		title: "New",
		[COLORS]: { accent: "#B30000", sky: "#0000FF", sea: "#0000AA" },
	});
	assert.equal(document.isDirty, false);
	assert.deepEqual(standIn.messagesOf("warning", "error"), []);
});

test("an edit keeps the byte order mark of the settings file", async (t) => {
	resetWindow();
	const deck = talk("\uFEFF" + settingsText(ACCENT));
	const editor = await editorWindow().open(deck.slides);
	t.after(editor.close);
	editor.init();
	editColor(editor, { operation: "set", name: "sky", value: "#0000FF" });
	await until(() => sentColors(editor)?.sky);
	assert.match(fs.readFileSync(deck.settings, "utf8"), /^\uFEFF\{\n\t"drawSlidesCode\.colors": \{/);
});

test("a new value from the section Deck colors asks nothing while its drawing files are not written yet", async (t) => {
	let write;
	resetWindow({ answers: { applyEdit: [() => new Promise((resolve) => (write = resolve))] } });
	const deck = talk(settingsText(ACCENT));
	const editor = await editorWindow().open(deck.slides);
	t.after(editor.close);
	editor.init();
	editColor(editor, { operation: "set", name: "accent", value: "#00AA00" });
	await until(() => write);
	assert.deepEqual(sentColors(editor), { accent: "#00AA00" });
	assert.match(fs.readFileSync(deck.slides, "utf8"), /#B30000/);
	await settled();
	assert.deepEqual(standIn.messagesOf("information"), []);
	write(true);
	await until(() => /#00AA00/.test(fs.readFileSync(deck.slides, "utf8")));
	await settled();
	assert.deepEqual(standIn.messagesOf("information"), []);
});

test("a removal goes into the settings file as it is after the question", async (t) => {
	const styles = (names) => ({ "drawSlidesCode.deckStyles": { ellipse: Object.fromEntries(names.map((name) => [name, "strokeWidth=3;"])) } });
	const deck = talk(settingsText({ ...ACCENT, ...styles(["e1"]) }));
	const afterChange = (values) => () => {
		writeOnDisk(deck.settings, settingsText({ title: "New", ...values }));
		return "Delete";
	};
	resetWindow({
		answers: {
			warning: [
				afterChange({ [COLORS]: { accent: "#B30000", sky: "#0000FF" }, ...styles(["e1"]) }),
				afterChange({ [COLORS]: { sky: "#0000FF" }, ...styles(["e1", "e2"]) }),
			],
		},
	});
	const editor = await editorWindow().open(deck.slides);
	t.after(editor.close);
	editColor(editor, { operation: "remove", name: "accent" });
	await until(() => !/deckFillColor/.test(fs.readFileSync(deck.slides, "utf8")));
	const written = () => JSON.parse(fs.readFileSync(deck.settings, "utf8"));
	assert.deepEqual(written(), { title: "New", [COLORS]: { sky: "#0000FF" }, ...styles(["e1"]) });
	editStyle(editor, { operation: "remove", kind: "ellipse", name: "e1" });
	// The stand-in of VS Code writes the file in steps, so a reading in between finds it empty.
	await until(() => {
		const text = fs.readFileSync(deck.settings, "utf8");
		return text.includes("e2") && !text.includes("e1");
	});
	assert.deepEqual(written(), { title: "New", [COLORS]: { sky: "#0000FF" }, ...styles(["e2"]) });
});

test("a drawing of a deck receives the outline when it is opened through a symbolic link, and when the settings file names the slides through one", async (t) => {
	resetWindow();
	const deck = sectionDeck();
	const elsewhere = folderWith({ "a.txt": "" });
	const link = path.join(elsewhere, "1-a.drawslides.xml");
	fs.symlinkSync(deck.sections[0], link);
	const window = editorWindow();
	const linked = await window.open(link);
	t.after(linked.close);
	linked.init();
	assert.deepEqual(outlineFiles(linked), ["sections/1-a.drawslides.xml", "sections/2-b.drawslides.xml"]);
	assert.equal(linked.sent("drawSlidesCodeDeckOutline").at(-1).outline.currentFile, "sections/1-a.drawslides.xml");
	// A click on a row of the file reveals the editor that holds it.
	const other = await window.open(deck.sections[1]);
	t.after(other.close);
	other.receive({ event: "drawSlidesCodeOpenSlide", file: "sections/1-a.drawslides.xml", pageName: "a-1" });
	await until(() => linked.sent("drawSlidesCodeSelectPage").length === 1);

	fs.symlinkSync(path.join(deck.folder, "sections"), path.join(deck.folder, "alias"));
	writeOnDisk(deck.settings, settingsText({ slides: "alias", ...ACCENT }));
	const real = await window.open(deck.sections[0]);
	t.after(real.close);
	await until(() => (real.init(), outlineFiles(real)?.[0] === "alias/1-a.drawslides.xml"));
	assert.equal(real.sent("drawSlidesCodeDeckOutline").at(-1).outline.currentFile, "alias/1-a.drawslides.xml");
});

test("a drawing opened through a symbolic link follows a settings file that appears above its real place", async (t) => {
	resetWindow();
	const folder = folderWith({ "sections/a.drawio.xml": drawing(page("a-1")) });
	const link = path.join(folderWith({ "b.txt": "" }), "a.drawio.xml");
	fs.symlinkSync(path.join(folder, "sections/a.drawio.xml"), link);
	const editor = await editorWindow().open(link);
	t.after(editor.close);
	assert.deepEqual(editor.scripts(), []);
	writeOnDisk(path.join(folder, "talk.drawslides.jsonc"), settingsText({ slides: "sections" }));
	await until(() => editor.scripts().length > 0);
	assert.deepEqual(editor.deckFolders(), [folder]);
	assert.deepEqual(editor.webview.options.localResourceRoots.map((root) => root.fsPath), [extensionRoot, folder]);
});
