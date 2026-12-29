/**
 * The decks and the rules that say which deck a path belongs to.
 *
 * A folder deck is a folder with a `package.json`, whose key `config` names the slides, and with a
 * `.vscode/settings.json`, as `deckFiles.ts` and `deckSettings.ts` say. A file deck is described by
 * one settings file, `<name>.drawslides.jsonc`, JSON with comments:
 *
 *     my-notes/
 *     ├── talk.drawslides.jsonc   the title, the slides, the words and the settings of the deck
 *     ├── talk.drawslides.xml     the slides, which the settings file may name otherwise
 *     └── build/talk/             written by the build of this deck alone
 *
 *     {
 *         "title": "My talk",                // the name of the deck by default
 *         "slides": "talk.drawslides.xml",   // a slide file or a folder of section files
 *         "words": ["antichain"],            // words that the language check accepts
 *         "drawSlidesCode.colors": { "accent": "#B30000" }
 *     }
 *
 * Every key is optional. A path is read from the folder of the settings file, for which
 * `${deckFolder}` and `${workspaceFolder}` both stand. The settings are those of
 * `DECK_FILE_SETTINGS`, under their full names in VS Code. Any other key is ignored with a warning.
 *
 * The first of these rules that holds gives the deck of a drawing, as `deckOfDrawing` applies them:
 *
 * 1. A settings file in the folder of the drawing, or else in a folder above it, claims the
 *    drawing, as `claimsDrawing` says.
 * 2. A folder deck covers the drawing.
 * 3. A drawing with the ending `.drawslides.xml` is a file deck of its own, whose settings file
 *    does not exist yet.
 *
 * The functions read the disk at each call and keep nothing, so a caller that wants to follow the
 * settings file reads it again.
 */
import * as fs from "fs";
import * as path from "path";
import { DeckError } from "./deckError";
import {
	DECK_SLIDES_ENDING,
	deckSlidesLocation,
	findSlidesLocation,
	isFile,
	isFolder,
	isSectionFileName,
	locationFiles,
	PACKAGE,
	SLIDE_FILE_ENDINGS,
	slideFileEnding,
	slideFiles,
	SlidesLocation,
} from "./deckFiles";
import {
	COLORS,
	DECK_SETTINGS,
	defaultSetting,
	mergedSetting,
	parseSettings,
	readDeckSettings,
	readSettingsText,
	RETIRED_COLOR_SETTING,
	SETTING_PREFIX,
	settingPath,
} from "./deckSettings";
import { jsonText } from "./textFormats";

/** The ending of the settings file of a deck, after the name of the deck. */
export const DECK_FILE_ENDING = ".drawslides.jsonc";

/** The folder of the SVGs of the slides in the build folder of a deck. */
export const SLIDES_FOLDER = "slides";

/** The settings `drawSlidesCode.<name>` that a settings file of a deck may hold, by their names. */
export const DECK_FILE_SETTINGS = [
	"colors",
	"deckStyles",
	"listStyles",
	"listMarkers",
	"templates",
	"slideSize",
	"languageTool",
	"undoHistorySize",
	"customColorSchemes",
	"presetColors",
	"colorNames",
	"customFonts",
	"customLibraries",
	"styles",
	"defaultVertexStyle",
	"defaultEdgeStyle",
	"globalVars",
	"simpleLabels",
	"plugins",
] as const;
export type DeckFileSetting = typeof DECK_FILE_SETTINGS[number];

/** What describes a deck: its folder, or a settings file of its own. */
export enum DeckKind {
	FOLDER = "folder",
	FILE = "file",
}

/** A deck by its places on the disk, some of which may not exist yet. */
export interface Deck {
	readonly kind: DeckKind;
	/** The deck folder, from which every relative path of the settings and of the slides is read. */
	readonly folder: string;
	/** The name of the folder of a folder deck, or of the settings file of a file deck without its ending. */
	readonly name: string;
	/** The file that an edit of a setting of the deck writes. */
	readonly settingsFile: string;
	/** The path that tells the deck from every other one: its folder, or its settings file. */
	readonly key: string;
	/** The folder that holds everything that the build writes. */
	readonly buildFolder: string;
}

/** What a settings file of a deck holds, each key as the file gives it. */
export interface DeckFileReading {
	/** The title, or undefined when the file gives none. */
	readonly title: string | undefined;
	/** The slide file or the slides folder as written, or undefined when the file names none. */
	readonly slides: string | undefined;
	readonly words: readonly string[];
	/** The settings of `DECK_FILE_SETTINGS` in the file, by their full names. */
	readonly settings: Readonly<Record<string, unknown>>;
	/** A warning for each key that the reading ignores. */
	readonly warnings: readonly string[];
}

/**
 * The slides folder and the multi-page file of a deck, as `config` or the command line names them.
 * A file deck names one place, which both hold.
 */
export interface SlidesNames {
	readonly slidesDir: string;
	readonly deck: string;
}

const EMPTY_READING: DeckFileReading = {
	title: undefined,
	slides: undefined,
	words: [],
	settings: {},
	warnings: [],
};

/** Whether a file is a settings file of a deck by its name, which needs a name before its ending and no leading dot. */
export function isDeckFileName(name: string): boolean {
	return name.endsWith(DECK_FILE_ENDING) && !name.startsWith(".");
}

/** The folder deck of a folder. */
export function folderDeck(folder: string): Deck {
	const resolved = path.resolve(folder);
	return {
		kind: DeckKind.FOLDER,
		folder: resolved,
		name: path.basename(resolved),
		settingsFile: path.join(resolved, DECK_SETTINGS),
		key: resolved,
		buildFolder: path.join(resolved, "build"),
	};
}

/** The file deck of a settings file, which may not exist yet. Raises `DeckError` for a file without a name for the deck. */
export function fileDeck(settingsFile: string): Deck {
	const file = path.resolve(settingsFile);
	const base = path.basename(file);
	if (!isDeckFileName(base)) {
		throw new DeckError(
			`${file} names no deck, because the settings file of a deck is named <name>${DECK_FILE_ENDING}, and <name> starts with no dot`
		);
	}
	const folder = path.dirname(file);
	const name = base.slice(0, -DECK_FILE_ENDING.length);
	return {
		kind: DeckKind.FILE,
		folder,
		name,
		settingsFile: file,
		key: file,
		buildFolder: path.join(folder, "build", name),
	};
}

function isText(value: unknown): value is string {
	return typeof value === "string";
}

function isListOfTexts(value: unknown): value is string[] {
	return Array.isArray(value) && value.every(isText);
}

/** The keys of a settings file beside the settings, each with the test and the name of the type of its value. */
const OWN_KEYS: Readonly<
	Record<string, { is: (value: unknown) => boolean; type: string }>
> = {
	title: { is: isText, type: "a text" },
	slides: { is: isText, type: "a text" },
	words: { is: isListOfTexts, type: "a list of texts" },
};

const FULL_SETTING_NAMES: ReadonlySet<string> = new Set(
	DECK_FILE_SETTINGS.map((name) => SETTING_PREFIX + name)
);

/**
 * The object of a settings file of a deck, or of the text given in its place, and an empty object
 * for a file that does not exist. Raises `DeckError` for one that does not read as such an object.
 */
function deckFileContent(file: string, text?: string): Record<string, unknown> {
	return text === undefined && !isFile(file)
		? {}
		: parseSettings(file, text ?? readSettingsText(file));
}

/** The reading of the object of a settings file, in which a title, slides or words of the wrong type count as none. */
function readingOf(
	file: string,
	content: Record<string, unknown>
): DeckFileReading {
	const { title, slides, words } = content;
	const others = Object.keys(content).filter(
		(key) => !Object.keys(OWN_KEYS).includes(key)
	);
	return {
		title: (isText(title) && title) || undefined,
		slides: (isText(slides) && slides) || undefined,
		words: isListOfTexts(words) ? words : [],
		settings: Object.fromEntries(
			others
				.filter((key) => FULL_SETTING_NAMES.has(key))
				.map((key) => [key, content[key]])
		),
		warnings: others
			.filter((key) => !FULL_SETTING_NAMES.has(key))
			.map(
				(key) =>
					`${file} holds the key ${jsonText(
						key
					)}, which is none of the keys of the settings file of a deck, so it is ignored`
			),
	};
}

/**
 * The settings file of a deck, or the text given in its place, such as that of an open document. A
 * file that does not exist reads as an empty one. An empty title and an empty path of the slides
 * count as none. Raises `DeckError` for a text that does not read as an object of JSON with
 * comments, and for a title, slides or words of the wrong type.
 */
export function readDeckFile(file: string, text?: string): DeckFileReading {
	const content = deckFileContent(file, text);
	for (const [key, { is, type }] of Object.entries(OWN_KEYS)) {
		if (content[key] !== undefined && !is(content[key])) {
			throw new DeckError(
				`the key ${key} of ${file} holds ${jsonText(
					content[key]
				)}, where ${type} was expected`
			);
		}
	}
	return readingOf(file, content);
}

/**
 * The value that a settings file gives the setting `drawSlidesCode.<name>`, merged over the
 * default of the extension, or undefined when the file does not set it.
 */
export function deckFileSetting(
	reading: DeckFileReading,
	extensionRoot: string,
	name: DeckFileSetting
): unknown {
	const value = reading.settings[SETTING_PREFIX + name];
	return value === undefined
		? undefined
		: mergedSetting(defaultSetting(extensionRoot, name), value);
}

/** The slide file or the slides folder of a file deck as its settings file names it, or by default. */
export function deckFileSlides(deck: Deck, reading: DeckFileReading): string {
	return reading.slides ?? deck.name + DECK_SLIDES_ENDING;
}

/**
 * The patterns of the template files of a file deck as absolute paths, whose last part may hold
 * `*`: those of `drawSlidesCode.templates` of its settings file, or else of the default.
 */
export function deckFileTemplatePatterns(
	deck: Deck,
	reading: DeckFileReading,
	extensionRoot: string
): string[] {
	const patterns =
		deckFileSetting(reading, extensionRoot, "templates") ??
		defaultSetting(extensionRoot, "templates");
	return (Array.isArray(patterns) ? patterns : [])
		.filter((pattern): pattern is string => typeof pattern === "string")
		.map((pattern) => settingPath(deck.folder, pattern));
}

/** The names of files that the last part of a template pattern matches, in which `*` stands for any run of characters. */
export function templateNameMatcher(namePattern: string): RegExp {
	return new RegExp(
		"^" +
			namePattern
				.split("*")
				.map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
				.join("[^/]*") +
			"$"
	);
}

/** The path with its symbolic links followed, or the path as it is when it does not exist. */
export function realPath(file: string): string {
	try {
		return fs.realpathSync.native(file);
	} catch {
		return file;
	}
}

/** Whether two absolute paths are the same, in which Windows ignores the case. */
function isSamePath(first: string, second: string): boolean {
	return path.relative(first, second) === "";
}

/** Whether a file is the slide file at the place, or a section file directly in the slides folder at the place. */
function isSlideFileAt(place: string, file: string): boolean {
	return (
		isSamePath(place, file) ||
		(isSamePath(place, path.dirname(file)) &&
			isSectionFileName(path.basename(file)))
	);
}

/**
 * Whether the test holds for a drawing under its own path, or under its real path when the test
 * also takes the real path of each place that it compares with. A drawing opened through a
 * symbolic link and one opened at its real place thus give one deck.
 */
function holdsByEitherPath(
	drawing: string,
	test: (file: string, placeOf: (place: string) => string) => boolean
): boolean {
	return test(drawing, (place) => place) || test(realPath(drawing), realPath);
}

/** The object of a settings file of a deck, or undefined for a file that does not read as one. */
function deckFileContentOrNothing(
	file: string
): Record<string, unknown> | undefined {
	try {
		return deckFileContent(file);
	} catch {
		return undefined;
	}
}

/**
 * The reading of the settings file of a file deck that a search for the deck of a drawing takes in
 * place of the file, such as the last good one of an editor, or undefined to read the file.
 */
export type ReadingInUse = (deck: Deck) => DeckFileReading | undefined;

/** The reading in use of a search that reads each settings file from the disk. */
const READ_FROM_DISK: ReadingInUse = () => undefined;

/**
 * Whether the settings file of a file deck claims a drawing: its slides are the drawing, or a
 * folder that holds the drawing directly as a section file, or a pattern of its templates matches
 * the drawing. A settings file that does not read, and that has no reading in use, claims the
 * drawing of its own name alone, and one whose key `slides` is no text claims that drawing in place
 * of its slides. A typing error in the file thus leaves its slides with their deck, whose build
 * names the error.
 */
export function claimsDrawing(
	deck: Deck,
	drawing: string,
	extensionRoot: string,
	readingInUse: ReadingInUse = READ_FROM_DISK
): boolean {
	const file = path.resolve(drawing);
	const inUse = readingInUse(deck);
	const content =
		inUse === undefined
			? deckFileContentOrNothing(deck.settingsFile)
			: undefined;
	const isOfOwnName =
		isSamePath(deck.folder, path.dirname(file)) &&
		drawingName(file) === deck.name;
	if (inUse === undefined && content === undefined) {
		return isOfOwnName;
	}
	const reading = inUse ?? readingOf(deck.settingsFile, content!);
	const slides = settingPath(deck.folder, deckFileSlides(deck, reading));
	const isInSlides =
		content?.slides === undefined || isText(content.slides)
			? holdsByEitherPath(file, (candidate, placeOf) =>
					isSlideFileAt(placeOf(slides), candidate)
			  )
			: isOfOwnName;
	if (isInSlides) {
		return true;
	}
	const patterns = deckFileTemplatePatterns(deck, reading, extensionRoot);
	return holdsByEitherPath(file, (candidate, placeOf) =>
		patterns.some(
			(pattern) =>
				isSamePath(
					placeOf(path.dirname(pattern)),
					path.dirname(candidate)
				) &&
				templateNameMatcher(path.basename(pattern)).test(
					path.basename(candidate)
				)
		)
	);
}

/** The endings of the draw.io files whose name before the ending is the name of a deck. */
const DRAWING_ENDINGS: readonly string[] = [
	...SLIDE_FILE_ENDINGS,
	".drawio",
	".dio",
];

/** The name of a drawing without its ending, or undefined for another file and for a hidden one. */
function drawingName(file: string): string | undefined {
	const name = path.basename(file);
	const ending = DRAWING_ENDINGS.find((candidate) =>
		name.endsWith(candidate)
	);
	return ending === undefined || name.startsWith(".")
		? undefined
		: name.slice(0, -ending.length);
}

/** The path of the settings file beside a drawing that has the name of the drawing, or undefined for a file without such a name. */
function ownSettingsFile(drawing: string): string | undefined {
	const name = drawingName(drawing);
	return name === undefined
		? undefined
		: path.join(path.dirname(drawing), name + DECK_FILE_ENDING);
}

/** The settings files of decks directly in a folder, in the order of their names, or none for a folder that does not read. */
export function deckFilesIn(folder: string): string[] {
	let entries: fs.Dirent[];
	try {
		entries = fs.readdirSync(folder, { withFileTypes: true });
	} catch {
		return [];
	}
	return entries
		.filter((entry) => isDeckFileName(entry.name) && !entry.isDirectory())
		.map((entry) => path.join(folder, entry.name))
		.sort();
}

/**
 * The folders in which the search for the deck of a drawing looks for a settings file, in its order:
 * those above the drawing and then those above its real path, each folder once. The two paths of a
 * drawing lead through the same folders when a folder above it is a symbolic link, and on Windows
 * when they differ in the case of the letter of the drive alone.
 */
export function searchedFolders(drawing: string): string[] {
	const file = path.resolve(drawing);
	const above = foldersFrom(path.dirname(file));
	const seen = new Set(above.map(realPath));
	return [
		...above,
		...foldersFrom(path.dirname(realPath(file))).filter(
			(folder) => !seen.has(folder)
		),
	];
}

/** The folder and each folder above it, up to `top` when given, or else to the root of the disk. */
function foldersFrom(start: string, top?: string): string[] {
	const last = top === undefined ? undefined : path.resolve(top);
	const folders = [path.resolve(start)];
	for (;;) {
		const folder = folders[folders.length - 1];
		const parent = path.dirname(folder);
		if (parent === folder || folder === last) {
			return folders;
		}
		folders.push(parent);
	}
}

/**
 * What the search gives for a drawing at its own path, or else at its real path, so that a drawing
 * opened through a symbolic link in another folder reaches the deck beside its real place.
 */
function foundByEitherPath(
	drawing: string,
	search: (file: string) => Deck | undefined
): Deck | undefined {
	return search(drawing) ?? search(realPath(drawing));
}

/**
 * The file deck whose settings file claims a drawing, in the folder of the drawing or else in the
 * nearest folder above it, or undefined. In one folder, the settings file of the name of the
 * drawing comes first, and the others follow in the order of their names.
 */
function claimingDeckAbove(
	drawing: string,
	extensionRoot: string,
	readingInUse: ReadingInUse
): Deck | undefined {
	const name = drawingName(drawing);
	for (const folder of foldersFrom(path.dirname(drawing))) {
		const others = deckFilesIn(folder);
		const own =
			name === undefined
				? undefined
				: path.join(folder, name + DECK_FILE_ENDING);
		const files =
			own !== undefined && isFile(own)
				? [own, ...others.filter((file) => file !== own)]
				: others;
		const claiming = files
			.map(fileDeck)
			.find((deck) =>
				claimsDrawing(deck, drawing, extensionRoot, readingInUse)
			);
		if (claiming !== undefined) {
			return claiming;
		}
	}
	return undefined;
}

/**
 * The folder of the folder deck that holds a path: the nearest folder at or above the path that
 * holds `package.json`, up to `top`, the workspace folder of the path, when given. Undefined when
 * no such folder holds the file.
 */
export function deckFolderAbove(
	start: string,
	top: string | undefined
): string | undefined {
	return foldersFrom(start, top).find(isPackageFolder);
}

function isPackageFolder(folder: string): boolean {
	return fs.existsSync(path.join(folder, PACKAGE));
}

/**
 * The folder deck that covers a drawing in the build and in the commands, up to `top` when given.
 * It is that of the nearest folder above the drawing that holds `package.json`. A drawing with the
 * ending `.drawslides.xml` needs a folder deck that reads its slides from the drawing or from its
 * folder, so an unrelated `package.json`, such as that of a web project, never takes it.
 */
export function coveringFolderDeck(
	drawing: string,
	top?: string
): Deck | undefined {
	const file = path.resolve(drawing);
	const covers = (folder: string): boolean => {
		if (!isPackageFolder(folder)) {
			return false;
		}
		if (!file.endsWith(DECK_SLIDES_ENDING)) {
			return true;
		}
		const slides = deckSlidesLocation(folder);
		return (
			slides !== undefined &&
			holdsByEitherPath(file, (candidate, placeOf) =>
				isSlideFileAt(placeOf(slides.location), candidate)
			)
		);
	};
	const found = foldersFrom(path.dirname(file), top).find(covers);
	return found === undefined ? undefined : folderDeck(found);
}

/** Whether a path is the folder or lies in it. */
function isAtOrBelow(folder: string, file: string): boolean {
	const relative = path.relative(folder, file);
	return (
		relative !== ".." &&
		!relative.startsWith(".." + path.sep) &&
		!path.isAbsolute(relative)
	);
}

/**
 * The folder deck that covers a drawing at its own path, or else at its real path, up to `top`, the
 * workspace folder of the drawing, when given. The search at the real path ends at the real path of
 * `top`, unless the drawing is a symbolic link to a place outside it.
 */
export function coveringFolderDeckByEitherPath(
	drawing: string,
	top?: string
): Deck | undefined {
	return (
		coveringFolderDeck(drawing, top) ??
		coveringFolderDeck(
			realPath(drawing),
			top !== undefined && isAtOrBelow(realPath(top), realPath(drawing))
				? realPath(top)
				: undefined
		)
	);
}

/**
 * The file deck of a drawing `<name>.drawslides.xml` that no settings file claims, or undefined
 * for another drawing. When `<name>.drawslides.jsonc` exists, it names other slides, so the drawing
 * has no settings file of its own to become a deck with.
 */
function ownFileDeck(drawing: string): Deck | undefined {
	const settingsFile = ownSettingsFile(drawing);
	return settingsFile === undefined ||
		!drawing.endsWith(DECK_SLIDES_ENDING) ||
		fs.existsSync(settingsFile)
		? undefined
		: fileDeck(settingsFile);
}

/** The file deck whose settings file claims a drawing at its own path, or else at its real path, or undefined. */
export function claimingDeck(
	drawing: string,
	extensionRoot: string,
	readingInUse: ReadingInUse = READ_FROM_DISK
): Deck | undefined {
	return foundByEitherPath(path.resolve(drawing), (file) =>
		claimingDeckAbove(file, extensionRoot, readingInUse)
	);
}

/**
 * The deck of a drawing by the rules of the head of this file, or undefined for a plain drawing.
 * `folderDeckOf` gives the folder deck that covers a drawing which no settings file claims, by
 * default as the build and the commands find it. The editor gives the readings of the settings files
 * that it uses, so that a drawing keeps its deck while the settings file does not read.
 */
export function deckOfDrawing(
	drawing: string,
	extensionRoot: string,
	folderDeckOf: (
		drawing: string
	) => Deck | undefined = coveringFolderDeckByEitherPath,
	readingInUse: ReadingInUse = READ_FROM_DISK
): Deck | undefined {
	const file = path.resolve(drawing);
	return (
		claimingDeck(file, extensionRoot, readingInUse) ??
		folderDeckOf(file) ??
		ownFileDeck(file)
	);
}

/**
 * The deck that a folder stands for: the file deck of the one settings file directly in it, or the
 * folder deck of the folder without any. Raises `DeckError` for a folder with several, which it
 * lists.
 */
export function deckOfFolder(folder: string): Deck {
	const files = deckFilesIn(path.resolve(folder));
	if (files.length > 1) {
		throw new DeckError(
			`${path.resolve(folder)} holds ${
				files.length
			} decks, so name one of their settings files: ${files
				.map((file) => path.basename(file))
				.join(", ")}`
		);
	}
	return files.length === 1 ? fileDeck(files[0]) : folderDeck(folder);
}

/** A deck given as itself, or by a folder that stands for it as `deckOfFolder` says. */
export function deckOf(project: string | Deck): Deck {
	return typeof project === "string" ? deckOfFolder(project) : project;
}

/** The reason why a slide file belongs to no deck, with the slides of the settings file of its name when that file exists. */
function noDeckReason(slideFile: string): string {
	const settingsFile = ownSettingsFile(slideFile);
	if (settingsFile === undefined || !isFile(settingsFile)) {
		return `${slideFile} belongs to no deck. A settings file ${
			drawingName(slideFile) ?? "<name>"
		}${DECK_FILE_ENDING} beside it whose key slides names it makes it one.`;
	}
	const deck = fileDeck(settingsFile);
	const slides = deckFileSlides(deck, readDeckFile(settingsFile));
	return `${slideFile} belongs to no deck, because the slides of ${path.basename(
		settingsFile
	)} beside it are ${slides}, which its key slides may change`;
}

/**
 * The deck of a path of the command line: a folder, a settings file or a slide file. A file with
 * another ending counts as a slide file when a settings file claims it. Raises `DeckError` for any
 * other file, for a path that does not exist, and for a slide file of no deck.
 */
export function deckOfPath(given: string, extensionRoot: string): Deck {
	const file = path.resolve(given);
	if (isFolder(file)) {
		return deckOfFolder(file);
	}
	if (!fs.existsSync(file)) {
		throw new DeckError(`${file} does not exist`);
	}
	if (file.endsWith(DECK_FILE_ENDING)) {
		return fileDeck(file);
	}
	if (slideFileEnding(path.basename(file)) === undefined) {
		const claiming = claimingDeck(file, extensionRoot);
		if (claiming === undefined) {
			throw new DeckError(
				`${file} is neither the folder of a deck, nor its settings file *${DECK_FILE_ENDING}, nor a slide file *${SLIDE_FILE_ENDINGS.join(
					" or *"
				)}`
			);
		}
		return claiming;
	}
	const deck = deckOfDrawing(file, extensionRoot);
	if (deck === undefined) {
		throw new DeckError(noDeckReason(file));
	}
	return deck;
}

/** The slide file or the slides folder at the path, or undefined when it does not exist. */
function locationAt(place: string): SlidesLocation | undefined {
	if (isFolder(place)) {
		return { location: place, isFolder: true };
	}
	return isFile(place) ? { location: place, isFolder: false } : undefined;
}

/**
 * The slides of a deck by their names, for the build. Raises `DeckError` for slides that do not
 * exist, with the settings file, its key `slides` and the missing path for a file deck.
 */
export function findDeckSlides(deck: Deck, names: SlidesNames): SlidesLocation {
	if (deck.kind === DeckKind.FOLDER) {
		const found = findSlidesLocation(
			deck.folder,
			names.slidesDir,
			names.deck
		);
		if (found === undefined) {
			throw new DeckError(
				`${deck.folder} holds neither ${names.slidesDir}/ nor ${names.deck}. Run the command Set Up a Presentation in This Folder to start a presentation.`
			);
		}
		return found;
	}
	const place = settingPath(deck.folder, names.deck);
	const found = locationAt(place);
	if (found === undefined) {
		throw new DeckError(
			readDeckFile(deck.settingsFile).slides === undefined
				? `${deck.settingsFile} has no key slides, and the slides of the deck by default, ${place}, do not exist`
				: `the key slides of ${deck.settingsFile} names ${place}, which does not exist`
		);
	}
	return found;
}

/**
 * The slide files of a deck by the names of its slides, for the build, which are its section files
 * in their order or its one file. Raises `DeckError` for a deck without any.
 */
export function deckSlideFiles(deck: Deck, names: SlidesNames): string[] {
	if (deck.kind === DeckKind.FOLDER) {
		return slideFiles(deck.folder, names.slidesDir, names.deck);
	}
	const slides = findDeckSlides(deck, names);
	const files = locationFiles(slides);
	if (files.length === 0) {
		throw new DeckError(
			`${slides.location}, which the key slides of ${
				deck.settingsFile
			} names, holds no file *${SLIDE_FILE_ENDINGS.join(" or *")}`
		);
	}
	return files;
}

/**
 * The reading of a settings file for a look at its deck that stops on no error: an empty one for a
 * file that does not read, and one without the title, the slides or the words of the wrong type.
 */
function readDeckFileOrNothing(file: string): DeckFileReading {
	const content = deckFileContentOrNothing(file);
	return content === undefined ? EMPTY_READING : readingOf(file, content);
}

/**
 * The slides of a deck as its files name them now, or undefined when they do not exist, for a look
 * at the deck that stops on no error. The reading of the settings file of a file deck may be given,
 * such as the last good one of an editor. Otherwise the file is read, as `readDeckFileOrNothing`
 * says.
 */
export function currentDeckSlides(
	deck: Deck,
	reading?: DeckFileReading
): SlidesLocation | undefined {
	return deck.kind === DeckKind.FOLDER
		? deckSlidesLocation(deck.folder)
		: locationAt(
				settingPath(
					deck.folder,
					deckFileSlides(
						deck,
						reading ?? readDeckFileOrNothing(deck.settingsFile)
					)
				)
		  );
}

/**
 * The slides of the folder deck that a folder stands for, or undefined for a folder that stands for
 * none, such as one whose `sections/` holds the sections of a paper.
 */
export function folderDeckSlides(folder: string): string | undefined {
	const slides = deckSlidesLocation(folder);
	return slides === undefined ||
		(slides.isFolder &&
			!fs.readdirSync(slides.location).some(isSectionFileName))
		? undefined
		: slides.location;
}

/**
 * The slide files of a deck as its files name them now, in the order of their section numbers, or
 * none when its slides do not exist. Raises `DeckError` for a slides folder of two endings.
 */
export function currentSlideFiles(
	deck: Deck,
	reading?: DeckFileReading
): string[] {
	const location = currentDeckSlides(deck, reading);
	return location === undefined ? [] : locationFiles(location);
}

/** The files that a template pattern of an absolute path matches, in the order of their names. */
function templateFilesOf(pattern: string): string[] {
	const folder = path.dirname(pattern);
	const matcher = templateNameMatcher(path.basename(pattern));
	try {
		return fs
			.readdirSync(folder)
			.filter((name) => matcher.test(name))
			.sort()
			.map((name) => path.join(folder, name))
			.filter(isFile);
	} catch {
		return [];
	}
}

/**
 * The drawings that the settings file of a file deck claims and that exist, each once: its slide
 * files, and then its template files in the order of their patterns.
 */
export function claimedDrawings(
	deck: Deck,
	extensionRoot: string,
	reading: DeckFileReading = readDeckFileOrNothing(deck.settingsFile)
): string[] {
	return [
		...new Set([
			...currentSlideFiles(deck, reading),
			...deckFileTemplatePatterns(deck, reading, extensionRoot).flatMap(
				templateFilesOf
			),
		]),
	];
}

/**
 * The settings that the build of a deck reads, by their full names: those of
 * `.vscode/settings.json` of the deck folder, over which each setting of the settings file of a
 * file deck comes whole. The colors of the settings file also take the place of the TeX files of
 * colors that `readDeckColors` refuses.
 */
export function readBuildSettings(deck: Deck): Record<string, unknown> {
	const folderSettings = readDeckSettings(deck.folder);
	if (deck.kind === DeckKind.FOLDER) {
		return folderSettings;
	}
	const { settings } = readDeckFile(deck.settingsFile);
	const merged = { ...folderSettings, ...settings };
	if (COLORS in settings) {
		delete merged[RETIRED_COLOR_SETTING];
	}
	return merged;
}

/**
 * The file from which the build of a deck reads a setting, by the full name of the setting, or
 * the settings file of the deck when no file sets it.
 */
export function fileOfSetting(deck: Deck, setting: string): string {
	return deck.kind === DeckKind.FILE &&
		!(setting in readDeckFile(deck.settingsFile).settings) &&
		setting in readDeckSettings(deck.folder)
		? path.join(deck.folder, DECK_SETTINGS)
		: deck.settingsFile;
}
