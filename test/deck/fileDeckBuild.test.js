const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { test } = require("node:test");
const { loadTsModule } = require("../loadTsModule");
const { extensionRoot, folderWith, page, drawing } = require("./deckHelpers");
const { startBrowser, browserFor } = require("./testBrowser");

const build = loadTsModule("deck/deckBuild.ts");
const assembly = loadTsModule("deck/deckAssembly.ts");
const forms = loadTsModule("deck/slideFileForms.ts");
const reference = loadTsModule("deck/deckReference.ts");
const conversion = loadTsModule("deck/colorSettings.ts");
const { runCommandLine, ExitStatus } = loadTsModule("deck/commandLine.ts");

/** Whether a headless browser starts on this machine, which the builds below need. */
const browserStarts = startBrowser({ keep: false });

const label = (id, text, style = "") =>
	`<mxCell id="${id}" parent="1" style="text;html=1;${style}" value="${text}" vertex="1"><mxGeometry x="10" y="10" width="400" height="80" as="geometry" /></mxCell>`;
const linkedShape =
	'<mxCell id="s" parent="1" style="fillColor=#000000;deckFillColor=accent;" vertex="1"><mxGeometry x="10" y="200" width="100" height="80" as="geometry" /></mxCell>';
const video =
	'<UserObject id="v" label="" video="clips/a.mp4"><mxCell parent="1" vertex="1"><mxGeometry x="10" y="400" width="100" height="80" as="geometry" /></mxCell></UserObject>';
const embedded =
	'<UserObject id="e" label="" html="plots/p.html"><mxCell parent="1" style="shape=image;" vertex="1"><mxGeometry x="200" y="400" width="100" height="80" as="geometry" /></mxCell></UserObject>';
const picture =
	'<mxCell id="p" parent="1" style="shape=image;image=assets/a.svg;" vertex="1"><mxGeometry x="400" y="400" width="100" height="80" as="geometry" /></mxCell>';

/**
 * Runs the command line on the arguments, and returns its exit status and what it printed. A test
 * of a watch gives the signal that ends it, and the lists that the lines go to.
 */
async function run(
	args,
	{ signal = new AbortController().signal, out = [], err = [] } = {}
) {
	const status = await runCommandLine(
		args,
		{},
		extensionRoot,
		{ out: (line) => out.push(line), err: (line) => err.push(line) },
		signal
	);
	return { status, out, err };
}

/** Waits until the condition holds, and fails after a minute with what it waited for and the reasons given. */
async function until(what, condition, reasons = []) {
	const end = Date.now() + 60000;
	while (!condition()) {
		assert.ok(
			Date.now() < end,
			`timed out before ${what}: ${reasons.join("; ")}`
		);
		await new Promise((resolve) => setTimeout(resolve, 50));
	}
}

/** The files and the folders below the folder, by their paths with "/", each file with its text and its time. */
function treeOf(folder, relative = "") {
	return fs
		.readdirSync(path.join(folder, relative), { withFileTypes: true })
		.sort((first, second) => (first.name < second.name ? -1 : 1))
		.flatMap((entry) => {
			const child = path.join(relative, entry.name);
			const name = child.split(path.sep).join("/");
			if (entry.isDirectory()) {
				return [[name + "/"], ...treeOf(folder, child)];
			}
			const file = path.join(folder, child);
			return [
				[
					name,
					fs.readFileSync(file, "latin1"),
					fs.statSync(file).mtimeMs,
				],
			];
		});
}

/** A folder with two file decks, whose first one shows a video, a page and a picture of the folder. */
function twoDecks() {
	return folderWith({
		"package.json": JSON.stringify({ name: "a-web-project" }),
		"2026.talk.drawslides.jsonc": `{
	// the title of the HTML file
	"title": "The first talk",
	"drawSlidesCode.colors": { "accent": "#B30000" },
	"theme": "dark"
}
`,
		"2026.talk.drawslides.xml": drawing(
			page("title-1", label("t", "Hello") + linkedShape),
			page("media-1", video + embedded + picture)
		),
		"other.drawslides.jsonc":
			'{ "slides": "./parts", "drawSlidesCode.colors": { "accent": "#00B300" } }',
		"parts/1-start.drawslides.xml": drawing(page("title-1", linkedShape)),
		"parts/2-end.drawslides.xml": drawing(page("thanks-1")),
		"assets/a.svg":
			'<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"><rect width="4" height="4"/></svg>',
		"clips/a.mp4": "no video",
		"plots/p.html": "<!doctype html><body>plot</body>",
	});
}

test("a build of a file deck writes into build/<name>/ alone, and two decks of one folder share nothing", async (t) => {
	if (!(await browserFor(t, browserStarts))) {
		return;
	}
	const folder = twoDecks();
	const before = treeOf(folder);
	const first = await run([
		"build",
		path.join(folder, "2026.talk.drawslides.jsonc"),
	]);
	assert.equal(first.status, ExitStatus.DONE, first.err.join("\n"));
	const isOutside =
		(deckFolder) =>
		([name]) =>
			name !== "build/" && !name.startsWith(deckFolder);
	assert.deepEqual(
		treeOf(folder).filter(isOutside("build/2026.talk/")),
		before
	);
	const target = path.join(folder, "build", "2026.talk");
	assert.deepEqual(fs.readdirSync(target).sort(), [
		"2026.talk.html",
		"2026.talk.pdf",
		"assembled.drawio.xml",
		"export-cache",
		"media",
		"outline.json",
		"page-snapshots",
		"slide-file-forms.json",
		"slides",
	]);
	assert.deepEqual(fs.readdirSync(path.join(target, "slides")).sort(), [
		"slide-01.svg",
		"slide-02.svg",
	]);
	assert.ok(fs.existsSync(path.join(target, "media/clips/a.mp4")));
	assert.ok(fs.existsSync(path.join(target, "media/plots/p.html")));
	assert.equal(fs.readdirSync(path.join(target, "page-snapshots")).length, 1);
	assert.match(
		fs.readFileSync(path.join(target, "2026.talk.html"), "utf8"),
		/<title>The first talk<\/title>/
	);
	assert.match(
		fs.readFileSync(path.join(target, "slides/slide-01.svg"), "utf8"),
		/#b30000|rgb\(179, 0, 0\)/i
	);
	assert.match(
		first.out.join("\n"),
		/2 pages assembled from 2026\.talk\.drawslides\.xml: /
	);
	assert.ok(
		first.err.some((line) =>
			line.includes('2026.talk.drawslides.jsonc holds the key "theme"')
		),
		first.err.join("\n")
	);

	// The second deck, by a file of its slides, leaves the build of the first as it is.
	const built = treeOf(folder);
	const second = await run([
		"html",
		"--project",
		path.join(folder, "parts/2-end.drawslides.xml"),
	]);
	assert.equal(second.status, ExitStatus.DONE, second.err.join("\n"));
	assert.deepEqual(
		treeOf(folder).filter(isOutside("build/other/")),
		built.filter(([name]) => name !== "build/")
	);
	const html = path.join(folder, "build", "other", "other.html");
	assert.match(fs.readFileSync(html, "utf8"), /<title>other<\/title>/);
	assert.match(
		fs.readFileSync(
			path.join(folder, "build/other/slides/slide-01.svg"),
			"utf8"
		),
		/#00b300|rgb\(0, 179, 0\)/i
	);

	// A second build reads the caches of its own deck, and the title of the command line comes first.
	const again = await run([
		"html",
		path.join(folder, "2026.talk.drawslides.xml"),
		"--title",
		"Given",
	]);
	assert.match(
		again.out.join("\n"),
		/2 of them unchanged and copied from the cache/
	);
	assert.match(
		fs.readFileSync(path.join(target, "2026.talk.html"), "utf8"),
		/<title>Given<\/title>/
	);

	const shots = path.join(folder, "shots");
	const pictures = await run([
		"screenshots",
		path.join(folder, "other.drawslides.jsonc"),
		"--out",
		shots,
	]);
	assert.equal(pictures.status, ExitStatus.DONE, pictures.err.join("\n"));
	assert.deepEqual(fs.readdirSync(shots).sort(), [
		"sheet-1.png",
		"slide-01.png",
		"slide-02.png",
	]);

	// The editor reads the forms of the section files from the cache of the deck.
	const deck = reference.fileDeck(
		path.join(folder, "other.drawslides.jsonc")
	);
	const parts = reference.currentSlideFiles(deck);
	assert.deepEqual(forms.filesOutOfForm(folder, parts), []);
	assert.deepEqual(
		forms.filesOutOfForm(folder, parts, forms.formCacheFile(deck)),
		parts
	);
});

test("a watch of a file deck builds again after a change of its settings file, and goes on after a fault in it", async (t) => {
	if (!(await browserFor(t, browserStarts))) {
		return;
	}
	const folder = folderWith({
		"talk.drawslides.xml": drawing(page("title-1")),
		"next.drawslides.xml": drawing(page("title-1"), page("body-1")),
	});
	const settingsFile = path.join(folder, "talk.drawslides.jsonc");
	const html = path.join(folder, "build", "talk", "talk.html");
	const lines = [];
	const failures = [];
	const controller = new AbortController();
	const watch = build.watchDeck({
		// The settings file does not exist yet.
		project: reference.deckOfPath(
			path.join(folder, "talk.drawslides.xml"),
			extensionRoot
		),
		extensionRoot,
		intervalMs: 50,
		signal: controller.signal,
		reporter: {
			onLine: (line) => lines.push(line),
			onFailure: (reason) => failures.push(reason),
		},
	});
	const hasTitle = (title) => () =>
		fs.existsSync(html) &&
		fs.readFileSync(html, "utf8").includes(`<title>${title}</title>`);
	try {
		await until("the first build", hasTitle("talk"), failures);
		assert.equal(
			lines[0],
			`watching ${path.join(
				folder,
				"talk.drawslides.xml"
			)} and ${settingsFile} until the watch is stopped`
		);
		fs.writeFileSync(settingsFile, '{ "title": "New" }');
		await until("the build with the title", hasTitle("New"), failures);
		fs.writeFileSync(settingsFile, '{ "title": ');
		await until("the failure", () => failures.length > 0);
		assert.match(
			failures[0],
			/talk\.drawslides\.jsonc does not read as JSON with comments/
		);
		fs.writeFileSync(
			settingsFile,
			'{ "title": "Moved", "slides": "next.drawslides.xml" }'
		);
		await until(
			"the build of the other slides",
			hasTitle("Moved"),
			failures
		);
		assert.match(
			lines.join("\n"),
			/2 pages assembled from next\.drawslides\.xml/
		);
		// The slides that the settings file names now are watched.
		fs.writeFileSync(
			path.join(folder, "next.drawslides.xml"),
			drawing(page("title-1"), page("body-1"), page("end-1"))
		);
		await until("the build of the edited slides", () =>
			lines.some((line) =>
				line.startsWith("3 pages assembled from next.drawslides.xml")
			)
		);
	} finally {
		controller.abort();
		await watch;
	}
});

test("every mode that reads a deck takes a folder, a settings file or a slide file", async () => {
	const folder = folderWith({
		"talk.drawslides.jsonc": '{ "slides": "${deckFolder}/parts" }',
		"parts/1-start.drawslides.xml": drawing(
			page("title-1", picture),
			page("draft-hide")
		),
		"assets/a.svg": "<svg/>",
	});
	const paths = ["", "talk.drawslides.jsonc", "parts/1-start.drawslides.xml"];
	for (const name of paths) {
		const outline = await run(["outline", path.join(folder, name)]);
		assert.equal(outline.status, ExitStatus.DONE, outline.err.join("\n"));
		assert.deepEqual(outline.out.slice(0, 3), [
			"1 page hidden: draft-hide",
			"1 pages assembled from parts: 1 slides on 1 pages, and 0 backup slides on 0 pages",
			"1 Start, pages 1-1",
		]);
	}
	const embed = await run([
		"embed-pictures",
		"--project",
		path.join(folder, paths[2]),
	]);
	assert.deepEqual(embed.out, [
		`${path.normalize(
			"parts/1-start.drawslides.xml"
		)}: 1 picture written as data`,
	]);
	// The count line names slides in the deck folder from that folder, and others by their absolute path.
	const parts = path.join(folder, "parts");
	const file = path.join("parts", "1-start.drawslides.xml");
	const below = path.join(folder, "below");
	fs.mkdirSync(below);
	for (const [settingsFolder, written, shown] of [
		[folder, "./parts/", "parts"],
		[folder, parts, "parts"],
		[folder, "${workspaceFolder}/parts/1-start.drawslides.xml", file],
		[parts, ".", "."],
		[below, "../parts", parts],
	]) {
		const settingsFile = path.join(settingsFolder, "x.drawslides.jsonc");
		fs.writeFileSync(settingsFile, JSON.stringify({ slides: written }));
		const outline = await run(["outline", settingsFile]);
		assert.ok(
			outline.out[1].startsWith(`1 pages assembled from ${shown}: `),
			outline.out[1]
		);
		fs.rmSync(settingsFile);
	}
});

test("the section files of a file deck are checked for the form of the editor and written in it", async (t) => {
	if (!(await browserFor(t, browserStarts))) {
		return;
	}
	const folder = folderWith({
		"talk.drawslides.xml": drawing(page("title-1", label("t", "Hello"))),
	});
	const file = path.join(folder, "talk.drawslides.xml");
	const checked = await run(["normalize", file, "--check"]);
	assert.equal(checked.status, ExitStatus.STOPPED);
	assert.match(
		checked.out[0],
		/^talk\.drawslides\.xml is not in the form of the editor/
	);
	const written = await run(["normalize", file]);
	assert.equal(written.status, ExitStatus.DONE, written.err.join("\n"));
	assert.equal(
		(await run(["normalize", file, "--check"])).status,
		ExitStatus.DONE
	);
	assert.deepEqual(fs.readdirSync(folder), ["talk.drawslides.xml"]);
});

test("the options that name slides are a usage error for a file deck, and stay for a folder deck", async () => {
	const folder = folderWith({
		"talk.drawslides.jsonc": "{}",
		"talk.drawslides.xml": drawing(page("title-1")),
		"old/a.drawslides.xml": drawing(page("title-1")),
	});
	for (const option of ["--deck", "--slides-dir"]) {
		for (const mode of [
			"build",
			"html",
			"pdf",
			"watch",
			"outline",
			"check",
			"embed-pictures",
			"from-tex",
			"to-tex",
			"normalize",
			"screenshots",
		]) {
			const { status, err } = await run([
				mode,
				"--project",
				folder,
				option,
				"a.drawslides.xml",
			]);
			assert.equal(status, ExitStatus.USAGE, mode);
			assert.match(err[0], /^usage: node cli.js <mode> \[presentation\]/);
			assert.match(
				err[err.length - 1],
				/^error: the key slides of .*talk\.drawslides\.jsonc names the slides, so [\w-]+ takes neither --slides-dir nor --deck/
			);
		}
	}
	const old = await run([
		"outline",
		path.join(folder, "old"),
		"--deck",
		"a.drawslides.xml",
	]);
	assert.equal(old.status, ExitStatus.DONE, old.err.join("\n"));
	const editor = await run([
		"vscode",
		path.join(folder, "talk.drawslides.jsonc"),
	]);
	assert.equal(editor.status, ExitStatus.USAGE);
	assert.match(
		editor.err[editor.err.length - 1],
		/^error: vscode takes the folder of a presentation, and .* is a file$/
	);
});

test("a file deck that does not build stops with its reason and exit status 1", async () => {
	const folder = folderWith({
		"a.drawslides.jsonc": '{ "slides": "gone" }',
		"b.drawslides.jsonc": "{ no",
		"c.drawslides.xml": drawing(page("draft-hide")),
		"mixed.drawslides.jsonc": '{ "slides": "mixed" }',
		"mixed/1-a.drawslides.xml": drawing(page("a")),
		"mixed/2-b.drawio.xml": drawing(page("b")),
		"typed.drawslides.jsonc": '{ "slides": "typed", "words": "antichain" }',
		"typed/1-a.drawslides.xml": drawing(page("a")),
	});
	const before = treeOf(folder);
	const reasons = {
		"": /holds 4 decks, so name one of their settings files: a\.drawslides\.jsonc, b\.drawslides\.jsonc, mixed\.drawslides\.jsonc, typed\.drawslides\.jsonc/,
		"a.drawslides.jsonc":
			/the key slides of .*a\.drawslides\.jsonc names .*gone, which does not exist/,
		"b.drawslides.jsonc":
			/b\.drawslides\.jsonc does not read as JSON with comments/,
		"c.drawslides.xml": /c\.drawslides\.xml holds no pages/,
		"mixed.drawslides.jsonc":
			/mixed: 1-a\.drawslides\.xml and 2-b\.drawio\.xml have two endings/,
		"d.drawslides.jsonc": /d\.drawslides\.jsonc does not exist/,
		"typed/1-a.drawslides.xml":
			/the key words of .*typed\.drawslides\.jsonc holds "antichain", where a list of texts was expected/,
	};
	for (const [name, reason] of Object.entries(reasons)) {
		const { status, err } = await run(["outline", path.join(folder, name)]);
		assert.equal(status, ExitStatus.STOPPED, name);
		assert.match(err[err.length - 1], reason);
	}
	// A mistyped name of a file is no folder to build in.
	const typo = path.join(folder, "a.drawslides.json");
	for (const args of [
		["build", typo],
		["from-tex", path.join(folder, "c.tex"), "--project", typo],
	]) {
		const { status, err } = await run(args);
		assert.equal(status, ExitStatus.STOPPED);
		assert.deepEqual(err, [`${typo} does not exist`]);
	}
	assert.deepEqual(treeOf(folder), before);
});

test("from-tex creates the settings file or keeps its comments, and to-tex writes the colors that the build reads", async () => {
	const folder = folderWith({
		"talk.drawslides.xml": drawing(page("title-1")),
		"colors.tex": "\\definecolor{accent}{HTML}{004D80}\n",
	});
	const at = (name) => path.join(folder, name);
	const slides = at("talk.drawslides.xml");
	const created = await run([
		"from-tex",
		at("colors.tex"),
		"--project",
		slides,
	]);
	assert.equal(created.status, ExitStatus.DONE, created.err.join("\n"));
	const settingsFile = at("talk.drawslides.jsonc");
	assert.deepEqual(reference.readDeckFile(settingsFile).settings, {
		"drawSlidesCode.colors": { accent: "#004D80" },
	});
	fs.writeFileSync(
		settingsFile,
		'{\n\t// kept\n\t"title": "Talk",\n\t"drawSlidesCode.colors": { "old": "#000000" }\n}\n'
	);
	// The folder stands for the deck of its one settings file.
	conversion.importColorsFromTex(folder, [at("colors.tex")]);
	assert.match(
		fs.readFileSync(settingsFile, "utf8"),
		/\/\/ kept\n\t"title": "Talk"/
	);
	const toTex = await run([
		"to-tex",
		at("back.tex"),
		"--project",
		settingsFile,
	]);
	assert.equal(toTex.status, ExitStatus.DONE, toTex.err.join("\n"));
	assert.match(
		fs.readFileSync(at("back.tex"), "utf8"),
		/of talk\.drawslides\.jsonc\.\n\\definecolor\{accent\}\{HTML\}\{004D80\}/
	);
	assert.equal(fs.existsSync(at(".vscode")), false);
	fs.writeFileSync(settingsFile, "{}");
	fs.mkdirSync(at(".vscode"));
	fs.writeFileSync(
		at(".vscode/settings.json"),
		'{ "drawSlidesCode.colors": { "shared": "#112233" } }'
	);
	assert.equal(
		(await run(["to-tex", at("back.tex"), "--project", settingsFile]))
			.status,
		ExitStatus.DONE
	);
	assert.match(
		fs.readFileSync(at("back.tex"), "utf8"),
		/\{shared\}\{HTML\}\{112233\}/
	);
});

test("the check accepts the words of the settings file and those of language-check-words.txt", async () => {
	let requests = 0;
	const server = http.createServer((request, response) => {
		requests += 1;
		request.resume().on("end", () =>
			response.end(
				JSON.stringify({
					matches: [
						{
							message: "The server of the test answers.",
							offset: 0,
							length: 4,
							replacements: [],
							rule: { category: { id: "TYPOS" } },
						},
					],
				})
			)
		);
	});
	await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
	try {
		const folder = folderWith({
			"talk.drawslides.jsonc": JSON.stringify({
				words: ["Abcd "],
				"drawSlidesCode.languageTool": `http://127.0.0.1:${
					server.address().port
				}`,
			}),
			// The server of the settings file comes before the one of the folder.
			".vscode/settings.json":
				'{ "drawSlidesCode.languageTool": "http://127.0.0.1:1" }',
			"language-check-words.txt": "# names\nzyxw\n",
			"talk.drawslides.xml": drawing(
				page("a-1", label("1", "Abcd is known")),
				page("b-1", label("2", "Zyxw is known")),
				page("c-1", label("3", "Wxyz is new"))
			),
		});
		const { status, out } = await run(["check", folder]);
		assert.equal(status, ExitStatus.STOPPED);
		assert.ok(requests > 0);
		assert.match(
			out[0],
			/^slide 3, c-1, cell 3: spelling: .*The server of the test answers/
		);
		assert.match(out[out.length - 1], /^1 issues in 3 distinct labels/);
	} finally {
		server.close();
	}
});

test("the title of a file deck is the one given, or that of its settings file, and its slides come from that file alone", () => {
	const folder = folderWith({
		"talk.drawslides.jsonc": '{ "title": "My talk" }',
		"package.json": JSON.stringify({
			config: { title: "The folder", deck: "x.drawio.xml" },
		}),
	});
	const slides = {
		slidesDir: "talk.drawslides.xml",
		deck: "talk.drawslides.xml",
	};
	assert.deepEqual(
		{ ...assembly.deckOptions(folder) },
		{ title: "My talk", ...slides }
	);
	assert.deepEqual(
		{
			...assembly.deckOptions(folder, {
				title: "Given",
				deck: "y.drawio.xml",
			}),
		},
		{ title: "Given", ...slides }
	);
	assert.equal(
		assembly.deckOptions(reference.folderDeck(folder)).title,
		"The folder"
	);
});

test("the pdf of a file deck goes into build/<name>/, and the deck may take the name of a folder of the build of its old folder deck", async (t) => {
	if (!(await browserFor(t, browserStarts))) {
		return;
	}
	const folder = folderWith({
		"package.json": "{}",
		"sections/1-a.drawio.xml": drawing(page("title-1")),
		"slides.drawslides.jsonc": '{ "slides": "sections" }',
	});
	const { status, err } = await run([
		"pdf",
		path.join(folder, "slides.drawslides.jsonc"),
	]);
	assert.equal(status, ExitStatus.DONE, err.join("\n"));
	assert.deepEqual(fs.readdirSync(path.join(folder, "build")), ["slides"]);
	const built = fs.readdirSync(path.join(folder, "build", "slides"));
	assert.ok(built.includes("slides.pdf"));
	assert.ok(!built.includes("slides.html"));
});

test("a file deck whose build folder is a folder of the build of another presentation is refused before it writes", async () => {
	const slides = drawing(page("title-1"));
	const folder = folderWith({
		"package.json": "{}",
		"sections/1-a.drawio.xml": slides,
		"media.drawslides.xml": slides,
		"Slides.drawslides.xml": slides,
	});
	const before = treeOf(folder);
	for (const name of ["media", "Slides"]) {
		const { status, err } = await run([
			"html",
			path.join(folder, name + ".drawslides.xml"),
		]);
		assert.equal(status, ExitStatus.STOPPED);
		assert.deepEqual(err, [
			`${folder} also holds the presentation of ${path.join(
				folder,
				"sections"
			)}, whose build writes into ${path.join(
				folder,
				"build",
				name
			)} as well, so give ${path.join(
				folder,
				name + ".drawslides.jsonc"
			)} and its slides another name than ${name}`,
		]);
	}
	assert.deepEqual(treeOf(folder), before);
});

test("the watch of the command line starts on a settings file that does not read, and builds once per change of a file that it reads", async (t) => {
	if (!(await browserFor(t, browserStarts))) {
		return;
	}
	const folder = folderWith({
		"talk.drawslides.jsonc": "{ ",
		"1-a.drawslides.xml": drawing(page("title-1", linkedShape)),
	});
	const settingsFile = path.join(folder, "talk.drawslides.jsonc");
	const html = path.join(folder, "talk.html");
	const controller = new AbortController();
	const out = [];
	const err = [];
	const watch = run(
		["watch", settingsFile, "--interval", "0.05", "--html", html],
		{ signal: controller.signal, out, err }
	);
	const builds = () =>
		out.filter((line) => line.startsWith("1 pages assembled from .: "))
			.length;
	const shows = (color) => () =>
		fs.existsSync(html) &&
		new RegExp(color, "i").test(fs.readFileSync(html, "utf8"));
	try {
		await until("the failure", () => err.length > 0);
		assert.equal(
			out[0],
			`watching ${settingsFile} until the watch is stopped`
		);
		assert.match(
			err[0],
			/^build failed: .*talk\.drawslides\.jsonc does not read as JSON with comments/
		);
		// The slides folder is the deck folder, into which the build writes build/ and the HTML file.
		fs.writeFileSync(settingsFile, '{ "slides": "." }');
		await until("the first build", () => fs.existsSync(html), err);
		await new Promise((resolve) => setTimeout(resolve, 1000));
		assert.equal(builds(), 1);
		fs.mkdirSync(path.join(folder, ".vscode"));
		fs.writeFileSync(
			path.join(folder, ".vscode", "settings.json"),
			'{ "drawSlidesCode.colors": { "accent": "#12B456" } }'
		);
		await until(
			"the build with the colors of .vscode/settings.json",
			shows("#12b456|rgb\\(18, 180, 86\\)"),
			err
		);
	} finally {
		controller.abort();
		assert.equal((await watch).status, ExitStatus.DONE);
	}
});

test("a relative path of the command line is read from the working directory", async () => {
	const folder = folderWith({
		"d/talk.drawslides.xml": drawing(page("title-1")),
		"work/c.tex": "\\definecolor{accent}{HTML}{004D80}\n",
	});
	const settingsFile = path.join(folder, "d", "talk.drawslides.jsonc");
	const start = process.cwd();
	process.chdir(path.join(folder, "work"));
	try {
		const first = await run([
			"from-tex",
			"c.tex",
			"--project",
			"../d/talk.drawslides.xml",
		]);
		assert.equal(first.status, ExitStatus.DONE, first.err.join("\n"));
		assert.deepEqual(reference.readDeckFile(settingsFile).settings, {
			"drawSlidesCode.colors": { accent: "#004D80" },
		});
		assert.equal(
			reference.deckOfPath("../d", extensionRoot).key,
			settingsFile
		);
		for (const args of [
			["../d/talk.drawslides.xml"],
			["../d/talk.drawslides.jsonc"],
			["--project", "../d"],
		]) {
			const { status, out, err } = await run(["outline", ...args]);
			assert.equal(status, ExitStatus.DONE, err.join("\n"));
			assert.match(
				out[0],
				/^1 pages assembled from talk\.drawslides\.xml: /
			);
		}
		assert.deepEqual((await run(["outline", "gone"])).err, [
			`${path.join(folder, "work", "gone")} does not exist`,
		]);
	} finally {
		process.chdir(start);
	}
	assert.deepEqual(fs.readdirSync(path.join(folder, "work")), ["c.tex"]);
});

test("the build draws with the styles of the settings file before those of .vscode/settings.json", async (t) => {
	if (!(await browserFor(t, browserStarts))) {
		return;
	}
	const styles = (color, name) => ({
		"drawSlidesCode.listStyles": {
			bulleted: [{ indent: "20px", marker: "disc", color }],
		},
		"drawSlidesCode.deckStyles": {
			rectangle: { [name]: "rounded=1;" },
		},
	});
	const list = label(
		"l",
		"&lt;ul style=&quot;list-style-type: disc;&quot;&gt;&lt;li&gt;An item&lt;/li&gt;&lt;/ul&gt;",
		"deckStyle=own;"
	);
	const folder = folderWith({
		"talk.drawslides.jsonc": JSON.stringify(styles("#B30000", "own")),
		".vscode/settings.json": JSON.stringify(styles("#00B300", "shared")),
		"talk.drawslides.xml": drawing(
			page("title-1", list + label("m", "Text", "deckStyle=shared;"))
		),
	});
	const { status, err } = await run(["html", folder]);
	assert.equal(status, ExitStatus.DONE, err.join("\n"));
	const svg = fs.readFileSync(
		path.join(folder, "build", "talk", "slides", "slide-01.svg"),
		"utf8"
	);
	assert.match(svg, /li::marker \{ color: #B30000;/);
	assert.doesNotMatch(svg, /#00B300/);
	// A style that the setting lacks gives a warning, which names the one of the folder alone.
	const unknown = err.filter((line) => line.includes("links cells to"));
	assert.equal(unknown.length, 1);
	assert.match(unknown[0], /links cells to the styles shared, which/);
});

test("a folder with a settings file is refused by init, because no command would build the new presentation", async () => {
	const folder = folderWith({
		"talk.drawslides.jsonc": "{}",
		"talk.drawslides.xml": drawing(page("title-1")),
	});
	const before = treeOf(folder);
	const { status, err } = await run(["init", folder, "--title", "T"]);
	assert.equal(status, ExitStatus.STOPPED);
	assert.match(
		err[0],
		/talk\.drawslides\.jsonc describes a presentation in the folder/
	);
	assert.deepEqual(treeOf(folder), before);
});

test("from-tex ends the lines that it adds to a settings file as the file does", async () => {
	const folder = folderWith({
		"t.drawslides.jsonc": '{\r\n\t"title": "T"\r\n}\r\n',
		"t.drawslides.xml": drawing(page("title-1")),
		"c.tex": "% the markers\n\\definecolor{accent}{HTML}{004D80}\n",
	});
	const { status } = await run([
		"from-tex",
		path.join(folder, "c.tex"),
		"--project",
		folder,
	]);
	assert.equal(status, ExitStatus.DONE);
	assert.equal(
		fs.readFileSync(path.join(folder, "t.drawslides.jsonc"), "utf8"),
		[
			"{",
			'\t"title": "T",',
			'\t"drawSlidesCode.colors": {',
			"\t\t// the markers",
			'\t\t"accent": "#004D80"',
			"\t}",
			"}",
			"",
		].join("\r\n")
	);
});
