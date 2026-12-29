import { Disposable } from "@hediet/std/disposable";
import * as path from "path";
import {
	commands,
	OutputChannel,
	Tab,
	TabInputCustom,
	TabInputText,
	Uri,
	window,
	workspace,
} from "vscode";
import { deckOptions } from "../../deck/deckAssembly";
import { DeckError } from "../../deck/deckError";
import {
	DeckFileMove,
	DeckFileMoveOptions,
	deckNameOfFolder,
	FOLDER_DECK_FILES,
	moveToDeckFile,
	planDeckFileMove,
} from "../../deck/deckFileMove";
import { DECK_SLIDES_ENDING, isFile, PACKAGE } from "../../deck/deckFiles";
import {
	currentDeckSlides,
	Deck,
	DECK_FILE_ENDING,
	DeckKind,
	deckSlideFiles,
} from "../../deck/deckReference";
import { DECK_SETTINGS } from "../../deck/deckSettings";
import type { SetUpResult } from "../../deck/deckSetUp";
import { createMissingDeckFile, startFileDeck } from "../../deck/newDeck";
import { registerFailableCommand } from "../../utils/registerFailableCommand";
import { chooseDeck, isUnsaved } from "../DeckBuildFeature/deckChoice";

const drawingEditor = "drawSlidesCode.textEditor";
const newDeckTitle = "New Slide Deck";
const openSettingsTitle = "Open the Settings of the Deck";
const openSlidesTitle = "Open the Slides of the Deck";
const moveTitle = "Move the Presentation to a Deck File";
const setUpButton = "Set Up the Presentation";
const moveButton = "Move";
const moveAndRenameButton = "Move and Rename";
const showOutputButton = "Show Output";
const openSettingsButton = "Open Settings";

/** What the commands on a settings file need of the commands of the build. */
export interface DeckActivity {
	/** Whether no build, check or watch runs on the deck, after a message that names the one that does. */
	isFree(deck: Deck): boolean;
	/** Shows the problems of the last check of a deck that moved under the names that its drawings have now. */
	followMove(move: DeckFileMove): void;
}

/**
 * The commands on the decks with a settings file `<name>.drawslides.jsonc`: the start of a deck in
 * two files, the way from the slides to the settings and back, and the move of a presentation of a
 * folder to a settings file.
 */
export class DeckFileFeature {
	public readonly dispose = Disposable.fn();

	constructor(
		private readonly log: OutputChannel,
		private readonly extensionRoot: string,
		private readonly activity: DeckActivity
	) {
		this.register("drawSlidesCode.newDeck", newDeckTitle, () =>
			this.newDeck()
		);
		this.register(
			"drawSlidesCode.openDeckSettings",
			openSettingsTitle,
			(target) => this.openSettings(target)
		);
		this.register(
			"drawSlidesCode.openDeckSlides",
			openSlidesTitle,
			(target) => this.openSlides(target)
		);
		this.register("drawSlidesCode.moveToDeckFile", moveTitle, (target) =>
			this.move(target)
		);
	}

	/** Registers a command that shows the reason of a `DeckError` with which it stops. */
	private register(
		command: string,
		title: string,
		run: (target: unknown) => Promise<void>
	): void {
		this.dispose.track(
			registerFailableCommand(command, async (target: unknown) => {
				try {
					await run(target);
				} catch (error) {
					if (!(error instanceof DeckError)) {
						throw error;
					}
					this.log.appendLine(`${title} stopped: ${error.message}`);
					window.showErrorMessage(
						`${title} stopped: ${error.message}`
					);
				}
			})
		);
	}

	/** Writes what a command wrote and its warnings into the output channel. */
	private report(title: string, place: string, result: SetUpResult): void {
		this.log.appendLine(`${title}: ${place}`);
		result.lines.forEach((line) => this.log.appendLine(line));
		result.warnings.forEach((warning) =>
			this.log.appendLine(`warning: ${warning}`)
		);
	}

	/** Shows a message with buttons, each of which runs its action. */
	private showDone(
		message: string,
		warnings: readonly string[],
		actions: Readonly<Record<string, () => unknown>>
	): void {
		const buttons = Object.keys(actions);
		const shown =
			warnings.length > 0
				? window.showWarningMessage(
						`${message} ${warnings
							.map((warning) => warning.replace(/\.?$/, "."))
							.join(" ")}`,
						...buttons
				  )
				: window.showInformationMessage(message, ...buttons);
		shown.then((choice) => choice !== undefined && actions[choice]?.());
	}

	/** Starts a deck at the place that the user names, and opens its slides. */
	private async newDeck(): Promise<void> {
		const [folder] = workspace.workspaceFolders ?? [];
		const place = await window.showSaveDialog({
			title: `${newDeckTitle}: the slide file of the presentation, whose settings file goes beside it`,
			saveLabel: "Create",
			// The dialogs of VS Code compare the last part of the ending alone, and would add the whole ending a second time.
			filters: { "Slide deck": ["xml"] },
			defaultUri:
				folder &&
				Uri.joinPath(folder.uri, "talk" + DECK_SLIDES_ENDING),
		});
		if (place === undefined) {
			return;
		}
		if (place.scheme !== "file") {
			throw new DeckError(
				`${place.toString()} is no file on the disk of this machine`
			);
		}
		const started = startFileDeck({
			file: place.fsPath,
			extensionRoot: this.extensionRoot,
		});
		this.report(newDeckTitle, started.deck.key, started);
		await openDrawing(started.slidesFile);
		this.showDone(
			`The presentation ${started.deck.name} is started, with its slides in ${path.basename(
				started.slidesFile
			)} and its colors and other settings in ${path.basename(
				started.deck.settingsFile
			)}. The command DrawSlidesCode: Build the Presentation builds it.`,
			started.warnings,
			{
				[openSettingsButton]: () =>
					openText(started.deck.settingsFile),
			}
		);
	}

	/**
	 * Opens the settings file of the deck, and creates the one of a file deck that lacks it. A folder
	 * deck without `.vscode/settings.json` is not set up, so a message offers the set-up.
	 */
	private async openSettings(target: unknown): Promise<void> {
		const deck = await chooseDeck(
			target,
			openSettingsTitle,
			this.extensionRoot,
			{ isOfDrawingAlone: true }
		);
		if (deck === undefined) {
			return;
		}
		if (deck.kind === DeckKind.FILE) {
			if (createMissingDeckFile(deck)) {
				this.log.appendLine(
					`${openSettingsTitle}: ${deck.settingsFile} created`
				);
			}
		} else if (currentDeckSlides(deck) === undefined) {
			throw new DeckError(
				`${deck.folder} holds no presentation, and the drawing belongs to none`
			);
		} else if (!isFile(deck.settingsFile)) {
			const choice = await window.showInformationMessage(
				`The presentation in ${deck.folder} has no settings yet. The set-up writes them into ${DECK_SETTINGS}.`,
				setUpButton
			);
			if (choice === setUpButton) {
				await commands.executeCommand(
					"drawSlidesCode.setUpDeck",
					Uri.file(deck.folder)
				);
			}
			return;
		}
		await openText(deck.settingsFile);
	}

	/** Opens the slide file of the deck that a tab shows already, or else the first one. */
	private async openSlides(target: unknown): Promise<void> {
		const deck = await chooseDeck(
			target,
			openSlidesTitle,
			this.extensionRoot,
			{ isOfDrawingAlone: true }
		);
		if (deck === undefined) {
			return;
		}
		const files = deckSlideFiles(deck, deckOptions(deck));
		const shown = openTabs(files)[0];
		await openDrawing(shown?.input.uri.fsPath ?? files[0]);
	}

	/** Writes the settings file of a folder deck after the user names it and chooses whether the drawings are renamed. */
	private async move(target: unknown): Promise<void> {
		if (!workspace.isTrusted) {
			window.showErrorMessage(
				`${moveTitle} reads the settings of a folder of the workspace and renames its files, so the command runs only in a trusted workspace. Trust the workspace with the command Workspaces: Manage Workspace Trust, then run the command again.`
			);
			return;
		}
		const deck = await chooseDeck(target, moveTitle, this.extensionRoot, {
			isPreferred: ({ kind }) => kind === DeckKind.FOLDER,
		});
		if (deck === undefined || !this.activity.isFree(deck)) {
			return;
		}
		if (deck.kind === DeckKind.FILE) {
			window.showInformationMessage(
				`The presentation ${deck.name} has the settings file ${deck.settingsFile} already, so there is nothing to move.`
			);
			return;
		}
		const name = await window.showInputBox({
			title: moveTitle,
			prompt: `The name of the settings file in ${deck.folder}, without its ending ${DECK_FILE_ENDING}`,
			value: deckNameOfFolder(deck.folder),
			validateInput: (value) => this.nameProblem(deck, value),
		});
		if (name === undefined) {
			return;
		}
		const options = await this.confirmMove(deck, name);
		if (options === undefined) {
			return;
		}
		const move = planDeckFileMove(options);
		const unsaved = [
			...move.drawings,
			...FOLDER_DECK_FILES.map((file) => path.join(deck.folder, file)),
		].filter(isUnsaved);
		if (unsaved.length > 0) {
			throw new DeckError(
				`${unsaved.join(", ")} ${
					unsaved.length === 1 ? "has" : "have"
				} unsaved changes. Save or revert them, then run the command again`
			);
		}
		await this.runMove(move, options);
	}

	/** The reason why no settings file takes the name, for the input box, or undefined. */
	private nameProblem(deck: Deck, name: string): string | undefined {
		try {
			planDeckFileMove(this.moveOptions(deck, name, false));
			return undefined;
		} catch (error) {
			if (error instanceof DeckError) {
				return error.message;
			}
			throw error;
		}
	}

	private moveOptions(
		deck: Deck,
		name: string,
		isRenamed: boolean
	): DeckFileMoveOptions {
		return {
			folder: deck.folder,
			extensionRoot: this.extensionRoot,
			name,
			isRenamed,
		};
	}

	/**
	 * Asks whether the move runs and whether it renames the drawings, and returns its options, or
	 * undefined after a cancelled question. Renames that the disk or the settings do not allow are
	 * not offered, and the question gives the reason.
	 */
	private async confirmMove(
		deck: Deck,
		name: string
	): Promise<DeckFileMoveOptions | undefined> {
		const plain = this.moveOptions(deck, name, false);
		const renamed = this.moveOptions(deck, name, true);
		const move = planDeckFileMove(plain);
		let renames: DeckFileMove["renames"] = [];
		let obstacle = "";
		try {
			renames = planDeckFileMove(renamed).renames;
		} catch (error) {
			if (!(error instanceof DeckError)) {
				throw error;
			}
			obstacle = ` The slide files keep their names, because their new names do not fit: ${error.message}.`;
		}
		const answer = await window.showInformationMessage(
			`Move the presentation in ${deck.folder} to ${path.basename(
				move.target.settingsFile
			)}?`,
			{
				modal: true,
				detail: `The new file holds the title, the slides, the words and ${counted(
					move.movedSettings.length,
					"setting"
				)} of the presentation. ${PACKAGE}, ${DECK_SETTINGS} and every other file stay.${
					renames.length > 0
						? ` ${moveAndRenameButton} also gives the slides and the templates, ${counted(
								renames.length,
								"file"
						  )}, the ending ${DECK_SLIDES_ENDING}, which opens in the editor of the slides without a setting. A single slide file takes the name of the settings file. Their content stays as it is.`
						: obstacle
				}`,
			},
			...(renames.length > 0 ? [moveAndRenameButton] : []),
			moveButton
		);
		return answer === moveButton
			? plain
			: answer === moveAndRenameButton
			? renamed
			: undefined;
	}

	/**
	 * Runs the move, and shows the renamed drawings that tabs showed under their new names. The tabs
	 * of the old names close first, so that no editor holds a file that is gone.
	 */
	private async runMove(
		move: DeckFileMove,
		options: DeckFileMoveOptions
	): Promise<void> {
		const newNames = new Map(move.renames.map(({ from, to }) => [from, to]));
		const tabs = openTabs([...newNames.keys()]);
		const shown = tabs.map((tab) => ({
			file: tab.input.uri.fsPath,
			viewType:
				tab.input instanceof TabInputCustom
					? tab.input.viewType
					: "default",
			viewColumn: tab.group.viewColumn,
			isActive: tab.isActive,
		}));
		if (tabs.length > 0) {
			await window.tabGroups.close(tabs, true);
		}
		const reopen = async (nameOf: (file: string) => string) => {
			// The tab in front of its group opens last, so that it is in front again.
			for (const { file, viewType, viewColumn } of [
				...shown.filter(({ isActive }) => !isActive),
				...shown.filter(({ isActive }) => isActive),
			]) {
				await commands.executeCommand(
					"vscode.openWith",
					Uri.file(nameOf(file)),
					viewType,
					{ viewColumn, preserveFocus: true, preview: false }
				);
			}
		};
		let result: SetUpResult;
		try {
			result = moveToDeckFile(options);
		} catch (error) {
			await reopen((file) => file);
			throw error;
		}
		this.activity.followMove(move);
		await reopen((file) => newNames.get(file) ?? file);
		const { settingsFile } = move.target;
		this.report(moveTitle, options.folder, result);
		this.showDone(
			`The presentation in ${options.folder} has the settings file ${path.basename(
				settingsFile
			)} now${
				move.renames.length > 0
					? `, and ${counted(
							move.renames.length,
							"drawing"
					  )} got a new name with the ending ${DECK_SLIDES_ENDING}`
					: ""
			}. The output names each setting that stays in ${DECK_SETTINGS} and what you may delete.`,
			result.warnings,
			{
				[showOutputButton]: () => this.log.show(),
				[openSettingsButton]: () => openText(settingsFile),
			}
		);
	}
}

/** A count with its noun, such as `1 file` or `3 files`. */
function counted(count: number, noun: string): string {
	return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

/** A tab that shows one file as a drawing or as a text. */
type FileTab = Tab & { readonly input: TabInputCustom | TabInputText };

/** The tabs that show one of the files, those in front of their groups first. */
function openTabs(files: readonly string[]): FileTab[] {
	return window.tabGroups.all
		.flatMap((group) => group.tabs)
		.filter(
			(tab): tab is FileTab =>
				(tab.input instanceof TabInputCustom ||
					tab.input instanceof TabInputText) &&
				tab.input.uri.scheme === "file" &&
				files.includes(path.resolve(tab.input.uri.fsPath))
		)
		.sort((first, second) => Number(second.isActive) - Number(first.isActive));
}

async function openDrawing(file: string): Promise<void> {
	await commands.executeCommand(
		"vscode.openWith",
		Uri.file(file),
		drawingEditor
	);
}

async function openText(file: string): Promise<void> {
	await window.showTextDocument(Uri.file(file));
}
