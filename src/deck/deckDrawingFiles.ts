/**
 * The files of a deck of slide files behind the drawing that the editor of its main file holds:
 * the record of the files as the editor last read or wrote them, the plan of a save of the
 * drawing, and the merge of a change of the files made outside the editor, all without `vscode`
 * and without reading a file, so that the editor reads and writes the files itself.
 *
 * The record keeps a hash of the text and of the pages of each file, so that a save writes the
 * slide files whose pages changed alone, and so that the editor tells a change made outside it
 * from its own writes. A save never loses or repeats a page: the plan joins the slide files that
 * it would write back into one drawing and refuses the save unless that drawing holds the pages of
 * the drawing of the editor, each once.
 */
import { createHash } from "crypto";
import * as path from "path";
import { DeckError } from "./deckError";
import {
	MainFile,
	mainFileText,
	parseMainFile,
	readPagesOfText,
	SectionFile,
	slideFileOf,
	slideNameOfPage,
} from "./deckFiles";
import {
	JoinedDeck,
	joinSlideTexts,
	SlideFileTexts,
	splitJoinedDrawing,
} from "./slideFileSplit";

/** A slide file as the editor last read or wrote it. */
export interface SlideFileRecord {
	/** The hash of the whole text of the file. */
	readonly textHash: string;
	/** The hash of the texts of its pages, which a change of the start tag of its `<mxfile>` leaves as it is. */
	readonly pagesHash: string;
}

/** The files of a deck of slide files as the editor of its main file last read or wrote them. */
export interface DeckRecord {
	readonly main: MainFile;
	/** The hash of the text of the main file. */
	readonly mainHash: string;
	/** Each slide file by its slide name. */
	readonly slides: ReadonlyMap<string, SlideFileRecord>;
	/** The slide name of the file of each page, by the id of the page. */
	readonly slideOfPageId: ReadonlyMap<string, string>;
}

/** The texts of the files of a deck as a reading of the disk gives them, undefined for a file that does not exist. */
export interface DeckTexts {
	readonly mainText: string | undefined;
	/** The text of each slide file that the reading looked at, by its slide name. */
	readonly slideTexts: ReadonlyMap<string, string | undefined>;
}

/** The hash of a text, 40 hexadecimal digits of its SHA-1. */
export function textHash(text: string): string {
	return createHash("sha1").update(text).digest("hex");
}

/** The hash of the texts of the pages of a draw.io file, one page per line. */
export function pagesHash(text: string): string {
	return textHash(
		readPagesOfText(text, 1, "", "")
			.map((page) => page.diagram)
			.join("\n")
	);
}

/** Whether two main files order the same slides under the same headings. */
export function isSameMainFile(first: MainFile, second: MainFile): boolean {
	return JSON.stringify(first.sections) === JSON.stringify(second.sections);
}

/** The record of a slide file of the text. */
export function slideFileRecord(text: string): SlideFileRecord {
	return { textHash: textHash(text), pagesHash: pagesHash(text) };
}

/** The slide name of each page of the slide files, by its id. */
function slideOfPageIds(slideFiles: readonly SectionFile[], main: MainFile): Map<string, string> {
	const slides = main.sections.flatMap((section) => section.slides);
	return new Map(
		slideFiles.flatMap((slideFile, index) =>
			slideFile.pages
				.filter((page) => page.id !== undefined)
				.map((page) => [page.id!, slides[index]] as const)
		)
	);
}

/** The drawing of a deck of slide files that an editor opens, with the record of its files. */
export interface OpenedDeck {
	/** The text of one draw.io file of every page of the deck in its order. */
	readonly text: string;
	readonly record: DeckRecord;
}

/**
 * The drawing of the deck of the main file from the texts of its files. Raises `DeckError` for a
 * missing main file and for a deck that the reading refuses, as `joinSlideTexts` says.
 */
export function openDeckDrawing(mainFile: string, texts: DeckTexts): OpenedDeck {
	if (texts.mainText === undefined) {
		throw new DeckError(`${path.basename(mainFile)} does not exist`);
	}
	const main = parseMainFile(texts.mainText, path.basename(mainFile));
	const joined = joinSlideTexts(mainFile, texts.mainText, (slide) =>
		texts.slideTexts.get(slide)
	);
	return {
		text: joined.text,
		record: {
			main,
			mainHash: textHash(texts.mainText),
			slides: new Map(
				main.sections.flatMap((section) =>
					section.slides.map(
						(slide) =>
							[slide, slideFileRecord(texts.slideTexts.get(slide)!)] as const
					)
				)
			),
			slideOfPageId: slideOfPageIds(joined.slideFiles, main),
		},
	};
}

/** A slide file that a save writes. */
export interface SlideFileWrite {
	readonly slide: string;
	readonly file: string;
	readonly text: string;
	/** Whether the file is new to the deck, so that a file of that name on disk would be replaced unread. */
	readonly isNew: boolean;
}

/** The files that a save of the drawing of a deck writes and removes, and the record after it. */
export interface DeckSave {
	/** The slide files and the main file that the drawing splits into. */
	readonly texts: SlideFileTexts;
	/**
	 * The slide files to write, in the order of writing: the new ones, then those that take a page
	 * from another slide, then the others, so that a page that moves between two files is on disk
	 * in one of them at every moment.
	 */
	readonly writes: readonly SlideFileWrite[];
	/** The text of the main file when the order or the sections of the slides changed, or undefined. */
	readonly mainText: string | undefined;
	/** The slide files of the slides that left the deck, to remove after the writes. */
	readonly removals: readonly { readonly slide: string; readonly file: string }[];
	readonly record: DeckRecord;
}

/** The texts of the pages of a text, each once, with the number of its copies. */
function pageCounts(text: string): Map<string, number> {
	const counts = new Map<string, number>();
	for (const page of readPagesOfText(text, 1, "", "")) {
		counts.set(page.diagram, (counts.get(page.diagram) ?? 0) + 1);
	}
	return counts;
}

/**
 * The slide files of the texts joined back into one drawing, with the checks of the reading.
 * Raises `DeckError` unless the pages of that drawing are those of the drawing given, each as
 * often as the drawing given holds it.
 */
function joinedWithoutLostPages(
	mainFile: string,
	drawing: string,
	texts: SlideFileTexts
): JoinedDeck {
	const joined = joinSlideTexts(mainFile, texts.mainText, (slide) =>
		texts.slideTexts.get(slide)
	);
	const before = pageCounts(drawing);
	const after = pageCounts(joined.text);
	for (const [diagram, count] of before) {
		if ((after.get(diagram) ?? 0) !== count) {
			const name = readPagesOfText(diagram, 1, "", "")[0]?.pageName;
			throw new DeckError(
				`the slide files would hold the page ${name} ${after.get(diagram) ?? 0} times, where the drawing holds it ${count} times`
			);
		}
	}
	for (const [diagram, count] of after) {
		if (!before.has(diagram)) {
			const name = readPagesOfText(diagram, 1, "", "")[0]?.pageName;
			throw new DeckError(
				`the slide files would hold the page ${name} ${count} times, where the drawing does not hold it`
			);
		}
	}
	return joined;
}

/**
 * The save of the drawing of the deck of the main file, whose files the record holds as the editor
 * last read or wrote them. The drawing splits as `splitJoinedDrawing` says, so a renamed slide
 * keeps its section and takes a file of its new name. A slide file whose pages are those of the
 * record stays unwritten, and so does a main file that orders the slides as the record does, so
 * that a save keeps the files of the slides that the drawing left as they were. Raises `DeckError`
 * for a drawing that does not split, for a save that would lose or repeat a page, and for a new
 * slide whose name differs only in case from the name of a slide of the record, since a file
 * system that ignores case holds one file for both.
 */
export function planDeckSave(
	mainFile: string,
	record: DeckRecord,
	drawing: string
): DeckSave {
	const texts = splitJoinedDrawing(
		mainFile,
		drawing,
		record.main,
		record.slideOfPageId
	);
	const joined = joinedWithoutLostPages(mainFile, drawing, texts);
	const slides = [...texts.slideTexts.keys()];
	for (const slide of slides.filter((name) => !record.slides.has(name))) {
		const other = [...record.slides.keys()].find(
			(name) => name.toLowerCase() === slide.toLowerCase()
		);
		if (other !== undefined) {
			throw new DeckError(
				`the slide ${slide} is new, and its name differs only in case from the slide ${other} that the files hold, so a file system that ignores case would keep one file for both`
			);
		}
	}
	const changed = slides.filter(
		(slide) =>
			record.slides.get(slide)?.pagesHash !==
			pagesHash(texts.slideTexts.get(slide)!)
	);
	const takesPage = (slide: string) =>
		readPagesOfText(texts.slideTexts.get(slide)!, 1, "", "").some(
			(page) =>
				page.id !== undefined &&
				record.slideOfPageId.get(page.id) !== slide
		);
	const order = (slide: string) =>
		!record.slides.has(slide) ? 0 : takesPage(slide) ? 1 : 2;
	const writes = [...changed]
		.sort((first, second) => order(first) - order(second))
		.map((slide) => ({
			slide,
			file: slideFileOf(mainFile, slide),
			text: texts.slideTexts.get(slide)!,
			isNew: !record.slides.has(slide),
		}));
	const isMainChanged = !isSameMainFile(texts.main, record.main);
	return {
		texts,
		writes,
		mainText: isMainChanged ? texts.mainText : undefined,
		removals: [...record.slides.keys()]
			.filter((slide) => !texts.slideTexts.has(slide))
			.map((slide) => ({ slide, file: slideFileOf(mainFile, slide) })),
		record: {
			main: texts.main,
			mainHash: isMainChanged ? textHash(texts.mainText) : record.mainHash,
			slides: new Map(
				slides.map((slide) => [
					slide,
					changed.includes(slide)
						? slideFileRecord(texts.slideTexts.get(slide)!)
						: record.slides.get(slide)!,
				])
			),
			slideOfPageId: slideOfPageIds(joined.slideFiles, texts.main),
		},
	};
}

/**
 * The state of the drawing of the editor for a merge: its slide files as it splits into them, or
 * the problem that stops the split, or undefined when the drawing holds no unsaved change.
 */
export type UnsavedDrawing =
	| { readonly texts: SlideFileTexts }
	| { readonly problem: string }
	| undefined;

/** A change of the files of a deck made outside its editor, as the drawing of the editor takes it. */
export interface DiskMerge {
	/** Whether a file of the deck differs from the record. */
	readonly isChanged: boolean;
	/** The drawing with the changes of the files that it takes, or undefined when it takes none. */
	readonly text: string | undefined;
	/** The record after the merge, which holds each file that the drawing took as the disk holds it. */
	readonly record: DeckRecord;
	/**
	 * The files changed on disk whose slides, or whose order for the main file, the drawing holds
	 * an unsaved change of, which the drawing keeps.
	 */
	readonly conflicts: readonly string[];
	/** The reason why the changed files fail to read as a deck, so that the drawing takes none of them. */
	readonly problem?: string;
}

/**
 * The merge of the files of the deck as the disk holds them into the drawing: the main file and
 * each slide file that differs from the record and holds no unsaved change of the drawing reach
 * the drawing, and the others are conflicts, whose unsaved changes the drawing keeps. `texts`
 * holds the main file on disk and every slide file of the record and of that main file. A drawing
 * without unsaved changes takes every change.
 */
export function mergeDiskChange(
	mainFile: string,
	record: DeckRecord,
	unsaved: UnsavedDrawing,
	texts: DeckTexts
): DiskMerge {
	const label = path.basename(mainFile);
	const unchanged = { isChanged: false, text: undefined, record, conflicts: [] };
	const isMainChangedOnDisk =
		texts.mainText === undefined || textHash(texts.mainText) !== record.mainHash;
	const diskHashOf = (slide: string) => {
		const text = texts.slideTexts.get(slide);
		return text === undefined ? undefined : textHash(text);
	};
	const slidesChangedOnDisk = [...texts.slideTexts.keys()].filter(
		(slide) => diskHashOf(slide) !== record.slides.get(slide)?.textHash
	);
	if (!isMainChangedOnDisk && slidesChangedOnDisk.length === 0) {
		return unchanged;
	}
	const changedFiles = [
		...(isMainChangedOnDisk ? [mainFile] : []),
		...slidesChangedOnDisk.map((slide) => slideFileOf(mainFile, slide)),
	];
	if (unsaved !== undefined && "problem" in unsaved) {
		return { isChanged: true, text: undefined, record, conflicts: changedFiles };
	}
	if (texts.mainText === undefined) {
		return {
			...unchanged,
			isChanged: true,
			problem: `${label} no longer exists`,
		};
	}
	const unsavedTexts = unsaved?.texts;
	const deckMain = unsavedTexts?.main ?? record.main;
	const isMainChangedInDeck = !isSameMainFile(deckMain, record.main);
	let diskMain: MainFile;
	try {
		diskMain = isMainChangedOnDisk
			? parseMainFile(texts.mainText, label)
			: record.main;
	} catch (error) {
		if (error instanceof DeckError) {
			return { ...unchanged, isChanged: true, problem: error.message };
		}
		throw error;
	}
	const takesMain = isMainChangedOnDisk && !isMainChangedInDeck;
	const isMainConflict =
		isMainChangedOnDisk &&
		isMainChangedInDeck &&
		!isSameMainFile(diskMain, deckMain);
	const main = takesMain ? diskMain : deckMain;
	const isSlideChangedInDeck = (slide: string) =>
		unsavedTexts !== undefined &&
		(unsavedTexts.slideTexts.has(slide)
			? pagesHash(unsavedTexts.slideTexts.get(slide)!) !==
			  record.slides.get(slide)?.pagesHash
			: record.slides.has(slide));
	const slideConflicts = slidesChangedOnDisk.filter(isSlideChangedInDeck);
	const takenSlides = slidesChangedOnDisk.filter(
		(slide) => !slideConflicts.includes(slide)
	);
	const textOf = (slide: string) =>
		takenSlides.includes(slide) || !unsavedTexts?.slideTexts.has(slide)
			? texts.slideTexts.get(slide)
			: unsavedTexts.slideTexts.get(slide);
	let joined;
	try {
		joined = joinSlideTexts(mainFile, mainFileText(main), textOf);
	} catch (error) {
		if (error instanceof DeckError) {
			return { ...unchanged, isChanged: true, problem: error.message };
		}
		throw error;
	}
	const conflicts = [
		...(isMainConflict ? [mainFile] : []),
		...slideConflicts.map((slide) => slideFileOf(mainFile, slide)),
	];
	const named = new Set(main.sections.flatMap((section) => section.slides));
	const slides = new Map(record.slides);
	const slideOfPageId = new Map(record.slideOfPageId);
	// A file outside the record and outside the main file of the drawing stays out of the record,
	// so that a save leaves it on disk.
	const recorded = takenSlides.filter(
		(slide) => named.has(slide) || record.slides.has(slide)
	);
	for (const slide of recorded) {
		const text = texts.slideTexts.get(slide);
		[...slideOfPageId]
			.filter(([, owner]) => owner === slide)
			.forEach(([id]) => slideOfPageId.delete(id));
		if (text === undefined) {
			slides.delete(slide);
			continue;
		}
		slides.set(slide, slideFileRecord(text));
		readPagesOfText(text, 1, "", "")
			.filter((page) => page.id !== undefined && slideNameOfPage(page.pageName) === slide)
			.forEach((page) => slideOfPageId.set(page.id!, slide));
	}
	if (takesMain) {
		[...slides.keys()]
			.filter((slide) => !named.has(slide))
			.forEach((slide) => slides.delete(slide));
	}
	const isTaken = takesMain || recorded.length > 0;
	return {
		isChanged: true,
		text: isTaken ? joined.text : undefined,
		record: {
			main: takesMain ? diskMain : record.main,
			mainHash: takesMain ? textHash(texts.mainText) : record.mainHash,
			slides,
			slideOfPageId,
		},
		conflicts,
	};
}
