/**
 * The move of a folder deck to a settings file of its own, `<name>.drawslides.jsonc`, after which
 * the deck of the folder is the file deck:
 *
 *     my-talk/
 *     ├── my-talk.drawslides.jsonc        the title, the slides, the words and the settings
 *     ├── sections/1-opening.drawio.xml   the slides, or 1-opening.drawslides.xml after a rename,
 *     │                                   where the one slide file takes the name of the settings file
 *     ├── package.json                    stays, and its scripts build the deck as before
 *     ├── .vscode/settings.json           stays, with the settings that the settings file cannot hold
 *     └── language-check-words.txt        stays
 *
 * The settings file takes the title and the slides of `config` in `package.json`, the words of
 * `language-check-words.txt`, and each setting of `.vscode/settings.json` that `DECK_FILE_SETTINGS`
 * names, with its comments. The move changes the name of a drawing at most, never its content.
 * `${workspaceFolder}` and `${deckFolder}` of the settings stand for the same folder before and
 * after the move, because `.vscode/settings.json` counts in a window opened at the deck folder
 * alone, so the paths of the settings move as they are written.
 *
 * The move creates and renames, and it replaces and deletes nothing. The renames come first and the
 * settings file last, so the settings file never names a drawing that has another name still. A
 * failure undoes the renames. A move that ends in the middle, such as at a power failure, leaves
 * every drawing whole, under its old name or its new one, and every old file as it was.
 *
 * Yujun Huang grants an additional permission for this file under section 7 of the GNU General
 * Public License, version 3, in LICENSE-EXCEPTION.md of DrawSlidesCode.
 */
import * as fs from "fs";
import * as path from "path";
import { deckOptions } from "./deckAssembly";
import { DeckError, failureText } from "./deckError";
import {
	DECK_SLIDES_ENDING,
	isAtOrBelow,
	isFile,
	isFolder,
	isPlainObject,
	PACKAGE,
	SUFFIX,
	WORDS_FILE,
} from "./deckFiles";
import { DECK_LAUNCHER } from "./deckLauncher";
import {
	claimedDrawings,
	claimsDrawing,
	Deck,
	DECK_FILE_ENDING,
	DECK_FILE_SETTINGS,
	deckFilesIn,
	deckFileTemplatePatterns,
	DeckKind,
	deckOfDrawing,
	deckSlideFiles,
	fileDeck,
	findDeckSlides,
	folderDeck,
	readDeckFile,
	searchedFolders,
	templateNameMatcher,
} from "./deckReference";
import {
	DECK_SETTINGS,
	readDeckSettings,
	readSettingsText,
	RETIRED_COLOR_SETTING,
	SETTING_PREFIX,
	settingPath,
} from "./deckSettings";
import type { SetUpResult } from "./deckSetUp";
import { commentsLeft, movedSettingsText, WordLine } from "./movedSettings";
import { deckNameOf } from "./newDeck";
import { isPresent, writeNewFiles } from "./newFiles";

/** The files that describe a folder deck, which stay after its move, by their paths with `/` below its folder. */
export const FOLDER_DECK_FILES: readonly string[] = [
	PACKAGE,
	DECK_SETTINGS,
	WORDS_FILE,
];
const TEMPLATES = SETTING_PREFIX + "templates";
const LOADS_SLIDES = SETTING_PREFIX + "slides";
/** The endings of a drawing that `.drawslides.xml` takes the place of, a longer one before each that it ends with. */
const RENAMED_ENDINGS: readonly string[] = [SUFFIX, ".drawio", ".dio"];
/** The endings of a picture that the editor opens as a drawing, with the settings of the folder. */
const PICTURE_ENDINGS: readonly string[] = [
	".drawio.svg",
	".dio.svg",
	".drawio.png",
	".dio.png",
];
/** The settings of `.vscode/settings.json` that move, by their full names. */
const MOVED_SETTINGS: ReadonlySet<string> = new Set(
	DECK_FILE_SETTINGS.map((name) => SETTING_PREFIX + name)
);
/** The folders of a deck folder that hold no drawing of the user. */
const SKIPPED_FOLDERS: readonly string[] = ["build", "node_modules"];

/** The move that a caller asks for. */
export interface DeckFileMoveOptions {
	/** The folder of the folder deck. */
	readonly folder: string;
	readonly extensionRoot: string;
	/** The name of the file deck, or else that of the folder as `deckNameOfFolder` gives it. */
	readonly name?: string;
	/**
	 * Whether the slide files and the template files take the ending `.drawslides.xml`, and a
	 * single slide file the name of the settings file as well.
	 */
	readonly isRenamed: boolean;
}

/** A drawing that the move renames, by its absolute paths. */
export interface DrawingRename {
	readonly from: string;
	readonly to: string;
}

/** What a move writes, before it writes it. */
export interface DeckFileMove {
	readonly source: Deck;
	readonly target: Deck;
	/** The key `slides` of the settings file. */
	readonly slides: string;
	readonly wordCount: number;
	readonly settingsText: string;
	/** The slide files and the template files that the settings file claims, by their paths before the move. */
	readonly drawings: readonly string[];
	readonly renames: readonly DrawingRename[];
	/** The settings that move, by their full names. */
	readonly movedSettings: readonly string[];
	/** The keys of `.vscode/settings.json` that the settings file cannot hold. */
	readonly settingsLeft: readonly string[];
	/** The comments of `.vscode/settings.json` that the settings file does not take, as they are written. */
	readonly commentsLeft: readonly string[];
	readonly warnings: readonly string[];
}

/**
 * The name that a folder gives its file deck: the name of the folder, in which `-` takes the place
 * of each run of characters other than letters, digits, `.`, `_` and `-`. `My talk (v2)` gives
 * `My-talk-v2`.
 */
export function deckNameOfFolder(folder: string): string {
	return (
		path
			.basename(path.resolve(folder))
			.normalize("NFC")
			.replace(/[^\p{L}\p{M}\p{N}._-]+/gu, "-")
			.replace(/^[.-]+|[.-]+$/g, "") || "deck"
	);
}

/** The deck of the name given in the folder. Raises `DeckError` for a name that is no name of a file. */
function targetDeck(folder: string, given: string | undefined): Deck {
	if (given === undefined) {
		return fileDeck(
			path.join(folder, deckNameOfFolder(folder) + DECK_FILE_ENDING)
		);
	}
	if (/[\\/]/.test(given)) {
		throw new DeckError(
			`${given} is no name of a presentation, because it holds a slash. The settings file goes into the folder of the presentation, ${folder}`
		);
	}
	return fileDeck(path.join(folder, deckNameOf(given) + DECK_FILE_ENDING));
}

/** The path from the folder with `/`, as the settings file and the report write it. */
function pathFrom(folder: string, place: string): string {
	return path.relative(folder, place).split(path.sep).join("/") || ".";
}

/** A path or a pattern with the ending `.drawslides.xml` in the place of another ending of a drawing, or as it is. */
function withSlidesEnding(place: string): string {
	const ending = RENAMED_ENDINGS.find((candidate) =>
		place.endsWith(candidate)
	);
	return ending === undefined
		? place
		: place.slice(0, -ending.length) + DECK_SLIDES_ENDING;
}

/** The lines of the file of words of a folder deck as items of the key `words`, a line that starts with `#` as a comment. */
function readWordLines(folder: string): WordLine[] {
	const file = path.join(folder, WORDS_FILE);
	if (!isFile(file)) {
		return [];
	}
	const lines = readSettingsText(file)
		.trim()
		.split(/\r\n|\n|\r/)
		.map((line) => line.trim());
	return lines
		.filter((line, index) => line !== "" || lines[index - 1] !== "")
		.map((line) =>
			line.startsWith("#")
				? { comment: line.replace(/^#+ ?/, "") }
				: line === ""
				? {}
				: { word: line }
		);
}

/** The warnings on the scripts of `package.json` that do not build the file deck, or that name a drawing by its old name. */
function scriptWarnings(
	folder: string,
	renames: readonly DrawingRename[]
): string[] {
	const file = path.join(folder, PACKAGE);
	if (!isFile(file)) {
		return [];
	}
	const { scripts } = JSON.parse(readSettingsText(file));
	return Object.entries(isPlainObject(scripts) ? scripts : {}).flatMap(
		([name, command]) => {
			const text = String(command);
			if (/build-slides\.py/.test(text)) {
				return [
					`the script ${name} of ${PACKAGE} runs build-slides.py of the draw.io presentation framework, which does not read the settings file. The mode migrate of the command line rewrites it.`,
				];
			}
			const option = /\s(--slides-dir|--deck)(?=[\s=]|$)/.exec(text);
			const renamed = renames
				.map(({ from }) => pathFrom(folder, from))
				.filter((file) => text.replace(/\\/g, "/").includes(file));
			return [
				...(option !== null &&
				/drawslidescode\.cjs|cli\.js/.test(text)
					? [
							`the script ${name} of ${PACKAGE} passes ${option[1]}, which the command line refuses for a presentation with a settings file, so take the option out of the script`,
					  ]
					: []),
				...(renamed.length > 0
					? [
							`the script ${name} of ${PACKAGE} names ${renamed.join(
								", "
							)}, which the move renames, so write the new name into the script`,
					  ]
					: []),
			];
		}
	);
}

/** The warning on a folder that holds the settings files of other decks as well, which a run on the folder no longer tells apart. */
function neighborWarnings(target: Deck): string[] {
	const others = deckFilesIn(target.folder).map((file) =>
		path.basename(file)
	);
	return others.length === 0
		? []
		: [
				`${target.folder} also holds ${others.join(
					", "
				)}, so a run of the command line on the folder, such as a script of ${PACKAGE}, stops and asks for one of the settings files. Name the settings file in each script, such as node ${DECK_LAUNCHER} build ${path.basename(
					target.settingsFile
				)}`,
		  ];
}

/** What the renames change: the files, the key `slides` and the patterns of the templates. */
interface Renaming {
	readonly renames: readonly DrawingRename[];
	readonly slides: string;
	readonly patterns: ReadonlyMap<string, string>;
	readonly warnings: readonly string[];
}

const NO_PATTERNS: ReadonlyMap<string, string> = new Map();

/** The deck of another settings file that claims a template under its name of now and not under its new one, or undefined. */
function deckThatLoses(
	template: string,
	extensionRoot: string
): Deck | undefined {
	return searchedFolders(template)
		.flatMap(deckFilesIn)
		.map(fileDeck)
		.find(
			(deck) =>
				claimsDrawing(deck, template, extensionRoot) &&
				!claimsDrawing(deck, withSlidesEnding(template), extensionRoot)
		);
}

/**
 * The templates that keep their names, which are the ones given and each one that shares a pattern
 * with one of them, with the patterns that match them. A pattern is given as it is written and as an
 * absolute path.
 */
function keptTemplates(
	given: readonly string[],
	templates: readonly string[],
	patterns: ReadonlyMap<string, string>
): { files: ReadonlySet<string>; patterns: ReadonlySet<string> } {
	const files = new Set(given);
	const kept = new Set<string>();
	for (;;) {
		const next = [...patterns].find(
			([pattern, place]) =>
				!kept.has(pattern) &&
				[...files].some((file) => isMatchedBy([place], file))
		);
		if (next === undefined) {
			return { files, patterns: kept };
		}
		const [pattern, place] = next;
		kept.add(pattern);
		templates
			.filter((file) => isMatchedBy([place], file))
			.forEach((file) => files.add(file));
	}
}

/**
 * The new texts of the patterns that name renamed templates. A pattern whose new text the list holds
 * already keeps its text, so that no pattern stands twice.
 */
function renamedPatterns(
	patterns: readonly string[],
	kept: ReadonlySet<string>
): ReadonlyMap<string, string> {
	const texts = new Set(patterns);
	const renamed = new Map<string, string>();
	for (const pattern of patterns) {
		const text = withSlidesEnding(pattern);
		if (!kept.has(pattern) && !texts.has(text)) {
			renamed.set(pattern, text);
			texts.add(text);
		}
	}
	return renamed;
}

/**
 * The renames of the slide files, and of the template files inside the deck folder with the
 * patterns that name them. A single slide file takes the name of the settings file in its folder,
 * as in `talk.drawslides.xml` for `talk.drawslides.jsonc`. A template file outside the deck folder may serve other decks, so it
 * keeps its name, and so does its pattern. A template inside the folder that another settings file
 * names keeps its name as well, with a warning.
 */
function planRenames(
	source: Deck,
	target: Deck,
	extensionRoot: string,
	slides: { readonly location: string; readonly files: readonly string[] },
	claimedTemplates: readonly string[],
	setting: unknown
): Renaming {
	const templates = claimedTemplates.filter((file) =>
		isAtOrBelow(source.folder, file)
	);
	const patterns = new Map(
		(Array.isArray(setting) ? setting : [])
			.filter((pattern): pattern is string => typeof pattern === "string")
			.map((pattern): [string, string] => [
				pattern,
				settingPath(source.folder, pattern),
			])
			.filter(([, place]) => isAtOrBelow(source.folder, place))
	);
	const losing = new Map(
		templates.flatMap((file): [string, Deck][] => {
			const deck = deckThatLoses(file, extensionRoot);
			return deck === undefined ? [] : [[file, deck]];
		})
	);
	const kept = keptTemplates([...losing.keys()], templates, patterns);
	const isSingleFile = slides.files.includes(slides.location);
	const newPlace = (file: string): string =>
		isSingleFile && file === slides.location
			? path.join(path.dirname(file), target.name + DECK_SLIDES_ENDING)
			: withSlidesEnding(file);
	const files = [
		...slides.files,
		...templates.filter((file) => !kept.files.has(file)),
	];
	const keptNames = [...kept.files].map((file) =>
		pathFrom(source.folder, file)
	);
	const losingFiles = [
		...new Set([...losing.values()].map(({ settingsFile }) => settingsFile)),
	];
	return {
		warnings:
			keptNames.length === 0
				? []
				: [
						`${keptNames.join(", ")} keep${
							keptNames.length === 1 ? "s its name" : " their names"
						}, because ${losingFiles.join(", ")} name${
							losingFiles.length === 1 ? "s" : ""
						} the templates of the folder as well`,
				  ],
		renames: files
			.map((from) => ({ from, to: newPlace(from) }))
			.filter(({ from, to }) => from !== to),
		slides: isSingleFile ? newPlace(slides.location) : slides.location,
		patterns: renamedPatterns([...patterns.keys()], kept.patterns),
	};
}

/** Whether a pattern of the templates matches a file, both as absolute paths. */
function isMatchedBy(patterns: readonly string[], file: string): boolean {
	return patterns.some(
		(pattern) =>
			path.dirname(pattern) === path.dirname(file) &&
			templateNameMatcher(path.basename(pattern)).test(
				path.basename(file)
			)
	);
}

/** Raises `DeckError` when a place that the move writes exists, or when two drawings would take one name. */
function requireFreePlaces(
	target: Deck,
	renames: readonly DrawingRename[]
): void {
	const places = [target.settingsFile, ...renames.map(({ to }) => to)];
	const existing = places.filter(isPresent);
	if (existing.length > 0) {
		throw new DeckError(
			`nothing is moved, because ${existing.join(", ")} exist${
				existing.length === 1 ? "s" : ""
			} already`
		);
	}
	const twice = places.find(
		(place, index) => places.indexOf(place) !== index
	);
	if (twice !== undefined) {
		throw new DeckError(
			`nothing is moved, because ${renames
				.filter(({ to }) => to === twice)
				.map(({ from }) => from)
				.join(" and ")} would both be named ${twice}`
		);
	}
}

/**
 * What the move of a folder deck writes. Raises `DeckError` with the reason for a folder without a
 * presentation, for one that a settings file describes already, for a `package.json` or a
 * `.vscode/settings.json` that does not read, and for a place that exists already.
 */
export function planDeckFileMove(options: DeckFileMoveOptions): DeckFileMove {
	const { extensionRoot } = options;
	const folder = path.resolve(options.folder);
	if (!isFolder(folder)) {
		throw new DeckError(`${folder} is no folder of a presentation`);
	}
	const source = folderDeck(folder);
	const facts = deckOptions(source);
	const { location } = findDeckSlides(source, facts);
	const slideFiles = deckSlideFiles(source, facts);
	const owner = deckOfDrawing(slideFiles[0], extensionRoot);
	if (owner?.kind === DeckKind.FILE && isFile(owner.settingsFile)) {
		throw new DeckError(
			`${slideFiles[0]} belongs to the presentation of ${owner.settingsFile} already`
		);
	}
	const target = targetDeck(folder, options.name);
	const settings = readDeckSettings(folder);
	const settingsFile = path.join(folder, DECK_SETTINGS);
	const settingsSource = isFile(settingsFile)
		? readSettingsText(settingsFile)
		: "{\n}\n";
	const words = readWordLines(folder);
	const textWith = (
		slides: string,
		patterns: ReadonlyMap<string, string>
	): string =>
		movedSettingsText(
			settingsSource,
			{
				title: facts.title ?? source.name,
				slides: pathFrom(folder, slides),
				words,
			},
			{
				isMoved: (key) => MOVED_SETTINGS.has(key),
				replacements: new Map([[TEMPLATES, patterns]]),
			}
		);
	const claimedWith = (text: string): string[] =>
		claimedDrawings(
			target,
			extensionRoot,
			readDeckFile(target.settingsFile, text)
		);
	const plainText = textWith(location, NO_PATTERNS);
	const drawings = claimedWith(plainText);
	const {
		renames,
		slides,
		patterns,
		warnings: renameWarnings,
	} = options.isRenamed
		? planRenames(
				source,
				target,
				extensionRoot,
				{ location, files: slideFiles },
				drawings.filter((file) => !slideFiles.includes(file)),
				settings[TEMPLATES]
		  )
		: {
				renames: [],
				slides: location,
				patterns: NO_PATTERNS,
				warnings: [],
		  };
	requireFreePlaces(target, renames);
	const settingsText = textWith(slides, patterns);
	const newPatterns = deckFileTemplatePatterns(
		target,
		readDeckFile(target.settingsFile, settingsText),
		extensionRoot
	);
	const lost = renames.find(
		({ from, to }) =>
			!slideFiles.includes(from) && !isMatchedBy(newPatterns, to)
	);
	if (lost !== undefined) {
		throw new DeckError(
			`the patterns of ${TEMPLATES} in ${settingsFile} match ${lost.from} and would not match ${lost.to}, so end the pattern in ${SUFFIX}, or move the presentation without the renames`
		);
	}
	const keys = Object.keys(settings);
	return {
		source,
		target,
		slides: pathFrom(folder, slides),
		wordCount: words.filter(({ word }) => word !== undefined).length,
		settingsText,
		drawings,
		renames,
		movedSettings: keys.filter((key) => MOVED_SETTINGS.has(key)),
		settingsLeft: keys.filter((key) => !MOVED_SETTINGS.has(key)),
		commentsLeft: commentsLeft(settingsSource, (key) =>
			MOVED_SETTINGS.has(key)
		),
		warnings: [
			...claimedWith(settingsText)
				.filter((file) => !drawings.includes(file))
				.map(
					(file) =>
						`${file} matches the new patterns of ${TEMPLATES}, so it is a template of the presentation from now on`
				),
			...renameWarnings,
			...neighborWarnings(target),
			...scriptWarnings(folder, renames),
		],
	};
}

/** Whether a slide file or a template may be named like the file, which a rename gives the ending `.drawslides.xml`. */
function isRenamable(file: string): boolean {
	return withSlidesEnding(file) !== file;
}

/**
 * The drawings below the deck folder that stay with the folder and its settings, such as a figure
 * beside the slides or a picture that the editor opens as a drawing. In a folder without
 * `package.json`, the settings alone hold them, for a window of VS Code opened at the folder.
 */
function drawingsLeft(move: DeckFileMove, extensionRoot: string): string[] {
	const hasSettings = isPresent(path.join(move.source.folder, DECK_SETTINGS));
	const drawingsBelow = (folder: string): string[] =>
		fs.readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
			const place = path.join(folder, entry.name);
			if (entry.name.startsWith(".")) {
				return [];
			}
			if (entry.isDirectory()) {
				return SKIPPED_FOLDERS.includes(entry.name)
					? []
					: drawingsBelow(place);
			}
			return isRenamable(entry.name) ||
				PICTURE_ENDINGS.some((ending) => entry.name.endsWith(ending))
				? [place]
				: [];
		});
	return drawingsBelow(move.source.folder)
		.filter((file) => {
			const deck = deckOfDrawing(file, extensionRoot);
			return deck === undefined
				? hasSettings
				: deck.key === move.source.key;
		})
		.sort();
}

/** The reason why a key stays in `.vscode/settings.json`. */
function reasonLeft(key: string): string {
	switch (key) {
		case LOADS_SLIDES:
			return "the drawings of a presentation with a settings file need no such setting";
		case RETIRED_COLOR_SETTING:
			return "the command Import Colors from TeX writes the colors of its files into the settings file";
		default:
			return "a settings file of a presentation holds no such setting, and VS Code reads it in a window of the folder";
	}
}

/** The line that says what the user may delete of `.vscode/settings.json`, when no drawing needs the file. */
function settingsDeletionLine(move: DeckFileMove): string {
	const others = move.settingsLeft.filter((key) => key !== LOADS_SLIDES);
	const unneeded = [
		...move.movedSettings,
		...move.settingsLeft.filter((key) => key === LOADS_SLIDES),
	];
	if (others.length > 0) {
		return unneeded.length > 0
			? `${unneeded.join(
					", "
			  )} may be deleted from ${DECK_SETTINGS}, because the presentation reads its settings file`
			: `${DECK_SETTINGS} holds no setting of the presentation`;
	}
	const { commentsLeft: comments } = move;
	return comments.length === 0
		? `${DECK_SETTINGS} may be deleted, because the settings file holds every setting that the presentation needs`
		: `${DECK_SETTINGS} may be deleted after you copy what you need of its comments. The settings file holds every setting that the presentation needs, and it does not hold ${
				comments.length === 1
					? "this comment"
					: `these ${comments.length} comments`
		  }: ${comments
				.map((comment) => comment.replace(/\s*\r?\n\s*/g, " "))
				.join(" ")}`;
}

/** The lines that say what the user may delete after the move. */
function deletionLines(
	move: DeckFileMove,
	left: readonly string[]
): string[] {
	const { folder } = move.source;
	const has = (name: string) => isPresent(path.join(folder, name));
	const list = (names: readonly string[]) => names.join(", ");
	const oldFiles = FOLDER_DECK_FILES.filter(has);
	const buildLines = has("build")
		? [
				`the files in build/ beside build/${move.target.name}/ come from the builds before the move and may be deleted`,
		  ]
		: [];
	if (left.length > 0) {
		const isOne = left.length === 1;
		const pronoun = isOne ? "it" : "them";
		return [
			`${list(left.map((file) => pathFrom(folder, file)))} ${
				isOne ? "is no slide file and no template" : "are no slides and no templates"
			} of ${path.basename(move.target.settingsFile)}, so ${
				isOne ? "it takes its" : "they take their"
			} settings from the folder as before. Keep ${list(
				oldFiles
			)} for ${pronoun}${
				left.every(isRenamable)
					? `, or name ${pronoun} in ${TEMPLATES} of the settings file`
					: ""
			}.`,
			...buildLines,
		];
	}
	return [
		...(has(DECK_SETTINGS) ? [settingsDeletionLine(move)] : []),
		...(has(WORDS_FILE)
			? [
					`${WORDS_FILE} may be deleted, because the key words of the settings file holds its words`,
			  ]
			: []),
		...(has(PACKAGE)
			? [
					`${[PACKAGE, DECK_LAUNCHER]
						.filter(has)
						.join(
							" and "
						)} may be deleted when you run no script of ${PACKAGE}. The scripts build the presentation with its settings file, and the key config no longer counts.`,
			  ]
			: []),
		...buildLines,
	];
}

/** What a move wrote and what stays, one line each. */
function reportLines(move: DeckFileMove, extensionRoot: string): string[] {
	const { folder } = move.source;
	const content = [
		"the title",
		`the slides ${move.slides}`,
		...(move.wordCount > 0 ? [`${move.wordCount} words`] : []),
		...move.movedSettings,
	];
	return [
		`${move.target.settingsFile} written with ${content.join(", ")}`,
		...move.renames.map(
			({ from, to }) =>
				`${pathFrom(folder, from)} renamed to ${pathFrom(folder, to)}`
		),
		...move.settingsLeft.map(
			(key) => `${key} stays in ${DECK_SETTINGS}: ${reasonLeft(key)}`
		),
		...deletionLines(move, drawingsLeft(move, extensionRoot)),
	];
}

/** Undoes the renames, and returns those that the disk does not take back. */
function undoRenames(renames: readonly DrawingRename[]): DrawingRename[] {
	return [...renames].reverse().filter(({ from, to }) => {
		try {
			fs.renameSync(to, from);
			return false;
		} catch {
			return true;
		}
	});
}

/**
 * Moves a folder deck to a settings file, and returns what was written, what stays and what the
 * user may delete. Raises `DeckError` before anything is written for each reason of
 * `planDeckFileMove`, and after the renames are undone when the disk does not take the move.
 */
export function moveToDeckFile(options: DeckFileMoveOptions): SetUpResult {
	const move = planDeckFileMove(options);
	const done = new Array<DrawingRename>();
	try {
		for (const rename of move.renames) {
			if (isPresent(rename.to)) {
				throw new DeckError(`${rename.to} exists already`);
			}
			fs.renameSync(rename.from, rename.to);
			done.push(rename);
		}
		writeNewFiles([
			{ file: move.target.settingsFile, text: move.settingsText },
		]);
	} catch (error) {
		const stuck = undoRenames(done);
		throw new DeckError(
			`the move stopped: ${failureText(error)}. ${
				stuck.length === 0
					? "The presentation is as it was before the move."
					: `These drawings keep their new names, because the disk does not rename them back: ${stuck
							.map(({ to }) => to)
							.join(", ")}`
			}`
		);
	}
	return {
		lines: reportLines(move, options.extensionRoot),
		warnings: move.warnings,
	};
}
