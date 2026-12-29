import * as path from "path";
import {
	TabInputCustom,
	TabInputText,
	Uri,
	window,
	workspace,
	WorkspaceFolder,
} from "vscode";
import { DeckError } from "../../deck/deckError";
import { isFile } from "../../deck/deckFiles";
import {
	Deck,
	DeckKind,
	folderDeck,
	folderDeckSlides,
} from "../../deck/deckReference";
import { defaultSlidesFile } from "../../deck/newDeck";
import { decksOfFolder, decksOfPath, isDrawing } from "./deckCommandTargets";

/** The file of the active editor, a drawing in the editor of the extension or a text file. */
export function activeFile(): Uri | undefined {
	const input = window.tabGroups.activeTabGroup.activeTab?.input;
	if (input instanceof TabInputCustom || input instanceof TabInputText) {
		return input.uri;
	}
	return window.activeTextEditor?.document.uri;
}

/** Whether an open document of the file has unsaved changes. */
export function isUnsaved(file: string): boolean {
	return workspace.textDocuments.some(
		(document) =>
			document.isDirty &&
			document.uri.scheme === "file" &&
			path.resolve(document.uri.fsPath) === path.resolve(file)
	);
}

/**
 * What tells two decks of one folder apart in a pick: the settings file of a file deck, or its
 * slide file while it has no settings file, or the slides of a folder deck.
 */
function deckDescription(deck: Deck): string {
	const file =
		deck.kind === DeckKind.FOLDER
			? folderDeckSlides(deck.folder) ?? deck.folder
			: isFile(deck.settingsFile)
			? deck.settingsFile
			: defaultSlidesFile(deck);
	return path.basename(file);
}

/** The one deck of the list, or else the one that the user picks, or undefined after a cancelled pick. */
async function pickDeck(
	decks: readonly Deck[],
	title: string
): Promise<Deck | undefined> {
	if (decks.length <= 1) {
		return decks[0];
	}
	const picked = await window.showQuickPick(
		decks.map((deck) => ({
			label: deck.name,
			description: deckDescription(deck),
			deck,
		})),
		{ placeHolder: `The presentation for ${title}` }
	);
	return picked?.deck;
}

/** The workspace folder on the disk, or else the one that the user picks among several, or undefined after a cancelled pick. */
async function pickFolder(
	folders: readonly WorkspaceFolder[],
	title: string
): Promise<string | undefined> {
	const folder =
		folders.length === 1
			? folders[0]
			: await window.showWorkspaceFolderPick({
					placeHolder: `The workspace folder of the presentation, for ${title}`,
			  });
	return folder?.uri.fsPath;
}

/** What a command takes in place of the deck that `chooseDeck` finds for every command. */
export interface DeckChoice {
	/** Whether a drawing gives its own deck alone, so that a command on a drawing never runs on another presentation. */
	readonly isOfDrawingAlone?: boolean;
	/** The decks that the command works on, of which it takes one where a folder holds other decks as well. */
	readonly isPreferred?: (deck: Deck) => boolean;
}

/**
 * The folder deck of a drawing that belongs to a presentation by the setting `drawSlidesCode.slides`
 * alone, as in a workspace folder without `package.json`. Raises `DeckError` for a drawing that
 * belongs to none.
 */
function deckBySetting(drawing: Uri): Deck {
	const folder = workspace.getWorkspaceFolder(drawing)?.uri.fsPath;
	if (
		folder !== undefined &&
		folderDeckSlides(folder) !== undefined &&
		workspace
			.getConfiguration("drawSlidesCode", drawing)
			.get<boolean>("slides") === true
	) {
		return folderDeck(folder);
	}
	throw new DeckError(
		`${drawing.fsPath} belongs to no presentation. A settings file *.drawslides.jsonc takes a drawing with its key slides or its setting drawSlidesCode.templates`
	);
}

/**
 * The deck that a command runs on: that of the path that the command was given, such as a folder
 * clicked in the Explorer or the file of a button in the title of an editor, or else of the file
 * of the active editor, or else of a workspace folder. The user picks a deck where a folder holds
 * several. Undefined after a cancelled pick, or after a message that says what to open when nothing
 * gives a deck. Raises `DeckError` for a drawing whose settings file names other slides, and for a
 * drawing of no deck when the choice is of the drawing alone.
 */
export async function chooseDeck(
	target: unknown,
	title: string,
	extensionRoot: string,
	{ isOfDrawingAlone = false, isPreferred }: DeckChoice = {}
): Promise<Deck | undefined> {
	const pick = (decks: readonly Deck[]): Promise<Deck | undefined> => {
		const preferred = decks.filter((deck) => isPreferred?.(deck) ?? true);
		return pickDeck(preferred.length > 0 ? preferred : decks, title);
	};
	const given = target instanceof Uri ? target : activeFile();
	if (given !== undefined && given.scheme === "file") {
		const decks = decksOfPath(
			given.fsPath,
			workspace.getWorkspaceFolder(given)?.uri.fsPath,
			extensionRoot
		);
		if (decks.length > 0) {
			return pick(decks);
		}
		if (isOfDrawingAlone && isDrawing(given.fsPath)) {
			return deckBySetting(given);
		}
	}
	const folders = (workspace.workspaceFolders ?? []).filter(
		(folder) => folder.uri.scheme === "file"
	);
	if (folders.length === 0) {
		window.showErrorMessage(
			`${title} runs on the presentation of the drawing or of the settings file open in the editor, or else of a workspace folder, and neither is open. Open a slide file, a settings file *.drawslides.jsonc or the folder of a presentation, and run the command again.`
		);
		return undefined;
	}
	const folder = await pickFolder(folders, title);
	return folder === undefined
		? undefined
		: pick(decksOfFolder(folder, extensionRoot));
}
