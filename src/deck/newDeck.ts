/**
 * The start of a file deck: the slide file `<name>.drawslides.xml` with the starting pages of the
 * template of the extension, and beside it the settings file `<name>.drawslides.jsonc` with the
 * title, the starting palette and the styles that the cells of the template link to. Nothing else
 * is written, neither a `package.json` nor a `.vscode/` nor a git repository, so a deck starts in
 * any folder, such as one of notes.
 *
 * Yujun Huang grants an additional permission for this file under section 7 of the GNU General
 * Public License, version 3, in LICENSE-EXCEPTION.md of DrawSlidesCode.
 */
import * as fs from "fs";
import * as path from "path";
import { slidesOfSharedBuildFolder } from "./buildFolders";
import { DeckError } from "./deckError";
import { DECK_SLIDES_ENDING, isFolder, SUFFIX } from "./deckFiles";
import {
	Deck,
	DECK_FILE_ENDING,
	deckFilesIn,
	deckOfDrawing,
	fileDeck,
	folderDeckSlides,
} from "./deckReference";
import { COLORS, SETTING_PREFIX } from "./deckSettings";
import {
	firstSectionText,
	SetUpResult,
	STARTER_PAGES,
	startingPalette,
	templateStyles,
} from "./deckSetUp";
import { DeckStyles } from "./deckStyles";
import { CommentedObject, withMemberObject } from "./jsonWithComments";
import { isPresent, writeNewFiles } from "./newFiles";

/**
 * The endings that a path given for a new deck may carry after the name of the deck, a longer one
 * before each ending that it ends with.
 */
const GIVEN_ENDINGS: readonly string[] = [
	DECK_FILE_ENDING,
	DECK_SLIDES_ENDING,
	SUFFIX,
	".drawslides",
	".drawio",
	".jsonc",
	".xml",
];

/** What `startFileDeck` starts a deck with. */
export interface NewDeckOptions {
	/** The path of the deck, its folder and its name, with one of the endings of its files or without. */
	readonly file: string;
	/** The folder of the extension, which holds `deck-templates/`. */
	readonly extensionRoot: string;
	/** The title, or else the name of the deck. */
	readonly title?: string;
}

/** A new deck, with what was written. */
export interface NewDeck extends SetUpResult {
	readonly deck: Deck;
	readonly slidesFile: string;
}

/** The slide file that a file deck has by default, beside its settings file. */
export function defaultSlidesFile(deck: Deck): string {
	return path.join(deck.folder, deck.name + DECK_SLIDES_ENDING);
}

/** The ending of the files of a deck that a name given for a deck carries, in any case, or an empty text. */
function givenEnding(name: string): string {
	const lowerCase = name.toLowerCase();
	return GIVEN_ENDINGS.find((ending) => lowerCase.endsWith(ending)) ?? "";
}

/** The name of a deck from a name given with one of the endings of its files or without. */
export function deckNameOf(given: string): string {
	return given.slice(0, given.length - givenEnding(given).length);
}

/**
 * The file deck that a path given for a new deck names, whose files need not exist. Raises
 * `DeckError` for a folder, and for a path without a name for the deck.
 */
export function newDeckOf(file: string): Deck {
	const place = path.resolve(file);
	const base = path.basename(place);
	if (givenEnding(base) === "" && isFolder(place)) {
		throw new DeckError(
			`${place} is a folder, so name the slide file of the new presentation, such as ${path.join(
				place,
				"talk" + DECK_SLIDES_ENDING
			)}`
		);
	}
	return fileDeck(
		path.join(path.dirname(place), deckNameOf(base) + DECK_FILE_ENDING)
	);
}

/**
 * The text of the settings file of a new deck: its title, its styles and its colors with their
 * comments.
 */
export function newDeckSettingsText(
	title: string,
	palette: CommentedObject,
	styles: DeckStyles
): string {
	const settings = JSON.stringify(
		{ title, [SETTING_PREFIX + "deckStyles"]: styles },
		undefined,
		2
	);
	return withMemberObject(settings + "\n", COLORS, palette);
}

/** The text of the settings file of a deck that has none yet, which gives the title that the deck has without the file. */
export function emptyDeckSettingsText(deck: Deck): string {
	return JSON.stringify({ title: deck.name }, undefined, 2) + "\n";
}

/** The reason why no new deck starts at the place, or undefined. */
function newDeckRefusal(deck: Deck, extensionRoot: string): string | undefined {
	const slidesFile = defaultSlidesFile(deck);
	const existing = [slidesFile, deck.settingsFile].filter(isPresent);
	if (existing.length > 0) {
		return `${existing.join(" and ")} exist${
			existing.length === 1 ? "s" : ""
		} already, and the start of a presentation replaces no file`;
	}
	// The new slide file has the name of a section file of the folder, or of a template.
	const other = deckOfDrawing(slidesFile, extensionRoot);
	if (other !== undefined && other.key !== deck.key) {
		return `${slidesFile} would be a slide file or a template of the presentation of ${other.key}, so start the new presentation in another folder`;
	}
	const sharing = slidesOfSharedBuildFolder(deck);
	return sharing === undefined
		? undefined
		: `${deck.folder} also holds the presentation of ${sharing}, whose build writes into ${deck.buildFolder} as well, so give the new presentation another name than ${deck.name}`;
}

/**
 * Starts a file deck, and creates its folder when it is missing. Raises `DeckError` with the
 * reason, such as a file that exists, before anything is written.
 */
export function startFileDeck(options: NewDeckOptions): NewDeck {
	const deck = newDeckOf(options.file);
	const { extensionRoot } = options;
	const refusal = newDeckRefusal(deck, extensionRoot);
	if (refusal !== undefined) {
		throw new DeckError(refusal);
	}
	const palette = startingPalette(extensionRoot);
	const slidesFile = defaultSlidesFile(deck);
	const folderSlides =
		deckFilesIn(deck.folder).length > 0
			? undefined
			: folderDeckSlides(deck.folder);
	writeNewFiles([
		{
			file: deck.settingsFile,
			text: newDeckSettingsText(
				options.title || deck.name,
				palette.colors,
				templateStyles(extensionRoot)
			),
		},
		{ file: slidesFile, text: firstSectionText(extensionRoot) },
	]);
	return {
		deck,
		slidesFile,
		lines: [
			`${slidesFile} written with the pages ${STARTER_PAGES.join(", ")}`,
			`${deck.settingsFile} written with the title, the starting palette and the styles of the template`,
		],
		warnings: [
			...palette.warnings,
			...(folderSlides === undefined
				? []
				: [
						`${deck.folder} also holds the presentation of ${folderSlides}, and the settings file of the new presentation now stands for the folder on the command line. A run on the folder, such as npm run build, therefore takes the new presentation, and a run on a slide file of the other presentation takes that one.`,
				  ]),
		],
	};
}

/**
 * Creates the settings file of a file deck that lacks it, and returns whether it was created.
 * Raises `DeckError` when the disk does not take the file.
 */
export function createMissingDeckFile(deck: Deck): boolean {
	if (fs.existsSync(deck.settingsFile)) {
		return false;
	}
	writeNewFiles([
		{ file: deck.settingsFile, text: emptyDeckSettingsText(deck) },
	]);
	return true;
}
