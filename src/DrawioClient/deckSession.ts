/**
 * The part of the editor of a drawing that belongs to its deck: the slide plugins that the editor
 * loads, and the outline of the saved deck that the extension sends each editor of a section file.
 * The file belongs to the fork alone, so that `DrawioClientFactory.ts`, which upstream changes
 * often, holds one call of the session of a deck.
 *
 * The outline holds the section files as they are on disk, each page with its id and its name,
 * because the build reads the disk, and the numbers in the editor are the numbers that the build
 * gives. The outline also names the section files whose documents in VS Code have unsaved
 * changes, so that the editor can warn that the numbers leave those changes out.
 *
 * The slide plugins number the pages from the outline, and the editor sends back the place of its
 * current page, which the status bar shows while the editor is active, as `slideNumbers.ts` says.
 *
 * One watch per deck folder reads the outline again after a save, after a section file is added,
 * renamed, deleted or changed outside VS Code, after a document of a section file is closed, and
 * after a document of a section file gains or loses unsaved changes. The watch sends the outline
 * to each editor of a section file of the deck when the outline differs from the one sent before,
 * and at the event init of the editor, which a reload of the webview sends again.
 */
import * as path from "path";
import {
	Disposable,
	RelativePattern,
	TextDocument,
	Uri,
	workspace,
} from "vscode";
import { DeckError } from "../deck/deckError";
import {
	configSetting,
	findSlidesLocation,
	readDeckConfigOrDefaults,
	readLocationFiles,
	SlidesLocation,
	SUFFIX,
} from "../deck/deckFiles";
import {
	SlideNumberPanel,
	SlideNumberStatus,
	SlidePositionSource,
} from "./slideNumbers";

/**
 * The plugins of the slides in `drawio-custom-plugins/slides/`, in the order of loading:
 * `deck-files.js` before `deck-pictures.plugin.js`, `language-check.plugin.js` and
 * `media.plugin.js`, `graph-hooks.js` before `deck-color-links.plugin.js`,
 * `single-page.plugin.js`, `deck-pictures.plugin.js` and `slide-navigator.plugin.js`,
 * `slide-settings.js` before `math-definitions.plugin.js`, `deck-colors.plugin.js`,
 * `deck-color-links.plugin.js`, `deck-colors-section.plugin.js`, `deck-styles-section.plugin.js`
 * and `list-styles.plugin.js`, `slide-name-rules.js` before `deck-numbering.js`,
 * `slide-numbers.plugin.js`, `slide-navigator.plugin.js` and `insert-slide.plugin.js`,
 * `deck-numbering.js` before `slide-numbers.plugin.js` and `slide-navigator.plugin.js`,
 * `deck-style-rules.js` before `deck-styles-section.plugin.js`, `list-marker-rules.js` before
 * `list-styles.plugin.js` and `slide-navigator.plugin.js`, and `media-bar.js` before
 * `media.plugin.js`, which use them.
 */
export const SLIDE_PLUGINS = [
	"deck-files.js",
	"graph-hooks.js",
	"slide-settings.js",
	"slide-name-rules.js",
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
	"slide-numbers.plugin.js",
	"slide-navigator.plugin.js",
	"insert-slide.plugin.js",
	"media-bar.js",
	"media.plugin.js",
];

/** The wait after a change of the files of a deck, so that the deletion and the creation of a rename give one outline. */
const OUTLINE_DELAY = 100;

/** The client of a drawing as the session of its deck uses it. */
export interface DeckSessionClient extends SlidePositionSource {
	readonly onInit: { sub(listener: () => void): { dispose(): void } };
	updateDeckOutline(outline: DeckOutline): void;
}

/** The panel of a drawing, whose disposal ends the part of the drawing in the session of its deck. */
export interface DeckSessionPanel extends SlideNumberPanel {
	onDidDispose(listener: () => void): { dispose(): unknown };
}

/** The deck as saved on disk, before the outline adds its version, its receiving file and its unsaved files. */
export interface SavedDeck {
	/** The slides folder or the multi-page file of the deck, or undefined when it holds neither. */
	readonly location: SlidesLocation | undefined;
	readonly sections: DeckOutlineSection[];
	readonly problem?: string;
}

/** A path relative to the deck folder, with "/". */
function relativeToDeck(deckFolder: string, file: string): string {
	return path.relative(deckFolder, file).split(path.sep).join("/");
}

/**
 * The section files of the deck folder as saved on disk, in the order of their section numbers,
 * each page with its id and its name, or the problem that stops the deck from reading.
 */
export function readSavedDeck(deckFolder: string): SavedDeck {
	const config = readDeckConfigOrDefaults(deckFolder);
	const location = findSlidesLocation(
		deckFolder,
		configSetting("slides-dir", undefined, config)!,
		configSetting("deck", undefined, config)!
	);
	if (location === undefined) {
		return { location, sections: [] };
	}
	try {
		return {
			location,
			sections: readLocationFiles(location).map((found) => ({
				file: relativeToDeck(deckFolder, found.file),
				number: found.section,
				name: found.sectionName,
				pages: found.pages.map((page) => ({
					id: page.id,
					name: page.pageName,
				})),
			})),
		};
	} catch (error) {
		if (error instanceof DeckError) {
			return { location, sections: [], problem: error.message };
		}
		throw error;
	}
}

/** Whether the file is a section file of the deck that reads its pages from the location. */
export function isSectionFileOf(
	location: SlidesLocation | undefined,
	file: string
): boolean {
	if (location === undefined) {
		return false;
	}
	return location.isFolder
		? path.dirname(file) === location.location && file.endsWith(SUFFIX)
		: file === location.location;
}

/** The sessions of the decks with an open drawing, one per deck folder. */
export class DeckSessions {
	private readonly watches = new Map<string, DeckOutlineWatch>();
	private readonly status = new SlideNumberStatus();

	constructor(
		private readonly log: (line: string) => void,
		private readonly delay = OUTLINE_DELAY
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
			new DeckOutlineWatch(key, this.log, this.delay);
		this.watches.set(key, watch);
		const leave = watch.join(drawing.fsPath, client);
		const untrack = this.status.track(client, panel);
		panel.onDidDispose(() => {
			untrack();
			leave();
			if (watch.isEmpty) {
				watch.dispose();
				this.watches.delete(key);
			}
		});
	}
}

/** An editor of a drawing of the deck. */
interface Member {
	readonly file: string;
	/** Whether the page of the editor has sent the event init, after which it reads the outline. */
	isListening: boolean;
}

/** The watch of the outline of one deck folder, shared by the open drawings of the deck. */
class DeckOutlineWatch {
	private readonly members = new Map<DeckSessionClient, Member>();
	private readonly disposables: Disposable[];
	/** The deck as last read from disk, or undefined before the first read. */
	private saved: SavedDeck | undefined;
	/** Whether the files of the deck changed after the last read. */
	private isStale = true;
	/** The outline last sent, without its version and its receiving file, as JSON. */
	private sent: string | undefined;
	/** The files that the outline last sent names as unsaved. */
	private sentUnsaved = new Set<string>();
	private version = 0;
	private timer: ReturnType<typeof setTimeout> | undefined;
	/** The problem last written into the log, so that the log names each problem once. */
	private loggedProblem: string | undefined;

	constructor(
		private readonly deckFolder: string,
		private readonly log: (line: string) => void,
		private readonly delay: number
	) {
		const config = readDeckConfigOrDefaults(deckFolder);
		const patterns = [
			`${configSetting("slides-dir", undefined, config)}/*${SUFFIX}`,
			configSetting("deck", undefined, config)!,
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
			workspace.onDidCloseTextDocument((document) => {
				if (this.isSectionDocument(document)) {
					this.schedule(false);
				}
			}),
			workspace.onDidChangeTextDocument(({ document }) => {
				if (
					this.isSectionDocument(document) &&
					document.isDirty !== this.isSentAsUnsaved(document)
				) {
					this.schedule(false);
				}
			}),
		];
	}

	public get isEmpty(): boolean {
		return this.members.size === 0;
	}

	/** Adds the editor of the drawing, and returns the function that takes it out. */
	public join(file: string, client: DeckSessionClient): () => void {
		const member: Member = { file, isListening: false };
		this.members.set(client, member);
		const subscription = client.onInit.sub(() => {
			member.isListening = true;
			const { outline, isNew } = this.outline();
			if (outline !== undefined && isNew) {
				this.sendAll(outline);
			} else if (outline !== undefined) {
				this.send(client, member, outline);
			}
		});
		return () => {
			subscription.dispose();
			this.members.delete(client);
		};
	}

	public dispose(): void {
		if (this.timer !== undefined) {
			clearTimeout(this.timer);
		}
		this.disposables.forEach((disposable) => disposable.dispose());
	}

	private isSectionDocument(document: TextDocument): boolean {
		return (
			document.uri.scheme === "file" &&
			isSectionFileOf(this.saved?.location, document.uri.fsPath)
		);
	}

	private isSentAsUnsaved(document: TextDocument): boolean {
		return this.sentUnsaved.has(
			relativeToDeck(this.deckFolder, document.uri.fsPath)
		);
	}

	/** Reads the outline again after the delay, from disk when the files of the deck changed. */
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
	 * The outline of the deck without its receiving file, read from disk when the files changed,
	 * and whether it differs from the one sent before, which gives it a new version.
	 */
	private outline(): {
		outline: Omit<DeckOutline, "currentFile"> | undefined;
		isNew: boolean;
	} {
		try {
			if (this.isStale || this.saved === undefined) {
				this.saved = readSavedDeck(this.deckFolder);
				this.isStale = false;
			}
		} catch (error) {
			this.log(
				`The outline of the deck ${this.deckFolder} does not read: ${error}`
			);
			return { outline: undefined, isNew: false };
		}
		const { location, sections, problem } = this.saved;
		if (problem !== undefined && problem !== this.loggedProblem) {
			this.log(`The outline of the deck ${this.deckFolder}: ${problem}`);
		}
		this.loggedProblem = problem;
		const unsaved = workspace.textDocuments
			.filter(
				(document) =>
					document.isDirty && this.isSectionDocument(document)
			)
			.map((document) =>
				relativeToDeck(this.deckFolder, document.uri.fsPath)
			);
		const order = new Map(sections.map(({ file }, index) => [file, index]));
		unsaved.sort(
			(first, second) =>
				(order.get(first) ?? Infinity) -
					(order.get(second) ?? Infinity) ||
				(first < second ? -1 : first > second ? 1 : 0)
		);
		const body = {
			sections,
			unsaved,
			...(problem === undefined ? {} : { problem }),
		};
		const content = JSON.stringify(body);
		const isNew = content !== this.sent;
		if (isNew) {
			this.sent = content;
			this.sentUnsaved = new Set(unsaved);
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
		this.members.forEach((member, client) =>
			this.send(client, member, outline)
		);
	}

	/** Sends the outline to the editor when it listens and its drawing is a section file of the deck. */
	private send(
		client: DeckSessionClient,
		member: Member,
		outline: Omit<DeckOutline, "currentFile">
	): void {
		if (
			member.isListening &&
			isSectionFileOf(this.saved?.location, member.file)
		) {
			client.updateDeckOutline({
				...outline,
				currentFile: relativeToDeck(this.deckFolder, member.file),
			});
		}
	}
}
