// The gray rows of the other section files in the Slides list, through the plugins of the list in
// the draw.io editor of the submodule, driven headless through the browser of the build: a hidden
// page of another file stays out of the slide before it, a new outline that renumbers the pages of
// another file draws their previews again, and the list asks for the saved pages of the rows in
// view alone.
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { page, drawing } = require("./deckHelpers");
const { useBrowser, withEditor, sendOutline, exampleCells: cells } = require("./slideListHarness");

useBrowser();

const CURRENT = "sections/2-results.drawio.xml";

/**
 * The outline of the sections, each a file, a number, a name and the ids of its pages, which are
 * also their names, with a revision of the saved pages of each file, as the extension sends it,
 * which stays while the pages of the file stay.
 */
function outline(sections) {
	return {
		currentFile: CURRENT,
		sections: sections.map(([file, number, name, pages]) => ({
			file,
			number,
			name,
			revision: pages.join(","),
			pages: pages.map((id) => ({ id, name: id })),
		})),
	};
}

const NAMES = ["plot-1", "plot-2", "plot-3-hide", "end-1"];

test("a hidden page of another section file of the slide name of the last row of the drawing is no step of that row", async (t) => {
	await withEditor(
		t,
		"kennedy",
		async (editorPage) => {
			const other = await editorPage.evaluate(() =>
				Array.from(document.querySelectorAll(".slide-nav-other.slide-nav-row")).map(
					(row) => row.getAttribute("data-page-id") + (row.classList.contains("slide-nav-step") ? " step" : "")
				)
			);
			assert.deepEqual(other, ["end-2-hide", "thanks-1"]);
		},
		{
			file: drawing(...NAMES.map((name) => page(name, cells(name)))),
			outline: outline([
				[CURRENT, 2, "results", NAMES],
				["sections/3-end.drawio.xml", 3, "end", ["end-2-hide", "thanks-1"]],
			]),
		}
	);
});

/** The saved page of the id, whose title holds the numbers of the slide. */
function saved(id) {
	return { id, diagram: page(id, cells(id).replace(`value="${id}"`, `value="${id} %slide%/%slides%"`)) };
}

function answerAll(editorPage) {
	return editorPage.evaluate((pages) => {
		const asked = window.sent.filter((sent) => sent.event === "drawSlidesCodeSectionPages");
		window.sent = [];
		for (const ask of asked) {
			window.toEditor({ action: "drawSlidesCodeSectionPages", file: ask.file, pages: ask.pageIds.map((id) => pages[id]) });
		}
		return asked.map((ask) => ask.pageIds);
	}, Object.fromEntries(["title-1", "intro-1", "extra-1", "proof-1"].map((id) => [id, saved(id)])));
}

function previewOf(editorPage, id) {
	return editorPage.evaluate(
		(pageId) => document.querySelector(`.slide-nav-other[data-page-id="${pageId}"] .slide-nav-preview img`)?.getAttribute("src") ?? "",
		id
	);
}

test("a new outline that renumbers the pages of another section file draws their previews again with the new numbers", async (t) => {
	await withEditor(
		t,
		"kennedy",
		async (editorPage) => {
			await editorPage.waitForFunction(() => window.sent.some((sent) => sent.event === "drawSlidesCodeSectionPages"));
			await answerAll(editorPage);
			await editorPage.waitForFunction(
				() => (document.querySelector('.slide-nav-other[data-page-id="proof-1"] .slide-nav-preview img')?.getAttribute("src") ?? "").startsWith("data:image/png"),
				null,
				{ timeout: 30000 }
			);
			const before = await previewOf(editorPage, "proof-1");
			// A slide added to the first file moves proof-1 from slide 4 to slide 5, with the same saved
			// text, so the third file keeps its revision and the numbers alone draw its preview again.
			await sendOutline(
				editorPage,
				outline([
					["sections/1-opening.drawio.xml", 1, "opening", ["title-1", "intro-1", "extra-1"]],
					[CURRENT, 2, "results", NAMES],
					["sections/3-backup-slides.drawio.xml", 3, "backup-slides", ["proof-1"]],
				])
			);
			await editorPage.waitForFunction(() => window.sent.some((sent) => sent.event === "drawSlidesCodeSectionPages"));
			await answerAll(editorPage);
			await editorPage.waitForFunction(
				(old) => {
					const src = document.querySelector('.slide-nav-other[data-page-id="proof-1"] .slide-nav-preview img')?.getAttribute("src") ?? "";
					return src.startsWith("data:image/png") && src !== old;
				},
				before,
				{ timeout: 15000 }
			);
		},
		{
			file: drawing(...NAMES.map((name) => page(name, cells(name)))),
			outline: outline([
				["sections/1-opening.drawio.xml", 1, "opening", ["title-1", "intro-1"]],
				[CURRENT, 2, "results", NAMES],
				["sections/3-backup-slides.drawio.xml", 3, "backup-slides", ["proof-1"]],
			]),
			height: 2000,
		}
	);
});

test("the list asks for the saved pages of the rows of another section file in view alone, and for more as the list scrolls to them", async (t) => {
	const many = Array.from({ length: 30 }, (_, index) => `slide${index + 1}-1`);
	await withEditor(
		t,
		"kennedy",
		async (editorPage) => {
			await editorPage.waitForFunction(() => window.sent.some((sent) => sent.event === "drawSlidesCodeSectionPages"));
			const first = await editorPage.evaluate(() => window.sent.filter((sent) => sent.event === "drawSlidesCodeSectionPages").flatMap((sent) => sent.pageIds));
			assert.ok(first.length > 0 && first.length < many.length, `asked ${first.length} of ${many.length}`);
			await editorPage.evaluate(() => {
				window.sent = [];
				const list = document.querySelector(".slide-nav-list");
				list.scrollTop = list.scrollHeight;
			});
			await editorPage.waitForFunction(() => window.sent.some((sent) => sent.event === "drawSlidesCodeSectionPages"));
			const more = await editorPage.evaluate(() => window.sent.filter((sent) => sent.event === "drawSlidesCodeSectionPages").flatMap((sent) => sent.pageIds));
			assert.ok(more.includes(many[many.length - 1]));
			assert.ok(!more.some((id) => first.includes(id)));
		},
		{
			file: drawing(...NAMES.map((name) => page(name, cells(name)))),
			outline: outline([
				[CURRENT, 2, "results", NAMES],
				["sections/3-more.drawio.xml", 3, "more", many],
			]),
			height: 700,
		}
	);
});

test("in a deck of slide files, each section heads the rows of its slide files once, and the heading names its files", async (t) => {
	const current = "slides/plot.drawio.xml";
	const sections = [
		["slides/title.drawio.xml", 1, "opening", ["title-1"]],
		["slides/intro.drawio.xml", 2, "results", ["intro-1"]],
		[current, 2, "results", ["plot-1", "plot-2"]],
		["slides/proof.drawio.xml", 3, "backup-slides", ["proof-1"]],
		["slides/extra.drawio.xml", 3, "backup-slides", ["extra-1"]],
	];
	await withEditor(
		t,
		"kennedy",
		async (editorPage) => {
			const headings = await editorPage.evaluate(() =>
				Array.from(document.querySelectorAll(".slide-nav-section")).map((heading) => [
					heading.textContent,
					heading.getAttribute("title"),
					heading.classList.contains("slide-nav-other"),
				])
			);
			assert.deepEqual(headings, [
				["1 Opening", "slides/title.drawio.xml", true],
				["2 Results", "slides/intro.drawio.xml\nslides/plot.drawio.xml", true],
				["3 Backup slides", "slides/proof.drawio.xml\nslides/extra.drawio.xml", true],
			]);
			const numbers = await editorPage.evaluate(() =>
				Array.from(document.querySelectorAll(".slide-nav-row")).map((row) => row.querySelector(".slide-nav-number").textContent)
			);
			assert.deepEqual(numbers, ["1", "2", "3", "step 2", "4", "5"]);
		},
		{
			file: drawing(page("plot-1", cells("plot-1")), page("plot-2", cells("plot-2"))),
			outline: { ...outline(sections), currentFile: current },
		}
	);
});
