const fs = require("node:fs");
const path = require("node:path");

/**
 * A stand-in of the API of VS Code for the tests of the commands, which `useStandIn` of
 * `loadTsModule.js` puts in the place of the module `vscode`. It records what a command shows,
 * asks and runs in `state`, and answers each question of a command from `state.answers`: a list
 * per kind of question, such as `information` or `input`, whose next value, or the value that a
 * function in its place returns, is the answer.
 */

/** What the commands showed, asked and ran since the last `resetState`, and what the stand-in answers. */
let state;

/** Starts the record again, with the workspace, the settings and the answers of the options. */
function resetState(options = {}) {
	state = {
		trusted: true,
		workspaceFolders: [],
		settings: {},
		/** The values of the settings that no file sets, such as the defaults of the manifest. */
		defaults: {},
		messages: [],
		inputs: [],
		dialogs: [],
		executed: [],
		opened: [],
		log: [],
		shown: 0,
		answers: {},
		activeTab: undefined,
		textDocuments: [],
		progress: [],
		statusBarItems: [],
		configurationListeners: [],
		/** The number of reports of progress after which a notification is cancelled, or undefined. */
		cancelAfter: undefined,
		/** The workspace edits that `workspace.applyEdit` applied, each a list of its replacements. */
		appliedEdits: [],
		/** The paths of the documents saved, in the order of the saves. */
		saved: [],
		/** The file system watchers created, each with its pattern and whether it is disposed. */
		watchers: [],
		/** The listeners of the events of the documents, by the kind of event: save, close and change. */
		documentListeners: { save: [], close: [], change: [] },
		/** The writes of settings through `getConfiguration().update`, each with its full name, its value and its scope. */
		settingUpdates: [],
		/** The listeners of the trust that the user grants the window. */
		trustListeners: [],
		...options,
	};
	return state;
}

function answer(kind, message, options) {
	const next = (state.answers[kind] || []).shift();
	return typeof next === "function" ? next(message, options) : next;
}

class Uri {
	constructor(scheme, fsPath) {
		this.scheme = scheme;
		this.fsPath = fsPath;
		this.path = fsPath;
	}
	static file(fsPath) {
		return new Uri("file", fsPath);
	}
	static joinPath(base, ...parts) {
		return new Uri(base.scheme, path.join(base.fsPath, ...parts));
	}
	with({ path: changed }) {
		return new Uri(this.scheme, changed);
	}
	toString() {
		return `${this.scheme}://${this.fsPath}`;
	}
}

class RelativePattern {
	constructor(base, pattern) {
		this.baseUri = base;
		this.pattern = pattern;
	}
}

class TabInputCustom {
	constructor(uri, viewType) {
		this.uri = uri;
		this.viewType = viewType;
	}
}

class TabInputText {
	constructor(uri) {
		this.uri = uri;
	}
}

const EndOfLine = { LF: 1, CRLF: 2 };

class Position {
	constructor(line, character) {
		Object.assign(this, { line, character });
	}
}

/** A range of lines and characters, or of two positions of `TextDocument.positionAt`, which carry their offsets. */
class Range {
	constructor(startLine, startCharacter, endLine, endCharacter) {
		if (startLine instanceof Position) {
			Object.assign(this, { start: startLine, end: startCharacter });
		} else {
			Object.assign(this, { startLine, startCharacter, endLine, endCharacter });
		}
	}
}

/** The replacements of a workspace edit, each a file, a range of two positions and a text. */
class WorkspaceEdit {
	constructor() {
		this.replacements = [];
	}
	replace(uri, range, text) {
		this.replacements.push({ uri, range, text });
	}
}

/**
 * A text document of the file, with the text on the disk unless given: `positionAt` gives a
 * position with its offset, `eol` is `EndOfLine.CRLF` when the text holds `\r\n`, and `save`
 * writes the text to the disk. As in VS Code, a save answers false and leaves the document unsaved
 * when another program has written the file since the document read or wrote it.
 */
function textDocument(fsPath, text, isDirty = false) {
	const readDisk = () => (fs.existsSync(fsPath) ? fs.readFileSync(fsPath, "utf8") : undefined);
	let textOnDisk = readDisk();
	const document = {
		uri: Uri.file(fsPath),
		isDirty,
		text: text ?? fs.readFileSync(fsPath, "utf8"),
		getText: () => document.text,
		get eol() {
			return document.text.includes("\r\n") ? EndOfLine.CRLF : EndOfLine.LF;
		},
		positionAt: (offset) => Object.assign(new Position(0, offset), { offset }),
		save: () => {
			if (readDisk() !== textOnDisk) {
				return Promise.resolve(false);
			}
			fs.writeFileSync(fsPath, document.text);
			textOnDisk = document.text;
			document.isDirty = false;
			state.saved.push(fsPath);
			fireDocumentEvent("save", document);
			return Promise.resolve(true);
		},
	};
	return document;
}

/** The open document of the file, or a new one from the disk, which is then open. */
function openTextDocument(uri) {
	let document = state.textDocuments.find(
		(open) => open.uri.fsPath === uri.fsPath
	);
	if (document === undefined) {
		document = textDocument(uri.fsPath);
		state.textDocuments.push(document);
	}
	return Promise.resolve(document);
}

/**
 * Applies the replacements to the documents, which become dirty, unless `state.answers.applyEdit`
 * answers false. A function in the answers receives the edit, and a promise that it returns holds
 * the edit back until it resolves.
 */
async function applyEdit(edit) {
	if ((await answer("applyEdit", edit)) === false) {
		return false;
	}
	state.appliedEdits.push(edit.replacements);
	for (const { uri, range, text } of edit.replacements) {
		const document = await openTextDocument(uri);
		document.text =
			document.text.slice(0, range.start.offset) +
			text +
			document.text.slice(range.end.offset);
		document.isDirty = true;
		fireDocumentEvent("change", { document, contentChanges: [] });
	}
	return true;
}

/** A listener of the events of documents of the kind, which `fireDocumentEvent` calls. */
function documentListener(kind) {
	return (listener) => {
		state.documentListeners[kind].push(listener);
		return {
			dispose: () => {
				state.documentListeners[kind] = state.documentListeners[kind].filter(
					(other) => other !== listener
				);
			},
		};
	};
}

/**
 * Tells the listeners of the kind, save, close or change, of the event: a document for save and
 * close, and `{document, contentChanges}` for change, as VS Code does.
 */
function fireDocumentEvent(kind, event) {
	for (const listener of [...state.documentListeners[kind]]) {
		listener(event);
	}
}

/**
 * A file system watcher of the pattern, recorded in `state.watchers`, whose `fire` calls the
 * listeners of a creation, a change or a deletion with the URI of a file.
 */
function createFileSystemWatcher(pattern) {
	const listeners = { create: [], change: [], delete: [] };
	const subscribe = (kind) => (listener) => {
		listeners[kind].push(listener);
		return { dispose: () => {} };
	};
	const watcher = {
		pattern,
		disposed: false,
		onDidCreate: subscribe("create"),
		onDidChange: subscribe("change"),
		onDidDelete: subscribe("delete"),
		fire: (kind, uri) => listeners[kind].forEach((listener) => listener(uri)),
		dispose: () => {
			watcher.disposed = true;
		},
	};
	state.watchers.push(watcher);
	return watcher;
}

class Diagnostic {
	constructor(range, message, severity) {
		Object.assign(this, { range, message, severity });
	}
}

/** A message of the level, with its options and its buttons, answered from the answers of the level. */
function message(level) {
	return (text, ...rest) => {
		const options =
			rest.length > 0 && typeof rest[0] === "object" ? rest.shift() : undefined;
		state.messages.push({
			level,
			text,
			modal: Boolean(options && options.modal),
			detail: options && options.detail,
			buttons: rest,
		});
		return Promise.resolve(answer(level, text, options));
	};
}

/** The problems of the Problems view, by the path of their file. */
const diagnostics = new Map();
/** The commands registered, by their names. */
const registered = {};

/** The address of a place that a test gives as a path of the disk, or as an address of another place. */
const uriOf = (place) => (place instanceof Uri ? place : Uri.file(place));

const workspaceFolders = () =>
	state.workspaceFolders.length === 0
		? undefined
		: state.workspaceFolders.map((folder, index) => ({
				uri: uriOf(folder),
				name: path.basename(uriOf(folder).fsPath),
				index,
		  }));

function withProgress(options, task) {
	const record = {
		title: options.title,
		location: options.location,
		cancellable: options.cancellable,
		reports: [],
	};
	state.progress.push(record);
	const listeners = [];
	const token = {
		isCancellationRequested: false,
		onCancellationRequested: (listener) => {
			listeners.push(listener);
			return { dispose: () => {} };
		},
	};
	const progress = {
		report: (value) => {
			record.reports.push(value.message);
			if (record.reports.length === state.cancelAfter) {
				token.isCancellationRequested = true;
				listeners.forEach((listener) => listener());
			}
		},
	};
	return task(progress, token);
}

function createStatusBarItem() {
	const item = {
		text: "",
		tooltip: "",
		command: undefined,
		shown: false,
		disposed: false,
		texts: [],
	};
	item.show = () => (item.shown = true);
	item.hide = () => (item.shown = false);
	item.dispose = () => (item.disposed = true);
	state.statusBarItems.push(item);
	return new Proxy(item, {
		set(target, key, value) {
			if (key === "text") {
				target.texts.push(value);
			}
			target[key] = value;
			return true;
		},
	});
}

const vscode = {
	Uri,
	RelativePattern,
	TabInputCustom,
	TabInputText,
	Position,
	Range,
	WorkspaceEdit,
	EndOfLine,
	Diagnostic,
	DiagnosticSeverity: { Error: 0, Warning: 1, Information: 2, Hint: 3 },
	StatusBarAlignment: { Left: 1, Right: 2 },
	ConfigurationTarget: { Global: 1, Workspace: 2, WorkspaceFolder: 3 },
	FileType: { Unknown: 0, File: 1, Directory: 2, SymbolicLink: 64 },
	ProgressLocation: { SourceControl: 1, Window: 10, Notification: 15 },
	ColorThemeKind: { Light: 1, Dark: 2, HighContrast: 3, HighContrastLight: 4 },
	env: {
		language: "en",
		openExternal: (uri) => {
			state.opened.push(uri.fsPath);
			return Promise.resolve(true);
		},
	},
	extensions: {
		all: [],
		getExtension: () => ({ extensionPath: path.resolve(__dirname, "..") }),
	},
	languages: {
		createDiagnosticCollection: (name) => ({
			name,
			set: (uri, list) => diagnostics.set(uri.fsPath, { uri, list }),
			get: (uri) => diagnostics.get(uri.fsPath)?.list ?? [],
			delete: (uri) => diagnostics.delete(uri.fsPath),
			forEach: (callback) =>
				[...diagnostics.values()].forEach(({ uri, list }) =>
					callback(uri, list)
				),
			dispose: () => diagnostics.clear(),
		}),
	},
	workspace: {
		get isTrusted() {
			return state.trusted;
		},
		get workspaceFolders() {
			return workspaceFolders();
		},
		onDidGrantWorkspaceTrust: (listener) => {
			state.trustListeners.push(listener);
			return {
				dispose: () => {
					state.trustListeners = state.trustListeners.filter(
						(other) => other !== listener
					);
				},
			};
		},
		getWorkspaceFolder: (uri) =>
			workspaceFolders()?.find(
				(folder) =>
					!path.relative(folder.uri.fsPath, uri.fsPath).startsWith("..")
			),
		get textDocuments() {
			return state.textDocuments;
		},
		openTextDocument,
		applyEdit,
		createFileSystemWatcher,
		onDidSaveTextDocument: documentListener("save"),
		onDidCloseTextDocument: documentListener("close"),
		onDidChangeTextDocument: documentListener("change"),
		fs: {
			stat: (uri) =>
				fs.promises.stat(uri.fsPath).then((stats) => ({
					type: stats.isDirectory() ? 2 : 1,
					size: stats.size,
				})),
			readFile: (uri) => fs.promises.readFile(uri.fsPath).then((bytes) => new Uint8Array(bytes)),
			writeFile: (uri, bytes) => fs.promises.writeFile(uri.fsPath, bytes),
			readDirectory: (uri) =>
				fs.promises
					.readdir(uri.fsPath, { withFileTypes: true })
					.then((entries) => entries.map((entry) => [entry.name, entry.isDirectory() ? 2 : 1])),
			// The files of the disk and of a virtual workspace of the web host can be written, the
			// files of the scheme git of the views of a change cannot, and a scheme without a file
			// system, such as untitled, gives undefined.  The stand-in reads each scheme from the disk.
			isWritableFileSystem: (scheme) => ({ file: true, "vscode-vfs": true, git: false })[scheme],
		},
		getConfiguration: (section) => {
			const fullKey = (key) => (section === undefined ? key : `${section}.${key}`);
			return {
				get: (key, fallback) => state.settings[fullKey(key)] ?? state.defaults[fullKey(key)] ?? fallback,
				// The settings of the tests stand for the settings of the user.
				inspect: (key) => ({ key: fullKey(key), globalValue: state.settings[fullKey(key)] }),
				update: async (key, value, target) => {
					state.settingUpdates.push({ key: fullKey(key), value, target });
				},
			};
		},
		onDidChangeConfiguration: (listener) => {
			state.configurationListeners.push(listener);
			return {
				dispose: () => {
					state.configurationListeners = state.configurationListeners.filter(
						(other) => other !== listener
					);
				},
			};
		},
	},
	window: {
		activeColorTheme: { kind: 1 },
		onDidChangeActiveColorTheme: () => ({ dispose: () => {} }),
		showErrorMessage: message("error"),
		showWarningMessage: message("warning"),
		showInformationMessage: message("information"),
		showInputBox: (options) => {
			state.inputs.push(options);
			return Promise.resolve(answer("input", undefined, options));
		},
		showOpenDialog: (options) => {
			state.dialogs.push({ kind: "open", ...options });
			const files = answer("openDialog", undefined, options);
			return Promise.resolve(files?.map((file) => Uri.file(file)));
		},
		showSaveDialog: (options) => {
			state.dialogs.push({ kind: "save", ...options });
			const file = answer("saveDialog", undefined, options);
			return Promise.resolve(file === undefined ? undefined : uriOf(file));
		},
		showWorkspaceFolderPick: (options) => {
			state.messages.push({
				level: "workspaceFolderPick",
				text: options.placeHolder,
			});
			const index = answer("workspaceFolderPick");
			return Promise.resolve(
				index === undefined ? undefined : workspaceFolders()[index]
			);
		},
		showQuickPick: (items, options) => {
			state.messages.push({
				level: "quickPick",
				text: options.placeHolder,
				buttons: items,
			});
			return Promise.resolve(answer("quickPick", items));
		},
		showTextDocument: (uri) => {
			state.executed.push(["showTextDocument", uri.fsPath]);
			return Promise.resolve();
		},
		withProgress,
		createStatusBarItem,
		tabGroups: {
			get activeTabGroup() {
				return {
					activeTab:
						state.activeTab === undefined
							? undefined
							: { input: state.activeTab },
				};
			},
		},
		get activeTextEditor() {
			return undefined;
		},
	},
	commands: {
		registerCommand: (name, callback) => {
			registered[name] = callback;
			return { dispose: () => {} };
		},
		executeCommand: (...args) => {
			state.executed.push(args);
			return Promise.resolve(registered[args[0]]?.(...args.slice(1)));
		},
	},
};

/** The output channel of the extension, whose lines go into `state.log`. */
const log = {
	appendLine: (line) => state.log.push(line + "\n"),
	append: (text) => state.log.push(text),
	show: () => {
		state.shown += 1;
	},
};

/** Runs the registered command with the arguments, and returns what it returns. */
function runCommand(command, ...args) {
	return registered[command](...args);
}

/** The messages of the levels, such as `information` and `error`, in the order shown. */
function messagesOf(...levels) {
	return state.messages.filter((shown) => levels.includes(shown.level));
}

/** The last message of the level. */
function lastMessageOf(level) {
	return messagesOf(level).pop();
}

/** The text that the commands wrote into the output channel. */
function loggedText() {
	return state.log.join("");
}

resetState();

/**
 * Sets a setting and tells the listeners, as VS Code does once it has read a changed settings
 * file, and records the change among the commands run, so that a test sees the order.
 */
function changeConfiguration(key, value) {
	state.settings[key] = value;
	state.executed.push(["configurationChanged", key]);
	for (const listener of [...state.configurationListeners]) {
		listener({ affectsConfiguration: (section) => section === key });
	}
}

/** Trusts the window, as the user does in Restricted Mode, and tells the listeners. */
function grantTrust() {
	state.trusted = true;
	for (const listener of [...state.trustListeners]) {
		listener();
	}
}

module.exports = {
	grantTrust,
	textDocument,
	fireDocumentEvent,
	changeConfiguration,
	vscode,
	log,
	diagnostics,
	resetState,
	runCommand,
	messagesOf,
	lastMessageOf,
	loggedText,
	state: () => state,
};
