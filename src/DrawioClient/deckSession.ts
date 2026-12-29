/**
 * The part of the editor of a drawing that belongs to its deck: the slide plugins that the editor
 * loads, and the outline of the saved deck that the extension sends each editor of a section file.
 * The file belongs to the fork alone, so that `DrawioClientFactory.ts`, which upstream changes
 * often, holds one call of the session of a deck.
 *
 * The outline holds the section files as their documents in VS Code hold them, each page with its
 * id and its name: a document with unsaved changes gives its text, and every other file gives the
 * text on disk, so that a rename of a page renumbers the deck at once, and the numbers in the
 * editor are those that the build gives once the files are saved. Each page also names the pages
 * that its links lead to, so that the menu of a row of the Slides list warns before it removes or
 * hides a page that another section file links to. The outline also names the section files that
 * the last build found out of the form of the editor, so that the editor can warn that a click on
 * one of their pages changes the file.
 *
 * The slide plugins number the pages from the outline, and the editor sends back the place of its
 * current page, which the status bar shows while the editor is active, as `slideNumbers.ts` says.
 *
 * One watch per deck reads the outline again after a save, after a section file is added,
 * renamed, deleted or changed outside VS Code, after a build writes the cache of the forms, after
 * a document of a section file is closed, and after each edit of a document of a section file.
 * The watch of a file deck also follows the slides that the settings file of the deck names.
 * The watch sends the outline
 * to each editor of a section file of the deck when the outline differs from the one sent before,
 * and at the event init of the editor, which a reload of the webview sends again.
 *
 * A click on a row of another section file in the Slides list reveals the editor of that file, or
 * opens one, and selects the page there. An editor that has not sent the event init yet, such as
 * one just opened, receives the selection at that event, within a time limit.
 */
import { createHash } from "crypto";
import { reaction } from "mobx";
import * as path from "path";
import {
	commands,
	Disposable,
	RelativePattern,
	TextDocument,
	Uri,
	workspace,
} from "vscode";
import { DeckError } from "../deck/deckError";
import { readTextFile } from "../deck/textFormats";
import {
	filesOutOfForm,
	formCacheFile,
	FORM_CACHE,
} from "../deck/slideFileForms";
import {
	configSetting,
	isSectionFileName,
	readDeckConfigOrDefaults,
	readLocationFiles,
	readPagesOfText,
	SlidesLocation,
	DECK_SLIDES_ENDING,
	slideFileEnding,
	SLIDE_FILE_ENDINGS,
	TextOf,
} from "../deck/deckFiles";
import {
	currentDeckSlides,
	Deck,
	DeckFileReading,
	deckFileSlides,
	DeckKind,
	realPath,
} from "../deck/deckReference";
import { settingPath } from "../deck/deckSettings";
import {
	forgetDeckOutline,
	noteDeckOutline,
	SlideNumberPanel,
	SlideNumberStatus,
	SlidePositionSource,
} from "./slideNumbers";
import { DeckSettingsFiles } from "../vscode-utils/DeckSettingsFiles";

/**
 * The plugins of the slides in `drawio-custom-plugins/slides/`, in the order of loading, which
 * keeps each order of `SLIDE_PLUGIN_USERS`.
 */
export const SLIDE_PLUGINS = [
	"deck-files.js",
	"graph-hooks.js",
	"slide-settings.js",
	"slide-name-rules.js",
	"page-links.js",
	"math-definitions.plugin.js",
	"deck-colors.plugin.js",
	"deck-color-links.plugin.js",
	"deck-colors-section.plugin.js",
	"deck-style-rules.js",
	"deck-styles-section.plugin.js",
	"single-page.plugin.js",
	"click-through.plugin.js",
	"edit-at-click.plugin.js",
	"list-marker-rules.js",
	"list-styles.plugin.js",
	"language-check.plugin.js",
	"view-position.plugin.js",
	"page-attribute-order.plugin.js",
	"deck-pictures.plugin.js",
	"deck-numbering.js",
	"slide-moves.js",
	"slide-numbers.plugin.js",
	"undo-history.plugin.js",
	"slide-navigator.plugin.js",
	"insert-slide.plugin.js",
	"paste-in-place.plugin.js",
	"selection-preview.plugin.js",
	"media-bar.js",
	"media.plugin.js",
];

/**
 * The plugins that load after each plain script of `SLIDE_PLUGINS`, because they use the globals
 * that it defines. The test of the session checks each of these orders in `SLIDE_PLUGINS`.
 */
export const SLIDE_PLUGIN_USERS: Readonly<Record<string, readonly string[]>> = {
	"deck-files.js": [
		"deck-pictures.plugin.js",
		"language-check.plugin.js",
		"media.plugin.js",
	],
	"graph-hooks.js": [
		"deck-color-links.plugin.js",
		"single-page.plugin.js",
		"deck-pictures.plugin.js",
		"slide-numbers.plugin.js",
		"slide-navigator.plugin.js",
	],
	"slide-settings.js": [
		"math-definitions.plugin.js",
		"deck-colors.plugin.js",
		"deck-color-links.plugin.js",
		"deck-colors-section.plugin.js",
		"deck-styles-section.plugin.js",
		"list-styles.plugin.js",
		"undo-history.plugin.js",
		"slide-navigator.plugin.js",
	],
	"slide-name-rules.js": [
		"deck-numbering.js",
		"slide-moves.js",
		"slide-numbers.plugin.js",
		"slide-navigator.plugin.js",
		"insert-slide.plugin.js",
	],
	"deck-numbering.js": [
		"slide-numbers.plugin.js",
		"slide-navigator.plugin.js",
	],
	"slide-moves.js": ["slide-navigator.plugin.js"],
	"page-links.js": ["slide-navigator.plugin.js"],
	"deck-style-rules.js": ["deck-styles-section.plugin.js"],
	"list-marker-rules.js": [
		"list-styles.plugin.js",
		"slide-navigator.plugin.js",
	],
	"media-bar.js": ["media.plugin.js"],
};

/**
 * The wait after a change of the files or the documents of a deck, so that the deletion and the
 * creation of a rename give one outline, and a run of edits gives one at its end.
 */
const OUTLINE_DELAY = 100;

/** The time within which an editor opened for a click in the Slides list selects the page of the click. */
const SELECTION_TIMEOUT = 30_000;

/** The most pages of a section file that one request of the Slides list receives, the rows in view and a margin. */
const SECTION_PAGES_LIMIT = 100;

/** The custom editor of the extension for the drawings of text formats, which opens a section file. */
const TEXT_EDITOR = "drawSlidesCode.textEditor";

/** The command of VS Code that opens a file in a custom editor. */
const OPEN_WITH = "vscode.openWith";

/** The client of a drawing as the session of its deck uses it. */
export interface DeckSessionClient extends SlidePositionSource {
	readonly onInit: { sub(listener: () => void): { dispose(): void } };
	readonly onOpenSlide?: {
		sub(
			listener: (event: { file: string; page: SlidePageTarget }) => void
		): {
			dispose(): void;
		};
	};
	/** The request of the Slides list for saved pages of another section file, for their previews. */
	readonly onSectionPages?: {
		sub(listener: (event: { file: unknown; pageIds: unknown }) => void): {
			dispose(): void;
		};
	};
	updateDeckOutline(outline: DeckOutline): void;
	selectDeckPage(page: SlidePageTarget): void;
	sendSectionPages?(
		file: string,
		pages: { id: string; diagram: string }[]
	): void;
}

/** The panel of a drawing, whose disposal ends the part of the drawing in the session of its deck. */
export interface DeckSessionPanel extends SlideNumberPanel {
	onDidDispose(listener: () => void): { dispose(): unknown };
	reveal?(): void;
}

/** The editor of a drawing in the session of its deck, which the watch of the deck shares. */
interface DeckEditor {
	/** The path of the drawing. */
	readonly file: string;
	readonly client: DeckSessionClient;
	readonly panel: DeckSessionPanel;
	/** Whether the page of the editor has sent the event init, after which it reads the outline and a selection. */
	isListening: boolean;
}

/** The deck as its documents and its files hold it, before the outline adds its version and its receiving file. */
export interface SavedDeck {
	/** The slides folder or the multi-page file of the deck, or undefined when it holds neither. */
	readonly location: SlidesLocation | undefined;
	readonly sections: DeckOutlineSection[];
	/** The section files that the last build found out of the form of the editor, relative to the deck folder. */
	readonly outOfForm: string[];
	readonly problem?: string;
}

/**
 * The ids of the pages that the links of the cells and the labels of a text lead to, each once, from
 * the plain script `page-links.js`, which the Slides list of the editor runs as well.
 */
const linkedPagesOf: (text: string) => string[] =
	require("../../drawio-custom-plugins/slides/page-links.js").pageLinkTargets;

/**
 * The revision of the pages of a section file: the first 12 hexadecimal digits of the SHA-1 of the
 * texts of their `<diagram>` elements, so that a change of a page on disk gives a new outline and a
 * change outside the pages, such as a final newline, gives none.
 */
function pagesRevision(diagrams: string[]): string {
	return createHash("sha1").update(diagrams.join("\n")).digest("hex").slice(0, 12);
}

/**
 * The text of the open document of the file when it has unsaved changes, with the line ends that
 * `readTextFile` gives, or undefined, so that the outline follows the editor before a save.
 */
function unsavedText(file: string): string | undefined {
	const document = workspace.textDocuments.find(
		(open) =>
			open.isDirty &&
			open.uri.scheme === "file" &&
			isSameFile(open.uri.fsPath, file)
	);
	return document?.getText().replace(/\r\n?/g, "\n");
}

/** Whether two paths lead to one file, also when one of them follows a symbolic link. */
function isSameFile(first: string, second: string): boolean {
	return first === second || realPath(first) === realPath(second);
}

/** A path relative to the deck folder, with "/". */
function relativeToDeck(deckFolder: string, file: string): string {
	return path.relative(deckFolder, file).split(path.sep).join("/");
}

/**
 * The section files of the deck, in the order of their section numbers, each page with its id, its
 * name and the pages that it links to, or the problem that stops the deck from reading. A text that
 * `textOf` gives for a file, such as that of a document with unsaved changes, takes the place of the
 * file on disk, and `reading` that of the settings file of a file deck.
 */
export function readSavedDeck(
	deck: Deck,
	textOf?: TextOf,
	reading?: DeckFileReading
): SavedDeck {
	const location = currentDeckSlides(deck, reading);
	if (location === undefined) {
		return { location, sections: [], outOfForm: [] };
	}
	try {
		const files = readLocationFiles(location, textOf);
		return {
			location,
			outOfForm: filesOutOfForm(
				deck.folder,
				files.map((found) => found.file),
				formCacheFile(deck)
			).map((file) => relativeToDeck(deck.folder, file)),
			sections: files.map((found) => ({
				file: relativeToDeck(deck.folder, found.file),
				number: found.section,
				name: found.sectionName,
				revision: pagesRevision(found.pages.map((page) => page.diagram)),
				pages: found.pages.map((page) => {
					const linkedPages = linkedPagesOf(page.diagram);
					return {
						id: page.id,
						name: page.pageName,
						...(linkedPages.length === 0 ? {} : { linkedPages }),
					};
				}),
			})),
		};
	} catch (error) {
		if (error instanceof DeckError) {
			return {
				location,
				sections: [],
				outOfForm: [],
				problem: error.message,
			};
		}
		throw error;
	}
}

/**
 * The path under which the deck that reads its pages from the location names a drawing, or undefined
 * for a drawing that is no section file of the deck. A drawing opened through a symbolic link, and
 * one of a location that is a link, count by their real paths.
 */
export function sectionFileAt(
	location: SlidesLocation | undefined,
	drawing: string
): string | undefined {
	if (location === undefined) {
		return undefined;
	}
	const place = location.location;
	if (!location.isFolder) {
		return isSameFile(place, drawing) ? place : undefined;
	}
	const isDirectlyIn = (folder: string, file: string) =>
		path.dirname(file) === folder && isSectionFileName(path.basename(file));
	if (isDirectlyIn(place, drawing)) {
		return drawing;
	}
	const real = realPath(drawing);
	return isDirectlyIn(realPath(place), real)
		? path.join(place, path.basename(real))
		: undefined;
}

/** The sessions of the decks with an open drawing, one per deck. */
export class DeckSessions {
	/** The watches of the decks, by the key of the deck. */
	private readonly watches = new Map<string, DeckOutlineWatch>();
	private readonly status = new SlideNumberStatus();
	/** The editors of the drawings of the decks, two of them for a drawing open twice. */
	private readonly editors = new Set<DeckEditor>();
	/** The page that the editor of a drawing selects at its next event init, by the path of the drawing. */
	private readonly selections = new Map<
		string,
		{ page: SlidePageTarget; timer: ReturnType<typeof setTimeout> }
	>();

	constructor(
		private readonly log: (line: string) => void,
		private readonly delay = OUTLINE_DELAY,
		private readonly selectionTimeout = SELECTION_TIMEOUT,
		private readonly settingsFiles = new DeckSettingsFiles()
	) {}

	/**
	 * Joins the editor of a drawing to the session of its deck until its panel is disposed, or
	 * until the caller calls the function returned. A drawing outside a deck, a drawing that is no
	 * file on this machine and the temporary panel of an export take no part.
	 */
	public open(
		drawing: Uri,
		deck: Deck | undefined,
		client: DeckSessionClient,
		panel: DeckSessionPanel,
		options: { isExport?: boolean }
	): () => void {
		if (
			deck === undefined ||
			options.isExport ||
			drawing.scheme !== "file"
		) {
			return () => {};
		}
		const watch =
			this.watches.get(deck.key) ??
			new DeckOutlineWatch(
				deck,
				this.log,
				this.delay,
				this.settingsFiles
			);
		this.watches.set(deck.key, watch);
		const editor: DeckEditor = {
			file: drawing.fsPath,
			client,
			panel,
			isListening: false,
		};
		this.editors.add(editor);
		// The watch sends the outline at the event init, and then the editor takes its selection.
		const leave = watch.join(editor, () => this.selectPending(editor));
		const untrack = this.status.track(client, panel);
		const subscription = client.onOpenSlide?.sub(({ file, page }) =>
			this.openSlide(watch, file, page)
		);
		const pagesSubscription = client.onSectionPages?.sub(
			({ file, pageIds }) => this.sendSectionPages(watch, client, file, pageIds)
		);
		const close = () => {
			if (!this.editors.delete(editor)) {
				return;
			}
			subscription?.dispose();
			pagesSubscription?.dispose();
			untrack();
			leave();
			forgetDeckOutline(client);
			if (watch.isEmpty) {
				watch.dispose();
				this.watches.delete(deck.key);
			}
		};
		panel.onDidDispose(close);
		return close;
	}

	/**
	 * Reveals the editor of the section file of the deck, or opens one, and selects the page there.
	 * A file that the outline last read does not name stays closed.
	 */
	private async openSlide(
		watch: DeckOutlineWatch,
		file: unknown,
		page: SlidePageTarget
	): Promise<void> {
		const target =
			typeof file === "string" ? watch.sectionFile(file) : undefined;
		if (target === undefined || typeof page.pageName !== "string") {
			this.log(
				`The Slides list asked to open ${String(
					file
				)}, which is no saved section file of the deck.`
			);
			return;
		}
		const selection: SlidePageTarget = {
			...(typeof page.pageId === "string" ? { pageId: page.pageId } : {}),
			pageName: page.pageName,
		};
		const editors = [...this.editors].filter(
			(candidate) => isSameFile(candidate.file, target)
		);
		const editor =
			editors.find((candidate) => candidate.isListening) ?? editors[0];
		if (editor?.isListening) {
			editor.panel.reveal?.();
			editor.client.selectDeckPage(selection);
			return;
		}
		this.keepSelection(editor?.file ?? target, selection);
		if (editor !== undefined) {
			editor.panel.reveal?.();
			return;
		}
		try {
			await commands.executeCommand(
				OPEN_WITH,
				Uri.file(target),
				TEXT_EDITOR
			);
		} catch (error) {
			this.dropSelection(target);
			this.log(`The section file ${target} does not open: ${error}`);
		}
	}

	/**
	 * Sends the editor the pages of the ids in the section file, as the outline reads them, each
	 * with the text of its `<diagram>`, for the previews of the rows of that file in the Slides
	 * list. A file that the outline last read does not name sends nothing.
	 */
	private sendSectionPages(
		watch: DeckOutlineWatch,
		client: DeckSessionClient,
		file: unknown,
		pageIds: unknown
	): void {
		const target =
			typeof file === "string" ? watch.sectionFile(file) : undefined;
		if (target === undefined) {
			this.log(
				`The Slides list asked for pages of ${String(
					file
				)}, which is no saved section file of the deck.`
			);
			return;
		}
		if (!Array.isArray(pageIds)) {
			this.log(
				`The Slides list asked for pages of ${target} with the ids ${JSON.stringify(
					pageIds
				)}, which are no list.`
			);
			return;
		}
		const asked = pageIds.filter(
			(id): id is string => typeof id === "string"
		);
		if (asked.length > SECTION_PAGES_LIMIT) {
			this.log(
				`The Slides list asked for ${asked.length} pages of ${target}, and receives the first ${SECTION_PAGES_LIMIT}.`
			);
		}
		const ids = new Set(asked.slice(0, SECTION_PAGES_LIMIT));
		let text: string;
		try {
			text = unsavedText(target) ?? readTextFile(target);
		} catch (error) {
			this.log(`The section file ${target} does not read: ${error}`);
			return;
		}
		const pages = readPagesOfText(text, 0, "", target)
			.filter((page) => page.id !== undefined && ids.has(page.id))
			.map((page) => ({ id: page.id as string, diagram: page.diagram }));
		client.sendSectionPages?.(file as string, pages);
	}

	/** Keeps the page for the next event init of the editor of the drawing, within the time limit. */
	private keepSelection(drawing: string, page: SlidePageTarget): void {
		this.dropSelection(drawing);
		const timer = setTimeout(
			() => this.selections.delete(drawing),
			this.selectionTimeout
		);
		// A selection that waits keeps no process of the tests alive.
		(timer as { unref?: () => void }).unref?.();
		this.selections.set(drawing, { page, timer });
	}

	private dropSelection(drawing: string): void {
		const kept = this.selections.get(drawing);
		if (kept !== undefined) {
			clearTimeout(kept.timer);
			this.selections.delete(drawing);
		}
	}

	/** Gives the editor the page kept for its drawing, once. */
	private selectPending(editor: DeckEditor): void {
		const kept = this.selections.get(editor.file);
		if (kept !== undefined) {
			this.dropSelection(editor.file);
			editor.client.selectDeckPage(kept.page);
		}
	}
}

/** A pattern of files to watch, relative to a folder. */
interface WatchedPattern {
	readonly folder: string;
	readonly pattern: string;
}

/** The pattern of the names of the section files of a folder, of each ending of a slide file. */
const SECTION_FILES = `*{${SLIDE_FILE_ENDINGS.join(",")}}`;

/** The slides folder, the multi-page file and the cache of the forms of a folder deck, below its folder. */
function folderDeckPatterns(deckFolder: string): WatchedPattern[] {
	const config = readDeckConfigOrDefaults(deckFolder);
	return [
		`${configSetting("slides-dir", undefined, config)}/${SECTION_FILES}`,
		configSetting("deck", undefined, config)!,
		FORM_CACHE.split(path.sep).join("/"),
	].map((pattern) => ({ folder: deckFolder, pattern }));
}

/**
 * The path that the last good reading of the settings file of a file deck gives its slides, a slide
 * file or a slides folder, which may not exist.
 */
function slidesPlace(deck: Deck, reading: DeckFileReading | undefined): string {
	return settingPath(
		deck.folder,
		reading === undefined
			? deck.name + DECK_SLIDES_ENDING
			: deckFileSlides(deck, reading)
	);
}

/**
 * The section files of the slides folder at the place, unless its name is that of a slide file, the
 * slide file at the place, and the cache of the forms of a file deck. Each pattern names files
 * directly in its folder, because VS Code watches a folder with all its subfolders for a pattern
 * with a slash, and the deck folder may be the home folder of the user.
 */
function fileDeckPatterns(deck: Deck, place: string): WatchedPattern[] {
	const fileAt = (file: string) => ({
		folder: path.dirname(file),
		pattern: path.basename(file),
	});
	return [
		...(slideFileEnding(path.basename(place)) === undefined
			? [{ folder: place, pattern: SECTION_FILES }]
			: []),
		fileAt(place),
		fileAt(formCacheFile(deck)),
	];
}

/** The watch of the outline of one deck, shared by the open drawings of the deck. */
class DeckOutlineWatch {
	private readonly members = new Set<DeckEditor>();
	private readonly disposables: Disposable[];
	/** The watchers of the files of the deck, which start again when the settings file names other slides. */
	private watchers: Disposable[] = [];
	/** The deck as last read from disk, or undefined before the first read. */
	private saved: SavedDeck | undefined;
	/** Whether the files of the deck changed after the last read. */
	private isStale = true;
	/** The outline last sent, without its version and its receiving file, as JSON. */
	private sent: string | undefined;
	private version = 0;
	private timer: ReturnType<typeof setTimeout> | undefined;
	/** The problem last written into the log, so that the log names each problem once. */
	private loggedProblem: string | undefined;

	constructor(
		private readonly deck: Deck,
		private readonly log: (line: string) => void,
		private readonly delay: number,
		private readonly settingsFiles: DeckSettingsFiles
	) {
		this.disposables = [
			{ dispose: this.followSlides() },
			workspace.onDidSaveTextDocument((document) => {
				if (this.isSectionDocument(document)) {
					this.schedule(true);
				}
			}),
			// A document closed with unsaved changes leaves the text on disk.
			workspace.onDidCloseTextDocument((document) => {
				if (this.isSectionDocument(document)) {
					this.schedule(true);
				}
			}),
			workspace.onDidChangeTextDocument(({ document }) => {
				if (this.isSectionDocument(document)) {
					this.schedule(true);
				}
			}),
		];
	}

	/**
	 * Watches the files of the deck, also after its settings file names other slides, and returns
	 * the function that stops the look at the settings file.
	 */
	private followSlides(): () => void {
		const deck = this.deck;
		if (deck.kind === DeckKind.FOLDER) {
			this.watch(folderDeckPatterns(deck.folder));
			return () => {};
		}
		const place = () => slidesPlace(deck, this.settingsFiles.readingOf(deck));
		this.watch(fileDeckPatterns(deck, place()));
		return reaction(
			place,
			(changed) => {
				this.watch(fileDeckPatterns(deck, changed));
				this.schedule(true);
			},
			{ name: "Follow the slides of a deck" }
		);
	}

	private watch(patterns: readonly WatchedPattern[]): void {
		this.watchers.forEach((watcher) => watcher.dispose());
		this.watchers = patterns.map(({ folder, pattern }) => {
			const watcher = workspace.createFileSystemWatcher(
				new RelativePattern(Uri.file(folder), pattern)
			);
			const changed = () => this.schedule(true);
			watcher.onDidCreate(changed);
			watcher.onDidChange(changed);
			watcher.onDidDelete(changed);
			return watcher;
		});
	}

	public get isEmpty(): boolean {
		return this.members.size === 0;
	}

	/**
	 * The path of the section file that the outline last read names by its path relative to the
	 * deck folder, or undefined when it names no such file.
	 */
	public sectionFile(file: string): string | undefined {
		if (!this.saved?.sections.some((section) => section.file === file)) {
			return undefined;
		}
		return path.join(this.deck.folder, ...file.split("/"));
	}

	/**
	 * Adds the editor, which at each event init receives the outline and then calls `listening`,
	 * and returns the function that takes it out.
	 */
	public join(editor: DeckEditor, listening: () => void): () => void {
		this.members.add(editor);
		const subscription = editor.client.onInit.sub(() => {
			editor.isListening = true;
			const { outline, isNew } = this.outline();
			if (outline !== undefined && isNew) {
				this.sendAll(outline);
			} else if (outline !== undefined) {
				this.send(editor, outline);
			}
			listening();
		});
		return () => {
			subscription.dispose();
			this.members.delete(editor);
		};
	}

	public dispose(): void {
		if (this.timer !== undefined) {
			clearTimeout(this.timer);
		}
		this.disposables.forEach((disposable) => disposable.dispose());
		this.watchers.forEach((watcher) => watcher.dispose());
	}

	private isSectionDocument(document: TextDocument): boolean {
		return (
			document.uri.scheme === "file" &&
			sectionFileAt(this.saved?.location, document.uri.fsPath) !==
				undefined
		);
	}

	/** Reads the outline again after the delay, from the files and the documents when they changed. */
	private schedule(isDiskChanged: boolean): void {
		this.isStale ||= isDiskChanged;
		if (this.timer !== undefined) {
			clearTimeout(this.timer);
		}
		this.timer = setTimeout(() => {
			this.timer = undefined;
			const { outline, isNew } = this.outline();
			if (outline !== undefined && isNew) {
				this.sendAll(outline);
			}
		}, this.delay);
	}

	/**
	 * The outline of the deck without its receiving file, read again when the files or the
	 * documents changed, and whether it differs from the one sent before, which gives it a new
	 * version.
	 */
	private outline(): {
		outline: Omit<DeckOutline, "currentFile"> | undefined;
		isNew: boolean;
	} {
		try {
			if (this.isStale || this.saved === undefined) {
				this.saved = readSavedDeck(
					this.deck,
					unsavedText,
					this.settingsFiles.readingOf(this.deck)
				);
				this.isStale = false;
			}
		} catch (error) {
			this.log(
				`The outline of the deck ${this.deck.key} does not read: ${error}`
			);
			return { outline: undefined, isNew: false };
		}
		const { location, sections, outOfForm, problem } = this.saved;
		if (problem !== undefined && problem !== this.loggedProblem) {
			this.log(`The outline of the deck ${this.deck.key}: ${problem}`);
		}
		this.loggedProblem = problem;
		const body = {
			sections,
			...(outOfForm.length === 0 ? {} : { outOfForm }),
			...(problem === undefined ? {} : { problem }),
		};
		const content = JSON.stringify(body);
		const isNew = content !== this.sent;
		if (isNew) {
			this.sent = content;
			this.version++;
		}
		return {
			outline:
				location === undefined
					? undefined
					: { version: this.version, ...body },
			isNew,
		};
	}

	/** Sends the outline to each editor that listens and whose drawing is a section file of the deck. */
	private sendAll(outline: Omit<DeckOutline, "currentFile">): void {
		this.members.forEach((editor) => this.send(editor, outline));
	}

	/** Sends the outline to the editor when it listens and its drawing is a section file of the deck. */
	private send(
		editor: DeckEditor,
		outline: Omit<DeckOutline, "currentFile">
	): void {
		const file = sectionFileAt(this.saved?.location, editor.file);
		if (editor.isListening && file !== undefined) {
			editor.client.updateDeckOutline({
				...outline,
				currentFile: relativeToDeck(this.deck.folder, file),
			});
			noteDeckOutline(editor.client);
		}
	}
}
