// The helper that loads the editor in the tests: its limit, the limits that it gives back, and the
// error of a load that does not finish.
const assert = require("node:assert/strict");
const { after, test } = require("node:test");
const { loadTsModule } = require("../loadTsModule");
const { serveEditor, loadEditor, EDITOR_LOAD_TIMEOUT } = require("./editorServer");

const browser = loadTsModule("deck/deckBrowser.ts");

const browserStarts = browser.launchBrowser().then(
	(launched) => launched,
	() => undefined
);
after(async () => {
	await (await browserStarts)?.close();
});

test("a load of the editor has 90 seconds on CI and 30 elsewhere", () => {
	assert.equal(EDITOR_LOAD_TIMEOUT, process.env.CI ? 90000 : 30000);
});

test("a load that does not finish names its elapsed time, its limit and what it saw, and the page keeps the limits of Playwright after it", async (t) => {
	const launched = await browserStarts;
	if (launched === undefined) {
		t.skip("no headless browser starts on this machine");
		return;
	}
	const server = await serveEditor();
	t.after(() => server.close());
	const baseUrl = `http://127.0.0.1:${server.address().port}`;
	const page = await launched.newPage();
	t.after(() => page.close());

	const failed = await loadEditor(
		page,
		async () => {
			await page.goto(`${baseUrl}/slides/slide-settings.js`);
			await page.evaluate((url) => fetch(url), `${baseUrl}/no-such-file.js`);
			await page.evaluate(() => setTimeout(() => {
				throw new Error("a failure of the page");
			}));
			await page.waitForFunction(() => window.neverDefined !== undefined);
		},
		{ timeout: 1500 }
	).then(
		() => null,
		(error) => error
	);
	assert.ok(failed instanceof Error);
	const [first, second, ...rest] = failed.message.split("\n");
	assert.match(first, /^the editor did not load: page\.waitForFunction: Timeout 1500ms exceeded/);
	assert.match(second, /^after \d+ ms, of a limit of 1500 ms/);
	assert.equal(rest[0], "seen during the load:");
	assert.ok(rest.includes(`  response 404: ${baseUrl}/no-such-file.js`), rest.join("\n"));
	assert.ok(rest.includes("  page error: Error: a failure of the page"), rest.join("\n"));
	assert.equal(failed.cause.name, "TimeoutError");

	// After the load, a wait outlasts the limit of the load, because the page has the limits of
	// Playwright again.
	await page.evaluate(() => setTimeout(() => {
		window.late = true;
	}, 2500));
	await page.waitForFunction(() => window.late === true);
});

test("a load that finishes gives the result of its steps", async (t) => {
	const launched = await browserStarts;
	if (launched === undefined) {
		t.skip("no headless browser starts on this machine");
		return;
	}
	const page = await launched.newPage();
	t.after(() => page.close());
	assert.equal(await loadEditor(page, async () => page.evaluate(() => 1 + 1)), 2);
});
