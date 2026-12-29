/**
 * The deck as a folder of section files, and the names that carry its order.
 *
 * One file per slide makes too many files and one file for the whole deck makes the draw.io
 * editor slow, so the deck is one file per section under `sections/`:
 *
 *     sections/3-uncertain-co-design.drawio.xml
 *              │ └── the section's name, for a reader
 *              └── the section number, which orders the files
 *
 *     a page of that file named   point-wise-probability-2
 *                                 │                     └── the step of the slide
 *                                 └── the name of the slide
 *
 * The pages present in the order of the files, and inside a file in the order of its pages, which
 * is the order of the page tabs in draw.io. Nobody numbers a slide by hand: the build counts
 * them. Pages that follow one another under one name are one slide shown in steps, which is how a
 * slide makes something appear or disappear, so they get one number and the number the audience
 * sees does not move while the slide builds.
 *
 *     page name                   slide number
 *     title-slide-1               1
 *     point-wise-probability-1    2
 *     point-wise-probability-2    2
 *     composition-1               3
 *
 * A name that comes back after another slide starts a new slide with a new number, because a
 * number that goes back down would confuse an audience, and `repeatedNames` reports it.
 * `stepProblems` reports a slide whose steps do not run 1, 2, 3. A name that ends in no
 * `-<step>` is step 1.
 *
 * A page whose name ends in `-hide`, such as `reset-metrics-example-1-hide`, stays in its file
 * and out of the deck: `shownPages` leaves it out before the slides are counted, so it takes no
 * number.
 *
 * A section file whose name contains `backup-slides`, such as `7-backup-slides.drawio.xml`, holds
 * backup slides, kept for questions after the talk. In any file, a shown page whose slide name
 * contains `backup-slides`, such as `section-backup-slides-1`, starts the backup slides, which run
 * to the end of its file, so a deck in one file marks them as well. They go on with the numbers,
 * so each still has a number of its own to ask for, and `mainTotal` leaves them out of the total,
 * so the total is the length of the talk. On a backup slide the build writes the total with the backup
 * slides after it: a deck of 40 slides and then 14 backup slides shows 20/40 on a slide of the
 * talk, and 41/40-54 to 54/40-54 on the backup slides.
 *
 * The functions below that split, hide, number and title the pages run the rules of
 * `slide-name-rules.js` of the plugins of the editor, which the editor runs as well, so that the
 * editor and the build number a slide alike.
 *
 * A file of the deck may take the ending `.drawslides.xml` in place of `.drawio.xml`, and the
 * section files of one folder take one ending.
 *
 * A deck without `sections/` is read from one multi-page file, `slides.drawio.xml`, as one
 * section. The key `config` of the deck's `package.json` names another slides folder or file, and
 * holds the title of the deck, as `readDeckConfig` says. A deck with a settings file names its slides
 * there, as `deckReference.ts` says.
 */
import * as fs from "fs";
import * as path from "path";
import { DeckError } from "./deckError";
import { nameRules } from "./slideNameRules";
import { readTextFile, unescapeHtml } from "./textFormats";

/** The ending of the slide files that the set-up of a deck folder writes. */
export const SUFFIX = ".drawio.xml";
/** The ending that a draw.io file of slides alone takes, which the slides of a settings file have by default. */
export const DECK_SLIDES_ENDING = ".drawslides.xml";
/** The endings of the slide files, which the build and the editor read alike. */
export const SLIDE_FILE_ENDINGS: readonly string[] = [
	DECK_SLIDES_ENDING,
	SUFFIX,
];
const FILE_NAME = /^(\d+)-(.+)$/;
/**
 * The start tag of a page of a draw.io file without its end, read up to its end outside the
 * quoted values, so that an empty page never takes the page after it.
 */
const START_TAG_SOURCE = String.raw`<diagram\s(?:[^>"'/]|"[^"]*"|'[^']*'|\/(?!>))*`;
/**
 * A page of a draw.io file: an element `<diagram>` with its content, or a self-closing
 * `<diagram …/>`, which draw.io writes for a page without content.
 */
export const DIAGRAM = new RegExp(
	String.raw`${START_TAG_SOURCE}(?:\/>|>[\s\S]*?<\/diagram>)`,
	"g"
);
export const PAGE_NAME = /name="([^"]*)"/;
const START_TAG = new RegExp(`^${START_TAG_SOURCE}`);
const PAGE_NAME_ATTRIBUTE = /\sname="([^"]*)"/;
const PAGE_ID = /\sid="([^"]*)"/;

/**
 * The name and the id of a page that `DIAGRAM` found, from the start tag of its `<diagram>`, with
 * the entities of their values read, each undefined when the tag lacks it.
 */
export function pageAttributes(diagram: string): {
	name: string | undefined;
	id: string | undefined;
} {
	const start = START_TAG.exec(diagram)?.[0] ?? "";
	const name = PAGE_NAME_ATTRIBUTE.exec(start);
	const id = PAGE_ID.exec(start);
	return {
		name: name ? unescapeHtml(name[1]) : undefined,
		id: id ? unescapeHtml(id[1]) : undefined,
	};
}

/** The slides folder of a deck when neither the command line nor its configuration names another. */
export const SLIDES_DIR = "sections";
/** The multi-page file of a deck when neither the command line nor its configuration names another. */
export const SINGLE_FILE = "slides.drawio.xml";
export const PACKAGE = "package.json";
/** The words beside the slides of a deck that the language check accepts, one per line. */
export const WORDS_FILE = "language-check-words.txt";
/** The keys of `config` in `package.json` of a deck, each the long option of the command line of the same name. */
export const CONFIG_KEYS = ["title", "slides-dir", "deck"] as const;
export type ConfigKey = typeof CONFIG_KEYS[number];
/** A key that a deck no longer holds, with the place of what it held. */
const RETIRED_KEYS: Readonly<Record<string, string>> = {
	palette:
		"the setting drawSlidesCode.colors of .vscode/settings.json, which the command Import Colors from TeX writes from a TeX file",
};
const DEFAULTS: Readonly<Partial<Record<ConfigKey, string>>> = {
	"slides-dir": SLIDES_DIR,
	deck: SINGLE_FILE,
};

/** One page of one section file. */
export interface DeckPage {
	readonly section: number;
	readonly sectionName: string;
	/** The place of the page among the pages of its file, from 0. */
	readonly position: number;
	/** The id of the page in its file, which draw.io keeps through a rename, or undefined without one. */
	readonly id: string | undefined;
	readonly pageName: string;
	/** The name of the slide that the page shows a step of. */
	readonly name: string;
	readonly step: number;
	/** The text of the page, from `<diagram` to `</diagram>`. */
	readonly diagram: string;
	readonly source: string;
}

/** The facts of a deck that `config` of its `package.json` gives, each key optional. */
export type DeckConfig = Readonly<Partial<Record<ConfigKey, string>>>;

/** One numbered slide: its number, its name, and its pages, by their index in the deck. */
export interface Slide {
	readonly number: number;
	readonly name: string;
	readonly isBackup: boolean;
	readonly pages: readonly number[];
}

/** One section file in the deck, with its slides in order. */
export interface Section {
	readonly number: number;
	readonly name: string;
	readonly isBackup: boolean;
	readonly slides: readonly Slide[];
}

/** The slide numbers of the pages, by their index, and the total with the backup slides. */
export interface SlideNumbers {
	readonly numbers: readonly number[];
	readonly total: number;
}

/** A step problem: the slide, its name and the steps it has in page order. */
export interface StepProblem {
	readonly number: number;
	readonly name: string;
	readonly steps: readonly number[];
}

/** A page name's slide name and its step, which is the trailing number when there is one. */
export function splitStep(pageName: string): { name: string; step: number } {
	return nameRules.splitStep(pageName);
}

/**
 * Whether each shown page of the deck is a backup slide: its section file's name contains
 * `backup-slides`, or the slide name of the page or of a page before it in its file does.
 */
export function backupPages(pages: readonly DeckPage[]): boolean[] {
	return nameRules.backupFlags(
		pages.map((page) => `${page.section}-${page.sectionName}`),
		pages.map((page) => page.name)
	);
}

/**
 * The pages of the text of one file as pages of the given section, in the order of their tabs,
 * each with the name and the id of the start tag of its `<diagram>`.
 */
export function readPagesOfText(
	text: string,
	section: number,
	sectionName: string,
	source: string
): DeckPage[] {
	return (text.match(DIAGRAM) ?? []).map((diagram, position) => {
		const { name, id } = pageAttributes(diagram);
		const pageName = name ?? "slide-1";
		return {
			section,
			sectionName,
			position,
			id,
			pageName,
			...splitStep(pageName),
			diagram,
			source,
		};
	});
}

/**
 * The text of a file that a reader of the deck takes in place of the file on disk, such as the
 * text of a document with unsaved changes, or undefined to read the disk.
 */
export type TextOf = (file: string) => string | undefined;

function readPages(
	file: string,
	section: number,
	sectionName: string,
	textOf?: TextOf
): DeckPage[] {
	const text = textOf?.(file) ?? readTextFile(file);
	return readPagesOfText(text, section, sectionName, file);
}

/** The ending of `SLIDE_FILE_ENDINGS` that the name of a file has, or undefined for another file. */
export function slideFileEnding(name: string): string | undefined {
	return SLIDE_FILE_ENDINGS.find((ending) => name.endsWith(ending));
}

/** The section number and the section name that the name of a section file starts with. */
function sectionOfFile(file: string): { section: number; sectionName: string } {
	const name = path.basename(file);
	const base = name.slice(
		0,
		name.length - (slideFileEnding(name) ?? "").length
	);
	const match = FILE_NAME.exec(base);
	if (!match) {
		throw new DeckError(
			`${path.basename(file)} does not start with its section number`
		);
	}
	return { section: parseInt(match[1], 10), sectionName: match[2] };
}

/** The pages of one section file, in the order the deck presents them. */
export function readSectionFile(file: string): DeckPage[] {
	const { section, sectionName } = sectionOfFile(file);
	return readPages(file, section, sectionName);
}

/**
 * The names of files in the order of the section numbers that start them, so that `10-…` comes
 * after `2-…`, and in the order of the names for one number. A name without a section number
 * comes last.
 */
export function inSectionOrder(names: readonly string[]): string[] {
	const numberOf = (name: string) => {
		const match = FILE_NAME.exec(path.basename(name));
		return match ? parseInt(match[1], 10) : Infinity;
	};
	const order = (first: number | string, second: number | string) =>
		first < second ? -1 : first > second ? 1 : 0;
	return [...names].sort(
		(first, second) =>
			order(numberOf(first), numberOf(second)) || order(first, second)
	);
}

/** The section of the pages of a deck of one file. */
const SINGLE_SECTION = { section: 1, sectionName: "slides" } as const;

/** The pages of a deck of one file, numbered as one section. */
export function readSingleFile(file: string): DeckPage[] {
	return readPages(file, SINGLE_SECTION.section, SINGLE_SECTION.sectionName);
}

/**
 * The key `config` of the `package.json` of a deck, or an empty configuration without the file.
 * The key holds the facts of the deck that its commands share, so that each is written once:
 * `{"title": "My talk", "slides-dir": "parts", "deck": "talk.drawio.xml"}`, each key optional. A
 * relative path is read from the deck folder.
 */
export function readDeckConfig(folder: string): DeckConfig {
	const file = path.join(folder, PACKAGE);
	if (!isFile(file)) {
		return {};
	}
	let parsed: unknown;
	try {
		parsed = JSON.parse(fs.readFileSync(file, "utf8"));
	} catch (error) {
		throw new DeckError(
			`${file} does not read as a JSON object: ${
				(error as Error).message
			}`
		);
	}
	if (!isPlainObject(parsed)) {
		throw new DeckError(
			`${file} does not read as a JSON object: it holds ${JSON.stringify(
				parsed
			)}`
		);
	}
	const config = parsed.config === undefined ? {} : parsed.config;
	if (!isPlainObject(config)) {
		throw new DeckError(
			`the key config of ${file} holds ${JSON.stringify(
				config
			)}, where an object was expected`
		);
	}
	for (const [key, value] of Object.entries(config)) {
		if (Object.prototype.hasOwnProperty.call(RETIRED_KEYS, key)) {
			throw new DeckError(
				`config.${key} of ${file} has moved to ${RETIRED_KEYS[key]}`
			);
		}
		if (!(CONFIG_KEYS as readonly string[]).includes(key)) {
			throw new DeckError(
				`the key config of ${file} holds ${JSON.stringify(
					key
				)}, which is none of ${CONFIG_KEYS.join(", ")}`
			);
		}
		if (typeof value !== "string") {
			throw new DeckError(
				`config.${key} of ${file} holds ${JSON.stringify(
					value
				)}, where a text was expected`
			);
		}
	}
	return config as DeckConfig;
}

/**
 * The key `config` of the `package.json` of a deck as `readDeckConfig` reads it, or an empty
 * configuration when the file does not read as one, for a look at a folder that stops on no error.
 */
export function readDeckConfigOrDefaults(folder: string): DeckConfig {
	try {
		return readDeckConfig(folder);
	} catch (error) {
		if (error instanceof DeckError) {
			return {};
		}
		throw error;
	}
}

/**
 * The value of a key of `config`: the one given on the command line, or else the one of the
 * configuration, or else the default, which `title` lacks. An empty text counts as none.
 */
export function configSetting(
	key: ConfigKey,
	given: string | undefined,
	config: DeckConfig
): string | undefined {
	return given || config[key] || DEFAULTS[key] || undefined;
}

/** Where a deck reads its pages from: its slides folder, or else its multi-page file. */
export interface SlidesLocation {
	readonly location: string;
	readonly isFolder: boolean;
}

/**
 * The slides folder of a deck when it exists, or else its multi-page file when that exists, or
 * undefined when the deck holds neither.
 */
export function findSlidesLocation(
	folder: string,
	slidesDir: string,
	single: string
): SlidesLocation | undefined {
	const sections = path.join(folder, slidesDir);
	if (isFolder(sections)) {
		return { location: sections, isFolder: true };
	}
	const file = path.join(folder, single);
	return isFile(file) ? { location: file, isFolder: false } : undefined;
}

/**
 * The slides location of the deck folder as `config` of its `package.json` names it, or as the
 * defaults give it, or undefined when the folder holds neither.
 */
export function deckSlidesLocation(folder: string): SlidesLocation | undefined {
	const config = readDeckConfigOrDefaults(folder);
	return findSlidesLocation(
		folder,
		configSetting("slides-dir", undefined, config)!,
		configSetting("deck", undefined, config)!
	);
}

/**
 * Whether a file of a slides folder is a section file by its name: a slide file that is no hidden
 * file.
 */
export function isSectionFileName(name: string): boolean {
	return slideFileEnding(name) !== undefined && !name.startsWith(".");
}

/**
 * The names of the section files of a slides folder, in the order of their section numbers. Raises
 * `DeckError` for a folder whose section files have both endings, which most likely holds one
 * section twice.
 */
export function sectionFileNames(folder: string): string[] {
	const names = inSectionOrder(
		fs.readdirSync(folder).filter(isSectionFileName)
	);
	const [first, second] = SLIDE_FILE_ENDINGS.map((ending) =>
		names.find((name) => name.endsWith(ending))
	);
	if (first !== undefined && second !== undefined) {
		throw new DeckError(
			`${first} and ${second} have two endings, and the section files of one folder take one ending`
		);
	}
	return names;
}

/** The files that hold the pages of a location: its section files, which may be none, or its one file. */
export function locationFiles(location: SlidesLocation): string[] {
	return location.isFolder
		? sectionFileNames(location.location).map((name) =>
				path.join(location.location, name)
		  )
		: [location.location];
}

/**
 * The files that hold the pages of the deck, the section files before a single file, as the
 * build reads them. Raises `DeckError` for a deck that holds neither.
 */
export function slideFiles(
	deck: string,
	slidesDir: string,
	single: string
): string[] {
	const found = findSlidesLocation(deck, slidesDir, single);
	if (found === undefined) {
		throw new DeckError(
			`${deck} holds no file ${slidesDir}/*${SUFFIX} and no ${single}`
		);
	}
	const files = locationFiles(found);
	if (files.length === 0) {
		throw new DeckError(`${found.location}/ holds no file *${SUFFIX}`);
	}
	return files;
}

/** One section file of a deck with its section and its pages, which may be none. */
export interface SectionFile {
	readonly file: string;
	readonly section: number;
	readonly sectionName: string;
	readonly pages: readonly DeckPage[];
}

/**
 * Every section file of the folder with its pages, in the order of the section numbers.
 * Two files of one section number would leave their order to chance, so they are refused.
 */
export function readSectionFiles(
	folder: string,
	textOf?: TextOf
): SectionFile[] {
	const owners = new Map<number, string>();
	const files = new Array<SectionFile>();
	for (const name of sectionFileNames(folder)) {
		const file = path.join(folder, name);
		const { section, sectionName } = sectionOfFile(file);
		const pages = readPages(file, section, sectionName, textOf);
		if (pages.length > 0) {
			const other = owners.get(section) ?? name;
			owners.set(section, other);
			if (other !== name) {
				throw new DeckError(
					`${other} and ${name} both carry the section number ${section}`
				);
			}
		}
		files.push({ file, section, sectionName, pages });
	}
	return files;
}

/**
 * The files from which a deck reads its pages, each with its pages: the section files of its
 * slides folder, or its multi-page file as one section. A text that `textOf` gives for a file
 * takes the place of the file on disk.
 */
export function readLocationFiles(
	location: SlidesLocation,
	textOf?: TextOf
): SectionFile[] {
	return location.isFolder
		? readSectionFiles(location.location, textOf)
		: [
				{
					file: location.location,
					...SINGLE_SECTION,
					pages: readPages(
						location.location,
						SINGLE_SECTION.section,
						SINGLE_SECTION.sectionName,
						textOf
					),
				},
		  ];
}

/** Every page of every section file, in the order the deck presents them. */
export function readSectionFolder(folder: string): DeckPage[] {
	return new Array<DeckPage>().concat(
		...readSectionFiles(folder).map((file) => file.pages)
	);
}

/** Whether the page is left out of the deck, its name ending in `-hide`. */
export function isHiddenPage(page: DeckPage): boolean {
	return nameRules.isHidden(page.pageName);
}

/** The pages that the deck presents, which are those whose name does not end in `-hide`. */
export function shownPages(pages: readonly DeckPage[]): DeckPage[] {
	return pages.filter((page) => !isHiddenPage(page));
}

/**
 * Whether each page starts a slide: its name differs from the page before it.
 * A slide whose steps run on into the next file stays one slide.
 */
export function slideStarts(pages: readonly DeckPage[]): boolean[] {
	return nameRules.slideStarts(pages.map((page) => page.name));
}

/** The slide number of each page, by its index, and the deck's total with the backup slides. */
export function numberSlides(pages: readonly DeckPage[]): SlideNumbers {
	return nameRules.numberSlides(pages.map((page) => page.name));
}

/** The number of slides that are no backup slides, which is the total the deck shows. */
export function mainTotal(pages: readonly DeckPage[]): number {
	return nameRules.mainTotal(numberSlides(pages).numbers, backupPages(pages));
}

/**
 * The sections of the deck, each with its slides, and each slide with its pages.
 * A slide whose steps run on into the next file is listed in the file where it starts.
 */
export function deckOutline(pages: readonly DeckPage[]): Section[] {
	const { numbers } = numberSlides(pages);
	const starts = slideStarts(pages);
	const backups = backupPages(pages);
	const sections = new Array<{
		number: number;
		name: string;
		isBackup: boolean;
		slides: Slide[];
	}>();
	let slide:
		| { number: number; name: string; isBackup: boolean; pages: number[] }
		| undefined;
	pages.forEach((page, index) => {
		if (
			sections.length === 0 ||
			sections[sections.length - 1].number !== page.section
		) {
			sections.push({
				number: page.section,
				name: page.sectionName,
				isBackup: nameRules.isBackupSection(page.sectionName),
				slides: [],
			});
		}
		if (starts[index]) {
			slide = {
				number: numbers[index],
				name: page.name,
				isBackup: backups[index],
				pages: [],
			};
			sections[sections.length - 1].slides.push(slide);
		}
		slide!.pages.push(index);
	});
	return sections.filter((section) => section.slides.length > 0);
}

/** The pages of a section, by their index in the deck. */
export function sectionPages(section: Section): number[] {
	return new Array<number>().concat(
		...section.slides.map((slide) => slide.pages)
	);
}

/**
 * A title read from a page name or a section name: `point-wise-probability` becomes
 * `Point wise probability`.
 */
export function titleOf(name: string): string {
	return nameRules.titleOf(name);
}

/**
 * The names that start a slide more than once, each with the slide numbers it starts, given the
 * shown pages of the deck.
 */
export function repeatedNames(
	pages: readonly DeckPage[]
): Map<string, number[]> {
	return new Map(
		nameRules
			.repeatedNames(pages.map((page) => page.name))
			.map(({ name, numbers }) => [name, numbers])
	);
}

/**
 * The slides whose steps do not run 1, 2, 3 in page order, each with the steps it has, given the
 * shown pages of the deck.
 */
export function stepProblems(pages: readonly DeckPage[]): StepProblem[] {
	return nameRules.stepProblems(
		pages.map((page) => page.name),
		pages.map((page) => page.step)
	);
}

/** The name of the file of a section. */
export function sectionFileName(section: number, name: string): string {
	return `${section}-${name}${SUFFIX}`;
}

/** A name from a title, without its footnote markers, of as many whole words as fit. */
export function slug(text: string, length = 48): string {
	const plain = unescapeHtml(text).replace(/\[\d+(?:\s*,\s*\d+)*\]/g, " ");
	let name = "";
	for (const word of plain.toLowerCase().match(/[A-Za-z0-9]+/g) ?? []) {
		const longer = name === "" ? word : `${name}-${word}`;
		if (longer.length > length && name !== "") {
			break;
		}
		name = longer.slice(0, length);
	}
	return name || "slide";
}

export function isFile(file: string): boolean {
	return fs.existsSync(file) && fs.statSync(file).isFile();
}

export function isFolder(folder: string): boolean {
	return fs.existsSync(folder) && fs.statSync(folder).isDirectory();
}

/** Whether a place is the folder or lies below it, both as absolute paths. */
export function isAtOrBelow(folder: string, place: string): boolean {
	const relative = path.relative(folder, place);
	return (
		!path.isAbsolute(relative) && relative.split(path.sep)[0] !== ".."
	);
}

export function isPlainObject(
	value: unknown
): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}
