/**
 * The deck as a folder of section files, or of slide files behind a main file, and the names that
 * carry its order.
 *
 * One file for the whole deck makes the draw.io editor slow to load and to merge a change from
 * outside, so a deck is one file per section under `sections/`, or one file per slide, as the end
 * of this header says:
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
 * A deck without `sections/` is read from one multi-page file, `slides.drawio.xml`, as one
 * section. The key `config` of the deck's `package.json` names another slides folder or file, and
 * holds the title of the deck, as `readDeckConfig` says.
 *
 * A deck may also keep one file per slide, behind a main file that orders the slides, and is then
 * read from the main file before the slides folder and the multi-page file:
 *
 *     slides.deck.txt                           the main file
 *     slides/point-wise-probability.drawio.xml  the slide file of the slide point-wise-probability
 *
 * The slide files lie in the folder of the name of the main file without `.deck.txt`, and the name
 * of each is its slide name. The main file holds one entry per line: a line `# <section name>`
 * starts a section, and every other line that is not blank names a slide, in the order of the
 * deck. A main file without headings holds one section, as a deck of one file does, and a main
 * file with headings starts with one. A slide file holds every page of its slide: its steps and
 * the hidden pages of its slide name, read from the page name without `-hide` and without the step.
 * Whether a slide is hidden stays in the names of its pages, so the main file orders the slides
 * and nothing else. A slide file reads as the pages of the section of its heading, so the
 * numbers, the backup slides and the outline follow the rules above, as `slideFileSections` says.
 */
import * as fs from "fs";
import * as path from "path";
import { DeckError } from "./deckError";
import { nameRules } from "./slideNameRules";
import { readTextFile, unescapeHtml } from "./textFormats";

export const SUFFIX = ".drawio.xml";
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
/** The main file of a deck of slide files when neither the command line nor its configuration names another. */
export const MAIN_FILE = "slides.deck.txt";
/** The end of the name of a main file, which the name of the folder of its slide files leaves out. */
export const MAIN_SUFFIX = ".deck.txt";
export const PACKAGE = "package.json";
/** The keys of `config` in `package.json` of a deck, each the long option of the command line of the same name. */
export const CONFIG_KEYS = ["title", "slides-dir", "deck", "main"] as const;
export type ConfigKey = typeof CONFIG_KEYS[number];
/** A key that a deck no longer holds, with the place of what it held. */
const RETIRED_KEYS: Readonly<Record<string, string>> = {
	palette:
		"the setting drawSlidesCode.colors of .vscode/settings.json, which the command Import Colors from TeX writes from a TeX file",
};
const DEFAULTS: Readonly<Partial<Record<ConfigKey, string>>> = {
	"slides-dir": SLIDES_DIR,
	deck: SINGLE_FILE,
	main: MAIN_FILE,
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

/** The section number and the section name that the name of a section file starts with. */
function sectionOfFile(file: string): { section: number; sectionName: string } {
	const base = path.basename(file).slice(0, -SUFFIX.length);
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

/**
 * The places from which a deck may read its pages, relative to the deck folder: its main file, its
 * slides folder and its multi-page file.
 */
export interface SlidesPlaces {
	readonly main: string;
	readonly slidesDir: string;
	readonly deck: string;
}

/** The places of the slides that `config` of a deck names, or else their defaults. */
export function configuredPlaces(config: DeckConfig): SlidesPlaces {
	return {
		main: configSetting("main", undefined, config)!,
		slidesDir: configSetting("slides-dir", undefined, config)!,
		deck: configSetting("deck", undefined, config)!,
	};
}

/** How a deck reads its pages from its slides location. */
export enum SlidesLocationKind {
	/** A main file that orders the slide files of the folder beside it. */
	MAIN_FILE = "main file",
	/** A folder of one file per section. */
	SECTION_FOLDER = "section folder",
	/** One multi-page file, read as one section. */
	SINGLE_FILE = "single file",
}

/** Where a deck reads its pages from: its main file, its slides folder or its multi-page file. */
export interface SlidesLocation {
	readonly location: string;
	readonly kind: SlidesLocationKind;
}

/**
 * The main file of a deck when it exists, or else its slides folder when that exists, or else its
 * multi-page file when that exists, or undefined when the deck holds none of them.
 */
export function findSlidesLocation(
	folder: string,
	places: SlidesPlaces
): SlidesLocation | undefined {
	const main = path.join(folder, places.main);
	if (isFile(main)) {
		return { location: main, kind: SlidesLocationKind.MAIN_FILE };
	}
	const sections = path.join(folder, places.slidesDir);
	if (isFolder(sections)) {
		return { location: sections, kind: SlidesLocationKind.SECTION_FOLDER };
	}
	const file = path.join(folder, places.deck);
	return isFile(file)
		? { location: file, kind: SlidesLocationKind.SINGLE_FILE }
		: undefined;
}

/** The text of the refusal of a deck folder that holds no place of its slides. */
export function noSlidesText(folder: string, places: SlidesPlaces): string {
	return `${folder} holds neither ${places.slidesDir}/ nor ${places.deck} nor ${places.main}. Run the command Set Up a Presentation in This Folder to start a presentation.`;
}

/**
 * The slides location of the deck folder as `config` of its `package.json` names it, or as the
 * defaults give it, or undefined when the folder holds none.
 */
export function deckSlidesLocation(folder: string): SlidesLocation | undefined {
	return findSlidesLocation(
		folder,
		configuredPlaces(readDeckConfigOrDefaults(folder))
	);
}

/**
 * Whether a file of a slides folder is a section file by its name: a draw.io file of the deck
 * that is no hidden file.
 */
export function isSectionFileName(name: string): boolean {
	return name.endsWith(SUFFIX) && !name.startsWith(".");
}

/**
 * The files that hold the pages of the deck, as the build reads them: the slide files that its
 * main file names, or else its section files, or else its multi-page file. Raises `DeckError` for
 * a deck that holds none of them, and for a deck of slide files that the reading refuses.
 */
export function slideFiles(deck: string, places: SlidesPlaces): string[] {
	const found = findSlidesLocation(deck, places);
	if (found === undefined) {
		throw new DeckError(
			`${deck} holds no ${places.main}, no file ${places.slidesDir}/*${SUFFIX} and no ${places.deck}`
		);
	}
	if (found.kind === SlidesLocationKind.SINGLE_FILE) {
		return [found.location];
	}
	if (found.kind === SlidesLocationKind.MAIN_FILE) {
		return readSlideFileSections(found.location).map(
			(slideFile) => slideFile.file
		);
	}
	const files = inSectionOrder(
		fs.readdirSync(found.location).filter(isSectionFileName)
	).map((name) => path.join(found.location, name));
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
	for (const name of inSectionOrder(fs.readdirSync(folder))) {
		if (!isSectionFileName(name)) {
			continue;
		}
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
 * The files from which a deck reads its pages, each with its pages: the slide files that its main
 * file names, each with the section of its heading, the section files of its slides folder, or
 * its multi-page file as one section. A text that `textOf` gives for a file takes the place of the
 * file on disk.
 */
export function readLocationFiles(
	location: SlidesLocation,
	textOf?: TextOf
): SectionFile[] {
	switch (location.kind) {
		case SlidesLocationKind.MAIN_FILE:
			return readSlideFileSections(location.location, textOf);
		case SlidesLocationKind.SECTION_FOLDER:
			return readSectionFiles(location.location, textOf);
		case SlidesLocationKind.SINGLE_FILE:
			return [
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
}

/** The slides of a deck of slide files in order, under the section headings of its main file. */
export interface MainFile {
	readonly sections: readonly MainFileSection[];
}

/**
 * A section of a main file: the name of its heading, or undefined for the one section of a main
 * file without headings, and the names of its slides in order.
 */
export interface MainFileSection {
	readonly heading: string | undefined;
	readonly slides: readonly string[];
}

/** The mark at the start of a line of a main file that makes the line a section heading. */
const HEADING_MARK = "#";

/** The characters that a file name cannot hold on every system that keeps a deck. */
const FORBIDDEN_FILE_CHARACTERS = /[\/\\:*?"<>|\u0000-\u001f\u007f]/;
/** The names that Windows keeps for its devices, with or without an ending. */
const DEVICE_NAMES = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$/i;
/** The most bytes of a file name on the common file systems. */
const FILE_NAME_BYTES = 255;

/**
 * Why the name, of a slide or of a section, cannot be the name of a file of the deck on every
 * system and stay the same through a main file, or undefined when it can.
 */
export function fileNameProblem(name: string): string | undefined {
	const forbidden = FORBIDDEN_FILE_CHARACTERS.exec(name);
	if (name === "") {
		return "is empty";
	}
	if (name !== name.trim()) {
		return "starts or ends with a space, which a line of the main file drops";
	}
	if (name.startsWith(HEADING_MARK)) {
		return `starts with ${HEADING_MARK}, which makes a line of the main file a heading`;
	}
	if (name.startsWith(".")) {
		return "starts with a dot, which makes the file hidden";
	}
	if (forbidden !== null) {
		return `holds the character ${JSON.stringify(
			forbidden[0]
		)}, which a file name cannot hold on every system`;
	}
	if (name.endsWith(".")) {
		return "ends with a dot, which Windows drops from a file name";
	}
	if (DEVICE_NAMES.test(name)) {
		return "is a name that Windows keeps for a device";
	}
	if (Buffer.byteLength(name + SUFFIX, "utf8") > FILE_NAME_BYTES) {
		return `is longer than a file name of ${FILE_NAME_BYTES} bytes allows`;
	}
	return undefined;
}

/**
 * Raises `DeckError` when two of the names differ only in case, since a file system that ignores
 * case holds one file for both. `place` says where each name stands, for the message.
 */
export function refuseNamesOfOneCase(
	names: readonly string[],
	place: (name: string) => string
): void {
	const byCase = new Map<string, string>();
	for (const name of names) {
		const other = byCase.get(name.toLowerCase());
		if (other !== undefined && other !== name) {
			throw new DeckError(
				`the slide names ${other}, ${place(other)}, and ${name}, ${place(
					name
				)}, differ only in case, and a file system that ignores case holds one file for both`
			);
		}
		byCase.set(name.toLowerCase(), name);
	}
}

/**
 * The sections and the slides of the text of a main file, named `label` in the messages. Raises
 * `DeckError` for a slide that comes before the first heading of a main file with headings, a
 * slide or a section named twice, a name that cannot be the name of a file, and two slide names
 * that differ only in case.
 */
export function parseMainFile(text: string, label: string): MainFile {
	const sections = new Array<{ heading: string | undefined; slides: string[] }>();
	const slideLines = new Map<string, number>();
	const headingLines = new Map<string, number>();
	const refuseName = (name: string, kind: string, line: number) => {
		const problem = fileNameProblem(name);
		if (problem !== undefined) {
			throw new DeckError(
				`${label}, line ${line}: the ${kind} name ${JSON.stringify(
					name
				)} ${problem}`
			);
		}
	};
	text.split(/\r\n?|\n/).forEach((rawLine, index) => {
		const entry = rawLine.trim();
		const line = index + 1;
		if (entry === "") {
			return;
		}
		if (entry.startsWith(HEADING_MARK)) {
			const heading = entry.slice(HEADING_MARK.length).trim();
			const headless = sections.find(
				(section) => section.heading === undefined
			);
			if (headless !== undefined) {
				throw new DeckError(
					`${label}, line ${slideLines.get(
						headless.slides[0]
					)}: the slide ${
						headless.slides[0]
					} comes before the first section heading, on line ${line}`
				);
			}
			refuseName(heading, "section", line);
			const before = headingLines.get(heading);
			if (before !== undefined) {
				throw new DeckError(
					`${label} names the section ${heading} on the lines ${before} and ${line}`
				);
			}
			headingLines.set(heading, line);
			sections.push({ heading, slides: [] });
			return;
		}
		refuseName(entry, "slide", line);
		const before = slideLines.get(entry);
		if (before !== undefined) {
			throw new DeckError(
				`${label} names the slide ${entry} on the lines ${before} and ${line}`
			);
		}
		slideLines.set(entry, line);
		if (sections.length === 0) {
			sections.push({ heading: undefined, slides: [] });
		}
		sections[sections.length - 1].slides.push(entry);
	});
	refuseNamesOfOneCase(
		[...slideLines.keys()],
		(name) => `on line ${slideLines.get(name)} of ${label}`
	);
	return { sections };
}

/** The text of a main file: each heading on a line of its own, its slides after it, and a blank line before each other heading. */
export function mainFileText(main: MainFile): string {
	return main.sections
		.map(
			(section) =>
				[
					...(section.heading === undefined
						? []
						: [`${HEADING_MARK} ${section.heading}`]),
					...section.slides,
				].join("\n") + "\n"
		)
		.join("\n");
}

/** The folder of the slide files of a main file: its path without `.deck.txt`. */
export function slideFolderOf(mainFile: string): string {
	if (!mainFile.endsWith(MAIN_SUFFIX)) {
		throw new DeckError(
			`the main file ${path.basename(
				mainFile
			)} does not end in ${MAIN_SUFFIX}, which the name of the folder of its slide files leaves out`
		);
	}
	return mainFile.slice(0, -MAIN_SUFFIX.length);
}

/** The slide file of the slide of a main file. */
export function slideFileOf(mainFile: string, slide: string): string {
	return path.join(slideFolderOf(mainFile), slide + SUFFIX);
}

/**
 * The slide name of a page, the slide file that holds the page: its name without `-hide` and
 * without its step, so that `plot-3-hide` belongs to the slide `plot`.
 */
export function slideNameOfPage(pageName: string): string {
	return nameRules.splitStep(nameRules.shownName(pageName)).name;
}

/** The text of the slide file of a slide, or undefined when the file does not exist. */
export type SlideTextOf = (slide: string) => string | undefined;

/** A path relative to the folder of the main file, with "/", for the messages of a deck of slide files. */
function shownPath(mainFile: string, file: string): string {
	return path
		.relative(path.dirname(mainFile), file)
		.split(path.sep)
		.join("/");
}

/**
 * Raises `DeckError` when two of the pages have one id, since draw.io opens no drawing whose
 * pages share an id. `shown` gives the file of a page for the message.
 */
export function refuseSharedPageIds(
	pages: readonly DeckPage[],
	shown: (file: string) => string
): void {
	const owners = new Map<string, DeckPage>();
	for (const page of pages) {
		if (page.id === undefined) {
			continue;
		}
		const other = owners.get(page.id);
		if (other !== undefined) {
			throw new DeckError(
				`the page ${other.pageName} of ${shown(other.source)} and the page ${
					page.pageName
				} of ${shown(page.source)} have the id ${
					page.id
				}, and draw.io opens no drawing whose pages share an id`
			);
		}
		owners.set(page.id, page);
	}
}

/**
 * The slide files that a main file names, in its order, each with the pages of its text as pages
 * of the section of its heading: the section number is the place of the heading from 1, and the
 * section name the heading, or `slides` in a main file without headings. Raises `DeckError` for a
 * slide file that does not exist, a page of a slide file whose slide name is not the name of the
 * file, and two pages of the deck with one id.
 */
export function slideFileSections(
	mainFile: string,
	main: MainFile,
	textOfSlide: SlideTextOf
): SectionFile[] {
	const files = main.sections.flatMap((mainSection, index) => {
		const section = index + 1;
		const sectionName = mainSection.heading ?? SINGLE_SECTION.sectionName;
		return mainSection.slides.map((slide) => {
			const file = slideFileOf(mainFile, slide);
			const text = textOfSlide(slide);
			if (text === undefined) {
				throw new DeckError(
					`${path.basename(
						mainFile
					)} names the slide ${slide}, whose file ${shownPath(
						mainFile,
						file
					)} does not exist`
				);
			}
			const pages = readPagesOfText(text, section, sectionName, file);
			const stranger = pages.find(
				(page) => slideNameOfPage(page.pageName) !== slide
			);
			if (stranger !== undefined) {
				const other = slideNameOfPage(stranger.pageName);
				throw new DeckError(
					`${shownPath(mainFile, file)} holds the page ${
						stranger.pageName
					}, of the slide ${other}, which belongs in ${other}${SUFFIX}, since a slide file holds the pages of its own slide alone`
				);
			}
			return { file, section, sectionName, pages };
		});
	});
	refuseSharedPageIds(
		files.flatMap((slideFile) => slideFile.pages),
		(file) => shownPath(mainFile, file)
	);
	return files;
}

/**
 * The slide files of a main file with their pages, as `slideFileSections` gives them from the
 * main file and the slide files on disk, or from the texts that `textOf` gives in their place.
 */
export function readSlideFileSections(
	mainFile: string,
	textOf?: TextOf
): SectionFile[] {
	const main = parseMainFile(
		textOf?.(mainFile) ?? readTextFile(mainFile),
		path.basename(mainFile)
	);
	return slideFileSections(mainFile, main, (slide) => {
		const file = slideFileOf(mainFile, slide);
		return textOf?.(file) ?? (isFile(file) ? readTextFile(file) : undefined);
	});
}

/** Every slide file in the folder of the slide files of a main file, in the order of the names. */
export function slideFolderFiles(mainFile: string): string[] {
	const folder = slideFolderOf(mainFile);
	return isFolder(folder)
		? fs
				.readdirSync(folder)
				.filter(isSectionFileName)
				.sort()
				.map((name) => path.join(folder, name))
		: [];
}

/**
 * A warning for each slide file of the folder of a main file that the main file does not name,
 * which the deck leaves out.
 */
export function unlistedSlideFileWarnings(
	mainFile: string,
	textOf?: TextOf
): string[] {
	const main = parseMainFile(
		textOf?.(mainFile) ?? readTextFile(mainFile),
		path.basename(mainFile)
	);
	const named = new Set(
		main.sections.flatMap((section) =>
			section.slides.map((slide) => slideFileOf(mainFile, slide))
		)
	);
	return slideFolderFiles(mainFile)
		.filter((file) => !named.has(file))
		.map(
			(file) =>
				`${shownPath(mainFile, file)} is a slide file that ${path.basename(
					mainFile
				)} does not name, so the deck leaves it out`
		);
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

export function isPlainObject(
	value: unknown
): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}
