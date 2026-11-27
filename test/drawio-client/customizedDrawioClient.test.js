// The messages between the extension and the slide plugins, through CustomizedDrawioClient on a
// stand-in message stream: each action starts with the prefix by which onDrawSlidesCodeAction of
// deck-numbering.js finds it and carries the fields that the plugins read, and each event of the
// plugins reaches its emitter.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const { loadTsModule } = require("../loadTsModule");

const { CustomizedDrawioClient } = loadTsModule("DrawioClient/CustomizedDrawioClient.ts");

const SLIDES = path.resolve(__dirname, "../../drawio-custom-plugins/slides");

/** A client on a stream that records what it sends in `sent`, and whose `receive` posts a message of the editor. */
function clientOnStream() {
	const sent = [];
	let handler;
	const client = new CustomizedDrawioClient(
		{
			sendMessage: (message) => sent.push(message),
			registerMessageHandler: (listener) => {
				handler = listener;
				return { dispose: () => {} };
			},
		},
		async () => ({}),
		() => {},
		() => "light"
	);
	return { client, sent, receive: (message) => handler(JSON.stringify(message)) };
}

/** The names of the actions that the slide plugins read through onDrawSlidesCodeAction. */
function actionsOfPlugins() {
	return fs
		.readdirSync(SLIDES)
		.filter((name) => name.endsWith(".js"))
		.flatMap((name) => [
			...fs
				.readFileSync(path.join(SLIDES, name), "utf8")
				.matchAll(/onDrawSlidesCodeAction\('([A-Za-z]+)'/g),
		])
		.map(([, action]) => action)
		.sort();
}

test("each action of the slide plugins starts with the name of the action and carries the fields that the plugins read", async () => {
	const { client, sent, receive } = clientOnStream();
	client.updateDeckOutline({ version: 3, currentFile: "sections/1-a.drawio.xml", sections: [], unsaved: [] });
	client.selectDeckPage({ pageId: "plot-2", pageName: "plot-2" });
	client.armExportNumbers("placeholders");
	client.endExportNumbers();
	const choice = client.chooseExportNumbers();

	const prefixOf = (message) => /^\{"action":("[A-Za-z]+")/.exec(message)?.[1];
	assert.deepEqual(
		sent.map((message) => JSON.parse(prefixOf(message))),
		[
			"drawSlidesCodeDeckOutline",
			"drawSlidesCodeSelectPage",
			"drawSlidesCodeExportNumbers",
			"drawSlidesCodeExportNumbers",
			"drawSlidesCodeExportNumbers",
		]
	);
	assert.deepEqual(
		[...new Set(sent.map((message) => JSON.parse(prefixOf(message))))].sort(),
		actionsOfPlugins()
	);
	const parsed = sent.map((message) => JSON.parse(message));
	assert.equal(parsed[0].outline.version, 3);
	assert.deepEqual([parsed[1].pageId, parsed[1].pageName], ["plot-2", "plot-2"]);
	assert.deepEqual([parsed[2].phase, parsed[2].choice], ["arm", "placeholders"]);
	assert.equal(parsed[3].phase, "end");
	assert.equal(parsed[4].phase, "choose");

	// The plugin answers the phase choose with the action id of the message.
	receive({ event: "drawSlidesCodeExportNumbers", choice: "nothing", message: { actionId: parsed[4].actionId } });
	assert.equal(await choice, "nothing");
});

test("the place of the current page and a click on a row of another section file reach their emitters", () => {
	const { client, receive } = clientOnStream();
	const positions = [];
	const clicks = [];
	client.onSlidePosition.sub((event) => positions.push(event));
	client.onOpenSlide.sub((event) => clicks.push(event));
	receive({ event: "drawSlidesCodeSlidePosition", position: { saved: true, slide: "3", slides: "9" } });
	receive({ event: "drawSlidesCodeOpenSlide", file: "sections/2-b.drawio.xml", pageId: "p", pageName: "plot-1" });
	assert.deepEqual(positions, [{ position: { saved: true, slide: "3", slides: "9" } }]);
	assert.deepEqual(clicks, [{ file: "sections/2-b.drawio.xml", page: { pageId: "p", pageName: "plot-1" } }]);
});
