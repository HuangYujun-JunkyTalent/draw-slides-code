const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const installedFormatter = require("xml-formatter");
const { loadTsModule } = require("../loadTsModule");

const { formatXml } = loadTsModule("vendor/xml-formatter/formatXml.ts");
const { formatDrawioXml } = loadTsModule("utils/formatDrawioXml.ts");

const root = path.resolve(__dirname, "../..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

/** The drawings of the repository that the identity test formats, by their paths from the root. */
const DRAWINGS = [
	"deck-templates/slide-format.drawio.xml",
	"test/fixtures/constructs/deck/sections/1-intro.drawio.xml",
	"test/fixtures/constructs/deck/sections/2-results.drawio.xml",
	"test/fixtures/constructs/deck/sections/3-backup-slides.drawio.xml",
	"examples/temp/Large.drawio",
	"examples/temp/Example.drawio",
	"examples/temp/Example.drawio.svg",
	"examples/use-cases/class-diagrams.dio",
	"examples/inline-editor/linked-diagram.drawio.svg",
	"architecture.drawio.svg",
];

/** A text with each construct that the parser reads: a declaration, a doctype, comments, CDATA, text and `xml:space`. */
const CONSTRUCTS = [
	'<?xml version="1.0" encoding="UTF-8"?>',
	"<!DOCTYPE note>",
	"<!-- a comment -->",
	'<root a="1" b=\'two\' c=bare>',
	"  <empty></empty><self/><self-spaced />",
	"  <text>  some text  <b>bold</b> tail </text>",
	'  <pre xml:space="preserve">  kept  <i> as is </i>  </pre>',
	"  <![CDATA[x < y]]>",
	"  <?target data=\"1\"?>",
	"  <!-- a comment\nover two lines -->",
	"</root>",
].join("\n");

/** A file of draw.io with the pages of the template, repeated. */
function repeatedTemplate(copies) {
	const pages = read("deck-templates/slide-format.drawio.xml").match(
		/<diagram [\s\S]*?<\/diagram>/g
	);
	const repeated = Array.from({ length: copies }, (_, copy) =>
		pages.map((page) => page.replace(/ id="/g, ` id="c${copy}-`))
	).flat();
	return `<mxfile host="65bd71144e">${repeated.join("")}</mxfile>`;
}

test("the copy formats each drawing of the repository as the installed xml-formatter 2.3.0 does", () => {
	for (const file of DRAWINGS) {
		const text = read(file);
		assert.equal(formatXml(text), installedFormatter(text), file);
		assert.equal(
			formatXml(text, { lineSeparator: "\n" }),
			installedFormatter(text, { lineSeparator: "\n" }),
			file
		);
	}
	const copies = repeatedTemplate(80);
	assert.equal(formatXml(copies), installedFormatter(copies));
});

test("the copy formats every construct of the parser and every option as the installed xml-formatter does", () => {
	const optionSets = [
		{},
		{ indentation: "\t" },
		{ collapseContent: true },
		{ whiteSpaceAtEndOfSelfclosingTag: true },
		{ filter: (node) => node.type !== "Comment" },
	];
	for (const options of optionSets) {
		assert.equal(
			formatXml(CONSTRUCTS, { ...options }),
			installedFormatter(CONSTRUCTS, { ...options }),
			JSON.stringify(Object.keys(options))
		);
	}
	assert.throws(() => formatXml("<a/><b/>"), /Found multiple root nodes/);
	assert.throws(() => formatXml("text"), /Failed to parse XML/);
});

test("the time of the copy grows in proportion to the length of the text", () => {
	const short = repeatedTemplate(20);
	const long = repeatedTemplate(80);
	const fastest = (text) => {
		let best = Infinity;
		for (let run = 0; run < 15; run++) {
			const start = process.hrtime.bigint();
			formatXml(text);
			best = Math.min(best, Number(process.hrtime.bigint() - start));
		}
		return best;
	};
	fastest(short);
	const ratio = fastest(long) / fastest(short);
	// Four times the text takes about four times as long, and sixteen times for a quadratic parser.
	// The bound of 12 leaves room for a loaded machine, on which the fastest of five runs gave 10.5.
	assert.ok(ratio < 12, `four times the text took ${ratio.toFixed(1)} times as long`);
});

test("a drawing takes the line separator of its document, and a final line separator when the document ends with one", () => {
	const xml = '<mxfile host="65bd71144e"><diagram id="a" name="a-1"/></mxfile>';
	const lines = ['<mxfile host="65bd71144e">', '    <diagram id="a" name="a-1"/>', "</mxfile>"];
	assert.equal(formatDrawioXml(xml, "\n", ""), lines.join("\n"));
	assert.equal(formatDrawioXml(xml, "\n", "<mxfile/>"), lines.join("\n"));
	assert.equal(formatDrawioXml(xml, "\n", "<mxfile/>\n"), lines.join("\n") + "\n");
	assert.equal(formatDrawioXml(xml, "\r\n", "<mxfile/>"), lines.join("\r\n"));
	assert.equal(
		formatDrawioXml(xml, "\r\n", "<mxfile>\r\n</mxfile>\r\n"),
		lines.join("\r\n") + "\r\n"
	);
});

test("the template of a deck, which ends in a line separator, is its own formatted text", () => {
	const text = read("deck-templates/slide-format.drawio.xml");
	assert.equal(formatDrawioXml(text, "\n", text), text);
	assert.equal(formatDrawioXml(text, "\n", text.trimEnd()), text.trimEnd());
});

test("the host of the extension takes the place of the host of draw.io, and is added as an attribute of its own to an <mxfile> without one", () => {
	const { withExtensionHost, EXTENSION_HOST } = loadTsModule("utils/formatDrawioXml.ts");
	assert.equal(
		withExtensionHost('<mxfile host="app.diagrams.net" agent="a"><diagram id="1" name="a-1" /></mxfile>'),
		`<mxfile host="${EXTENSION_HOST}" agent="a"><diagram id="1" name="a-1" /></mxfile>`
	);
	assert.equal(
		withExtensionHost('<mxfile agent="a"><diagram id="1" name="a-1" /></mxfile>'),
		`<mxfile host="${EXTENSION_HOST}" agent="a"><diagram id="1" name="a-1" /></mxfile>`
	);
	assert.equal(
		withExtensionHost('<mxfile><diagram id="1" name="a-1" /></mxfile>'),
		`<mxfile host="${EXTENSION_HOST}"><diagram id="1" name="a-1" /></mxfile>`
	);
});

test("the host of the extension takes the place of a host anywhere among the attributes, and no other text changes", () => {
	const { withExtensionHost, EXTENSION_HOST } = loadTsModule("utils/formatDrawioXml.ts");
	const cases = [
		// The host after another attribute, as draw.io writes the attributes that a file already had.
		['<mxfile agent="a" host="app.diagrams.net" version="1"><diagram/></mxfile>', ' agent="a" version="1"><diagram/></mxfile>'],
		["<mxfile agent='a' host='app.diagrams.net'><diagram/></mxfile>", " agent='a'><diagram/></mxfile>"],
		['<mxfile\n  agent="a"\n  host = "x"\n><diagram/></mxfile>', '\n  agent="a"\n><diagram/></mxfile>'],
		// A value and a longer name that only hold the word stay.
		['<mxfile agent="a > b host=&quot;x&quot;" ghost="1" hosts="2"/>', ' agent="a > b host=&quot;x&quot;" ghost="1" hosts="2"/>'],
		['<mxfile agent=\'b host="x"\'/>', ' agent=\'b host="x"\'/>'],
		['<mxfile><diagram host="page"/></mxfile>', '><diagram host="page"/></mxfile>'],
	];
	for (const [xml, rest] of cases) {
		assert.equal(withExtensionHost(xml), `<mxfile host="${EXTENSION_HOST}"${rest}`);
	}
	assert.equal(withExtensionHost("<mxfiles/>"), "<mxfiles/>");
});
