// The form in which the editor of the extension writes a section file, read in the draw.io editor of
// the submodule through the browser of the build, the mode normalize of the command line that
// writes it, and the warning of the build on a file out of it.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { after, test } = require("node:test");
const { loadTsModule } = require("../loadTsModule");
const { extensionRoot, folderWith, page, drawing } = require("./deckHelpers");

const forms = loadTsModule("deck/slideFileForms.ts");
const browser = loadTsModule("deck/deckBrowser.ts");
const commandLine = loadTsModule("deck/commandLine.ts");
const { parseXml } = loadTsModule("deck/xmlTree.ts");

const plain = (value) => JSON.parse(JSON.stringify(value));

const browserStarts = browser.launchBrowser().then(
	(launched) => launched,
	() => undefined
);

after(async () => {
	await (await browserStarts)?.close();
});

/** The attributes of the model of a page in the order of the editor. */
const MODEL =
	'grid="0" gridSize="10" guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="1" pageScale="1" pageWidth="1920" pageHeight="1080" math="1" shadow="0"';

/** A page in the form of a section file, with the attributes of its model and its cells. */
function sectionPage(name, model, cells = "") {
	return [
		`    <diagram id="${name}" name="${name}">`,
		`        <mxGraphModel ${model}>`,
		"            <root>",
		'                <mxCell id="0"/>',
		'                <mxCell id="1" parent="0"/>',
		...cells.split("\n").filter(Boolean),
		"            </root>",
		"        </mxGraphModel>",
		"    </diagram>",
	].join("\n");
}

/** A section file of the pages, in the form of the editor apart from the forms of the pages. */
function sectionFile(pages, end = "\n") {
	return (
		[
			`<mxfile host="65bd71144e" pages="${pages.length}">`,
			...pages,
			"</mxfile>",
		].join("\n") + end
	);
}

/**
 * A page of each form that the editor writes in another way: the position of the view, the
 * attributes of the model in the order of saveViewState, a `'` in the HTML of a label and in a
 * plain label, and a point with x="0", which draw.io leaves out. The last page is in the form.
 */
const FORMS = [
	sectionPage("view-1", `dx="1200" dy="800" ${MODEL}`),
	sectionPage(
		"order-1",
		MODEL.replace(' page="1"', "").replace('grid="0"', 'grid="0" page="1"')
	),
	sectionPage(
		"quote-1",
		MODEL,
		`                <mxCell id="q" parent="1" style="text;html=1;" value="&lt;ul&gt;&lt;li style=&quot;list-style-type: '-  '&quot;&gt;It's here&lt;/li&gt;&lt;/ul&gt;" vertex="1">
                    <mxGeometry height="100" width="400" x="100" y="100" as="geometry"/>
                </mxCell>
                <mxCell id="plain" parent="1" style="text;" value="Don't move" vertex="1">
                    <mxGeometry height="100" width="400" x="100" y="300" as="geometry"/>
                </mxCell>`
	),
	sectionPage(
		"default-1",
		MODEL,
		`                <mxCell id="e" edge="1" parent="1" style="endArrow=none;html=1;" value="">
                    <mxGeometry relative="1" x="0.05" as="geometry">
                        <mxPoint x="0" y="-26" as="offset"/>
                        <mxPoint x="100" y="100" as="sourcePoint"/>
                        <mxPoint x="500" y="100" as="targetPoint"/>
                    </mxGeometry>
                </mxCell>`
	),
	sectionPage("normal-1", MODEL),
];

/**
 * The cells of each page of a text by their ids, with the attributes of each element in the order
 * of their names, the references of XML read as their characters, and the x and the y of a point
 * that leaves them out read as 0, as draw.io reads them.
 */
function cellsOf(text) {
	const form = (element) => {
		const attributes = Object.fromEntries(element.attributes);
		if (element.tag === "mxPoint") {
			attributes.x ??= "0";
			attributes.y ??= "0";
		}
		return {
			tag: element.tag,
			attributes: Object.fromEntries(
				Object.entries(attributes).sort(([a], [b]) =>
					a.localeCompare(b)
				)
			),
			children: element.children.map(form),
		};
	};
	return parseXml(text).children.map((diagram) => ({
		name: diagram.attributes.find(([key]) => key === "name")[1],
		cells: diagram.children[0].children[0].children.map(form),
	}));
}

async function launched(t) {
	const started = await browserStarts;
	if (started === undefined) {
		t.skip("no headless browser starts on this machine");
	}
	return started;
}

/** The forms of the files, read in the editor of the browser. */
function readForms(started, files) {
	return forms.readSlideFileForms(files, {
		extensionRoot,
		browser: async () => started,
	});
}

/** Runs the command line on the arguments, and returns its exit status and what it printed. */
async function run(args) {
	const out = [];
	const err = [];
	const status = await commandLine.runCommandLine(
		args,
		{},
		extensionRoot,
		{ out: (line) => out.push(line), err: (line) => err.push(line) },
		new AbortController().signal
	);
	return { status, out, err };
}

test("the normal form writes each form of a page as the editor writes it, keeps the cells and the final newline, and is its own normal form", async (t) => {
	const started = await launched(t);
	if (started === undefined) {
		return;
	}
	const text = sectionFile(FORMS);
	const folder = folderWith({ "sections/1-forms.drawio.xml": text });
	const file = path.join(folder, "sections/1-forms.drawio.xml");
	const [form] = await readForms(started, [file]);

	assert.equal(form.problem, undefined);
	assert.equal(forms.isNormal(form), false);
	assert.deepEqual(form.changedPages, [
		"view-1",
		"order-1",
		"quote-1",
		"default-1",
	]);
	const normal = form.normal;
	assert.equal(
		normal.match(/<mxGraphModel [^>]*>/g).join("\n"),
		Array(FORMS.length).fill(`<mxGraphModel ${MODEL}>`).join("\n")
	);
	assert.match(
		normal,
		/value="&lt;ul&gt;&lt;li style=&quot;list-style-type: &#39;-  &#39;&quot;&gt;It&#39;s here&lt;\/li&gt;&lt;\/ul&gt;"/
	);
	assert.match(normal, /value="Don&#39;t move"/);
	assert.match(normal, /<mxPoint y="-26" as="offset"\/>/);
	assert.ok(normal.endsWith("</mxfile>\n"));
	assert.deepEqual(cellsOf(normal), cellsOf(text));
	// The text of the page in the form stays byte for byte.
	assert.ok(normal.includes(FORMS[4]));
	assert.equal(fs.readFileSync(file, "utf8"), text);

	fs.writeFileSync(file, normal);
	const [again] = await readForms(started, [file]);
	assert.equal(again.normal, normal);
	assert.ok(forms.isNormal(again));
	assert.deepEqual(again.changedPages, []);
});

test("the normal form keeps a file without a final newline without one, and a file of CRLF in CRLF", async (t) => {
	const started = await launched(t);
	if (started === undefined) {
		return;
	}
	const bare = sectionFile([FORMS[4]], "");
	const crlf = sectionFile(FORMS.slice(3), "\n").replace(/\n/g, "\r\n");
	const folder = folderWith({
		"sections/1-bare.drawio.xml": bare,
		"sections/2-crlf.drawio.xml": crlf,
	});
	const [bareForm, crlfForm] = await readForms(started, [
		path.join(folder, "sections/1-bare.drawio.xml"),
		path.join(folder, "sections/2-crlf.drawio.xml"),
	]);
	assert.ok(forms.isNormal(bareForm));
	assert.deepEqual(crlfForm.changedPages, ["default-1"]);
	assert.equal(
		crlfForm.normal,
		crlf.replace('<mxPoint x="0" y="-26"', '<mxPoint y="-26"')
	);
});

test("a file that the editor does not open has no normal form, and the writing leaves it as it is", async (t) => {
	const started = await launched(t);
	if (started === undefined) {
		return;
	}
	// draw.io refuses two pages of one id.
	const twice = sectionFile([FORMS[0], FORMS[0]]);
	const folder = folderWith({
		"sections/1-twice.drawio.xml": twice,
		"sections/2-view.drawio.xml": sectionFile([FORMS[0]]),
	});
	const found = await readForms(started, [
		path.join(folder, "sections/1-twice.drawio.xml"),
		path.join(folder, "sections/2-view.drawio.xml"),
	]);
	assert.equal(found[0].normal, undefined);
	assert.match(
		found[0].problem,
		/^the draw.io editor does not open the file: view-1: Duplicate page ID/
	);
	// The file after it is read alone.
	assert.deepEqual(found[1].changedPages, ["view-1"]);

	const written = forms.writeNormalForms(found);
	assert.deepEqual(
		written.map((form) => path.basename(form.file)),
		["2-view.drawio.xml"]
	);
	assert.equal(
		fs.readFileSync(
			path.join(folder, "sections/1-twice.drawio.xml"),
			"utf8"
		),
		twice
	);
	const report = forms.normalizationReport(found, written, folder);
	assert.deepEqual(report.lines, [
		`${path.normalize(
			"sections/2-view.drawio.xml"
		)} written in the form of the editor, which changes the page view-1`,
		"2 section files: 1 written in the form of the editor, 0 already in it, 1 without that form",
	]);
	assert.deepEqual(report.warnings, [
		`${path.normalize("sections/1-twice.drawio.xml")}: ${
			found[0].problem
		}, so the file stays as it is`,
	]);
});

test("a file that changes on disk after it was read stays as it is", async (t) => {
	const started = await launched(t);
	if (started === undefined) {
		return;
	}
	const folder = folderWith({
		"sections/1-view.drawio.xml": sectionFile([FORMS[0]]),
	});
	const file = path.join(folder, "sections/1-view.drawio.xml");
	const found = await readForms(started, [file]);
	const edited = sectionFile([FORMS[0], FORMS[4]]);
	fs.writeFileSync(file, edited);
	assert.deepEqual(forms.writeNormalForms(found), []);
	assert.equal(fs.readFileSync(file, "utf8"), edited);
	assert.match(
		forms.normalizationReport(found, [], folder).warnings[0],
		/1-view\.drawio\.xml changed while it was read, so it stays as it is/
	);
});

test("the mode normalize writes the section files of a deck in the form of the editor, and --check names the files out of it", async (t) => {
	const started = await launched(t);
	if (started === undefined) {
		return;
	}
	const outOfForm = sectionFile([FORMS[0], FORMS[4]]);
	const inForm = sectionFile([FORMS[4].replace(/normal-1/g, "other-1")]);
	const folder = folderWith({
		"package.json": "{}",
		"sections/1-view.drawio.xml": outOfForm,
		"sections/2-normal.drawio.xml": inForm,
	});
	const first = path.join(folder, "sections/1-view.drawio.xml");

	const checked = await run(["normalize", folder, "--check"]);
	assert.equal(checked.status, commandLine.ExitStatus.STOPPED);
	assert.deepEqual(checked.out, [
		`${path.normalize(
			"sections/1-view.drawio.xml"
		)} is not in the form of the editor, which changes the page view-1`,
		"2 section files: 1 not in the form of the editor, 1 already in it",
	]);
	assert.equal(fs.readFileSync(first, "utf8"), outOfForm);

	const written = await run(["normalize", folder]);
	assert.equal(written.status, commandLine.ExitStatus.DONE);
	assert.equal(
		written.out.at(-1),
		"2 section files: 1 written in the form of the editor, 1 already in it"
	);
	assert.equal(
		fs.readFileSync(first, "utf8"),
		outOfForm.replace(' dx="1200" dy="800"', "")
	);
	assert.equal(
		fs.readFileSync(
			path.join(folder, "sections/2-normal.drawio.xml"),
			"utf8"
		),
		inForm
	);
	assert.equal((await run(["normalize", folder, "--check"])).status, 0);
});

test("the build warns of a section file out of the form with the command that writes it, from the cache for a text checked before", async (t) => {
	const started = await launched(t);
	if (started === undefined) {
		return;
	}
	const folder = folderWith({
		"sections/1-view.drawio.xml": sectionFile([FORMS[0]]),
		"sections/2-normal.drawio.xml": sectionFile([FORMS[4]]),
		"sections/3-hand.drawio.xml": drawing(page("hand-1")),
	});
	const files = [
		"sections/1-view.drawio.xml",
		"sections/2-normal.drawio.xml",
		"sections/3-hand.drawio.xml",
	].map((file) => path.join(folder, file));
	const cache = path.join(folder, "build/slide-file-forms.json");
	const inputs = { extensionRoot, browser: async () => started };
	const expected = [
		`${path.normalize(
			"sections/1-view.drawio.xml"
		)} is not in the form that the editor writes, so the editor rewrites the page view-1 at the first page selection or save. ${
			forms.NORMALIZE_HINT
		}.`,
		`${path.normalize(
			"sections/3-hand.drawio.xml"
		)} is not in the form that the editor writes, so the editor rewrites the page hand-1 at the first page selection or save. ${
			forms.NORMALIZE_HINT
		}.`,
	];
	assert.deepEqual(
		await forms.slideFileFormWarnings(files, folder, cache, inputs),
		expected
	);
	assert.ok(fs.existsSync(cache));
	// A browser that does not start shows that the second check reads the cache alone.
	const noBrowser = {
		extensionRoot,
		browser: () => Promise.reject(new Error("no browser")),
	};
	assert.deepEqual(
		await forms.slideFileFormWarnings(files, folder, cache, noBrowser),
		expected
	);
	const found = await readForms(started, files);
	forms.writeNormalForms(found);
	assert.deepEqual(
		await forms.slideFileFormWarnings(files, folder, cache, inputs),
		[]
	);
	assert.deepEqual(
		await forms.slideFileFormWarnings(files, folder, cache, noBrowser),
		[]
	);
});

test("the comparison of the cells names a cell whose geometry, text or style changes, a cell added, a new order, and a changed attribute of a model, and reads an empty page as the root of a new model", async (t) => {
	const started = await launched(t);
	if (started === undefined) {
		return;
	}
	const editor = await forms.openFormEditor(started, extensionRoot);
	t.after(() => editor.close());
	const changedCells = (text, xml) =>
		editor.evaluate(
			`window.drawSlidesCodeChangedCells(${JSON.stringify(
				text
			)}, ${JSON.stringify(xml)})`
		);
	const cells = (...ids) =>
		ids
			.map(
				(id) =>
					`<mxCell id="${id}" parent="1" style="text;html=1;" value="${id}" vertex="1"><mxGeometry x="10" y="10" width="100" height="50" as="geometry"/></mxCell>`
			)
			.join("\n");
	const text = sectionFile([
		sectionPage("one-1", MODEL, cells("a", "b", "c")),
		`    <diagram id="empty-1" name="empty-1"/>`,
	]);
	const edit = (from, to) => text.replace(from, to);
	const emptyRoot = sectionPage("empty-1", MODEL);

	assert.deepEqual(
		plain(
			await changedCells(
				text,
				edit(`    <diagram id="empty-1" name="empty-1"/>`, emptyRoot)
			)
		),
		[]
	);
	assert.deepEqual(
		plain(await changedCells(text, edit('value="b"', 'value="b2"'))),
		["the cell b of the page one-1"]
	);
	assert.deepEqual(
		plain(
			await changedCells(
				text,
				edit(
					'id="c" parent="1" style="text;html=1;" value="c" vertex="1"><mxGeometry x="10"',
					'id="c" parent="1" style="text;html=1;" value="c" vertex="1"><mxGeometry x="11"'
				)
			)
		),
		["the cell c of the page one-1"]
	);
	assert.deepEqual(
		plain(
			await changedCells(
				text,
				edit(
					'style="text;html=1;" value="a"',
					'style="text;" value="a"'
				)
			)
		),
		["the cell a of the page one-1"]
	);
	assert.deepEqual(
		plain(
			await changedCells(
				text,
				edit(cells("a", "b", "c"), cells("a", "b", "c", "d"))
			)
		),
		["the cell d of the page one-1"]
	);
	assert.deepEqual(
		plain(
			await changedCells(
				text,
				edit(cells("a", "b", "c"), cells("b", "a", "c"))
			)
		),
		["the order of the cells of the page one-1"]
	);
	// The model of a page keeps its attributes, except dx and dy, and gains no size of a page.
	const withModel = (model) => sectionFile([sectionPage("one-1", model, cells("a"))]);
	assert.deepEqual(plain(await changedCells(withModel(`dx="12" dy="-30" ${MODEL}`), withModel(MODEL))), []);
	assert.deepEqual(
		plain(await changedCells(withModel(MODEL.replace(' math="1"', "")), withModel(MODEL))),
		[]
	);
	assert.deepEqual(
		plain(
			await changedCells(
				withModel(MODEL.replace(' pageWidth="1920" pageHeight="1080"', "")),
				withModel(MODEL.replace('pageWidth="1920" pageHeight="1080"', 'pageWidth="827" pageHeight="1169"'))
			)
		),
		[
			"the attribute pageWidth of the model of the page one-1",
			"the attribute pageHeight of the model of the page one-1",
		]
	);
	assert.deepEqual(
		plain(await changedCells(withModel(MODEL), withModel(MODEL.replace('math="1"', 'math="0"')))),
		["the attribute math of the model of the page one-1"]
	);
	// A label whose HTML reads the same, and a point that leaves out x="0", are the same cell.
	const quoted = sectionFile([
		sectionPage(
			"one-1",
			MODEL,
			`<mxCell id="q" parent="1" style="text;html=1;" value="&lt;span style=&quot;font-family: 'A'&quot;&gt;x&lt;/span&gt;" vertex="1"><mxGeometry relative="1" as="geometry"><mxPoint x="0" y="5" as="offset"/></mxGeometry></mxCell>`
		),
	]);
	assert.deepEqual(
		plain(
			await changedCells(
				quoted,
				quoted
					.replace("font-family: 'A'", "font-family: &#39;A&#39;")
					.replace('<mxPoint x="0" y="5"', '<mxPoint y="5"')
			)
		),
		[]
	);
});
