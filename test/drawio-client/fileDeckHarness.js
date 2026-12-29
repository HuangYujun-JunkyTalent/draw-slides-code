// An editor of a drawing in the stand-in of VS Code, for the tests of the decks with a settings
// file: the factory of the clients of draw.io with the real configuration of a drawing, a panel
// whose webview records its options and its pages, and the events of draw.io that a test sends.
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { loadTsModule, useStandIn } = require("../loadTsModule");
const standIn = require("../vscodeStandIn");
const packageJson = require("../../package.json");
const { extensionRoot, folderWith, page, drawing } = require("../deck/deckHelpers");

useStandIn("vscode", standIn.vscode);
standIn.resetState();
// The page of the tests holds the scripts of the plugins alone.
useStandIn("./webview-content.html", { default: "$$additionalCode$$" });
const { Config } = loadTsModule("Config.ts");
const { DrawioClientFactory } = loadTsModule("DrawioClient/DrawioClientFactory.ts");
const { Uri } = standIn.vscode;
/** The listeners of the settings that the modules of the extension add when they load, which each window of a test keeps. */
const MODULE_LISTENERS = [...standIn.state().configurationListeners];

/** The defaults that the manifest gives the settings, which VS Code returns for a setting that no file sets. */
const DEFAULT_SETTINGS = Object.fromEntries(
	packageJson.contributes.configuration
		.flatMap(({ properties }) => Object.entries(properties))
		.filter(([, { default: value }]) => value !== undefined)
		.map(([key, { default: value }]) => [key, value])
);

/** Starts the record of the stand-in again, with the defaults of the manifest and the options given. */
function resetWindow(options = {}) {
	return standIn.resetState({
		defaults: DEFAULT_SETTINGS,
		configurationListeners: [...MODULE_LISTENERS],
		...options,
	});
}

/** The storage of VS Code, in which the extension keeps the storage of draw.io. */
const memento = { get: () => ({ ".drawio-config": "{}" }), update: async () => {} };

/** A window with the extension, whose `open` opens a drawing in an editor. */
function editorWindow() {
	const config = new Config(memento);
	const secrets = { get: async () => undefined, store: async () => {}, delete: async () => {} };
	const factory = new DrawioClientFactory(config, standIn.log, Uri.file(extensionRoot), secrets);
	return {
		config,
		open: async (file, options = { isReadOnly: false }) => {
			const uri = typeof file === "string" ? Uri.file(file) : file;
			const panel = recordingPanel();
			const client = await factory.createDrawioClientInWebview(uri, panel, options);
			return openEditor(panel, client);
		},
	};
}

/** A panel whose webview keeps its options, its pages and the messages to draw.io. */
function recordingPanel() {
	const disposals = [];
	const messageHandlers = [];
	const webview = {
		options: {},
		/** The pages that the webview showed, in their order. */
		pages: [],
		/** The text of the last page. */
		text: undefined,
		sent: [],
		/** The number of the messages sent before the last page. */
		sentBefore: 0,
		set html(text) {
			webview.text = text;
			webview.pages.push(JSON.parse(text));
			webview.sentBefore = webview.sent.length;
		},
		asWebviewUri: (uri) => uri,
		postMessage: (message) => webview.sent.push(JSON.parse(message)),
		onDidReceiveMessage: (handler) => {
			messageHandlers.push(handler);
			return { dispose: () => messageHandlers.splice(messageHandlers.indexOf(handler), 1) };
		},
		receive: (event) => messageHandlers.forEach((handler) => handler(JSON.stringify(event))),
	};
	return {
		webview,
		active: true,
		onDidDispose: (listener) => {
			disposals.push(listener);
			return { dispose: () => {} };
		},
		onDidChangeViewState: () => ({ dispose: () => {} }),
		reveal: () => {},
		dispose: () => disposals.forEach((listener) => listener()),
	};
}

/** What a test reads of an open editor and sends it. */
function openEditor(panel, client) {
	const { webview } = panel;
	const variables = () => {
		const window = {};
		const [settings] = webview.pages.at(-1);
		if (settings?.startsWith("window.mediaPluginDeckFolders")) {
			vm.runInNewContext(settings, { window });
		}
		return JSON.parse(JSON.stringify(window));
	};
	return {
		client,
		webview,
		/** The scripts of the last page, the settings and the plugins. */
		scripts: () => webview.pages.at(-1),
		/** The deck folder and the settings that the last page gives the slide plugins. */
		deckFolders: () => variables().mediaPluginDeckFolders,
		settings: () => variables().drawSlidesCodeSettings,
		init: () => webview.receive({ event: "init" }),
		receive: webview.receive,
		/** The configuration that draw.io receives after its event configure. */
		configuration: async () => {
			const configurations = () => webview.sent.filter((message) => message.action === "configure");
			const count = configurations().length;
			webview.receive({ event: "configure" });
			await until(() => configurations().length > count);
			return configurations().at(-1).config;
		},
		/** The messages of the action that the editor received, in their order. */
		sent: (action) => webview.sent.filter((message) => message.action === action),
		/** The names of the templates that the last page has: those of the last message to it, or else its own. */
		templateNames: () => {
			const last = webview.sent
				.slice(webview.sentBefore)
				.filter(({ action }) => action === "drawSlidesCodeTemplates")
				.at(-1);
			return (last ?? variables().drawSlidesCodeSettings).templates.map(({ name }) => name);
		},
		close: panel.dispose,
	};
}

/** Tells the watchers of the file that are not disposed, as VS Code does after a change on the disk. */
function fireWatchers(kind, file) {
	const { state } = standIn;
	for (const watcher of [...state().watchers]) {
		const { baseUri, pattern } = watcher.pattern;
		if (!watcher.disposed && baseUri.fsPath === path.dirname(file) && matches(pattern, path.basename(file))) {
			watcher.fire(kind, Uri.file(file));
		}
	}
}

/** Whether a pattern of a watcher, with `*` and one list of endings in braces, matches the name. */
function matches(pattern, name) {
	const source = pattern
		.replace(/[.+?^$()|[\]\\]/g, "\\$&")
		.replace(/\*/g, "[^/]*")
		.replace(/\{([^}]*)\}/g, (_, list) => `(${list.replace(/,/g, "|")})`);
	return new RegExp(`^${source}$`).test(name);
}

/** Writes a file as another program does, and tells the watchers. */
function writeOnDisk(file, text) {
	const kind = fs.existsSync(file) ? "change" : "create";
	fs.writeFileSync(file, text);
	fireWatchers(kind, file);
}

/** Deletes a file as another program does, and tells the watchers. */
function deleteOnDisk(file) {
	fs.rmSync(file);
	fireWatchers("delete", file);
}

/** Waits until `read` returns a value that is not false, null or undefined, and returns the value. */
async function until(read, what = String(read)) {
	const end = Date.now() + 5000;
	while (Date.now() < end) {
		const value = read();
		if (value) {
			return value;
		}
		await new Promise((resolve) => setTimeout(resolve, 5));
	}
	throw new Error(`The editor never reached: ${what}`);
}

/** Waits for the work that a change starts, when a test asserts that nothing happens. */
const settled = () => new Promise((resolve) => setTimeout(resolve, 60));

/** A cell whose fill links to the color accent. */
const RED_CELL =
	'<mxCell id="box" parent="1" style="fillColor=#B30000;deckFillColor=accent;" value="" vertex="1">' +
	'<mxGeometry width="10" height="10" as="geometry" /></mxCell>';

/** The text of a settings file. */
const settingsText = (values) => JSON.stringify(values, undefined, "\t") + "\n";

/** A deck talk of one slide file with `RED_CELL` and a settings file of the text, and its files. */
function talk(text, others = {}) {
	const folder = folderWith({
		"talk.drawslides.xml": drawing(page("title-1", RED_CELL)),
		...(text === undefined ? {} : { "talk.drawslides.jsonc": text }),
		...others,
	});
	return {
		folder,
		slides: path.join(folder, "talk.drawslides.xml"),
		settings: path.join(folder, "talk.drawslides.jsonc"),
	};
}

/** The colors that the page or a message gives the slide plugins, by their names. */
const colorsOf = (settings) => Object.fromEntries(settings.colors.map(({ name, value }) => [name, value]));

/** The colors of the last settings that the editor sent its page. */
const sentColors = (editor) => {
	const message = editor.sent("drawSlidesCodeSettings").at(-1);
	return message && colorsOf(message.settings);
};

module.exports = {
	RED_CELL,
	settingsText,
	talk,
	colorsOf,
	sentColors,
	Uri,
	Config,
	memento,
	resetWindow,
	editorWindow,
	writeOnDisk,
	deleteOnDisk,
	until,
	settled,
	standIn,
};
