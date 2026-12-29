import * as fs from "fs";
import * as path from "path";
import { BuildProgress, LanguageIssue } from "../../deck/buildEvents";
import {
	DECK_SLIDES_ENDING,
	DIAGRAM,
	isFolder,
	SLIDE_FILE_ENDINGS,
} from "../../deck/deckFiles";
import {
	coveringFolderDeck,
	currentDeckSlides,
	Deck,
	DECK_FILE_ENDING,
	deckFilesIn,
	deckFolderAbove,
	DeckKind,
	deckOfDrawing,
	deckOfPath,
	fileDeck,
	folderDeck,
	folderDeckSlides,
	realPath,
} from "../../deck/deckReference";
import { escapeHtml } from "../../deck/textFormats";

export { deckFolderAbove };

/** The endings of the draw.io files that the text editor of the extension opens as a drawing. */
const DRAWING_ENDINGS: readonly string[] = [
	...SLIDE_FILE_ENDINGS,
	".drawio",
	".dio",
	".drawio.svg",
	".dio.svg",
];

/** Whether the text editor of the extension opens the file as a drawing. */
export function isDrawing(file: string): boolean {
	return (
		!isFolder(file) &&
		DRAWING_ENDINGS.some((ending) => file.endsWith(ending))
	);
}

/**
 * The decks of a folder for a command, in this order: the file decks of the settings files directly
 * in it, those of the drawings `*.drawslides.xml` directly in it that have no settings file yet, and
 * its folder deck, unless a settings file names the slides of the folder deck. A folder without any
 * deck gives its folder deck, whose missing slides stop the command with the reason.
 */
export function decksOfFolder(folder: string, extensionRoot: string): Deck[] {
	const described = deckFilesIn(folder).map(fileDeck);
	const single = fs
		.readdirSync(folder)
		.filter((name) => name.endsWith(DECK_SLIDES_ENDING))
		.sort()
		.map((name) => deckOfDrawing(path.join(folder, name), extensionRoot))
		.filter(
			(deck): deck is Deck =>
				deck?.kind === DeckKind.FILE &&
				deck.folder === folder &&
				!described.some(({ key }) => key === deck.key)
		);
	const ofFolder = folderDeck(folder);
	const hasFolderDeck =
		folderDeckSlides(folder) !== undefined &&
		movedDeckOf(ofFolder) === ofFolder;
	const decks = [
		...described,
		...single,
		...(hasFolderDeck ? [ofFolder] : []),
	];
	return decks.length > 0 ? decks : [ofFolder];
}

/**
 * The file deck of the same slides as a folder deck, which a move of the folder deck to a settings
 * file wrote, or else the folder deck itself. A folder deck without slides gives the one file deck
 * of its folder. A drawing beside the slides that the settings file does not claim, such as a
 * figure, thus stays a drawing of the one presentation.
 */
function movedDeckOf(deck: Deck): Deck {
	const place = currentDeckSlides(deck)?.location;
	const described = deckFilesIn(deck.folder).map(fileDeck);
	const moved =
		place !== undefined
			? described.find(
					(other) => currentDeckSlides(other)?.location === place
			  )
			: described.length === 1
			? described[0]
			: undefined;
	return moved ?? deck;
}

/**
 * The decks that a path stands for in a command, or none for a path of no deck. A settings file and
 * a drawing give their one deck. A folder and any other file, such as `.vscode/settings.json` or a
 * TeX file, give the decks of the nearest folder at or above them that holds a settings file or a
 * `package.json`. No `package.json` above `top`, the workspace folder of the path, counts. Raises
 * `DeckError` for a `*.drawslides.xml` whose settings file names other slides.
 */
export function decksOfPath(
	place: string,
	top: string | undefined,
	extensionRoot: string
): Deck[] {
	const file = path.resolve(place);
	if (file.endsWith(DECK_FILE_ENDING)) {
		return [fileDeck(file)];
	}
	if (isDrawing(file)) {
		const deck = deckOfDrawing(file, extensionRoot, (drawing) => {
			const real = realPath(drawing);
			return (
				coveringFolderDeck(drawing, top) ??
				(real === drawing ? undefined : coveringFolderDeck(real))
			);
		});
		if (deck === undefined) {
			return file.endsWith(DECK_SLIDES_ENDING)
				? [deckOfPath(file, extensionRoot)]
				: [];
		}
		return [deck.kind === DeckKind.FOLDER ? movedDeckOf(deck) : deck];
	}
	const holder = nearestDeckFolder(
		isFolder(file) ? file : path.dirname(file),
		top
	);
	return holder === undefined ? [] : decksOfFolder(holder, extensionRoot);
}

/** The nearest folder at or above a folder, up to `top` when given, that holds a settings file of a deck or a `package.json`. */
function nearestDeckFolder(
	start: string,
	top: string | undefined
): string | undefined {
	const ofPackage = deckFolderAbove(start, top);
	const last = ofPackage ?? top;
	for (let folder = path.resolve(start); ; folder = path.dirname(folder)) {
		if (deckFilesIn(folder).length > 0) {
			return folder;
		}
		if (folder === last || folder === path.dirname(folder)) {
			return ofPackage;
		}
	}
}

/** A place in the text of a file, by its line and its character from 0, as an editor counts them. */
export interface TextPlace {
	readonly line: number;
	readonly character: number;
	readonly length: number;
}

function placeAt(text: string, offset: number, length: number): TextPlace {
	const before = text.slice(0, offset);
	const lineStart = before.lastIndexOf("\n") + 1;
	return {
		line: before.split("\n").length - 1,
		character: offset - lineStart,
		length,
	};
}

/**
 * The place of a cell in the text of a slide file: the attribute `id` of the cell inside the page
 * at the position, or else the start of the page, or else the start of the file.
 */
export function cellPlace(
	text: string,
	pagePosition: number,
	cellId: string
): TextPlace {
	const pages = [...text.matchAll(new RegExp(DIAGRAM.source, "g"))];
	const page = pages[pagePosition];
	if (page === undefined || page.index === undefined) {
		return placeAt(text, 0, 0);
	}
	// The search starts after the tag of the page, whose own id may equal that of the cell, and
	// the space before id keeps an attribute such as pageId out.
	const attribute = ` id="${escapeHtml(cellId)}"`;
	const inPage = page[0].indexOf(attribute, page[0].indexOf(">"));
	return inPage === -1
		? placeAt(text, page.index, "<diagram".length)
		: placeAt(text, page.index + inPage + 1, attribute.length - 1);
}

/** The text of a problem of the language check, with the slide, the page and the cell it is on. */
export function issueText(issue: LanguageIssue): string {
	const kind = issue.isSpelling ? "Spelling" : "Grammar or style";
	const fixes =
		issue.fixes.join(", ") === ""
			? ""
			: ` Suggestions: ${issue.fixes.join(", ")}.`;
	const others =
		issue.otherSlides > 0
			? ` and ${issue.otherSlides} other slide${
					issue.otherSlides > 1 ? "s" : ""
			  }`
			: "";
	return `${kind}: ${issue.message}${fixes} In "${issue.context}", on slide ${issue.slide}${others}, page ${issue.pageName}, cell ${issue.cellId}.`;
}

/** The progress of a step as a message of a notification, such as `export of the pages 3/81`. */
export function progressText(progress: BuildProgress): string {
	return progress.total > 1
		? `${progress.step} ${progress.done}/${progress.total}`
		: progress.step;
}
