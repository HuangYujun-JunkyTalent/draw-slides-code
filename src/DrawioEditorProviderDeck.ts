/**
 * The editor of the main file `*.deck.txt` of a deck of slide files: one draw.io editor of every
 * page of the deck, joined from the slide files in the order of the main file, as `deckFiles.ts`
 * describes the layout. The file belongs to the fork alone.
 *
 * The document of the editor keeps the drawing in memory. A change of the drawing marks the tab
 * as having unsaved changes, and a save writes each slide file whose pages changed, the new slide
 * files and the main file when the order or the sections of the slides changed, and then removes
 * the slide files of the slides that left the deck, as `deckDrawingFiles.ts` plans it. A save that
 * would lose or repeat a page stops with a message and keeps the unsaved changes. A file that
 * changed on disk after the editor read it is written only after a question, or after a message
 * that named it when the change came. A revert reads the files again, and a backup of hot exit
 * keeps the drawing with the record of the files that it came from.
 *
 * A change of the main file or of a slide file on disk from outside the editor, such as an agent
 * or a checkout, reaches the drawing as a merge of the whole drawing, for each file whose slide,
 * or whose order for the main file, the drawing holds no unsaved change of. For any other file the
 * drawing keeps its version, and a message says that the file changed on disk and that a save
 * overwrites it.
 *
 * A deck that the reading refuses opens with the message of the refusal and no drawing, and opens
 * its drawing once a change of its files makes it read.
 */
import * as path from "path";
import {
	CancellationToken,
	commands,
	CustomDocument,
	CustomDocumentBackup,
	CustomDocumentBackupContext,
	CustomDocumentContentChangeEvent,
	CustomDocumentOpenContext,
	CustomEditorProvider,
	EventEmitter,
	RelativePattern,
	Uri,
	WebviewPanel,
	window,
	workspace,
} from "vscode";
import type { DrawioEditorService } from "./DrawioEditorService";
import {
	DeckDrawings,
	deckDrawings,
	DeckDrawingSource,
	DeckDrawingTexts,
} from "./DrawioClient/deckSession";
import { DeckError } from "./deck/deckError";
import {
	DeckRecord,
	DeckSave,
	DeckTexts,
	mergeDiskChange,
	openDeckDrawing,
	pagesHash,
	planDeckSave,
	slideFileRecord,
	textHash,
	UnsavedDrawing,
} from "./deck/deckDrawingFiles";
import {
	MainFile,
	mainFileText,
	parseMainFile,
	slideFileOf,
	slideFolderOf,
	SUFFIX,
} from "./deck/deckFiles";
import { splitJoinedDrawing } from "./deck/slideFileSplit";
import { escapeHtml } from "./deck/textFormats";
import { BufferImpl } from "./utils/buffer";
import { formatDrawioXml, withExtensionHost } from "./utils/formatDrawioXml";

/** The wait after a change of the files of the deck on disk, so that the files of one change give one merge. */
const DISK_DELAY = 100;

/** The button of the question before a save that replaces files changed on disk. */
export const OVERWRITE = "Overwrite";

/** The command of VS Code that saves the active editor. */
const SAVE_COMMAND = "workbench.action.files.save";

/** The kind of the backup of hot exit, which a backup of another kind does not match. */
const BACKUP_KIND = "drawSlidesCode.deckDrawing";

/** The part of the client of draw.io that the document of a deck uses. */
export interface DeckDrawingClient {
	readonly onInit: { sub(listener: () => void): { dispose(): void } };
	readonly onChange: {
		sub(listener: (change: { newXml: string }) => void): { dispose(): void };
	};
	readonly onSave: { sub(listener: () => void): { dispose(): void } };
	loadXmlLike(xml: string): Promise<void>;
	mergeXmlLike(xml: string): Promise<void>;
	getXml(): Promise<string>;
}

/** The backup of hot exit: the drawing with unsaved changes, and the record of the files it came from. */
interface DeckBackup {
	readonly kind: typeof BACKUP_KIND;
	readonly drawing: string;
	readonly record: {
		readonly main: MainFile;
		readonly mainHash: string;
		readonly slides: [string, { textHash: string; pagesHash: string }][];
		readonly slideOfPageId: [string, string][];
	};
}

/** The text of a file, with its line ends as `\n`, or undefined for a file that fails to read, such as a missing one. */
async function readText(file: string): Promise<string | undefined> {
	try {
		const bytes = await workspace.fs.readFile(Uri.file(file));
		return BufferImpl.from(bytes).toString("utf-8").replace(/\r\n?/g, "\n");
	} catch {
		return undefined;
	}
}

async function writeText(file: string, text: string): Promise<void> {
	await workspace.fs.writeFile(Uri.file(file), BufferImpl.from(text, "utf-8"));
}

/** The message of a `DeckError`, which rethrows any other error. */
function deckErrorText(error: unknown): string {
	if (error instanceof DeckError) {
		return error.message;
	}
	throw error;
}

/** The names of the files, relative to the folder, joined as a list of words. */
function listedFiles(folder: string, files: readonly string[]): string {
	const names = files.map((file) =>
		path.relative(folder, file).split(path.sep).join("/")
	);
	return names.length < 2
		? names.join("")
		: `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** The document of the editor of the main file of a deck of slide files, as the header of the module says. */
export class DrawioDeckDocument implements CustomDocument, DeckDrawingSource {
	public readonly mainFile: string;
	private readonly folder: string;
	private readonly label: string;

	private readonly onDidChangeContentEmitter = new EventEmitter<void>();
	/** Fires at each change of the drawing that leaves unsaved changes. */
	public readonly onDidChangeContent = this.onDidChangeContentEmitter.event;
	private readonly onDidRequestSaveEmitter = new EventEmitter<void>();
	/**
	 * Fires when the drawing asks for a save, such as at the shortcut of a save in draw.io, or
	 * when a change brings the drawing back to the files as saved, so that a save clears the mark
	 * of unsaved changes and writes nothing.
	 */
	public readonly onDidRequestSave = this.onDidRequestSaveEmitter.event;
	private readonly onDidReadEmitter = new EventEmitter<void>();
	/** Fires when the files read again after a deck that the reading refused, with a new problem or none. */
	public readonly onDidRead = this.onDidReadEmitter.event;

	private record: DeckRecord | undefined;
	private problemText: string | undefined;
	/** The XML of the drawing: the XML of the last change of draw.io, or the text that the document loaded or merged last. */
	private drawing: string | undefined;
	/** The XML of draw.io after the last load or save, to which a change can bring the drawing back. */
	private savedXml: string | undefined;
	/** The hash of the pages of the last merge, which the next change of draw.io gives when it is that merge. */
	private mergedPages: string | undefined;
	private _isDirty = false;
	private client: DeckDrawingClient | undefined;
	/** Whether the client has loaded the drawing since its last event init. */
	private isLoaded = false;
	/** The hash of the text on disk of each file that a message named as a conflict, by its path. */
	private readonly announced = new Map<string, string>();
	/** The problem of the files on disk that a message named last, so that a message names each problem once. */
	private diskProblem: string | undefined;
	/** The work on the files and the drawing, one step after the other. */
	private queue: Promise<void> = Promise.resolve();
	private diskTimer: ReturnType<typeof setTimeout> | undefined;
	private readonly disposables: { dispose(): unknown }[] = [];
	/** The texts of the drawing as the outline reads them, for the drawing that they come from. */
	private outlineTexts: { drawing: string; texts: DeckDrawingTexts } | undefined;

	private constructor(
		public readonly uri: Uri,
		private readonly drawings: DeckDrawings,
		private readonly diskDelay: number
	) {
		this.mainFile = uri.fsPath;
		this.folder = path.dirname(this.mainFile);
		this.label = path.basename(this.mainFile);
	}

	/**
	 * The document of the main file, read from its files, or from the backup of hot exit that
	 * `backupId` names. `drawings` receives the drawing for the outline of the deck, and
	 * `diskDelay` is the wait after a change of the files on disk.
	 */
	public static async open(
		uri: Uri,
		backupId: string | undefined,
		drawings: DeckDrawings = deckDrawings,
		diskDelay = DISK_DELAY
	): Promise<DrawioDeckDocument> {
		const document = new DrawioDeckDocument(uri, drawings, diskDelay);
		if (uri.scheme !== "file") {
			return document;
		}
		const backup =
			backupId === undefined ? undefined : await readBackup(backupId);
		if (backup !== undefined) {
			document.record = {
				main: backup.record.main,
				mainHash: backup.record.mainHash,
				slides: new Map(backup.record.slides),
				slideOfPageId: new Map(backup.record.slideOfPageId),
			};
			document.drawing = backup.drawing;
			document._isDirty = true;
		} else {
			await document.readFiles();
		}
		document.watchFiles();
		document.disposables.push(drawings.add(document));
		return document;
	}

	public get isDirty(): boolean {
		return this._isDirty;
	}

	/** Why the deck does not read, or undefined while it reads. */
	public get problem(): string | undefined {
		return this.problemText;
	}

	/**
	 * Gives the document the client of its editor, which loads the drawing at each event init,
	 * until the disposal that it returns, such as at the close of the panel of the editor.
	 */
	public setClient(client: DeckDrawingClient): { dispose(): void } {
		if (this.client !== undefined) {
			throw new Error(`The deck ${this.mainFile} has an editor already.`);
		}
		this.client = client;
		this.isLoaded = false;
		const subscriptions = [
			client.onInit.sub(() => {
				this.isLoaded = false;
				this.enqueue(() => this.loadClient());
			}),
			client.onChange.sub(({ newXml }) => this.takeChange(newXml)),
			client.onSave.sub(() => this.onDidRequestSaveEmitter.fire()),
		];
		return {
			dispose: () => {
				subscriptions.forEach((subscription) => subscription.dispose());
				if (this.client === client) {
					this.client = undefined;
					this.isLoaded = false;
				}
			},
		};
	}

	public unsavedTexts(): DeckDrawingTexts | undefined {
		const drawing = this.drawing;
		const record = this.record;
		if (!this._isDirty || drawing === undefined || record === undefined) {
			return undefined;
		}
		if (this.outlineTexts?.drawing !== drawing) {
			let texts: DeckDrawingTexts;
			try {
				const split = splitJoinedDrawing(
					this.mainFile,
					drawing,
					record.main,
					record.slideOfPageId
				);
				texts = {
					texts: new Map([
						[this.mainFile, split.mainText],
						...[...split.slideTexts].map(
							([slide, text]) =>
								[slideFileOf(this.mainFile, slide), text] as [string, string]
						),
					]),
				};
			} catch (error) {
				texts = { problem: deckErrorText(error) };
			}
			this.outlineTexts = { drawing, texts };
		}
		return this.outlineTexts.texts;
	}

	public save(): Promise<void> {
		return this.enqueue(() => this.saveFiles());
	}

	public async saveAs(): Promise<void> {
		throw new Error(
			`The deck ${this.label} saves into its own slide files alone. The command Split the Presentation into Slide Files makes a deck of slide files in another folder.`
		);
	}

	public revert(): Promise<void> {
		return this.enqueue(async () => {
			let opened;
			try {
				opened = openDeckDrawing(this.mainFile, await this.readTexts([]));
			} catch (error) {
				const message = `The deck ${this.label} does not revert, because its files do not read: ${deckErrorText(
					error
				)}.`;
				window.showErrorMessage(message);
				throw new Error(message);
			}
			this.record = opened.record;
			this.drawing = opened.text;
			this.problemText = undefined;
			this._isDirty = false;
			this.announced.clear();
			this.mergedPages = undefined;
			await this.loadClient();
			this.drawings.changed(this);
		});
	}

	public async backup(destination: Uri): Promise<CustomDocumentBackup> {
		if (this.drawing !== undefined && this.record !== undefined) {
			const backup: DeckBackup = {
				kind: BACKUP_KIND,
				drawing: this.drawing,
				record: {
					main: this.record.main,
					mainHash: this.record.mainHash,
					slides: [...this.record.slides],
					slideOfPageId: [...this.record.slideOfPageId],
				},
			};
			await workspace.fs.writeFile(
				destination,
				BufferImpl.from(JSON.stringify(backup), "utf-8")
			);
		}
		return {
			id: destination.toString(),
			delete: async () => {
				try {
					await workspace.fs.delete(destination);
				} catch {
					// The backup is gone already.
				}
			},
		};
	}

	public dispose(): void {
		if (this.diskTimer !== undefined) {
			clearTimeout(this.diskTimer);
		}
		this.disposables.forEach((disposable) => disposable.dispose());
		this.onDidChangeContentEmitter.dispose();
		this.onDidRequestSaveEmitter.dispose();
		this.onDidReadEmitter.dispose();
	}

	/** Runs the step after the steps before it, and gives its result. */
	private enqueue(step: () => Promise<void>): Promise<void> {
		const done = this.queue.then(step);
		this.queue = done.catch(() => undefined);
		return done;
	}

	/** Reads the deck from its files, or keeps the problem that stops the reading. */
	private async readFiles(): Promise<void> {
		try {
			const opened = openDeckDrawing(this.mainFile, await this.readTexts([]));
			this.record = opened.record;
			this.drawing = opened.text;
			this.problemText = undefined;
		} catch (error) {
			this.problemText = deckErrorText(error);
		}
	}

	/** The main file on disk, and each slide file of the slides given and of that main file. */
	private async readTexts(slides: Iterable<string>): Promise<DeckTexts> {
		const mainText = await readText(this.mainFile);
		let named = new Array<string>();
		try {
			named =
				mainText === undefined
					? []
					: parseMainFile(mainText, this.label).sections.flatMap(
							(section) => [...section.slides]
					  );
		} catch (error) {
			// The merge and the reading name the problem of the main file.
			deckErrorText(error);
		}
		const all = [...new Set([...slides, ...named])];
		const texts = await Promise.all(
			all.map((slide) => readText(slideFileOf(this.mainFile, slide)))
		);
		return {
			mainText,
			slideTexts: new Map(all.map((slide, index) => [slide, texts[index]])),
		};
	}

	/** Watches the main file and the slide files of its folder on disk. */
	private watchFiles(): void {
		const patterns = [
			this.label,
			`${path.basename(slideFolderOf(this.mainFile))}/*${SUFFIX}`,
		];
		for (const pattern of patterns) {
			const watcher = workspace.createFileSystemWatcher(
				new RelativePattern(Uri.file(this.folder), pattern)
			);
			const changed = () => this.scheduleDiskCheck();
			watcher.onDidCreate(changed);
			watcher.onDidChange(changed);
			watcher.onDidDelete(changed);
			this.disposables.push(watcher);
		}
	}

	private scheduleDiskCheck(): void {
		if (this.diskTimer !== undefined) {
			clearTimeout(this.diskTimer);
		}
		this.diskTimer = setTimeout(() => {
			this.diskTimer = undefined;
			this.enqueue(() => this.takeDiskChange()).catch((error) =>
				window.showErrorMessage(
					`The change of the files of the deck ${this.label} on disk did not reach its editor: ${error}`
				)
			);
		}, this.diskDelay);
	}

	/** Loads the drawing into the client, after its event init. */
	private async loadClient(): Promise<void> {
		if (this.client === undefined || this.drawing === undefined) {
			return;
		}
		await this.client.loadXmlLike(this.drawing);
		this.isLoaded = true;
		this.mergedPages = undefined;
		this.savedXml = this._isDirty ? undefined : await this.client.getXml();
	}

	/** Takes the XML of a change of the drawing in draw.io. */
	private takeChange(newXml: string): void {
		const mergedPages = this.mergedPages;
		this.mergedPages = undefined;
		if (
			mergedPages !== undefined &&
			pagesHash(formatDrawioXml(withExtensionHost(newXml), "\n", "\n")) ===
				mergedPages
		) {
			// The change is the merge of a change on disk, which leaves the drawing as it was saved
			// when it was saved before.
			this.drawing = newXml;
			if (!this._isDirty) {
				this.savedXml = newXml;
			}
			this.drawings.changed(this);
			return;
		}
		if (newXml === this.drawing) {
			return;
		}
		this.drawing = newXml;
		if (newXml === this.savedXml) {
			if (this._isDirty) {
				this.onDidRequestSaveEmitter.fire();
			}
		} else {
			this._isDirty = true;
			this.onDidChangeContentEmitter.fire();
		}
		this.drawings.changed(this);
	}

	/** The slide files of the drawing in the form of the editor, or the problem that stops the split. */
	private unsavedDrawing(): UnsavedDrawing {
		if (!this._isDirty || this.drawing === undefined || this.record === undefined) {
			return undefined;
		}
		try {
			return {
				texts: splitJoinedDrawing(
					this.mainFile,
					formatDrawioXml(withExtensionHost(this.drawing), "\n", "\n"),
					this.record.main,
					this.record.slideOfPageId
				),
			};
		} catch (error) {
			return { problem: deckErrorText(error) };
		}
	}

	/** Takes a change of the files on disk into the drawing, as the header of the module says. */
	private async takeDiskChange(): Promise<void> {
		if (this.record === undefined) {
			const problem = this.problemText;
			await this.readFiles();
			if (this.problemText !== problem) {
				this.onDidReadEmitter.fire();
				this.drawings.changed(this);
			}
			return;
		}
		const texts = await this.readTexts(this.record.slides.keys());
		// The drawing is read after the files, with no wait before the merge, so that the merge
		// holds the edits of the drawing up to its start.
		const merge = mergeDiskChange(
			this.mainFile,
			this.record,
			this.unsavedDrawing(),
			texts
		);
		if (!merge.isChanged) {
			return;
		}
		if (merge.problem !== undefined) {
			if (merge.problem !== this.diskProblem) {
				window.showWarningMessage(
					`The files of the deck ${this.label} changed on disk into a deck that does not read, so its editor keeps its slides: ${merge.problem}. A save writes the slides of the editor.`
				);
			}
			this.diskProblem = merge.problem;
			return;
		}
		this.diskProblem = undefined;
		if (merge.conflicts.length > 0) {
			for (const file of merge.conflicts) {
				this.announced.set(
					file,
					diskHash(
						file === this.mainFile
							? texts.mainText
							: texts.slideTexts.get(slideNameOfFile(file))
					)
				);
			}
			window.showWarningMessage(
				`${listedFiles(this.folder, merge.conflicts)} changed on disk while the editor of ${this.label} holds unsaved changes of ${
					merge.conflicts.length === 1 ? "it" : "them"
				}. The editor keeps its slides, and a save overwrites the ${
					merge.conflicts.length === 1 ? "file" : "files"
				} on disk.`
			);
		}
		this.record = merge.record;
		if (merge.text !== undefined) {
			this.drawing = merge.text;
			this.savedXml = undefined;
			if (this.client !== undefined && this.isLoaded) {
				this.mergedPages = pagesHash(merge.text);
				await this.client.mergeXmlLike(merge.text);
			}
		}
		this.drawings.changed(this);
	}

	/** Writes the drawing into the files of the deck, as the header of the module says. */
	private async saveFiles(): Promise<void> {
		const drawing = this.drawing;
		const record = this.record;
		if (!this._isDirty || drawing === undefined || record === undefined) {
			this._isDirty = false;
			return;
		}
		let plan: DeckSave;
		try {
			plan = planDeckSave(
				this.mainFile,
				record,
				formatDrawioXml(withExtensionHost(drawing), "\n", "\n")
			);
		} catch (error) {
			const message = `The deck ${this.label} is not saved, and its editor keeps the unsaved changes: ${deckErrorText(
				error
			)}.`;
			window.showErrorMessage(message);
			throw new Error(message);
		}
		const writes = await this.checkedWrites(record, plan);
		await this.writeFiles(record, plan, writes);
		this.announced.clear();
		if (this.drawing === drawing) {
			this._isDirty = false;
			this.savedXml = this.mergedPages === undefined ? drawing : undefined;
		} else {
			// The drawing changed during the save, so it keeps unsaved changes.
			this.onDidChangeContentEmitter.fire();
		}
		this.outlineTexts = undefined;
		this.drawings.changed(this);
	}

	/**
	 * The files that the save writes, after the checks of the files on disk: the save refuses a
	 * new slide whose file exists already, and asks before it replaces a file that changed on disk
	 * after the editor read it, unless a message named the change. A slide file or a main file that
	 * changed on disk without reaching the drawing is written as well, so that the files on disk
	 * give the drawing after the save.
	 */
	private async checkedWrites(
		record: DeckRecord,
		plan: DeckSave
	): Promise<DeckWrites> {
		const slides = [
			...plan.texts.slideTexts.keys(),
			...plan.removals.map((removal) => removal.slide),
		];
		const diskTexts = await Promise.all(
			slides.map((slide) => readText(slideFileOf(this.mainFile, slide)))
		);
		const diskOf = new Map(slides.map((slide, index) => [slide, diskTexts[index]]));
		const existing = plan.writes.filter(
			(write) => write.isNew && diskOf.get(write.slide) !== undefined
		);
		if (existing.length > 0) {
			const message = `The deck ${this.label} is not saved, and its editor keeps the unsaved changes: ${listedFiles(
				this.folder,
				existing.map((write) => write.file)
			)} exists already outside the deck, and the save would replace it.`;
			window.showErrorMessage(message);
			throw new Error(message);
		}
		const mainText = await readText(this.mainFile);
		const removed = new Set(plan.removals.map((removal) => removal.slide));
		const changed = [
			...(diskHash(mainText) !== record.mainHash
				? [{ slide: undefined, file: this.mainFile, text: mainText }]
				: []),
			...slides
				.filter(
					(slide) =>
						record.slides.has(slide) &&
						diskHash(diskOf.get(slide)) !== record.slides.get(slide)!.textHash &&
						!(removed.has(slide) && diskOf.get(slide) === undefined)
				)
				.map((slide) => ({
					slide,
					file: slideFileOf(this.mainFile, slide),
					text: diskOf.get(slide),
				})),
		];
		const unannounced = changed.filter(
			({ file, text }) => this.announced.get(file) !== diskHash(text)
		);
		if (unannounced.length > 0) {
			const answer = await window.showWarningMessage(
				`${listedFiles(
					this.folder,
					unannounced.map(({ file }) => file)
				)} changed on disk after the editor of ${this.label} read ${
					unannounced.length === 1 ? "it" : "them"
				}.`,
				{
					modal: true,
					detail: "A save replaces the files on disk with the slides of the editor.",
				},
				OVERWRITE
			);
			if (answer !== OVERWRITE) {
				throw new Error(`The save of the deck ${this.label} was canceled.`);
			}
		}
		const planned = new Set(plan.writes.map((write) => write.slide));
		const kept = new Set(plan.texts.slideTexts.keys());
		const isMainChanged = changed.some(({ file }) => file === this.mainFile);
		return {
			slides: [
				...plan.writes,
				...changed
					.filter(
						({ slide }) =>
							slide !== undefined && !planned.has(slide) && kept.has(slide)
					)
					.map(({ slide, file }) => ({
						slide: slide!,
						file,
						text: plan.texts.slideTexts.get(slide!)!,
					})),
			],
			mainText:
				plan.mainText ??
				(isMainChanged ? mainFileText(plan.record.main) : undefined),
		};
	}

	/**
	 * Writes the slide files, then the main file, then removes the slide files that left the deck.
	 * After a write that fails, the record holds the files written before it, so that a save again
	 * writes the rest, and the drawing keeps every slide.
	 */
	private async writeFiles(
		record: DeckRecord,
		plan: DeckSave,
		writes: DeckWrites
	): Promise<void> {
		const slides = new Map(record.slides);
		let main = record.main;
		let mainHash = record.mainHash;
		const step = async (file: string, act: () => Promise<void>) => {
			try {
				await act();
			} catch (error) {
				this.record = { ...record, main, mainHash, slides };
				const message = `The save of the deck ${this.label} stopped at ${listedFiles(
					this.folder,
					[file]
				)}: ${error}. The editor keeps every slide, and a save writes the rest.`;
				window.showErrorMessage(message);
				throw new Error(message);
			}
		};
		for (const write of writes.slides) {
			await step(write.file, async () => {
				await writeText(write.file, write.text);
				slides.set(write.slide, slideFileRecord(write.text));
			});
		}
		const mainText = writes.mainText;
		if (mainText !== undefined) {
			await step(this.mainFile, async () => {
				await writeText(this.mainFile, mainText);
				main = plan.record.main;
				mainHash = textHash(mainText);
			});
		}
		for (const removal of plan.removals) {
			await step(removal.file, async () => {
				if ((await readText(removal.file)) !== undefined) {
					await workspace.fs.delete(Uri.file(removal.file));
				}
				slides.delete(removal.slide);
			});
		}
		this.record = {
			...plan.record,
			mainHash,
			slides: new Map(
				[...plan.record.slides.keys()].map((slide) => [slide, slides.get(slide)!])
			),
		};
	}
}

/** The files that a save writes: the slide files in the order of writing, and the main file or undefined. */
interface DeckWrites {
	readonly slides: readonly { readonly slide: string; readonly file: string; readonly text: string }[];
	readonly mainText: string | undefined;
}

/** The slide name of a slide file, its name without `.drawio.xml`. */
function slideNameOfFile(file: string): string {
	return path.basename(file).slice(0, -SUFFIX.length);
}

/** The hash of the text of a file on disk, or the empty text for a file that does not read. */
function diskHash(text: string | undefined): string {
	return text === undefined ? "" : textHash(text);
}

/** The backup of hot exit that the id names, or undefined when it does not read as one. */
async function readBackup(backupId: string): Promise<DeckBackup | undefined> {
	try {
		const bytes = await workspace.fs.readFile(Uri.parse(backupId));
		const backup = JSON.parse(BufferImpl.from(bytes).toString("utf-8"));
		return backup?.kind === BACKUP_KIND ? (backup as DeckBackup) : undefined;
	} catch {
		return undefined;
	}
}

/** A page of the webview that shows a title and a text in place of the drawing. */
function messagePage(title: string, text: string): string {
	return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline';">
<style>body { font-family: var(--vscode-font-family); color: var(--vscode-foreground); padding: 16px; } pre { white-space: pre-wrap; }</style>
</head>
<body>
<h2>${escapeHtml(title)}</h2>
<pre>${escapeHtml(text)}</pre>
</body>
</html>`;
}

/** The part of `DrawioEditorService` that the editor of a deck uses. */
type DeckEditorService = Pick<DrawioEditorService, "createDrawioEditorInWebview">;

/** The custom editor of the main file of a deck of slide files, as the header of the module says. */
export class DrawioEditorProviderDeck
	implements CustomEditorProvider<DrawioDeckDocument>
{
	private readonly onDidChangeCustomDocumentEmitter = new EventEmitter<
		CustomDocumentContentChangeEvent<DrawioDeckDocument>
	>();

	public readonly onDidChangeCustomDocument =
		this.onDidChangeCustomDocumentEmitter.event;

	public constructor(private readonly drawioEditorService: DeckEditorService) {}

	public async openCustomDocument(
		uri: Uri,
		openContext: CustomDocumentOpenContext,
		_token: CancellationToken
	): Promise<DrawioDeckDocument> {
		const document = await DrawioDeckDocument.open(uri, openContext.backupId);
		document.onDidChangeContent(() =>
			this.onDidChangeCustomDocumentEmitter.fire({ document })
		);
		return document;
	}

	public async resolveCustomEditor(
		document: DrawioDeckDocument,
		webviewPanel: WebviewPanel,
		_token: CancellationToken
	): Promise<void> {
		if (document.uri.scheme !== "file") {
			const bytes = await workspace.fs.readFile(document.uri);
			webviewPanel.webview.html = messagePage(
				`The editor of a deck opens a main file on this machine, and this one comes from ${document.uri.scheme}.`,
				BufferImpl.from(bytes).toString("utf-8")
			);
			return;
		}
		const start = async () => {
			try {
				const editor =
					await this.drawioEditorService.createDrawioEditorInWebview(
						webviewPanel,
						{ kind: "deck", document },
						{ isReadOnly: false }
					);
				const release = document.setClient(editor.drawioClient);
				const subscription = document.onDidRequestSave(() => {
					if (webviewPanel.active) {
						commands.executeCommand(SAVE_COMMAND);
					}
				});
				webviewPanel.onDidDispose(() => {
					subscription.dispose();
					release.dispose();
				});
			} catch (error) {
				window.showErrorMessage(`Failed to open the deck: ${error}`);
				throw error;
			}
		};
		if (document.problem === undefined) {
			await start();
			return;
		}
		const showProblem = (problem: string) => {
			webviewPanel.webview.html = messagePage(
				`${path.basename(document.mainFile)} does not open as a deck.`,
				`${problem}.\n\nThe editor opens the deck once its files read.`
			);
			window.showErrorMessage(
				`${path.basename(document.mainFile)} does not open as a deck: ${problem}.`
			);
		};
		showProblem(document.problem);
		const subscription = document.onDidRead(() => {
			if (document.problem === undefined) {
				subscription.dispose();
				start();
			} else {
				showProblem(document.problem);
			}
		});
		webviewPanel.onDidDispose(() => subscription.dispose());
	}

	public saveCustomDocument(
		document: DrawioDeckDocument,
		_cancellation: CancellationToken
	): Promise<void> {
		return document.save();
	}

	public saveCustomDocumentAs(
		document: DrawioDeckDocument,
		_destination: Uri,
		_cancellation: CancellationToken
	): Promise<void> {
		return document.saveAs();
	}

	public revertCustomDocument(
		document: DrawioDeckDocument,
		_cancellation: CancellationToken
	): Promise<void> {
		return document.revert();
	}

	public backupCustomDocument(
		document: DrawioDeckDocument,
		context: CustomDocumentBackupContext,
		_cancellation: CancellationToken
	): Promise<CustomDocumentBackup> {
		return document.backup(context.destination);
	}
}
