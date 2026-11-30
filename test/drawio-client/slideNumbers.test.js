// The status bar of the slide number and the export of a chosen slide number, through the stand-in
// of VS Code, clients that send the place of their current page, and panels that become active.
const assert = require("node:assert/strict");
const path = require("node:path");
const { test } = require("node:test");
const { loadTsModule, useStandIn } = require("../loadTsModule");
const standIn = require("../vscodeStandIn");
const { folderWith, page, drawing } = require("../deck/deckHelpers");

useStandIn("vscode", standIn.vscode);
const { slideStatus, withExportNumbers, withPlaceholderNumbers, noteDeckOutline } = loadTsModule(
	"DrawioClient/slideNumbers.ts"
);
const { DeckSessions } = loadTsModule("DrawioClient/deckSession.ts");
const { Uri } = standIn.vscode;

/** The place of a page of section 2 results, with the fields given. */
function position(fields = {}) {
	return {
		saved: true,
		hidden: false,
		slide: "12",
		slides: "61",
		backup: false,
		step: 2,
		steps: 3,
		section: { number: 2, name: "results" },
		unsaved: [],
		...fields,
	};
}

test("the status bar shows the slide and the total, the backup total, a hidden page, a page not saved and a deck that does not read", () => {
	assert.deepEqual(slideStatus(position()), {
		text: "Slide 12/61",
		tooltip: "Slide 12 of 61, step 2 of 3, in section 2 results.",
	});
	assert.deepEqual(
		slideStatus(
			position({
				slide: "41",
				slides: "40-54",
				backup: true,
				step: 1,
				steps: 1,
				section: { number: 8, name: "backup-slides" },
			})
		),
		{
			text: "Slide 41/40-54",
			tooltip:
				"Backup slide 41, of 40-54 slides with the backup slides, step 1 of 1, in section 8 backup-slides.",
		}
	);
	assert.deepEqual(
		slideStatus(position({ hidden: true, slide: null, slides: null, step: 0, steps: 0 })),
		{
			text: "Hidden page",
			tooltip: "The name of the page ends in -hide, so the page takes no number, in section 2 results.",
		}
	);
	assert.equal(slideStatus(position({ saved: false, slide: null, slides: null })).text, "Page not saved");
	assert.deepEqual(
		slideStatus(position({ saved: false, slide: null, section: null, problem: "two files of number 2" })),
		{
			text: "$(warning) No slide numbers",
			tooltip:
				"The deck does not read, so the editor draws %slide% and %slides%: two files of number 2",
		}
	);
});

test("the status bar warns when a section file has unsaved changes", () => {
	assert.deepEqual(slideStatus(position({ unsaved: ["sections/2-results.drawio.xml"] })), {
		text: "$(warning) Slide 12/61",
		tooltip:
			"Slide 12 of 61, step 2 of 3, in section 2 results. The numbers count the saved section files, and sections/2-results.drawio.xml has unsaved changes.",
	});
	assert.match(
		slideStatus(position({ unsaved: ["sections/1-a.drawio.xml", "sections/2-results.drawio.xml"] }))
			.tooltip,
		/sections\/1-a\.drawio\.xml, sections\/2-results\.drawio\.xml have unsaved changes\.$/
	);
});

/**
 * A client whose answers to the choice of the slide number are given, and that records the calls.
 * It has received an outline of its deck unless `outlined` is false.
 */
function exportClient(choice, outlined = true) {
	const calls = [];
	const client = {
		calls,
		chooseExportNumbers: () => {
			calls.push("choose");
			return Promise.resolve(choice);
		},
		armExportNumbers: (armed) => calls.push(`arm ${armed}`),
		endExportNumbers: () => calls.push("end"),
	};
	if (outlined) {
		noteDeckOutline(client);
	}
	return client;
}

test("an export to PNG or SVG asks for the slide number first, ends the choice after the export, and stops when the dialog closes", async () => {
	const chosen = exportClient("placeholders");
	assert.equal(
		await withExportNumbers(chosen, ".png", async () => {
			chosen.calls.push("export");
			return "image";
		}),
		"image"
	);
	assert.deepEqual(chosen.calls, ["choose", "export", "end"]);

	const failing = exportClient("nothing");
	await assert.rejects(
		withExportNumbers(failing, ".svg", () => Promise.reject(new Error("no image")))
	);
	assert.deepEqual(failing.calls, ["choose", "end"]);

	const closed = exportClient(null);
	assert.equal(
		await withExportNumbers(closed, ".svg", async () => closed.calls.push("export")),
		undefined
	);
	assert.deepEqual(closed.calls, ["choose"]);

	const noNumber = exportClient("none");
	await withExportNumbers(noNumber, ".png", async () => noNumber.calls.push("export"));
	assert.deepEqual(noNumber.calls, ["choose", "export"]);

	const drawio = exportClient("numbers");
	await withExportNumbers(drawio, ".drawio", async () => drawio.calls.push("export"));
	assert.deepEqual(drawio.calls, ["export"]);

	const outside = exportClient("numbers", false);
	await withExportNumbers(outside, ".png", async () => outside.calls.push("export"));
	assert.deepEqual(outside.calls, ["export"]);
});

test("the export of the command Convert draws the placeholders without a dialog, and a drawing outside a deck exports as it is", async () => {
	const converted = exportClient("numbers");
	assert.equal(
		await withPlaceholderNumbers(converted, ".drawio.svg", async () => {
			converted.calls.push("export");
			return "picture";
		}),
		"picture"
	);
	assert.deepEqual(converted.calls, ["arm placeholders", "export", "end"]);

	const failing = exportClient("numbers");
	await assert.rejects(
		withPlaceholderNumbers(failing, ".drawio.png", () => Promise.reject(new Error("no image")))
	);
	assert.deepEqual(failing.calls, ["arm placeholders", "end"]);

	const outside = exportClient("numbers", false);
	await withPlaceholderNumbers(outside, ".drawio.svg", async () => outside.calls.push("export"));
	assert.deepEqual(outside.calls, ["export"]);

	const drawio = exportClient("numbers");
	await withPlaceholderNumbers(drawio, ".drawio", async () => drawio.calls.push("export"));
	assert.deepEqual(drawio.calls, ["export"]);
});

/** A client that sends the place of its current page with `send`, and whose `init` sends the event init. */
function positionClient() {
	const initListeners = [];
	const positionListeners = [];
	return {
		onInit: {
			sub: (listener) => {
				initListeners.push(listener);
				return { dispose: () => {} };
			},
		},
		onSlidePosition: {
			sub: (listener) => {
				positionListeners.push(listener);
				return { dispose: () => positionListeners.splice(positionListeners.indexOf(listener), 1) };
			},
		},
		init: () => initListeners.forEach((listener) => listener()),
		send: (given) => positionListeners.forEach((listener) => listener({ position: given })),
		updateDeckOutline() {},
	};
}

/** A panel that becomes active or inactive with `setActive`, and whose `dispose` tells its listeners. */
function activePanel() {
	const viewListeners = [];
	const disposeListeners = [];
	const result = {
		active: false,
		onDidChangeViewState: (listener) => {
			viewListeners.push(listener);
			return { dispose: () => viewListeners.splice(viewListeners.indexOf(listener), 1) };
		},
		onDidDispose: (listener) => {
			disposeListeners.push(listener);
			return { dispose: () => {} };
		},
		setActive: (value) => {
			result.active = value;
			viewListeners.forEach((listener) => listener());
		},
		dispose: () => disposeListeners.forEach((listener) => listener()),
	};
	return result;
}

test("the status bar shows the place of the current page of the active editor of a section file, and hides without one", () => {
	standIn.resetState();
	const deck = folderWith({
		"package.json": "{}",
		"sections/1-opening.drawio.xml": drawing(page("title-1")),
		"sections/2-results.drawio.xml": drawing(page("plot-1")),
	});
	const sessions = new DeckSessions(() => {}, 0);
	const open = (file) => {
		const client = positionClient();
		const panel = activePanel();
		sessions.open(Uri.file(path.join(deck, file)), Uri.file(deck), client, panel, {
			isReadOnly: false,
		});
		return { client, panel };
	};
	const opening = open("sections/1-opening.drawio.xml");
	const results = open("sections/2-results.drawio.xml");
	const item = () => standIn.state().statusBarItems[0];

	opening.panel.setActive(true);
	assert.equal(item(), undefined);
	opening.client.send(position({ slide: "1", slides: "2", step: 1, steps: 1 }));
	assert.equal(item().text, "Slide 1/2");
	assert.equal(item().shown, true);

	results.client.send(position({ slide: "2", slides: "2", step: 1, steps: 1 }));
	assert.equal(item().text, "Slide 1/2");
	opening.panel.setActive(false);
	assert.equal(item().shown, false);
	results.panel.setActive(true);
	assert.equal(item().text, "Slide 2/2");
	assert.equal(item().shown, true);

	results.panel.dispose();
	assert.equal(item().shown, false);
	assert.equal(standIn.state().statusBarItems.length, 1);
});
