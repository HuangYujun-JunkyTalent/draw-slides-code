const assert = require("node:assert/strict");
const { test } = require("node:test");
const { loadTsModule, useStandIn } = require("../loadTsModule");
const standIn = require("../vscodeStandIn");

useStandIn("vscode", standIn.vscode);
const { DocumentTextWriter, DocumentNotWritten } = loadTsModule("utils/DocumentTextWriter.ts");

/** A drawing of three pages, with the label of the second page. */
const drawing = (label) =>
	[
		"<mxfile>",
		'    <diagram id="a" name="a-1"/>',
		`    <diagram id="b" name="b-1"><mxCell id="t" value="${label}"/></diagram>`,
		'    <diagram id="c" name="c-1"/>',
		"</mxfile>",
		"",
	].join("\n");

/** A promise and the function that resolves it. */
function deferred() {
	let resolve;
	const promise = new Promise((done) => (resolve = done));
	return { promise, resolve };
}

function open(text) {
	standIn.resetState();
	const document = standIn.textDocument("/deck/sections/1-a.drawio.xml", text);
	standIn.state().textDocuments.push(document);
	return document;
}

test("a write replaces the changed span alone and leaves the rest of the document as it was", async () => {
	const document = open(drawing("one"));
	const writer = new DocumentTextWriter(document);

	await writer.write(async () => drawing("two"));

	assert.equal(document.getText(), drawing("two"));
	assert.equal(writer.lastText, drawing("two"));
	const [[replacement]] = standIn.state().appliedEdits;
	assert.deepEqual(
		[replacement.range.start.offset, replacement.range.end.offset, replacement.text],
		[drawing("").indexOf('"/></diagram>'), drawing("one").indexOf('"/></diagram>'), "two"]
	);
});

test("a text that the document already holds writes nothing", async () => {
	const document = open(drawing("one"));
	const writer = new DocumentTextWriter(document);

	await writer.write(async () => drawing("one"));

	assert.deepEqual(standIn.state().appliedEdits, []);
});

test("two writes that arrive together reach the document in their order, each from the text that the first left", async () => {
	const document = open(drawing("one"));
	const writer = new DocumentTextWriter(document);
	const held = deferred();
	const seen = [];
	standIn.state().answers.applyEdit = [
		() => {
			seen.push(document.getText());
			return held.promise;
		},
		() => {
			seen.push(document.getText());
			return true;
		},
	];

	const first = writer.write(async () => drawing("two"));
	const second = writer.write(async () => drawing("six"));
	await new Promise((done) => setImmediate(done));
	assert.equal(seen.length, 1, "the second write waits for the first");
	assert.equal(writer.isWriting, true);

	held.resolve(true);
	await Promise.all([first, second]);

	assert.deepEqual(seen, [drawing("one"), drawing("two")]);
	assert.equal(document.getText(), drawing("six"));
	assert.equal(writer.lastText, drawing("six"));
	assert.equal(writer.isWriting, false);
	assert.deepEqual(
		standIn.state().appliedEdits.map(([replacement]) => replacement.text),
		["two", "six"]
	);
});

test("a write after a refused write still runs, and a refused write rejects, keeps the last text and shows the error", async () => {
	const document = open(drawing("one"));
	const writer = new DocumentTextWriter(document);
	standIn.state().answers.applyEdit = [false];

	const failed = writer.write(async () => drawing("two"));
	const thrown = writer.write(async () => {
		throw new Error("no export");
	});
	const next = writer.write(async () => drawing("three"));

	await assert.rejects(failed, DocumentNotWritten);
	assert.equal(writer.lastText, drawing("one"));
	await assert.rejects(thrown, /no export/);
	await next;
	assert.equal(standIn.messagesOf("error").length, 1);
	assert.match(standIn.lastMessageOf("error").text, /Could not apply Draw.io document changes/);
	assert.equal(document.getText(), drawing("three"));
	assert.equal(writer.lastText, drawing("three"));
});

test("an edit that lands beside another change of the document is followed by a replacement of the whole text", async () => {
	const document = open(drawing("one"));
	const writer = new DocumentTextWriter(document);
	standIn.state().answers.applyEdit = [
		() => {
			// A change from elsewhere lands between the span and the edit.
			document.text = "<!-- typed -->" + document.text;
			return true;
		},
	];

	await writer.write(async () => drawing("two"));

	assert.equal(document.getText(), drawing("two"));
	assert.equal(writer.lastText, drawing("two"));
	const replacements = standIn.state().appliedEdits.map(([replacement]) => replacement);
	assert.equal(replacements.length, 2);
	assert.equal(replacements[1].range.start.offset, 0);
	assert.equal(replacements[1].text, drawing("two"));
	assert.deepEqual(standIn.messagesOf("error"), []);
});

test("a document whose lines end in \\r\\n keeps them after a write", async () => {
	const crlf = (text) => text.replace(/\n/g, "\r\n");
	const document = open(crlf(drawing("one")));
	const writer = new DocumentTextWriter(document);

	await writer.write(async () => crlf(drawing("two")));

	assert.equal(document.eol, standIn.vscode.EndOfLine.CRLF);
	assert.equal(document.getText(), crlf(drawing("two")));
	assert.equal(standIn.state().appliedEdits[0][0].text, "two");
});
