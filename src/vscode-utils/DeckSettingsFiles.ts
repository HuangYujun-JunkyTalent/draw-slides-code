import { EventEmitter } from "@hediet/std/events";
import { computed } from "mobx";
import * as path from "path";
import { Disposable, RelativePattern, Uri, workspace } from "vscode";
import { DeckError } from "../deck/deckError";
import {
	claimingDeck,
	Deck,
	DECK_FILE_ENDING,
	DeckFileReading,
	deckFilesIn,
	DeckKind,
	deckOfDrawing,
	fileDeck,
	isDeckFileName,
	readDeckFile,
	searchedFolders,
} from "../deck/deckReference";
import { SETTING_PREFIX } from "../deck/deckSettings";
import { withoutWrongTypes } from "../deck/settingValues";
import { fromResource, IResource } from "../utils/fromResource";
import { declaredSetting } from "./declaredSetting";

/** What the editor takes from the settings file of a deck, with one line for each problem of the file. */
export interface FollowedDeckFile {
	/** The last reading without an error, or undefined for a file that has not read yet. */
	readonly reading: DeckFileReading | undefined;
	readonly problems: readonly string[];
}

/** A settings file of a deck with one line for each of its problems. */
export interface DeckFileProblems {
	readonly file: string;
	readonly problems: readonly string[];
}

/** The settings whose readers in `slideSettings.ts` name a wrong value themselves and leave out the entry alone. */
const SETTINGS_WITH_CHECKS: readonly string[] = [
	"colors",
	"deckStyles",
	"customColorSchemes",
	"undoHistorySize",
].map((name) => SETTING_PREFIX + name);

/**
 * The reading of a settings file without the values of its settings that have a wrong type, which
 * the editor would otherwise hand to draw.io, with a problem for each.
 */
function checkedReading(file: string, reading: DeckFileReading): FollowedDeckFile {
	const checked = Object.entries(reading.settings).map(([setting, value]) => ({
		setting,
		...(SETTINGS_WITH_CHECKS.includes(setting)
			? { value, problems: [] }
			: withoutWrongTypes(declaredSetting(setting), value, setting)),
	}));
	return {
		reading: {
			...reading,
			settings: Object.fromEntries(
				checked
					.filter(({ value }) => value !== undefined)
					.map(({ setting, value }) => [setting, value])
			),
		},
		problems: [
			...reading.warnings,
			...checked.flatMap(({ problems }) =>
				problems.map((problem) => `${file}: ${problem}`)
			),
		],
	};
}

/** Whether two values have one JSON text, in which the order of the keys counts, such as that of the colors. */
export function hasSameJson(first: unknown, second: unknown): boolean {
	return JSON.stringify(first) === JSON.stringify(second);
}

/**
 * The settings files of decks, `*.drawslides.jsonc`, as the editor follows them. A computed value
 * or a reaction of MobX that reads a settings file through this class runs again after a save of
 * the file in VS Code, after a change on the disk by another program, and after the creation or
 * the deletion of the file. A folder is watched while such a value or reaction uses it.
 */
export class DeckSettingsFiles {
	/** The changes of the settings files directly in each folder, by the path of the folder. */
	private readonly folderChanges = new Map<string, IResource<undefined>>();
	/** The last reading without an error of each settings file, by the path of the file. */
	private readonly lastReadings = new Map<string, DeckFileReading>();
	private readonly onWritten = new EventEmitter<{ file: string }>();

	/** Makes the running computed value or reaction run again after a change of a settings file in the folder. */
	public followFolder(folder: string): void {
		const changes =
			this.folderChanges.get(folder) ??
			fromResource<undefined>(
				(update) => this.watchFolder(folder, () => update()),
				() => undefined
			);
		this.folderChanges.set(folder, changes);
		changes.current();
	}

	/**
	 * Tells the readers of a settings file that the extension has written it, so that they read it
	 * before the watch of the file system reports the change.
	 */
	public noteWritten(file: string): void {
		this.onWritten.emit({ file });
	}

	/** The settings file of a file deck. A file that does not exist reads as an empty one. */
	public read(deck: Deck): FollowedDeckFile {
		this.followFolder(deck.folder);
		try {
			const file = checkedReading(
				deck.settingsFile,
				readDeckFile(deck.settingsFile)
			);
			this.lastReadings.set(deck.settingsFile, file.reading!);
			return file;
		} catch (error) {
			if (!(error instanceof DeckError)) {
				throw error;
			}
			return {
				reading: this.lastReadings.get(deck.settingsFile),
				problems: [error.message],
			};
		}
	}

	/** The last reading of the settings file of a file deck, or undefined for a folder deck. */
	public readingOf(deck: Deck): DeckFileReading | undefined {
		return deck.kind === DeckKind.FILE
			? this.read(deck).reading
			: undefined;
	}

	/** The file deck whose settings file claims a drawing, by the last reading of each settings file, or undefined. */
	public claimingDeck(
		drawing: string,
		extensionRoot: string
	): Deck | undefined {
		return claimingDeck(drawing, extensionRoot, (deck) =>
			this.readingOf(deck)
		);
	}

	private watchFolder(folder: string, changed: () => void): Disposable {
		// A pattern without a slash watches the folder alone, also outside every workspace folder.
		const watcher = workspace.createFileSystemWatcher(
			new RelativePattern(Uri.file(folder), `*${DECK_FILE_ENDING}`)
		);
		watcher.onDidCreate(changed);
		watcher.onDidChange(changed);
		watcher.onDidDelete(changed);
		const changedIn = (file: string) => {
			if (
				isDeckFileName(path.basename(file)) &&
				path.dirname(file) === folder
			) {
				changed();
			}
		};
		const saves = workspace.onDidSaveTextDocument(({ uri }) => {
			if (uri.scheme === "file") {
				changedIn(uri.fsPath);
			}
		});
		const writes = this.onWritten.sub(({ file }) => changedIn(file));
		return {
			dispose: () => {
				watcher.dispose();
				saves.dispose();
				writes.dispose();
			},
		};
	}
}

/**
 * The deck of one drawing, found by the rules of `deckReference.ts` and found again after each
 * change of a settings file that may claim the drawing. The search takes the last good reading of
 * each settings file, so a drawing keeps its deck while the settings file of the deck does not read,
 * and a drawing opened meanwhile finds that deck as well.
 */
export class DrawingDeck {
	private readonly found = computed(() => this.find(), {
		name: "Deck of the drawing",
		equals: hasSameJson,
	});

	private readonly readFiles = computed(() => this.findProblems(), {
		name: "Problems of the settings files of the search",
		equals: hasSameJson,
	});

	constructor(
		private readonly drawing: string,
		private readonly files: DeckSettingsFiles,
		private readonly extensionRoot: () => string,
		private readonly folderDeckOf: (drawing: string) => Deck | undefined
	) {}

	public get(): Deck | undefined {
		return this.found.get();
	}

	/**
	 * The settings files that the search for the deck reads, up to the folder of the one that claims
	 * the drawing, each with its problems. One that never read could be that of the drawing, which then
	 * has another deck or none.
	 */
	public get problems(): readonly DeckFileProblems[] {
		return this.readFiles.get();
	}

	private find(): Deck | undefined {
		searchedFolders(this.drawing).forEach((folder) =>
			this.files.followFolder(folder)
		);
		return deckOfDrawing(
			this.drawing,
			this.extensionRoot(),
			this.folderDeckOf,
			(deck) => this.files.readingOf(deck)
		);
	}

	private findProblems(): DeckFileProblems[] {
		const claiming = this.get()?.settingsFile;
		const found = new Array<DeckFileProblems>();
		for (const folder of searchedFolders(this.drawing)) {
			this.files.followFolder(folder);
			const files = deckFilesIn(folder);
			found.push(
				...files.map((file) => ({
					file,
					problems: this.files.read(fileDeck(file)).problems,
				}))
			);
			if (claiming !== undefined && files.includes(claiming)) {
				break;
			}
		}
		return found;
	}
}
