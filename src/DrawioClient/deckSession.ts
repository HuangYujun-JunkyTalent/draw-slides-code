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
 * In a deck of slide files, the outline holds each slide file that the main file names, as a
 * section file of the section of its heading, so that several files follow one another under one
 * section number, and the Slides list shows one heading per section. The editor of the main file
 * holds every page of the deck in one drawing, so its outline gives each section once, with the
 * main file as its file and as the current file, and every row of its Slides list is a row of the
 * drawing. The drawing of that editor takes the place of the files on disk, as a document with
 * unsaved changes does, through `DeckDrawings`.
 *
 * One watch per deck folder reads the outline again after a save, after a section file is added,
 * renamed, deleted or changed outside VS Code, after a build writes the cache of the forms, after
 * a document of a section file is closed, after each edit of a document of a section file, and
 * after each change of the drawing of the editor of the main file. The watch sends the outline
 * to each editor of a section file or of the main file of the deck when the outline differs from
 * the one sent before, and at the event init of the editor, which a reload of the webview sends
 * again.
 *
 * A click on a row of another section file in the Slides list reveals the editor of that file, or
 * opens one, and selects the page there. An editor that has not sent the event init yet, such as
 * one just opened, receives the selection at that event, within a time limit.
 */
import { createHash } from "crypto";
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
import { filesOutOfForm, FORM_CACHE } from "../deck/slideFileForms";
import {
	configuredPlaces,
	deckSlidesLocation,
	isSectionFileName,
	MAIN_SUFFIX,
	readDeckConfigOrDefaults,
	readLocationFiles,
	readPagesOfText,
	SlidesLocation,
	SlidesLocationKind,
	SUFFIX,
	TextOf,
} from "../deck/deckFiles";
import {
	noteDeckOutline,
	SlideNumberPanel,
	SlideNumberStatus,
	SlidePositionSource,
} from "./slideNumbers";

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
			open.uri.fsPath === file
	);
	return document?.getText().replace(/\r\n?/g, "\n");
}

/** A path relative to the deck folder, with "/". */
function relativeToDeck(deckFolder: string, file: string): string {
	return path.relative(deckFolder, file).split(path.sep).join("/");
}

/**
 * The texts of a deck of slide files as the drawing of the editor of its main file holds them,
 * unsaved changes included: the text of its main file and of each slide file of the drawing by
 * its path, or the problem that stops the drawing from splitting into slide files.
 */
export type DeckDrawingTexts =
	| { readonly texts: ReadonlyMap<string, string> }
	| { readonly problem: string };

/** The drawing of a deck of slide files that an editor of its main file holds. */
export interface DeckDrawingSource {
	/** The path of the main file. */
	readonly mainFile: string;
	/** The texts of the drawing, or undefined while it holds no unsaved change. */
	unsavedTexts(): DeckDrawingTexts | undefined;
}

/**
 * The drawings of the decks of slide files that the editors of their main files hold, whose texts
 * the outline of a deck reads in the place of the files on disk, and whose changes give a new
 * outline.
 */
export class DeckDrawings {
	private readonly drawings = new Set<DeckDrawingSource>();
	private readonly listeners = new Set<(mainFile: string) => void>();

	/** Adds the drawing until the disposal that it returns. */
	public add(drawing: DeckDrawingSource): { dispose(): void } {
		this.drawings.add(drawing);
		return {
			dispose: () => {
				this.drawings.delete(drawing);
				this.changed(drawing);
			},
		};
	}

	/** Tells the watch of the deck of the drawing that its texts changed. */
	public changed(drawing: DeckDrawingSource): void {
		this.listeners.forEach((listener) => listener(drawing.mainFile));
	}

	/** Calls the listener with the path of the main file of each drawing that changes. */
	public onDidChange(listener: (mainFile: string) => void): { dispose(): void } {
		this.listeners.add(listener);
		return { dispose: () => this.listeners.delete(listener) };
	}

	/** The unsaved texts of the drawing of the main file, or undefined without one. */
	public unsavedTexts(mainFile: string): DeckDrawingTexts | undefined {
		for (const drawing of this.drawings) {
			if (drawing.mainFile === mainFile) {
				const texts = drawing.unsavedTexts();
				if (texts !== undefined) {
					return texts;
				}
			}
		}
		return undefined;
	}
}

/** The drawings of the decks of slide files of the window. */
export const deckDrawings = new DeckDrawings();

/**
 * The outline that the editor of the main file of a deck of slide files receives: the slide files
 * of each section joined into one section of its pages, with the main file, relative to the deck
 * folder, as the file of every section and as the current file, so that every section is current.
 */
export function deckEditorOutline(
	outline: Omit<DeckOutline, "currentFile">,
	mainFile: string
): DeckOutline {
	const sections = new Array<DeckOutlineSection>();
	const revisions = new Array<string[]>();
	for (const section of outline.sections) {
		const last = sections[sections.length - 1];
		if (last !== undefined && last.number === section.number) {
			last.pages = [...last.pages, ...section.pages];
			revisions[revisions.length - 1].push(section.revision);
		} else {
			sections.push({ ...section, file: mainFile });
			revisions.push([section.revision]);
		}
	}
	sections.forEach((section, index) => {
		section.revision = pagesRevision(revisions[index]);
	});
	return { ...outline, sections, currentFile: mainFile };
}

/**
 * The section files of the deck folder, in the order of their section numbers, each page with its
 * id, its name and the pages that it links to, or the problem that stops the deck from reading.
 * A text that `textOf` gives for a file, such as that of a document with unsaved changes, takes
 * the place of the file on disk.
 */
export function readSavedDeck(deckFolder: string, textOf?: TextOf): SavedDeck {
	const location = deckSlidesLocation(deckFolder);
	if (location === undefined) {
		return { location, sections: [], outOfForm: [] };
	}
	try {
		const files = readLocationFiles(location, textOf);
		return {
			location,
			outOfForm: filesOutOfForm(
				deckFolder,
				files.map((found) => found.file)
			).map((file) => relativeToDeck(deckFolder, file)),
			sections: files.map((found) => ({
				file: relativeToDeck(deckFolder, found.file),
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
 * Whether the file is a file of the pages of the deck that reads its pages from the location: a
 * slide file of the folder of its main file, a section file of its slides folder, or its
 * multi-page file.
 */
export function isSectionFileOf(
	location: SlidesLocation | undefined,
	file: string
): boolean {
	switch (location?.kind) {
		case undefined:
			return false;
		case SlidesLocationKind.MAIN_FILE:
			return (
				path.dirname(file) + MAIN_SUFFIX === location.location &&
				isSectionFileName(path.basename(file))
			);
		case SlidesLocationKind.SECTION_FOLDER:
			return (
				path.dirname(file) === location.location &&
				isSectionFileName(path.basename(file))
			);
		case SlidesLocationKind.SINGLE_FILE:
			return file === location.location;
	}
}

/** The sessions of the decks with an open drawing, one per deck folder. */
export class DeckSessions {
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
		private readonly drawings = deckDrawings
	) {}

	/**
	 * Joins the editor of a drawing to the session of its deck until its panel is disposed. A
	 * drawing outside a deck, a drawing that is no file on this machine and the temporary panel of
	 * an export take no part.
	 */
	public open(
		drawing: Uri,
		deckFolder: Uri | undefined,
		client: DeckSessionClient,
		panel: DeckSessionPanel,
		options: { isExport?: boolean }
	): void {
		if (
			deckFolder === undefined ||
			options.isExport ||
			drawing.scheme !== "file"
		) {
			return;
		}
		const key = deckFolder.fsPath;
		const watch =
			this.watches.get(key) ??
			new DeckOutlineWatch(key, this.log, this.delay, this.drawings);
		this.watches.set(key, watch);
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
		panel.onDidDispose(() => {
			subscription?.dispose();
			pagesSubscription?.dispose();
			this.editors.delete(editor);
			untrack();
			leave();
			if (watch.isEmpty) {
				watch.dispose();
				this.watches.delete(key);
			}
		});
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
			(candidate) => candidate.file === target
		);
		const editor =
			editors.find((candidate) => candidate.isListening) ?? editors[0];
		if (editor?.isListening) {
			editor.panel.reveal?.();
			editor.client.selectDeckPage(selection);
			return;
		}
		this.keepSelection(target, selection);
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

/** The watch of the outline of one deck folder, shared by the open drawings of the deck. */
class DeckOutlineWatch {
	private readonly members = new Set<DeckEditor>();
	private readonly disposables: Disposable[];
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

	/** The path of the main file of the deck, which a deck of section files lacks. */
	private readonly mainFile: string;

	constructor(
		private readonly deckFolder: string,
		private readonly log: (line: string) => void,
		private readonly delay: number,
		private readonly drawings: DeckDrawings
	) {
		const places = configuredPlaces(readDeckConfigOrDefaults(deckFolder));
		this.mainFile = path.join(deckFolder, places.main);
		const patterns = [
			`${places.slidesDir}/*${SUFFIX}`,
			places.deck,
			places.main,
			...(places.main.endsWith(MAIN_SUFFIX)
				? [`${places.main.slice(0, -MAIN_SUFFIX.length)}/*${SUFFIX}`]
				: []),
			FORM_CACHE.split(path.sep).join("/"),
		];
		const watchers = patterns.map((pattern) => {
			const watcher = workspace.createFileSystemWatcher(
				new RelativePattern(Uri.file(deckFolder), pattern)
			);
			const changed = () => this.schedule(true);
			watcher.onDidCreate(changed);
			watcher.onDidChange(changed);
			watcher.onDidDelete(changed);
			return watcher;
		});
		this.disposables = [
			...watchers,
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
			drawings.onDidChange((mainFile) => {
				if (mainFile === this.mainFile) {
					this.schedule(true);
				}
			}),
		];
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
		return path.join(this.deckFolder, ...file.split("/"));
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
	}

	/** Whether the document is a file of the pages of the deck, or its main file. */
	private isSectionDocument(document: TextDocument): boolean {
		const location = this.saved?.location;
		return (
			document.uri.scheme === "file" &&
			(isSectionFileOf(location, document.uri.fsPath) ||
				(location?.kind === SlidesLocationKind.MAIN_FILE &&
					document.uri.fsPath === location.location))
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
				const drawing = this.drawings.unsavedTexts(this.mainFile);
				this.saved =
					drawing !== undefined && "problem" in drawing
						? {
								location: deckSlidesLocation(this.deckFolder),
								sections: [],
								outOfForm: [],
								problem: drawing.problem,
						  }
						: readSavedDeck(
								this.deckFolder,
								(file) => drawing?.texts.get(file) ?? unsavedText(file)
						  );
				this.isStale = false;
			}
		} catch (error) {
			this.log(
				`The outline of the deck ${this.deckFolder} does not read: ${error}`
			);
			return { outline: undefined, isNew: false };
		}
		const { location, sections, outOfForm, problem } = this.saved;
		if (problem !== undefined && problem !== this.loggedProblem) {
			this.log(`The outline of the deck ${this.deckFolder}: ${problem}`);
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

	/**
	 * Sends the outline to the editor when it listens and its drawing is a section file of the deck,
	 * or the outline of `deckEditorOutline` when its drawing is the main file of the deck.
	 */
	private send(
		editor: DeckEditor,
		outline: Omit<DeckOutline, "currentFile">
	): void {
		if (!editor.isListening) {
			return;
		}
		const location = this.saved?.location;
		const currentFile = relativeToDeck(this.deckFolder, editor.file);
		if (
			location?.kind === SlidesLocationKind.MAIN_FILE &&
			editor.file === location.location
		) {
			editor.client.updateDeckOutline(deckEditorOutline(outline, currentFile));
			noteDeckOutline(editor.client);
		} else if (isSectionFileOf(location, editor.file)) {
			editor.client.updateDeckOutline({ ...outline, currentFile });
			noteDeckOutline(editor.client);
		}
	}
}
