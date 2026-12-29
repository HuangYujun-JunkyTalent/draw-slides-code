/**
 * The modes of the build of a deck, one function each, which the commands of the extension and
 * the command line run: `buildDeck` writes the HTML file and the PDF, `buildDeckHtml` the HTML
 * file alone, `buildDeckPdf` the PDF alone, `watchDeck` the HTML file again after every save,
 * `reportDeckOutline` reports the sections, the slides and their pages, `checkDeck` checks the
 * spelling and the grammar of the labels, `embedDeckPictures` writes the pictures of `assets/`
 * into the slide files, and `normalizeDeckSlideFiles` writes the section files in the form of the
 * editor, as `slideFileForms.ts` says.
 *
 * A build joins the section files into `build/assembled.drawio.xml`, as `deckAssembly.ts` says,
 * after taking the pictures of the embedded pages, and exports each page to an SVG in
 * `build/slides/`, which both the HTML file and the PDF are made of:
 *
 *     my-talk/
 *     ├── package.json                    the title, under the key config
 *     ├── .vscode/settings.json           the settings of the editor and the colors of the slides
 *     ├── sections/1-opening.drawio.xml   one file per section
 *     └── build/                          written by the build
 *         ├── my-talk.html, media/        the HTML file and the videos and pages it shows
 *         ├── my-talk.pdf                 the PDF
 *         ├── slides/slide-NN.svg         one SVG per page
 *         ├── assembled.drawio.xml        every page in one file
 *         ├── outline.json                the bookmarks of the PDF
 *         ├── export-cache/               the SVG of each page, kept for the next build
 *         ├── page-snapshots/             a picture of each embedded page
 *         └── slide-file-forms.json       the form of each section file, kept for the next build
 *
 * A deck of a settings file `<name>.drawslides.jsonc`, as `deckReference.ts` says, writes the same
 * files into `build/<name>/`, so that two decks of one folder share none.
 *
 * A build also warns of each section file that is not in the form that the editor writes, which
 * the editor would rewrite at the first edit of each page, as `slideFileForms.ts` says.
 *
 * The HTML file and the PDF take the name of the deck, which is that of its folder or of its
 * settings file, unless the caller names them. The HTML file takes the title of `config` or of the
 * settings file, or else the name of the deck. A build reads the viewer, the plugins it shares with
 * the editor and the defaults of the settings of the slides from the folder of the extension,
 * `extensionRoot`, so that the slides it draws match the editor. Each function raises `DeckError`
 * with the reason when the build stops, and `BuildCancelled` when the caller's signal stops it.
 */
import * as fs from "fs";
import * as path from "path";
import type { Browser } from "playwright-core";
import {
	BuildCancelled,
	BuildReporter,
	BuildStep,
	reportLine,
	reportProgress,
	reportWarnings,
	throwIfCancelled,
} from "./buildEvents";
import {
	EXPORT_CACHE,
	PAGE_SNAPSHOTS,
	slidesOfSharedBuildFolder,
} from "./buildFolders";
import { BrowserChoice, launchBrowser } from "./deckBrowser";
import {
	countLine,
	deckOptions,
	DeckOptions,
	hiddenLine,
	outlineLines,
	pdfOutline,
	readDeckSlides,
	writeAssembly,
} from "./deckAssembly";
import {
	deckOutline,
	DeckPage,
	findSlidesLocation,
	isSectionFileName,
	mainTotal,
	Section,
} from "./deckFiles";
import { DeckError, failureText } from "./deckError";
import {
	Deck,
	DeckKind,
	deckOf,
	deckSlideFiles,
	fileOfSetting,
	findDeckSlides,
	readBuildSettings,
	readDeckFile,
	SLIDES_FOLDER,
} from "./deckReference";
import { loadDeckStyleRules, readDeckStyles } from "./deckStyles";
import { embedSlideFilePictures } from "./deckPictures";
import {
	DECK_SETTINGS,
	readDeckColors,
	readListStyles,
	settingPath,
	slideSetting,
} from "./deckSettings";
import { pluginFile, viewerFile } from "./extensionFiles";
import { writeHtmlDeck } from "./htmlDeck";
import { checkLanguage } from "./languageCheck";
import { SnapshotSettings, takePagePictures } from "./pageSnapshotTaking";
import { printPdf } from "./pdfPrint";
import {
	exportPages,
	ExportSettings,
	listMarkerCss,
	makeSlidesLight,
	removeSlidesBeyond,
} from "./slideExport";
import {
	formCacheFile,
	normalizationReport,
	readSlideFileForms,
	SlideFileForm,
	slideFileFormWarnings,
	writeNormalForms,
} from "./slideFileForms";
import { readMissingCommands } from "./texDefinitions";

const MATHJAX_COMMANDS = "mathjax-commands.tex";
const LIST_MARKER_RULES = "list-marker-rules.js";
const DECK_STYLE_RULES = "deck-style-rules.js";

/** What every mode of the build takes. */
export interface DeckBuildOptions {
	/** The deck, or the folder that stands for it, as `deckOfFolder` says. */
	readonly project: string | Deck;
	/** The folder of the extension, whose viewer, plugins and `package.json` the build reads. */
	readonly extensionRoot: string;
	/**
	 * The title, the slides folder and the multi-page file, each over its key of `config`. A file
	 * deck takes the title alone, because its settings file names its slides.
	 */
	readonly given?: Partial<DeckOptions>;
	/** The HTML file to write, `<name>.html` in the build folder of the deck by default. */
	readonly htmlFile?: string;
	/** The PDF to write, `<name>.pdf` in the build folder of the deck by default. */
	readonly pdfFile?: string;
	/** Whether the build reports the outline after the count line. */
	readonly isOutlineReported?: boolean;
	readonly browser?: BrowserChoice;
	readonly exportSettings?: ExportSettings;
	readonly snapshotSettings?: SnapshotSettings;
	readonly reporter?: BuildReporter;
	readonly signal?: AbortSignal;
}

/** What the watch takes beyond the options of every mode. */
export interface WatchOptions extends DeckBuildOptions {
	/** The milliseconds between two looks at the files of the deck, 1000 by default. */
	readonly intervalMs?: number;
}

/** What the language check takes beyond the options of every mode. */
export interface CheckOptions extends DeckBuildOptions {
	/** The address of the LanguageTool server, the setting `drawSlidesCode.languageTool` of the deck by default. */
	readonly languageTool?: string;
}

/** The files that a mode wrote. */
export interface DeckBuildResult {
	readonly htmlFile?: string;
	readonly pdfFile?: string;
}

/** The deck exported to `slides/` of its build folder, with what the HTML file and the PDF need of it. */
interface ExportedDeck {
	readonly slides: readonly DeckPage[];
	readonly sections: readonly Section[];
	readonly pageCount: number;
	readonly width: number;
	readonly height: number;
}

/**
 * The browser of one run of a mode, or of every build of a watch, launched at its first use and
 * closed at the end of the run. A launch that failed, or a browser that has since closed, such as
 * after a crash, is launched again at the next use.
 */
interface BrowserSession {
	readonly browser: () => Promise<Browser>;
	readonly close: () => Promise<void>;
}

function browserSession(
	choice: BrowserChoice | undefined,
	reporter: BuildReporter | undefined
): BrowserSession {
	let launched: Promise<Browser> | undefined;
	return {
		browser: async () => {
			const running = await launched?.catch(() => undefined);
			if (running === undefined || !running.isConnected()) {
				launched = launchBrowser(choice, reporter);
			}
			return launched!;
		},
		close: async () => {
			if (launched !== undefined) {
				await (await launched.catch(() => undefined))?.close();
			}
		},
	};
}

/** Runs a mode with a browser session, which is closed whatever the end of the run. */
async function withBrowser<T>(
	options: DeckBuildOptions,
	run: (session: BrowserSession) => Promise<T>
): Promise<T> {
	const session = browserSession(options.browser, options.reporter);
	try {
		return await run(session);
	} finally {
		await session.close();
	}
}

/** The deck of a run of a mode, with the title and the names of the slides that the run takes. */
interface DeckRun {
	readonly deck: Deck;
	readonly facts: DeckOptions;
}

/**
 * The deck of the options with its title and the names of its slides, after a warning for each
 * key of the settings file of a file deck that the build ignores.
 */
function openDeck(options: DeckBuildOptions): DeckRun {
	const deck = deckOf(options.project);
	const facts = deckOptions(deck, options.given);
	if (deck.kind === DeckKind.FILE) {
		reportWarnings(
			options.reporter,
			readDeckFile(deck.settingsFile).warnings
		);
	}
	return { deck, facts };
}

function readSlides(
	options: DeckBuildOptions,
	{ deck, facts }: DeckRun
): { slides: readonly DeckPage[]; source: string } {
	const { slides, source, hidden } = readDeckSlides(deck, facts);
	const line = hiddenLine(hidden);
	if (line !== undefined) {
		reportLine(options.reporter, line);
	}
	return { slides, source };
}

/** Raises `DeckError` for a run without a page to show, with the folder of a folder deck or the slides of a file deck. */
function requirePages(
	{ deck, facts }: DeckRun,
	slides: readonly DeckPage[]
): void {
	if (slides.length === 0) {
		const place =
			deck.kind === DeckKind.FILE
				? settingPath(deck.folder, facts.deck)
				: deck.folder;
		throw new DeckError(`${place} holds no pages`);
	}
}

/**
 * Warns of each section file that is not in the form of the editor. A check that cannot run, such
 * as without the editor of draw.io in the folder of the extension, is a warning as well, and the
 * build goes on.
 */
async function reportSlideFileForms(
	options: DeckBuildOptions,
	{ deck, facts }: DeckRun,
	session: BrowserSession
): Promise<void> {
	try {
		reportWarnings(
			options.reporter,
			await slideFileFormWarnings(
				deckSlideFiles(deck, facts),
				deck.folder,
				formCacheFile(deck),
				{
					extensionRoot: options.extensionRoot,
					browser: session.browser,
					signal: options.signal,
				}
			)
		);
	} catch (error) {
		if (error instanceof BuildCancelled) {
			throw error;
		}
		reportWarnings(options.reporter, [
			`the check of the form of the section files did not run: ${failureText(
				error
			)}`,
		]);
	}
}

/** Raises `DeckError` for a file deck whose build folder another deck writes as well, as `buildFolders.ts` says. */
function requireOwnBuildFolder(deck: Deck): void {
	const others = slidesOfSharedBuildFolder(deck);
	if (others !== undefined) {
		throw new DeckError(
			`${deck.folder} also holds the presentation of ${others}, whose build writes into ${deck.buildFolder} as well, so give ${deck.settingsFile} and its slides another name than ${deck.name}`
		);
	}
}

/** Assembles the deck and exports each page to an SVG in `slides/` of the build folder. */
async function exportSlides(
	options: DeckBuildOptions,
	run: DeckRun,
	session: BrowserSession
): Promise<ExportedDeck> {
	const { deck } = run;
	const project = deck.folder;
	const { extensionRoot, reporter, signal } = options;
	requireOwnBuildFolder(deck);
	const outdir = path.join(deck.buildFolder, SLIDES_FOLDER);
	fs.mkdirSync(outdir, { recursive: true });
	const { slides, source } = readSlides(options, run);
	await reportSlideFileForms(options, run, session);
	const settings = readBuildSettings(deck);
	const fileOf = (setting: string) => fileOfSetting(deck, setting);
	const colors = readDeckColors(project, settings, extensionRoot, fileOf);
	reportWarnings(reporter, colors.warnings);
	const listStyles = readListStyles(
		project,
		settings,
		extensionRoot,
		colors.value,
		fileOf
	);
	reportWarnings(reporter, listStyles.warnings);
	const deckStyles = readDeckStyles(
		settings["drawSlidesCode.deckStyles"],
		loadDeckStyleRules(pluginFile(extensionRoot, DECK_STYLE_RULES))
	);
	reportWarnings(
		reporter,
		deckStyles.problems.map((problem) => problem.replace(/\.$/, ""))
	);
	throwIfCancelled(signal);
	const pictures = await takePagePictures({
		slides,
		project,
		folder: path.join(deck.buildFolder, PAGE_SNAPSHOTS),
		browser: session.browser,
		settings: options.snapshotSettings ?? {},
		reporter,
		signal,
	});
	const commandsFile = pluginFile(extensionRoot, MATHJAX_COMMANDS);
	requirePages(run, slides);
	const written = writeAssembly(
		slides,
		{
			project,
			colors: colors.value,
			styles: deckStyles.styles,
			missingCommands: readMissingCommands(
				commandsFile,
				fs.readFileSync(commandsFile, "utf8")
			),
			pictures,
		},
		deck.buildFolder
	);
	const { assembled, sections } = written;
	reportWarnings(reporter, assembled.warnings);
	reportLine(reporter, countLine(sections, source));
	if (options.isOutlineReported) {
		outlineLines(sections, assembled.total).forEach((line) =>
			reportLine(reporter, line)
		);
	}
	const [first] = assembled.pages;
	await exportPages({
		assembled: assembled.text,
		outdir,
		pageCount: assembled.pages.length,
		width: first.width,
		height: first.height,
		cache: path.join(deck.buildFolder, EXPORT_CACHE),
		viewer: options.exportSettings?.viewer ?? viewerFile(extensionRoot),
		markerCss: listMarkerCss(
			pluginFile(extensionRoot, LIST_MARKER_RULES),
			listStyles.value
		),
		browser: await session.browser(),
		settings: options.exportSettings ?? {},
		reporter,
		signal,
	});
	makeSlidesLight(outdir, assembled.pages.length);
	removeSlidesBeyond(outdir, assembled.pages.length);
	return {
		slides,
		sections,
		pageCount: assembled.pages.length,
		width: first.width,
		height: first.height,
	};
}

/** Writes the HTML file from the SVGs. */
function writeHtml(
	options: DeckBuildOptions,
	{ deck, facts }: DeckRun,
	exported: ExportedDeck
): string {
	const target = path.resolve(
		options.htmlFile ?? path.join(deck.buildFolder, deck.name + ".html")
	);
	const result = writeHtmlDeck({
		target,
		title: facts.title || deck.name,
		project: deck.folder,
		svgFolder: path.join(deck.buildFolder, SLIDES_FOLDER),
		pages: exported.slides,
		sections: exported.sections,
		width: exported.width,
		height: exported.height,
		extensionRoot: options.extensionRoot,
	});
	reportWarnings(options.reporter, result.warnings);
	result.lines.forEach((line) => reportLine(options.reporter, line));
	reportProgress(options.reporter, BuildStep.HTML, 1, 1);
	return target;
}

/** Prints the PDF from the SVGs. */
async function writePdf(
	options: DeckBuildOptions,
	{ deck }: DeckRun,
	exported: ExportedDeck,
	session: BrowserSession
): Promise<string> {
	const output = path.resolve(
		options.pdfFile ?? path.join(deck.buildFolder, deck.name + ".pdf")
	);
	throwIfCancelled(options.signal);
	await printPdf({
		svgFolder: path.join(deck.buildFolder, SLIDES_FOLDER),
		pageCount: exported.pageCount,
		output,
		width: exported.width,
		height: exported.height,
		bookmarks: pdfOutline(exported.sections),
		browser: await session.browser(),
	});
	reportLine(
		options.reporter,
		`${exported.pageCount} pages printed to ${output}`
	);
	reportProgress(options.reporter, BuildStep.PDF, 1, 1);
	return output;
}

/** Exports the slides once, then writes the HTML file and the PDF from them. */
export function buildDeck(options: DeckBuildOptions): Promise<DeckBuildResult> {
	return withBrowser(options, async (session) => {
		const run = openDeck(options);
		const exported = await exportSlides(options, run, session);
		const htmlFile = writeHtml(options, run, exported);
		const pdfFile = await writePdf(options, run, exported, session);
		return { htmlFile, pdfFile };
	});
}

/** Exports the slides and writes the HTML file, with the browser of the session. */
async function buildHtmlWith(
	options: DeckBuildOptions,
	session: BrowserSession
): Promise<DeckBuildResult> {
	const run = openDeck(options);
	const exported = await exportSlides(options, run, session);
	return { htmlFile: writeHtml(options, run, exported) };
}

/** Exports the slides and writes the HTML file. */
export function buildDeckHtml(
	options: DeckBuildOptions
): Promise<DeckBuildResult> {
	return withBrowser(options, (session) => buildHtmlWith(options, session));
}

/** Exports the slides and prints the PDF. */
export function buildDeckPdf(
	options: DeckBuildOptions
): Promise<DeckBuildResult> {
	return withBrowser(options, async (session) => {
		const run = openDeck(options);
		const exported = await exportSlides(options, run, session);
		return { pdfFile: await writePdf(options, run, exported, session) };
	});
}

/** The time of the last change of a file in milliseconds, or undefined when it has gone. */
function changedAt(file: string): number | undefined {
	return fs.statSync(file, { throwIfNoEntry: false })?.mtimeMs;
}

function filesBelow(folder: string): string[] {
	if (!fs.existsSync(folder)) {
		return [];
	}
	return fs
		.readdirSync(folder, { withFileTypes: true })
		.flatMap((entry) =>
			entry.isDirectory()
				? filesBelow(path.join(folder, entry.name))
				: [path.join(folder, entry.name)]
		);
}

/**
 * The name and the time of each file a build reads: the slides, the files of `assets/` and the
 * settings, which hold the colors. A file renamed, added or deleted changes the state as a saved
 * one does. The slides folder of a file deck may be the deck folder, into which a build writes, so
 * its section files alone count there.
 */
function deckState({ deck, facts }: DeckRun): string {
	const found = findDeckSlides(deck, facts);
	const files = [
		...(found.isFolder
			? fs
					.readdirSync(found.location)
					.filter(
						(name) =>
							deck.kind === DeckKind.FOLDER ||
							isSectionFileName(name)
					)
					.map((name) => path.join(found.location, name))
			: [found.location]),
		...filesBelow(path.join(deck.folder, "assets")),
		path.join(deck.folder, DECK_SETTINGS),
		deck.settingsFile,
	];
	return JSON.stringify(
		[...new Set(files)]
			.sort()
			.map((file) => [file, changedAt(file) ?? null])
	);
}

/** Waits the milliseconds, or less when the signal is aborted. */
function pause(
	milliseconds: number,
	signal: AbortSignal | undefined
): Promise<void> {
	return new Promise((resolve) => {
		const timer = setTimeout(done, milliseconds);
		function done() {
			clearTimeout(timer);
			signal?.removeEventListener("abort", done);
			resolve();
		}
		signal?.addEventListener("abort", done);
	});
}

/**
 * Writes the HTML file again after every change of a file that the build reads, for a browser
 * that shows it to reload, until the signal is aborted. A build that fails, such as on a file
 * half written, is reported through `onFailure`, and the next change builds again. One browser
 * serves every build of the watch, so a build after a save does not wait for a browser to start.
 */
export function watchDeck(options: WatchOptions): Promise<void> {
	return withBrowser(options, (session) => watchWith(options, session));
}

/** What a watch of a folder deck says that it watches: its slides, or its folder when they do not exist. */
function watchedFolderPlace({ deck, facts }: DeckRun): string {
	return (
		findSlidesLocation(deck.folder, facts.slidesDir, facts.deck)
			?.location ?? deck.folder
	);
}

/**
 * What a watch of a file deck says that it watches: its settings file, with its slides when the
 * file reads.
 */
function watchedFilePlace(deck: Deck): string {
	try {
		const slides = settingPath(deck.folder, deckOptions(deck).deck);
		return `${slides} and ${deck.settingsFile}`;
	} catch (error) {
		if (error instanceof DeckError) {
			return deck.settingsFile;
		}
		throw error;
	}
}

/**
 * The deck of a watch at each look, with the line that names what the watch watches. The slides of
 * a file deck are those that its settings file names at the look, which raises `DeckError` for a
 * file that does not read. A folder deck keeps the facts of its start.
 */
function watchedDeck(
	deck: Deck,
	given: Partial<DeckOptions> | undefined
): { place: string; runNow: () => DeckRun } {
	if (deck.kind === DeckKind.FILE) {
		return {
			place: watchedFilePlace(deck),
			runNow: () => ({ deck, facts: deckOptions(deck, given) }),
		};
	}
	const run = { deck, facts: deckOptions(deck, given) };
	return { place: watchedFolderPlace(run), runNow: () => run };
}

async function watchWith(
	given: WatchOptions,
	session: BrowserSession
): Promise<void> {
	const deck = deckOf(given.project);
	const options = { ...given, project: deck };
	const { place, runNow } = watchedDeck(deck, options.given);
	reportLine(
		options.reporter,
		`watching ${place} until the watch is stopped`
	);
	let last: string | undefined;
	while (!options.signal?.aborted) {
		let state: string;
		try {
			state = deckState(runNow());
		} catch (error) {
			state = failureText(error);
		}
		if (state !== last) {
			last = state;
			try {
				await buildHtmlWith(options, session);
			} catch (error) {
				if (error instanceof BuildCancelled) {
					return;
				}
				options.reporter?.onFailure?.(failureText(error));
			}
		}
		await pause(options.intervalMs ?? 1000, options.signal);
	}
}

/**
 * Reports the outline of the deck without building it: the hidden pages, the count line, and the
 * sections with the slides and their pages. Raises `DeckError` for a deck without pages.
 */
export function reportDeckOutline(options: DeckBuildOptions): void {
	const run = openDeck(options);
	const { slides, source } = readSlides(options, run);
	requirePages(run, slides);
	const sections = deckOutline(slides);
	reportLine(options.reporter, countLine(sections, source));
	outlineLines(sections, mainTotal(slides)).forEach((line) =>
		reportLine(options.reporter, line)
	);
}

/**
 * Checks the spelling and the grammar of every label of the deck with LanguageTool, reports each
 * issue with its slide, and returns the number of issues.
 */
export async function checkDeck(options: CheckOptions): Promise<number> {
	const run = openDeck(options);
	const { deck } = run;
	const { slides } = readSlides(options, run);
	const server =
		options.languageTool ??
		String(
			slideSetting(
				readBuildSettings(deck),
				options.extensionRoot,
				"languageTool"
			)
		);
	return checkLanguage({
		slides,
		project: deck.folder,
		words:
			deck.kind === DeckKind.FILE
				? readDeckFile(deck.settingsFile).words
				: [],
		server,
		extensionRoot: options.extensionRoot,
		reporter: options.reporter,
		signal: options.signal,
	});
}

/**
 * Writes the picture of each cell of the slide files of the deck as data from its file in
 * `assets/`, for a draw.io editor that finds no picture beside the drawing, and reports the files
 * written and each picture whose file does not exist.
 */
export function embedDeckPictures(options: DeckBuildOptions): void {
	const { deck, facts } = openDeck(options);
	const result = embedSlideFilePictures(deck, facts.slidesDir, facts.deck);
	result.lines.forEach((line) => reportLine(options.reporter, line));
	reportWarnings(options.reporter, result.warnings);
}

/**
 * Reads the form of each section file of the deck in the draw.io editor of the headless browser, as
 * `slideFileForms.ts` says.
 */
export function readDeckSlideFileForms(
	options: DeckBuildOptions
): Promise<SlideFileForm[]> {
	const { deck, facts } = openDeck(options);
	return withBrowser(options, (session) =>
		readSlideFileForms(deckSlideFiles(deck, facts), {
			extensionRoot: options.extensionRoot,
			browser: session.browser,
			signal: options.signal,
		})
	);
}

/**
 * Writes each section file of the deck that is not in the form of the editor in that form, or only
 * reports those files when `isWritten` is false, and returns the forms. The report names each
 * file written or out of the form, and warns of each file without that form.
 */
export async function normalizeDeckSlideFiles(
	options: DeckBuildOptions,
	isWritten = true
): Promise<SlideFileForm[]> {
	const deck = deckOf(options.project);
	const forms = await readDeckSlideFileForms({ ...options, project: deck });
	const written = isWritten ? writeNormalForms(forms) : undefined;
	const report = normalizationReport(forms, written, deck.folder);
	report.lines.forEach((line) => reportLine(options.reporter, line));
	reportWarnings(options.reporter, report.warnings);
	return forms;
}
