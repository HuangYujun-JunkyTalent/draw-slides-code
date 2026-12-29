// The words that the check of the language of a label accepts, through language-check.plugin.js in
// the draw.io editor of the submodule, driven headless through the browser of the build: the words
// of the settings file of the deck, which the extension gives the page and gives it again after a
// change of the file.
const assert = require("node:assert/strict");
const http = require("node:http");
const { test } = require("node:test");
const { slidePlugins } = require("./editorServer");
const { LIST_SETTINGS, useBrowser, withEditor } = require("./slideListHarness");

useBrowser();

/** A LanguageTool server on this machine that finds every word but `the` misspelt. */
function languageToolStub() {
	const server = http.createServer((request, response) => {
		let body = "";
		request.on("data", (chunk) => (body += chunk));
		request.on("end", () => {
			const { annotation } = JSON.parse(new URLSearchParams(body).get("data"));
			const text = annotation.map((piece) => piece.text ?? " ".repeat(piece.markup.length)).join("");
			const matches = [...text.matchAll(/[A-Za-z]+/g)]
				.filter(([word]) => word.toLowerCase() !== "the")
				.map(({ 0: word, index }) => ({
					message: "Possible spelling mistake found.",
					offset: index,
					length: word.length,
					replacements: [],
					rule: { id: "SPELLING", category: { id: "TYPOS" } },
				}));
			response.setHeader("Access-Control-Allow-Origin", "*");
			response.end(JSON.stringify({ matches }));
		});
	});
	return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

/** The words that the editor underlines as misspelt. */
function underlined(editorPage) {
	return editorPage.evaluate(() =>
		[...(CSS.highlights.get("language-check-spelling") ?? [])].map((range) => range.toString())
	);
}

/** Waits until the editor underlines the words, and no other. */
async function waitForUnderlined(editorPage, words) {
	await editorPage
		.waitForFunction(
			(expected) =>
				CSS.highlights.has("language-check-spelling") &&
				[...CSS.highlights.get("language-check-spelling")].map(String).join(" ") === expected,
			words.join(" ")
		)
		.catch(() => {});
	assert.deepEqual(await underlined(editorPage), words);
}

test("the language check accepts the words of the settings file of the deck, and those that a change of the file adds", async (t) => {
	const server = await languageToolStub();
	t.after(() => server.close());
	const settings = {
		...LIST_SETTINGS,
		languageTool: `http://127.0.0.1:${server.address().port}`,
		words: ["Antichain"],
	};
	const options = { settings, plugins: slidePlugins(["deck-files.js", "slide-settings.js", "language-check.plugin.js"]), outline: null };
	await withEditor(
		t,
		"kennedy",
		async (editorPage) => {
			await editorPage.evaluate(() => {
				const { graph } = window.testUi.editor;
				graph.startEditingAtCell(graph.model.getCell("title-intro-1"));
			});
			await editorPage.keyboard.press("ControlOrMeta+A");
			await editorPage.keyboard.type("the antichain poset lattice");
			await waitForUnderlined(editorPage, ["poset", "lattice"]);
			await editorPage.evaluate(() =>
				window.toEditor({ action: "drawSlidesCodeSettings", settings: { words: ["antichain", " poset "] } })
			);
			await editorPage.keyboard.type(" the");
			await waitForUnderlined(editorPage, ["lattice"]);
		},
		options
	);
});
