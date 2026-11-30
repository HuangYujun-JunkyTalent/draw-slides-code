// A server of the editor of the submodule draw.io and of the plugins of the slides, which the tests
// of the editor open in the browser of the build.
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { extensionRoot } = require("./deckHelpers");
const { loadTsModule, useStandIn } = require("../loadTsModule");

const WEBAPP = path.join(extensionRoot, "drawio", "src", "main", "webapp");
const PLUGINS = path.join(extensionRoot, "drawio-custom-plugins", "slides");
// The check of the form of the section files opens the editor with the same query and types.
const { EDITOR_QUERY, CONTENT_TYPES: TYPES } = loadTsModule("deck/slideFileForms.ts");

/** A server of the files of draw.io and of the plugins of the slides, on a free port. */
function serveEditor() {
	const server = http.createServer((request, response) => {
		const url = new URL(request.url, "http://localhost");
		const [root, relative] = url.pathname.startsWith("/slides/")
			? [PLUGINS, url.pathname.slice("/slides/".length)]
			: [WEBAPP, url.pathname.slice(1) || "index.html"];
		const file = path.resolve(root, decodeURIComponent(relative));
		if (!file.startsWith(root) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
			response.writeHead(404);
			response.end();
			return;
		}
		response.writeHead(200, {
			"Content-Type": TYPES[path.extname(file)] ?? "application/octet-stream",
		});
		fs.createReadStream(file).pipe(response);
	});
	return new Promise((resolve) =>
		server.listen(0, "127.0.0.1", () => resolve(server))
	);
}

/**
 * A script for the init of a page of the editor that stands in for the extension as the opener of
 * the editor, as the webview of the extension gives one, so that draw.io installs its embed handler
 * and a load fires `embedLoaded`. The editor posts to the bridge, which counts the autosaves in
 * `window.autosaves` and keeps the events of the slide plugins in `window.sent`, and
 * `window.toEditor` sends the editor a message whose source is the bridge.
 */
function openerBridge() {
	window.sent = [];
	window.autosaves = 0;
	const bridge = {
		postMessage: (data) => {
			if (typeof data !== "string") {
				return;
			}
			if (data.includes('"event":"autosave"')) {
				window.autosaves += 1;
			} else if (data.startsWith('{"event":"drawSlidesCode')) {
				window.sent.push(JSON.parse(data));
			}
		},
	};
	Object.defineProperty(window, "opener", { value: bridge });
	window.toEditor = (data) => {
		const event = new Event("message");
		event.source = bridge;
		event.data = JSON.stringify(data);
		window.dispatchEvent(event);
	};
}

/** The address of the editor in the embed mode of the extension, in the theme. */
function editorAddress(baseUrl, theme = "kennedy") {
	return `${baseUrl}/index.html?${EDITOR_QUERY}&ui=${theme}`;
}

/** The plugins of the names in the order in which the extension loads them, from `SLIDE_PLUGINS`. */
function slidePlugins(names) {
	useStandIn("vscode", require("../vscodeStandIn").vscode);
	const { SLIDE_PLUGINS } = loadTsModule("DrawioClient/deckSession.ts");
	const unknown = names.filter((name) => !SLIDE_PLUGINS.includes(name));
	if (unknown.length > 0) {
		throw new Error(`no slide plugin of the names ${unknown.join(", ")}`);
	}
	return SLIDE_PLUGINS.filter((name) => names.includes(name));
}

// The limit of Playwright for an action or a wait, which the checks of a test keep.
const PLAYWRIGHT_TIMEOUT = 30000;

/** Whether the value of the variable CI marks a run on CI, as `true` of GitHub Actions or `1` does. */
function isCi(value) {
	return /^(1|true)$/i.test(value ?? "");
}

const ON_CI = isCi(process.env.CI);
// The limit of each step of a load of the editor: 90 seconds on CI, whose runners slow down for a
// while at times, such as a runner of Windows on which a load ran past 30 seconds, and 30 seconds
// elsewhere.
const EDITOR_LOAD_TIMEOUT = ON_CI ? 90000 : PLAYWRIGHT_TIMEOUT;
// A load that finishes later than this writes a note, so that slow runners show before they fail.
const SLOW_LOAD = 15000;
// The most lines of what a failed load saw that its error lists.
const SEEN_LINES = 20;

/**
 * Runs `steps`, the steps that load the editor in the page from its `goto` to its plugins, each
 * action, wait and navigation of them with the limit of a step of a load, and leaves the page with
 * the limits of Playwright afterwards, also when the caller had given the page other limits.  A load
 * of several steps may therefore run past the limit as a whole.  A load that does not finish fails
 * with its elapsed time, the limit of a step, and the errors of the console, the errors of the page,
 * the failed requests and the responses of an error status seen meanwhile, so that a slow runner and
 * a broken page tell apart.  A load slower than `SLOW_LOAD` that finishes writes a note to the
 * standard error.  `timeout` replaces the limit of a step, for the test of this helper.
 */
async function loadEditor(page, steps, { timeout = EDITOR_LOAD_TIMEOUT } = {}) {
	const started = Date.now();
	const seen = [];
	const listeners = {
		console: (message) => {
			if (message.type() === "error") {
				seen.push(`console error: ${message.text()}`);
			}
		},
		pageerror: (error) => seen.push(`page error: ${error}`),
		requestfailed: (request) =>
			seen.push(`failed request: ${request.url()} (${request.failure()?.errorText ?? "no reason"})`),
		response: (response) => {
			if (response.status() >= 400) {
				seen.push(`response ${response.status()}: ${response.url()}`);
			}
		},
	};
	for (const [name, listener] of Object.entries(listeners)) {
		page.on(name, listener);
	}
	page.setDefaultTimeout(timeout);
	page.setDefaultNavigationTimeout(timeout);
	try {
		const result = await steps();
		const elapsed = Date.now() - started;
		if (elapsed > SLOW_LOAD) {
			process.stderr.write(`# a load of the editor took ${elapsed} ms, with a limit of ${timeout} ms for each step\n`);
		}
		return result;
	} catch (error) {
		const elapsed = Date.now() - started;
		const lines = [
			`the editor did not load: ${String(error.message).split("\n")[0]}`,
			`after ${elapsed} ms, with a limit of ${timeout} ms for each step${ON_CI ? " on CI" : ""}`,
		];
		if (seen.length === 0) {
			lines.push("no console error, page error, failed request or error response during the load");
		} else {
			lines.push("seen during the load:", ...seen.slice(0, SEEN_LINES).map((line) => `  ${line}`));
			if (seen.length > SEEN_LINES) {
				lines.push(`  and ${seen.length - SEEN_LINES} more`);
			}
		}
		throw new Error(lines.join("\n"), { cause: error });
	} finally {
		page.setDefaultTimeout(PLAYWRIGHT_TIMEOUT);
		page.setDefaultNavigationTimeout(PLAYWRIGHT_TIMEOUT);
		for (const [name, listener] of Object.entries(listeners)) {
			page.off(name, listener);
		}
	}
}

module.exports = {
	serveEditor,
	openerBridge,
	editorAddress,
	slidePlugins,
	loadEditor,
	isCi,
	EDITOR_LOAD_TIMEOUT,
};
