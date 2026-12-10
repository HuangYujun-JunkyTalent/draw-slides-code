/**
 * The conversion of a deck between its layouts: the split of a deck of section files or of one
 * multi-page file into one file per slide behind a main file, and the join of the slide files back
 * into section files, as `deckFiles.ts` describes the layouts.
 *
 *     sections/1-opening.drawio.xml   title-slide-1
 *     sections/2-results.drawio.xml   plot-1  aside-1-hide  plot-2  table-1
 *
 *     slides.deck.txt                 # opening      slides/title-slide.drawio.xml   title-slide-1
 *                                     title-slide    slides/plot.drawio.xml          plot-1  plot-2
 *                                                    slides/aside.drawio.xml         aside-1-hide
 *                                     # results      slides/table.drawio.xml         table-1
 *                                     plot
 *                                     aside
 *                                     table
 *
 * A slide file holds the pages of one slide name in the order of the deck, and the main file
 * places each slide where its first shown page was, or where its first page was for a slide whose
 * pages are all hidden. The split therefore keeps the shown pages in their order, and with them
 * the slide numbers, the backup slides and the outline, while a hidden page moves to the other
 * pages of its slide name. The section of a slide is the section of the page of its place, and a
 * section file names its heading, so a deck of one file gives a main file without headings.
 *
 * The functions on texts alone, `joinSlideTexts` and `splitJoinedDrawing`, give the drawing of a
 * whole deck of slide files and take it apart again, with the checks of the reading of a deck, so
 * that an editor of the whole deck can load the slide files into one drawing and write them back.
 * `planSplit` and `planJoin` read the files of a deck and give the change of its files, which
 * `applyDeckFileChange` makes.
 */
import * as fs from "fs";
import * as path from "path";
import { DeckError } from "./deckError";
import {
	DeckPage,
	fileNameProblem,
	findSlidesLocation,
	isFolder,
	isHiddenPage,
	isSectionFileName,
	MainFile,
	mainFileText,
	noSlidesText,
	parseMainFile,
	readLocationFiles,
	readPagesOfText,
	readSlideFileSections,
	refuseNamesOfOneCase,
	refuseSharedPageIds,
	repeatedNames,
	SectionFile,
	sectionFileName,
	shownPages,
	slideFileOf,
	slideFileSections,
	slideFolderOf,
	slideNameOfPage,
	SlidesLocationKind,
	SlidesPlaces,
	SlideTextOf,
	unlistedSlideFileWarnings,
} from "./deckFiles";
import { readTextFile } from "./textFormats";

/**
 * The start tag of the `<mxfile>` of a draw.io file, read up to its end outside the quoted values.
 */
const MXFILE_START = /<mxfile(?:\s(?:[^>"']|"[^"]*"|'[^']*')*)?>/;
const PAGE_COUNT = /\spages="[^"]*"/;
/** The indent of a page in a file that the editor writes. */
const PAGE_INDENT = "    ";

/** The parts of a draw.io file around its pages: the start tag of its `<mxfile>`, and its end after `</mxfile>`. */
export interface DrawingFrame {
	readonly startTag: string;
	readonly ending: string;
}

/** The frame of the text of a draw.io file, or the frame of a bare `<mxfile>` for a text without one. */
export function drawingFrame(text: string): DrawingFrame {
	return {
		startTag: MXFILE_START.exec(text)?.[0] ?? "<mxfile>",
		ending: /\r?\n$/.test(text) ? "\n" : "",
	};
}

/**
 * The text of a draw.io file of the frame with the pages, each the text of a `<diagram>`, one per
 * line with the indent of the editor. The attribute `pages` of the start tag, when it has one,
 * takes the number of pages.
 */
export function drawingText(
	frame: DrawingFrame,
	diagrams: readonly string[]
): string {
	const startTag = frame.startTag.replace(
		PAGE_COUNT,
		` pages="${diagrams.length}"`
	);
	return `${startTag}\n${diagrams
		.map((diagram) => `${PAGE_INDENT}${diagram}\n`)
		.join("")}</mxfile>${frame.ending}`;
}

/** The texts of a deck of slide files: its main file and the text of each slide file by its slide name. */
export interface SlideFileTexts {
	readonly main: MainFile;
	readonly mainText: string;
	/** The text of each slide file by its slide name, in the order of the main file. */
	readonly slideTexts: ReadonlyMap<string, string>;
}

/** A slide of a split: its name, the page whose place it takes in the deck, and its pages in the order of the deck. */
interface SplitSlide {
	readonly name: string;
	readonly place: DeckPage;
	readonly pages: readonly DeckPage[];
}

/**
 * The slides of the pages of a deck, each with the pages of its slide name, in the order of their
 * places: the first shown page of the slide, or its first page when every page is hidden. Raises
 * `DeckError` for a slide name that starts two slides, a slide name that cannot name a file, two
 * slide names that differ only in case, and two pages of one id. `shown` gives the file of a page
 * for the messages.
 */
function slidesOfPages(
	pages: readonly DeckPage[],
	shown: (file: string) => string
): SplitSlide[] {
	const [repeated] = repeatedNames(shownPages(pages));
	if (repeated !== undefined) {
		const [name, numbers] = repeated;
		throw new DeckError(
			`the slide name ${name} starts the slides ${numbers.join(
				" and "
			)}, which one slide file cannot hold`
		);
	}
	refuseSharedPageIds(pages, shown);
	const byName = new Map<string, DeckPage[]>();
	for (const page of pages) {
		const name = slideNameOfPage(page.pageName);
		byName.set(name, [...(byName.get(name) ?? []), page]);
	}
	const firstPageOf = (name: string) => byName.get(name)![0];
	for (const name of byName.keys()) {
		const problem = fileNameProblem(name);
		if (problem !== undefined) {
			const first = firstPageOf(name);
			throw new DeckError(
				`the slide name ${JSON.stringify(name)} of the page ${
					first.pageName
				} of ${shown(first.source)} ${problem}`
			);
		}
	}
	refuseNamesOfOneCase([...byName.keys()], (name) => {
		const first = firstPageOf(name);
		return `of the page ${first.pageName} of ${shown(first.source)}`;
	});
	const placeOf = (slidePages: readonly DeckPage[]) =>
		slidePages.find((page) => !isHiddenPage(page)) ?? slidePages[0];
	const indexOf = new Map(pages.map((page, index) => [page, index]));
	return [...byName.entries()]
		.map(([name, slidePages]) => ({
			name,
			place: placeOf(slidePages),
			pages: slidePages,
		}))
		.sort(
			(first, second) =>
				indexOf.get(first.place)! - indexOf.get(second.place)!
		);
}

/**
 * The main file of the slides, each under the heading given: consecutive slides of one heading
 * form one section. Raises `DeckError` for a heading of two sections apart, and for a main file
 * that the reading refuses.
 */
function mainFileOf(
	slides: readonly { name: string; heading: string | undefined }[],
	label: string
): MainFile {
	const sections = new Array<{ heading: string | undefined; slides: string[] }>();
	for (const slide of slides) {
		const last = sections[sections.length - 1];
		if (last !== undefined && last.heading === slide.heading) {
			last.slides.push(slide.name);
		} else {
			sections.push({ heading: slide.heading, slides: [slide.name] });
		}
	}
	const headings = sections.map((section) => section.heading);
	const twice = headings.find(
		(heading, index) => headings.indexOf(heading) !== index
	);
	if (twice !== undefined) {
		throw new DeckError(
			`two sections apart from each other have the name ${twice}, which a main file names once`
		);
	}
	return parseMainFile(mainFileText({ sections }), label);
}

/**
 * The texts of the slide files and of the main file of the slides with their headings, each slide
 * file in the frame that `frameOf` gives for the file of the page of its place.
 */
function slideFileTexts(
	slides: readonly SplitSlide[],
	headingOf: (slide: SplitSlide) => string | undefined,
	frameOf: (file: string) => DrawingFrame,
	label: string
): SlideFileTexts {
	const main = mainFileOf(
		slides.map((slide) => ({ name: slide.name, heading: headingOf(slide) })),
		label
	);
	return {
		main,
		mainText: mainFileText(main),
		slideTexts: new Map(
			slides.map((slide) => [
				slide.name,
				drawingText(
					frameOf(slide.place.source),
					slide.pages.map((page) => page.diagram)
				),
			])
		),
	};
}

/** The drawing of a whole deck of slide files, with the slide files it joins. */
export interface JoinedDeck {
	/** The text of one draw.io file with every page of the deck in its order. */
	readonly text: string;
	/** The slide files that the main file names, each with its pages, as `slideFileSections` gives them. */
	readonly slideFiles: readonly SectionFile[];
}

/**
 * The drawing of a deck of slide files: the pages of the slide files in the order of the main
 * file, in the frame of the first slide file. `mainFile` is the path of the main file, whose text
 * is `mainText`, and `slideTextOf` gives the text of each slide file. Raises `DeckError` as
 * `parseMainFile` and `slideFileSections` do.
 */
export function joinSlideTexts(
	mainFile: string,
	mainText: string,
	slideTextOf: SlideTextOf
): JoinedDeck {
	const main = parseMainFile(mainText, path.basename(mainFile));
	const slideFiles = slideFileSections(mainFile, main, slideTextOf);
	const first = main.sections.flatMap((section) => section.slides)[0];
	const frame = drawingFrame(
		first === undefined ? "" : slideTextOf(first) ?? ""
	);
	return {
		text: drawingText(
			frame,
			slideFiles.flatMap((slideFile) =>
				slideFile.pages.map((page) => page.diagram)
			)
		),
		slideFiles,
	};
}

/**
 * Which slides keep their sections, given the section of each slide in the previous main file, in
 * the order of the drawing, or undefined for a slide that the previous main file lacks: the
 * longest run of slides whose sections never go down along the drawing. Among runs of that length,
 * the run takes the lower section at the first place where two runs differ, so that of two
 * neighbors that swap across a section boundary, the slide of the lower section stays.
 *
 *     sections before   1 3 1 2 2 3      the slide of section 3 moved up between two of section 1
 *     kept              ✓ · ✓ ✓ ✓ ✓
 */
export function slidesKeepingSections(
	sections: readonly (number | undefined)[]
): boolean[] {
	// The length of the longest run that starts at each slide, from the last slide back.
	const runFrom = new Array<number>(sections.length).fill(0);
	for (let index = sections.length - 1; index >= 0; index--) {
		const section = sections[index];
		if (section === undefined) {
			continue;
		}
		let longestAfter = 0;
		for (let later = index + 1; later < sections.length; later++) {
			if (sections[later] !== undefined && sections[later]! >= section) {
				longestAfter = Math.max(longestAfter, runFrom[later]);
			}
		}
		runFrom[index] = 1 + longestAfter;
	}
	const kept = new Array<boolean>(sections.length).fill(false);
	let lowest = -Infinity;
	let after = -1;
	for (let needed = Math.max(0, ...runFrom); needed > 0; needed--) {
		let chosen = -1;
		for (let index = after + 1; index < sections.length; index++) {
			const section = sections[index];
			if (
				section !== undefined &&
				section >= lowest &&
				runFrom[index] === needed &&
				(chosen < 0 || section < sections[chosen]!)
			) {
				chosen = index;
			}
		}
		kept[chosen] = true;
		lowest = sections[chosen]!;
		after = chosen;
	}
	return kept;
}

/**
 * The slide files and the main file of the drawing of a whole deck, whose pages are in the order
 * of the deck, such as an editor of the deck holds it. Each slide file takes the frame of the
 * drawing. The section of a slide in the previous main file is the section of its name there, or
 * the section of the slide that held its first page whose id `previousSlideOfPageId` names, so
 * that a renamed slide keeps its section. The slides that `slidesKeepingSections` gives keep
 * their sections, and every other slide, a new one included, takes the section of the slide
 * before it, or the section of the first slide that keeps its section when no slide comes before
 * it. A section left without slides drops out of the main file. Raises `DeckError` for a slide
 * name that starts two slides, a slide name that cannot name a file, two slide names that differ
 * only in case, and two pages of one id.
 */
export function splitJoinedDrawing(
	mainFile: string,
	text: string,
	previous: MainFile,
	previousSlideOfPageId: ReadonlyMap<string, string> = new Map()
): SlideFileTexts {
	const label = path.basename(mainFile);
	const drawing = "the drawing of the deck";
	const slides = slidesOfPages(
		readPagesOfText(text, 1, "", drawing),
		() => drawing
	);
	const sectionOfSlide = new Map(
		previous.sections.flatMap((section, index) =>
			section.slides.map((slide) => [slide, index] as const)
		)
	);
	const previousSection = (slide: SplitSlide) => {
		const byName = sectionOfSlide.get(slide.name);
		if (byName !== undefined) {
			return byName;
		}
		const formerSlide = slide.pages
			.map((page) =>
				page.id === undefined ? undefined : previousSlideOfPageId.get(page.id)
			)
			.find((name) => name !== undefined);
		return formerSlide === undefined
			? undefined
			: sectionOfSlide.get(formerSlide);
	};
	const previousSections = slides.map(previousSection);
	const kept = slidesKeepingSections(previousSections);
	const sectionIndexes = new Array<number>();
	previousSections.forEach((section, index) => {
		sectionIndexes.push(
			kept[index]
				? section!
				: sectionIndexes[index - 1] ??
						previousSections[kept.indexOf(true)] ??
						0
		);
	});
	const sections = new Map(
		slides.map((slide, index) => [slide, sectionIndexes[index]] as const)
	);
	const frame = drawingFrame(text);
	return slideFileTexts(
		slides,
		(slide) => previous.sections[sections.get(slide)!]?.heading,
		() => frame,
		label
	);
}

/** A change of the files of a deck: the files written with their texts, and the files removed, each an absolute path. */
export interface DeckFileChange {
	readonly project: string;
	readonly writes: readonly { readonly file: string; readonly text: string }[];
	readonly removals: readonly string[];
	readonly warnings: readonly string[];
}

/** A path relative to the deck folder, with "/". */
function relativeTo(project: string, file: string): string {
	return path.relative(project, file).split(path.sep).join("/");
}

/**
 * The split of the deck of section files or of one multi-page file into a main file and one file
 * per slide, which removes the files that the split reads. Raises `DeckError` for a deck of slide
 * files, a deck without slides, a folder of slide files that holds files already, and a deck that
 * the split refuses, as `slidesOfPages` and `mainFileOf` say.
 */
export function planSplit(project: string, places: SlidesPlaces): DeckFileChange {
	const folder = path.resolve(project);
	const found = findSlidesLocation(folder, places);
	if (found === undefined) {
		throw new DeckError(noSlidesText(folder, places));
	}
	if (found.kind === SlidesLocationKind.MAIN_FILE) {
		throw new DeckError(
			`${folder} is a deck of slide files already, read from ${places.main}`
		);
	}
	const mainFile = path.join(folder, places.main);
	const slideFolder = slideFolderOf(mainFile);
	if (isFolder(slideFolder) && fs.readdirSync(slideFolder).length > 0) {
		throw new DeckError(
			`${relativeTo(folder, slideFolder)}/ holds files already, such as ${
				fs.readdirSync(slideFolder).sort()[0]
			}, so the split would mix the slide files with them`
		);
	}
	const sectionFiles = readLocationFiles(found);
	const shown = (file: string) => relativeTo(folder, file);
	const slides = slidesOfPages(
		sectionFiles.flatMap((sectionFile) => sectionFile.pages),
		shown
	);
	if (slides.length === 0) {
		throw new DeckError(`${found.location} holds no page to split`);
	}
	const isSectionFolder = found.kind === SlidesLocationKind.SECTION_FOLDER;
	const texts = slideFileTexts(
		slides,
		(slide) => (isSectionFolder ? slide.place.sectionName : undefined),
		(file) => drawingFrame(readTextFile(file)),
		places.main
	);
	const placed = new Set(slides.map((slide) => slide.place.source));
	return {
		project: folder,
		writes: [
			{ file: mainFile, text: texts.mainText },
			...[...texts.slideTexts].map(([slide, text]) => ({
				file: slideFileOf(mainFile, slide),
				text,
			})),
		],
		removals: sectionFiles.map((sectionFile) => sectionFile.file),
		warnings: sectionFiles
			.filter((sectionFile) => !placed.has(sectionFile.file))
			.map(
				(sectionFile) =>
					`${shown(
						sectionFile.file
					)} starts no slide, so the main file has no heading for its section`
			),
	};
}

/**
 * The join of the slide files of a deck into one section file per heading of its main file, or
 * into its multi-page file for a main file without headings, which removes the main file and the
 * slide files that it names. A slide file that the main file does not name stays, with a warning.
 * Raises `DeckError` for a deck without a main file, a deck that the reading refuses, and a deck
 * whose section files or multi-page file exist already.
 */
export function planJoin(project: string, places: SlidesPlaces): DeckFileChange {
	const folder = path.resolve(project);
	const found = findSlidesLocation(folder, places);
	if (found?.kind !== SlidesLocationKind.MAIN_FILE) {
		throw new DeckError(
			`${folder} holds no ${places.main}, so it is no deck of slide files`
		);
	}
	const mainFile = found.location;
	const main = parseMainFile(readTextFile(mainFile), path.basename(mainFile));
	const slideFiles = readSlideFileSections(mainFile);
	const sectionFolder = path.join(folder, places.slidesDir);
	const hasHeadings = main.sections.some(
		(section) => section.heading !== undefined
	);
	const existing = hasHeadings
		? isFolder(sectionFolder)
			? fs
					.readdirSync(sectionFolder)
					.filter(isSectionFileName)
					.map((name) => path.join(sectionFolder, name))
			: []
		: [path.join(folder, places.deck), sectionFolder].filter((place) =>
				fs.existsSync(place)
		  );
	if (existing.length > 0) {
		throw new DeckError(
			`${relativeTo(
				folder,
				existing[0]
			)} exists already, and the join would mix the section files with it or hide them behind it`
		);
	}
	const writes = main.sections.flatMap((section, index) => {
		const ofSection = slideFiles.filter(
			(slideFile) => slideFile.section === index + 1
		);
		if (ofSection.length === 0) {
			return [];
		}
		const file =
			section.heading === undefined
				? path.join(folder, places.deck)
				: path.join(sectionFolder, sectionFileName(index + 1, section.heading));
		return [
			{
				file,
				text: drawingText(
					drawingFrame(readTextFile(ofSection[0].file)),
					ofSection.flatMap((slideFile) =>
						slideFile.pages.map((page) => page.diagram)
					)
				),
			},
		];
	});
	return {
		project: folder,
		writes,
		removals: [mainFile, ...slideFiles.map((slideFile) => slideFile.file)],
		warnings: [
			...unlistedSlideFileWarnings(mainFile).map(
				(warning) => `${warning}, and the join leaves it in its folder`
			),
			...main.sections
				.filter((section) => section.slides.length === 0)
				.map(
					(section) =>
						`the section ${section.heading} holds no slide, so the join writes no section file for it`
				),
		],
	};
}

/** The lines that name the files of a change, each to write or to remove, relative to the deck folder. */
export function deckFileChangeLines(change: DeckFileChange): string[] {
	return [
		...change.writes.map(
			(write) => `write ${relativeTo(change.project, write.file)}`
		),
		...change.removals.map(
			(file) => `remove ${relativeTo(change.project, file)}`
		),
	];
}

/**
 * Makes the change: writes each file, with its folder, and then removes each file, and each folder
 * that a removal leaves empty.
 */
export function applyDeckFileChange(change: DeckFileChange): void {
	for (const { file, text } of change.writes) {
		fs.mkdirSync(path.dirname(file), { recursive: true });
		fs.writeFileSync(file, text, "utf8");
	}
	for (const file of change.removals) {
		fs.rmSync(file, { force: true });
	}
	for (const folder of new Set(change.removals.map((file) => path.dirname(file)))) {
		if (
			folder !== change.project &&
			isFolder(folder) &&
			fs.readdirSync(folder).length === 0
		) {
			fs.rmdirSync(folder);
		}
	}
}
