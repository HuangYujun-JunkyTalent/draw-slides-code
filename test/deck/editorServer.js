// A server of the editor of the submodule draw.io and of the plugins of the slides, which the tests
// of the editor open in the browser of the build.
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { extensionRoot } = require("./deckHelpers");

const WEBAPP = path.join(extensionRoot, "drawio", "src", "main", "webapp");
const PLUGINS = path.join(extensionRoot, "drawio-custom-plugins", "slides");
const TYPES = {
	".html": "text/html",
	".js": "text/javascript",
	".css": "text/css",
	".svg": "image/svg+xml",
	".png": "image/png",
	".json": "application/json",
	".xml": "application/xml",
	".txt": "text/plain",
};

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

/**
 * The address of the editor in the embed mode of the extension, in the theme. Without offline=1,
 * draw.io installs Draw.loadPlugin, and stealth=1 keeps it off the network.
 */
function editorAddress(baseUrl, theme = "kennedy") {
	return `${baseUrl}/index.html?embed=1&proto=json&spin=0&stealth=1&pwa=0&lang=en&dev=0&ui=${theme}`;
}

module.exports = { serveEditor, openerBridge, editorAddress };
