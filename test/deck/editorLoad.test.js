// The helper that loads the editor in the tests: its limit, the limits that it gives back, the
// error of a load that does not finish, and the listeners that it removes.
const assert = require("node:assert/strict");
const http = require("node:http");
const { after, test } = require("node:test");
const { loadTsModule } = require("../loadTsModule");
const { serveEditor, loadEditor, isCi, EDITOR_LOAD_TIMEOUT } = require("./editorServer");

const browser = loadTsModule("deck/deckBrowser.ts");

const browserStarts = browser.launchBrowser().then(
	(launched) => launched,
	() => undefined
);
after(async () => {
	await (await browserStarts)?.close();
});

test("a step of a load of the editor has 90 seconds on CI and 30 elsewhere, and CI counts as set for true and 1 alone", () => {
	assert.equal(EDITOR_LOAD_TIMEOUT, isCi(process.env.CI) ? 90000 : 30000);
	assert.deepEqual(
		["true", "TRUE", "1", "false", "0", "", undefined].map(isCi),
		[true, true, true, false, false, false, false]
	);
});

/** A server whose every response comes after the delay. */
function slowServer(delay) {
	const server = http.createServer((request, response) => {
		setTimeout(() => {
			response.writeHead(200, { "Content-Type": "text/html" });
			response.end("<p>slow</p>");
		}, delay);
	});
	return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

const failure = (promise) =>
	promise.then(
		() => null,
		(error) => error
	);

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
	assert.match(second, /^after \d+ ms, with a limit of 1500 ms for each step/);
	assert.match(second, isCi(process.env.CI) ? / on CI$/ : / step$/);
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

test("a load that does not finish lists the console errors and the failed requests, at most 20 lines, and removes its listeners", async (t) => {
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
	const counts = () =>
		["console", "pageerror", "requestfailed", "response"].map((name) => page.listenerCount(name));
	const before = counts();

	const failed = await failure(
		loadEditor(
			page,
			async () => {
				await page.goto(`${baseUrl}/slides/slide-settings.js`);
				await page.evaluate(() => console.error("an error of the console"));
				// Chromium refuses port 9 as an unsafe port without connecting, so the request fails on
				// every machine.
				await page.evaluate(() => fetch("http://127.0.0.1:9/no-server").catch(() => null));
				await page.waitForFunction(() => window.neverDefined !== undefined);
			},
			{ timeout: 1500 }
		)
	);
	const lines = failed.message.split("\n");
	assert.ok(lines.includes("  console error: an error of the console"), lines.join("\n"));
	assert.ok(
		lines.some((line) => line.startsWith("  failed request: http://127.0.0.1:9/no-server")),
		lines.join("\n")
	);
	assert.deepEqual(counts(), before);

	const many = await failure(
		loadEditor(
			page,
			async () => {
				await page.evaluate(() => {
					for (let index = 0; index < 25; index++) {
						console.error(`error ${index}`);
					}
				});
				await page.waitForFunction(() => window.neverDefined !== undefined);
			},
			{ timeout: 1500 }
		)
	);
	const seen = many.message.split("\n").slice(3);
	assert.equal(seen.length, 21, seen.join("\n"));
	assert.equal(seen[20], "  and 5 more");
	assert.deepEqual(counts(), before);
});

test("a navigation in a load has the limit of a step of the load, and after it the limit of Playwright", async (t) => {
	const launched = await browserStarts;
	if (launched === undefined) {
		t.skip("no headless browser starts on this machine");
		return;
	}
	const slow = await slowServer(1200);
	t.after(() => slow.close());
	const slowUrl = `http://127.0.0.1:${slow.address().port}/`;
	const page = await launched.newPage();
	t.after(() => page.close());
	// A first load gives the page a limit of navigation of its own, which the next load replaces.
	await loadEditor(page, async () => page.evaluate(() => 1));
	const failed = await failure(loadEditor(page, async () => page.goto(slowUrl), { timeout: 600 }));
	assert.match(failed?.message ?? "no error", /^the editor did not load: page\.goto: Timeout 600ms exceeded/);
	// The navigation that ran out of time still runs in the browser and would abort the next one, so
	// the test waits until it has ended at its page.
	await page.waitForURL(slowUrl);
	await page.goto(`${slowUrl}again`);
});
