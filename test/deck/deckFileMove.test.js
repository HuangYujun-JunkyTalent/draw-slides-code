const assert = require("node:assert/strict");
const childProcess = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const { loadTsModule } = require("../loadTsModule");
const { extensionRoot, folderWith, pathIn, linked, page, drawing } = require("./deckHelpers");
const { startBrowser, browserFor } = require("./testBrowser");

const move = loadTsModule("deck/deckFileMove.ts");
const { movedSettingsText } = loadTsModule("deck/movedSettings.ts");
const reference = loadTsModule("deck/deckReference.ts");
const settings = loadTsModule("deck/deckSettings.ts");
const { runCommandLine, ExitStatus } = loadTsModule("deck/commandLine.ts");

/** Whether a headless browser starts on this machine, which the builds below need. */
const browserStarts = startBrowser({ keep: false });

const plain = (value) => JSON.parse(JSON.stringify(value));

/** Runs the command line on the arguments, and returns its exit status and what it printed. */
async function run(...args) {
	const out = [];
	const err = [];
	const status = await runCommandLine(
		args,
		{},
		extensionRoot,
		{ out: (line) => out.push(line), err: (line) => err.push(line) },
		new AbortController().signal
	);
	return { status, out, err };
}

/** The texts of the files below the folder, by their paths with "/". */
function textsOf(folder) {
	return Object.fromEntries(
		fs
			.readdirSync(folder, { recursive: true, withFileTypes: true })
			.filter((entry) => entry.isFile())
			.map((entry) => path.join(entry.parentPath, entry.name))
			.sort()
			.map((file) => [
				path.relative(folder, file).split(path.sep).join("/"),
				fs.readFileSync(file, "utf8"),
			])
	);
}

const shape = (color) =>
	`<mxCell id="s" parent="1" style="fillColor=#000000;deckFillColor=${color};" vertex="1"><mxGeometry x="10" y="200" width="100" height="80" as="geometry" /></mxCell>`;
const list =
	'<mxCell id="l" parent="1" style="text;html=1;" value="&lt;ul&gt;&lt;li&gt;one&lt;/li&gt;&lt;/ul&gt;" vertex="1"><mxGeometry x="10" y="10" width="400" height="80" as="geometry" /></mxCell>';

const SETTINGS = `{
  // Written by hand.
  "workbench.colorTheme": "Dark", // the theme
  "drawSlidesCode.slides": true,

  // The colors of the group.
  "drawSlidesCode.colors": {
    "accent": "#B30000" // red
  }, // all of them
  "files.associations": { "*.drawio.xml": "drawio" },
  /* The layouts of
     the group. */
  "drawSlidesCode.templates": [
    // ours
    "\${workspaceFolder}/layouts/*.drawio.xml",
    "tpl/one.drawio.xml"
  ],
  "drawSlidesCode.listStyles": { "itemGap": "9px" }
  // the end
}
`;

/** A folder deck whose \`config\` names its slides folder, with templates in two folders and a file of words. */
function folderDeck(files = {}) {
	return folderWith({
		"package.json": JSON.stringify({
			config: { title: "A talk", "slides-dir": "parts" },
			scripts: { outline: "node drawslidescode.cjs outline" },
		}),
		".vscode/settings.json": SETTINGS,
		"language-check-words.txt": "# Names\r\nZürich\r\n\r\n\r\nantichain\r\n",
		"parts/1-start.drawio.xml": drawing(
			page("title-1", shape("accent")),
			page("list-1", list)
		),
		"parts/10-end.drawio.xml": drawing(page("thanks-1")),
		"layouts/a.drawio.xml": drawing(page("layout-1")),
		"tpl/one.drawio.xml": drawing(page("one-1")),
		"tpl/other.drawio.xml": drawing(page("other-1")),
		...files,
	});
}

const nameOf = (folder) => move.deckNameOfFolder(folder);

test("to-deck-file writes the settings file with the comments of the moved settings, and leaves every other file as it is", async () => {
	const folder = folderDeck();
	const before = textsOf(folder);
	const { status, out, err } = await run("to-deck-file", folder);
	assert.equal(status, ExitStatus.DONE, err.join("\n"));
	assert.deepEqual(err, []);
	const name = `${nameOf(folder)}.drawslides.jsonc`;
	const { [name]: written, ...others } = textsOf(folder);
	assert.deepEqual(others, before);
	assert.equal(
		written,
		`{
  "title": "A talk",
  "slides": "parts",
  "words": [
    // Names
    "Zürich",

    "antichain"
  ],

  // The colors of the group.
  "drawSlidesCode.colors": {
    "accent": "#B30000" // red
  }, // all of them
  /* The layouts of
     the group. */
  "drawSlidesCode.templates": [
    // ours
    "\${workspaceFolder}/layouts/*.drawio.xml",
    "tpl/one.drawio.xml"
  ],
  "drawSlidesCode.listStyles": { "itemGap": "9px" }
  // the end
}
`
	);
	for (const key of [
		"workbench.colorTheme",
		"drawSlidesCode.slides",
		"files.associations",
	]) {
		assert.ok(
			out.some((line) => line.startsWith(`${key} stays in .vscode/settings.json: `)),
			key
		);
	}
	assert.ok(
		out.some((line) =>
			/^tpl\/other\.drawio\.xml is no slide file and no template of .* Keep package\.json, \.vscode\/settings\.json, language-check-words\.txt for it, or name it in/.test(line)
		),
		out.join("\n")
	);
});

test("to-deck-file --rename gives the slides and the templates the ending of the slides, with their content as it was, and the settings name them", async () => {
	const folder = folderDeck();
	fs.rmSync(path.join(folder, "tpl/other.drawio.xml"));
	const before = textsOf(folder);
	const { status, out, err } = await run(
		"to-deck-file",
		folder,
		"--rename",
		"--name",
		"talk.drawslides.jsonc"
	);
	assert.equal(status, ExitStatus.DONE, err.join("\n"));
	const { "talk.drawslides.jsonc": written, ...others } = textsOf(folder);
	assert.deepEqual(
		others,
		Object.fromEntries(
			Object.entries(before)
				.map(([file, text]) => [file.replace(/\.drawio\.xml$/, ".drawslides.xml"), text])
				.sort(([first], [second]) => (first < second ? -1 : 1))
		)
	);
	assert.match(written, /"slides": "parts",/);
	assert.match(
		written,
		/\/\/ ours\n    "\$\{workspaceFolder\}\/layouts\/\*\.drawslides\.xml",\n    "tpl\/one\.drawslides\.xml"\n/
	);
	assert.ok(out.includes("parts/1-start.drawio.xml renamed to parts/1-start.drawslides.xml"));
	assert.ok(
		out.some((line) =>
			/^drawSlidesCode\.colors, drawSlidesCode\.templates, drawSlidesCode\.listStyles, drawSlidesCode\.slides may be deleted from \.vscode\/settings\.json/.test(line)
		)
	);
	assert.ok(out.some((line) => /^package\.json may be deleted when you run no script of package\.json\./.test(line)));
	assert.ok(out.some((line) => /^language-check-words\.txt may be deleted/.test(line)));
	const deck = reference.deckOfFolder(folder);
	assert.equal(deck.name, "talk");
	for (const file of Object.keys(others).filter((name) => name.endsWith(".xml"))) {
		assert.equal(
			reference.deckOfDrawing(path.join(folder, file), extensionRoot).key,
			deck.key,
			file
		);
	}
});

test("a deck of one file moves with the file that config names, and a deck without settings and words moves as well", async () => {
	const files = {
		"package.json": JSON.stringify({ config: { deck: "slides/all.drawio" } }),
		"slides/all.drawio": drawing(page("a-1")),
		"templates/slides.drawio.xml": drawing(page("layout-1")),
	};
	const kept = folderWith(files);
	assert.equal((await run("to-deck-file", kept, "--name", "talk")).status, ExitStatus.DONE);
	assert.equal(
		fs.readFileSync(path.join(kept, "talk.drawslides.jsonc"), "utf8"),
		`{\n  "title": ${JSON.stringify(path.basename(kept))},\n  "slides": "slides/all.drawio"\n}\n`
	);
	const renamed = folderWith(files);
	const { status, err } = await run("to-deck-file", renamed, "--name", "talk", "--rename");
	assert.equal(status, ExitStatus.DONE, err.join("\n"));
	assert.match(fs.readFileSync(path.join(renamed, "talk.drawslides.jsonc"), "utf8"), /"slides": "slides\/talk\.drawslides\.xml"/);
	assert.deepEqual(Object.keys(textsOf(renamed)), [
		"package.json",
		"slides/talk.drawslides.xml",
		"talk.drawslides.jsonc",
		"templates/slides.drawslides.xml",
	]);
	const deck = reference.deckOfFolder(renamed);
	// The default of the templates matches both endings, so the settings file names no template.
	assert.deepEqual(plain(reference.claimedDrawings(deck, extensionRoot)), [
		path.join(renamed, "slides/talk.drawslides.xml"),
		path.join(renamed, "templates/slides.drawslides.xml"),
	]);
	assert.deepEqual(
		plain(reference.readDeckFile(deck.settingsFile).settings),
		{}
	);
	assert.match((await run("outline", renamed)).out[0], /^1 pages assembled from slides.talk\.drawslides\.xml/);
});

test("a template outside the deck folder and its pattern keep their names", async () => {
	const shared = folderWith({ "a.drawio.xml": drawing(page("layout-1")) });
	const folder = folderDeck({
		".vscode/settings.json": JSON.stringify({
			"drawSlidesCode.templates": [`${shared}/*.drawio.xml`, "layouts/*.drawio.xml"],
		}),
	});
	assert.equal((await run("to-deck-file", folder, "--rename")).status, ExitStatus.DONE);
	assert.deepEqual(fs.readdirSync(shared), ["a.drawio.xml"]);
	assert.deepEqual(
		plain(
			reference.readDeckFile(reference.deckOfFolder(folder).settingsFile)
				.settings["drawSlidesCode.templates"]
		),
		[`${shared}/*.drawio.xml`, "layouts/*.drawslides.xml"]
	);
});

/** Checks that the move with the arguments stops with the reason and changes no file. */
async function assertRefused(folder, args, reason) {
	const before = textsOf(folder);
	const { status, err } = await run("to-deck-file", folder, ...args);
	assert.equal(status, ExitStatus.STOPPED, args.join(" "));
	assert.match(err.at(-1), reason);
	assert.deepEqual(textsOf(folder), before);
}

test("to-deck-file writes nothing when a file that it would write exists", async () => {
	await assertRefused(
		folderDeck({ "talk.drawslides.jsonc": '{ "slides": "other" }' }),
		["--name", "talk"],
		/nothing is moved, because .*talk\.drawslides\.jsonc exists already/
	);
	await assertRefused(
		folderDeck({ "tpl/one.drawslides.xml": "mine" }),
		["--rename"],
		/nothing is moved, because .*one\.drawslides\.xml exists already/
	);
	const link = folderDeck();
	fs.symlinkSync("nowhere", path.join(link, "talk.drawslides.jsonc"));
	const { status, err } = await run("to-deck-file", link, "--name", "talk");
	assert.equal(status, ExitStatus.STOPPED, err.join("\n"));
	assert.match(err.at(-1), /talk\.drawslides\.jsonc exists already/);
});

test("to-deck-file refuses a folder without slides, a deck with a settings file, settings that do not read, a bad name and names that meet", async () => {
	await assertRefused(folderWith({ "notes.md": "" }), [], /holds neither sections\/ nor slides\.drawio\.xml/);
	await assertRefused(
		folderDeck({ "x.drawslides.jsonc": '{ "slides": "parts" }' }),
		[],
		/belongs to the presentation of .*x\.drawslides\.jsonc already/
	);
	await assertRefused(folderDeck({ ".vscode/settings.json": '{ "a": ' }), [], /settings\.json does not read as JSON with comments/);
	await assertRefused(folderDeck(), ["--name", "a/b"], /holds a slash/);
	await assertRefused(folderDeck(), ["--name", ".a"], /names no deck/);
	await assertRefused(
		folderDeck({
			".vscode/settings.json": JSON.stringify({ "drawSlidesCode.templates": ["tpl/*"] }),
			"tpl/one.drawio": "",
		}),
		["--rename"],
		/one\.drawio and .*one\.drawio\.xml would both be named|one\.drawio\.xml and .*one\.drawio would both be named/
	);
	await assertRefused(
		folderDeck({
			".vscode/settings.json": JSON.stringify({ "drawSlidesCode.templates": ["tpl/*.drawio*"] }),
		}),
		["--rename"],
		/match .*one\.drawio\.xml and would not match .*one\.drawslides\.xml/
	);
	const missing = await run("to-deck-file", path.join(folderWith({}), "nowhere"));
	assert.equal(missing.status, ExitStatus.STOPPED);
	assert.match(missing.err[0], /is no folder of a presentation/);
	const deck = folderDeck();
	for (const args of [
		[path.join(deck, "package.json")],
		[deck, "--slides-dir", "parts"],
	]) {
		const { status, err } = await run("to-deck-file", ...args);
		assert.equal(status, ExitStatus.USAGE);
		assert.match(err.at(-1), /^error: to-deck-file /);
	}
});

test("a move that the disk stops in the middle undoes its renames", async (t) => {
	if (process.platform === "win32" || process.getuid() === 0) {
		t.skip("the permissions of a folder stop no write here");
		return;
	}
	for (const locked of ["tpl", "."]) {
		const folder = folderDeck();
		const before = textsOf(folder);
		fs.chmodSync(path.join(folder, locked), 0o555);
		const { status, err } = await run("to-deck-file", folder, "--rename");
		fs.chmodSync(path.join(folder, locked), 0o755);
		assert.equal(status, ExitStatus.STOPPED);
		assert.match(err[0], /^the move stopped: .*EACCES.* The presentation is as it was before the move\.$/);
		assert.deepEqual(textsOf(folder), before);
	}
});

test("the move warns of a script that does not build the deck with the settings file", async () => {
	const folder = folderDeck({
		"package.json": JSON.stringify({
			config: { "slides-dir": "parts" },
			scripts: {
				build: "node drawslidescode.cjs build",
				parts: "node drawslidescode.cjs build --slides-dir=parts",
				old: "python3 ../build-slides.py build",
				deck: "deploy --deck x",
			},
		}),
	});
	const { status, err } = await run("to-deck-file", folder);
	assert.equal(status, ExitStatus.DONE);
	assert.equal(err.length, 2);
	assert.match(err[0], /^warning: the script parts of package\.json passes --slides-dir/);
	assert.match(err[1], /^warning: the script old of package\.json runs build-slides\.py/);
});

/** The lines of a move of the folder on what stays and what may be deleted. */
async function reportOf(folder, ...args) {
	const { status, out, err } = await run("to-deck-file", folder, "--name", "talk", ...args);
	assert.equal(status, ExitStatus.DONE, err.join("\n"));
	return { out, err, line: (part) => out.filter((line) => line.includes(part)) };
}

const PLAIN_SETTINGS = '{ "drawSlidesCode.slides": true, "drawSlidesCode.colors": { "accent": "#B30000" } }';

test("the report keeps .vscode/settings.json for a picture that the editor opens, and for a figure in a folder without package.json", async () => {
	for (const picture of ["p.drawio.svg", "p.dio.svg", "p.drawio.png", "p.dio.png"]) {
		const folder = folderDeck({
			".vscode/settings.json": PLAIN_SETTINGS,
			[`figures/${picture}`]: "",
		});
		fs.rmSync(path.join(folder, "layouts"), { recursive: true });
		fs.rmSync(path.join(folder, "tpl"), { recursive: true });
		const { out, line } = await reportOf(folder);
		assert.deepEqual(line("may be deleted"), [], picture);
		// No template is a picture, so the report does not advise to name it as one.
		assert.match(
			out.at(-1),
			/^figures\/p\.[a-z.]+ is no slide file and no template of talk\.drawslides\.jsonc, so it takes its settings from the folder as before\. Keep package\.json, \.vscode\/settings\.json, language-check-words\.txt for it\.$/
		);
	}
	const files = {
		".vscode/settings.json": PLAIN_SETTINGS,
		"sections/1-a.drawio.xml": drawing(page("a-1")),
		"figures/p.drawio.xml": drawing(page("p-1")),
		"figures/q.drawio.svg": "",
	};
	const plain = await reportOf(folderWith(files));
	assert.deepEqual(plain.line("may be deleted"), []);
	assert.match(plain.out.at(-1), /^figures\/p\.drawio\.xml, figures\/q\.drawio\.svg are no slides .* Keep \.vscode\/settings\.json for them\.$/);
	const { ".vscode/settings.json": _, ...withoutSettings } = files;
	const bare = await reportOf(folderWith(withoutSettings));
	assert.deepEqual(bare.line("Keep"), []);
});

test("the report names the comments of .vscode/settings.json that do not move before it allows the deletion", async () => {
	const deckWith = (text) =>
		folderWith({
			"package.json": "{}",
			"sections/1-a.drawio.xml": drawing(page("a-1")),
			".vscode/settings.json": text,
		});
	const commented = deckWith(`// Ask Ann before a change.
{ // The style guide, page 3.
  "drawSlidesCode.slides": true,
  // ours
  "drawSlidesCode.colors": { "accent": "#B30000" }, // red
  "drawSlidesCode.slides": true
  /* Off until
     the figures are final. */
}
// the end
`);
	const [line, ...others] = (await reportOf(commented)).line(".vscode/settings.json may be");
	assert.deepEqual(others, []);
	assert.match(line, /may be deleted after you copy what you need of its comments\. .* it does not hold these 4 comments: \/\/ Ask Ann before a change\. \/\/ The style guide, page 3\. \/\* Off until the figures are final\. \*\/ \/\/ the end$/);
	assert.match(
		fs.readFileSync(path.join(commented, "talk.drawslides.jsonc"), "utf8"),
		/\/\/ ours\n  "drawSlidesCode\.colors": \{ "accent": "#B30000" \} \/\/ red\n/
	);
	// The comments that move are not named.
	const moved = await reportOf(deckWith('{\n  // ours\n  "drawSlidesCode.colors": {} // red\n  // the end\n}\n'));
	assert.deepEqual(moved.line("comment"), []);
	assert.equal(moved.line(".vscode/settings.json may be deleted, because").length, 1);
});

test("the move warns that a run on the folder names one of its settings files, when the folder holds another", async () => {
	const folder = folderDeck({
		"other.drawslides.jsonc": "{}",
		"other.drawslides.xml": drawing(page("o-1")),
	});
	const { err } = await reportOf(folder);
	assert.equal(err.length, 1);
	assert.match(err[0], /^warning: .* also holds other\.drawslides\.jsonc, so a run of the command line on the folder.* stops .* such as node drawslidescode\.cjs build talk\.drawslides\.jsonc$/);
	const outline = await run("outline", folder);
	assert.equal(outline.status, ExitStatus.STOPPED);
	assert.equal((await run("outline", path.join(folder, "talk.drawslides.jsonc"))).status, ExitStatus.DONE);
});

test("a rename keeps the templates that another settings file names, with a warning that names the file", async (t) => {
	const layout = drawing(page("l-1"));
	const other = {
		"other.drawslides.jsonc": JSON.stringify({
			"drawSlidesCode.templates": ["tpl/shared.drawio.xml"],
		}),
		"other.drawslides.xml": drawing(page("o-1")),
	};
	const files = {
		"package.json": "{}",
		"sections/1-a.drawio.xml": drawing(page("a-1")),
		"tpl/shared.drawio.xml": layout,
		"tpl/more.drawio.xml": layout,
		"own/l.drawio.xml": layout,
		".vscode/settings.json": JSON.stringify({
			"drawSlidesCode.templates": ["tpl/*.drawio.xml", "own/*.drawio.xml"],
		}),
	};
	const folder = folderWith({ ...files, ...other });
	const { err } = await reportOf(folder, "--rename");
	assert.ok(
		err.some((line) =>
			/^warning: tpl\/shared\.drawio\.xml, tpl\/more\.drawio\.xml keep their names, because .*other\.drawslides\.jsonc names the templates of the folder as well$/.test(line)
		),
		err.join("\n")
	);
	assert.deepEqual(fs.readdirSync(path.join(folder, "tpl")).sort(), ["more.drawio.xml", "shared.drawio.xml"]);
	assert.deepEqual(fs.readdirSync(path.join(folder, "own")), ["l.drawslides.xml"]);
	const claimed = (name) =>
		plain(
			reference.claimedDrawings(reference.fileDeck(path.join(folder, `${name}.drawslides.jsonc`)), extensionRoot)
		).map((file) => pathIn(folder, file));
	assert.deepEqual(claimed("talk"), [
		"sections/1-a.drawslides.xml",
		"tpl/more.drawio.xml",
		"tpl/shared.drawio.xml",
		"own/l.drawslides.xml",
	]);
	assert.deepEqual(claimed("other"), ["other.drawslides.xml", "tpl/shared.drawio.xml"]);
	// A settings file whose patterns take both endings loses no template.
	const bothEndings = () =>
		folderWith({
			...files,
			...other,
			"other.drawslides.jsonc": JSON.stringify({
				"drawSlidesCode.templates": ["tpl/*.drawio.xml", "tpl/*.drawslides.xml"],
			}),
		});
	const both = bothEndings();
	const alias = path.join(folderWith({ "note.txt": "" }), "alias");
	if (!linked(t, bothEndings(), alias, "junction")) {
		return;
	}
	// The folder of the deck may also be a symbolic link.
	for (const place of [both, alias]) {
		const { err: warnings } = await reportOf(place, "--rename");
		assert.ok(!warnings.some((line) => /keep/.test(line)), warnings.join("\n"));
		assert.deepEqual(fs.readdirSync(path.join(place, "tpl")).sort(), ["more.drawslides.xml", "shared.drawslides.xml"]);
	}
});

test("a rename writes no pattern of the templates twice", async () => {
	for (const [patterns, expected] of [
		[
			["templates/*.drawio.xml", "templates/*.drawslides.xml"],
			["templates/*.drawio.xml", "templates/*.drawslides.xml"],
		],
		[
			["templates/*.drawio", "templates/*.drawio.xml"],
			["templates/*.drawslides.xml", "templates/*.drawio.xml"],
		],
	]) {
		const folder = folderWith({
			"package.json": "{}",
			"sections/1-a.drawio.xml": drawing(page("a-1")),
			"templates/x.drawio.xml": drawing(page("x-1")),
			"templates/y.drawio": drawing(page("y-1")),
			".vscode/settings.json": JSON.stringify({ "drawSlidesCode.templates": patterns }),
		});
		await reportOf(folder, "--rename");
		const deck = reference.deckOfFolder(folder);
		assert.deepEqual(
			plain(reference.readDeckFile(deck.settingsFile).settings["drawSlidesCode.templates"]),
			expected
		);
		assert.ok(fs.existsSync(path.join(folder, "templates/x.drawslides.xml")));
		assert.equal(
			reference.deckOfDrawing(path.join(folder, "templates/x.drawslides.xml"), extensionRoot).key,
			deck.key
		);
	}
});

test("a rename warns of a script that names a renamed drawing", async () => {
	const scripts = {
		one: "node drawslidescode.cjs outline sections/1-a.drawio.xml",
		windows: "node drawslidescode.cjs outline .\\sections\\1-a.drawio.xml",
		all: "node drawslidescode.cjs outline",
	};
	const files = {
		"package.json": JSON.stringify({ scripts }),
		"sections/1-a.drawio.xml": drawing(page("a-1")),
	};
	const { err } = await reportOf(folderWith(files), "--rename");
	assert.deepEqual(
		err,
		["one", "windows"].map(
			(name) =>
				`warning: the script ${name} of package.json names sections/1-a.drawio.xml, which the move renames, so write the new name into the script`
		)
	);
	assert.deepEqual((await reportOf(folderWith(files))).err, []);
});

test("the name of a folder becomes the name of a file", () => {
	for (const [folder, name] of [
		["/x/My talk (v2)", "My-talk-v2"],
		["/x/2026.12_Über-uns", "2026.12_Über-uns"],
		["/x/.hidden", "hidden"],
		["/x/演讲", "演讲"],
		["/x/…", "deck"],
		["/", "deck"],
	]) {
		assert.equal(move.deckNameOfFolder(folder), name);
	}
});

test("the moved settings keep their values, their comments and their line breaks in every layout", () => {
	const own = { title: "T", slides: "s", words: [] };
	const isMoved = (key) => key.startsWith("m");
	const moved = (text) =>
		movedSettingsText(text, own, { isMoved, replacements: new Map() });
	const head = '{\n  "title": "T",\n  "slides": "s"';
	assert.equal(moved("{}"), `${head}\n}\n`);
	assert.equal(moved('\uFEFF{ "m": 1, "x": 2, "m2": [1, /* two */ 2,], }'), `${head},\n  "m": 1,\n  "m2": [1, /* two */ 2,]\n}\n`);
	assert.equal(moved('{ // top\n\t"m": 1 // a\n\t, // b\n\t"x": 2\n\t// end\n}'), '{\n\t"title": "T",\n\t"slides": "s",\n\t// top\n\t"m": 1 // a // b\n}\n');
	// The last value of a key that stands twice counts, as in JSON.parse.
	assert.equal(moved('{\n  "m": 1, // first\n  // second\n  "m": 2\n}'), `${head},\n  // second\n  "m": 2\n}\n`);
	assert.equal(
		moved('{\r\n  // a\r\n  "m": "//", // b\r\n  "x": 1\r\n}\r\n'),
		'{\r\n  "title": "T",\r\n  "slides": "s",\r\n  // a\r\n  "m": "//" // b\r\n}\r\n'
	);
	// Every layout of three members gives the values of the members that move.
	const gaps = ["", " ", "\n", "\n\n  // c\n  ", " // c\n", " /* c */ ", "\n/* c\n c */\n"];
	const values = ['"a, }"', '{ "k": [1, { "l": null }] /* v */ }', "[ // v\n]", "-1.5e3"];
	let seed = 1;
	const pick = (items) => {
		seed = (seed * 1103515245 + 12345) % 2147483648;
		return items[Math.floor((seed / 2147483648) * items.length)];
	};
	for (let index = 0; index < 3000; index++) {
		const members = ["m1", "x", "m2"].map(
			(key) => `${pick(gaps)}"${key}"${pick(gaps)}:${pick(gaps)}${pick(values)}${pick(gaps)}`
		);
		const text = `{${members.join(",")}${pick(["", ","])}${pick(gaps)}}`;
		const { x, ...expected } = plain(settings.parseSettings("f", text));
		const result = moved(text);
		assert.deepEqual(
			plain(settings.parseSettings("f", result)),
			{ title: "T", slides: "s", ...expected },
			text
		);
		const comments = (source) => (source.match(/\bc\b/g) ?? []).length;
		const whole = movedSettingsText(text, own, {
			isMoved: () => true,
			replacements: new Map(),
		});
		assert.equal(comments(whole), comments(text), text);
	}
});

test("the scripts of the package.json build the moved deck through the launcher", () => {
	const folder = folderDeck();
	fs.copyFileSync(
		path.join(extensionRoot, "deck-templates/drawslidescode.cjs"),
		path.join(folder, "drawslidescode.cjs")
	);
	// An extension whose command line runs the sources, in place of the bundle of a build.
	const extension = folderWith({
		"dist/cli.js": `
const { loadTsModule } = require(${JSON.stringify(path.resolve(__dirname, "../loadTsModule"))});
const { runCommandLine } = loadTsModule("deck/commandLine.ts");
runCommandLine(process.argv.slice(2), {}, ${JSON.stringify(extensionRoot)}, { out: (line) => console.log(line), err: (line) => console.error(line) }, new AbortController().signal).then((status) => (process.exitCode = status));
`,
	});
	const outline = () => {
		const { scripts } = JSON.parse(
			fs.readFileSync(path.join(folder, "package.json"), "utf8")
		);
		const { status, stdout, stderr } = childProcess.spawnSync(scripts.outline, {
			shell: true,
			cwd: folder,
			env: { ...process.env, DRAWSLIDESCODE_EXTENSION: extension },
			encoding: "utf8",
		});
		assert.equal(status, 0, stderr);
		return stdout;
	};
	const before = outline();
	assert.match(before, /^3 pages assembled from parts: 3 slides/);
	move.moveToDeckFile({ folder, extensionRoot, name: "talk", isRenamed: true });
	assert.equal(reference.deckOfFolder(folder).name, "talk");
	assert.equal(outline(), before);
});

test("the moved deck builds to the pages that the folder deck built, with and without the renames", async (t) => {
	if (!(await browserFor(t, browserStarts))) {
		return;
	}
	const folder = folderDeck();
	const slidesOf = (build) =>
		Object.fromEntries(
			fs
				.readdirSync(path.join(build, "slides"))
				.sort()
				.map((name) => [name, fs.readFileSync(path.join(build, "slides", name), "utf8")])
		);
	const settingsOf = (deck) => {
		const read = reference.readBuildSettings(deck);
		return ["colors", "listStyles", "deckStyles"].map((name) =>
			plain(settings.slideSetting(read, extensionRoot, name))
		);
	};
	const built = await run("html", folder);
	assert.equal(built.status, ExitStatus.DONE, built.err.join("\n"));
	const html = fs.readFileSync(
		path.join(folder, "build", `${path.basename(folder)}.html`),
		"utf8"
	);
	const slides = slidesOf(path.join(folder, "build"));
	assert.equal(Object.keys(slides).length, 3);
	assert.match(slides["slide-01.svg"], /#b30000/i);
	const before = settingsOf(reference.folderDeck(folder));
	for (const isRenamed of [false, true]) {
		const copy = folderDeck();
		move.moveToDeckFile({ folder: copy, extensionRoot, name: "talk", isRenamed });
		// The settings file holds everything that the build reads.
		fs.rmSync(path.join(copy, ".vscode"), { recursive: true });
		fs.rmSync(path.join(copy, "package.json"));
		const deck = reference.deckOfFolder(copy);
		assert.deepEqual(settingsOf(deck), before);
		const { status, err } = await run("html", copy);
		assert.equal(status, ExitStatus.DONE, err.join("\n"));
		assert.deepEqual(slidesOf(path.join(copy, "build/talk")), slides);
		assert.equal(
			fs.readFileSync(path.join(copy, "build/talk/talk.html"), "utf8"),
			html
		);
	}
});
