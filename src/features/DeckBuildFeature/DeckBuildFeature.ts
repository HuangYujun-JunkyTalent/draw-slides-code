import { Disposable } from "@hediet/std/disposable";
import { fork } from "child_process";
import * as fs from "fs";
import * as path from "path";
import {
	CancellationToken,
	commands,
	Diagnostic,
	DiagnosticCollection,
	DiagnosticSeverity,
	env,
	languages,
	OutputChannel,
	Progress,
	ProgressLocation,
	Range,
	StatusBarAlignment,
	StatusBarItem,
	Uri,
	window,
	workspace,
} from "vscode";
import {
	BuildCancelled,
	BuildReporter,
	BuildStep,
	LanguageIssue,
} from "../../deck/buildEvents";
import { BrowserNotFound } from "../../deck/deckBrowser";
import { failureText } from "../../deck/deckError";
import {
	buildDeck,
	buildDeckHtml,
	buildDeckPdf,
	checkDeck,
	DeckBuildOptions,
	DeckBuildResult,
	readDeckSlideFileForms,
	reportDeckOutline,
	watchDeck,
} from "../../deck/deckBuild";
import type { DeckFileMove } from "../../deck/deckFileMove";
import {
	colorsFromTex,
	exportColorsToTex,
	importColorsFromTex,
} from "../../deck/colorSettings";
import { currentSlideFiles, Deck } from "../../deck/deckReference";
import { COLORS } from "../../deck/deckSettings";
import {
	isNormal,
	normalizationReport,
	SlideFileForm,
	writeNormalForms,
} from "../../deck/slideFileForms";
import { registerFailableCommand } from "../../utils/registerFailableCommand";
import { chooseDeck, isUnsaved } from "./deckChoice";
import { cellPlace, issueText, progressText } from "./deckCommandTargets";

const settingSection = "drawSlidesCode";
const browserPathSetting = "browserPath";
const showOutputButton = "Show Output";
const installButton = "Install Chromium";
const browserSettingButton = "Set the Browser Path";
const openHtmlButton = "Open HTML File";
const openPdfButton = "Open PDF";
const showProblemsButton = "Show Problems";
const importButton = "Import";
const openFileButton = "Open File";
const writeButton = "Write";

/** A build mode of a command, with the title of the command. */
interface BuildCommand {
	readonly command: string;
	readonly title: string;
	/** What the notification of progress says, before the name of the deck. */
	readonly action: string;
	readonly run: (options: DeckBuildOptions) => Promise<DeckBuildResult>;
}

const buildCommands: readonly BuildCommand[] = [
	{
		command: "drawSlidesCode.buildDeck",
		title: "Build the Presentation",
		action: "Building the HTML file and the PDF of",
		run: buildDeck,
	},
	{
		command: "drawSlidesCode.buildDeckHtml",
		title: "Build the HTML File of the Presentation",
		action: "Building the HTML file of",
		run: buildDeckHtml,
	},
	{
		command: "drawSlidesCode.buildDeckPdf",
		title: "Build the PDF of the Presentation",
		action: "Building the PDF of",
		run: buildDeckPdf,
	},
];

/** A watch of a deck, which its controller stops. */
interface DeckWatch {
	readonly controller: AbortController;
	readonly statusBarItem: StatusBarItem;
}

/**
 * The commands that build a presentation, watch it, check its language, show its outline,
 * convert its colors from and to TeX, write its section files in the form of the editor, and
 * install the browser of the build. A command runs on the deck of the drawing or of the settings
 * file in the active editor, or else of a workspace folder, as `chooseDeck` says. The output goes
 * to the output channel, the issues of the check to the Problems view, and a build shows its
 * progress in a notification whose button Cancel stops it.
 */
export class DeckBuildFeature {
	public readonly dispose = Disposable.fn();
	/** What runs on each deck with a build or a check that runs, by the key of the deck. */
	private readonly busyDecks = new Map<string, string>();
	/** The watches by the keys of their decks. */
	private readonly watches = new Map<string, DeckWatch>();
	/** The slide files in which the last check of a deck found an issue, by the key of the deck. */
	private readonly checkedFiles = new Map<string, readonly string[]>();
	private readonly problems: DiagnosticCollection;

	constructor(
		private readonly log: OutputChannel,
		private readonly extensionRoot: string
	) {
		this.problems = this.dispose.track(
			languages.createDiagnosticCollection("DrawSlidesCode")
		);
		for (const build of buildCommands) {
			this.register(build.command, (target) => this.build(build, target));
		}
		this.register("drawSlidesCode.watchDeck", (target) => this.watch(target));
		this.register("drawSlidesCode.stopWatchingDeck", (key) =>
			this.stopWatching(typeof key === "string" ? key : undefined)
		);
		this.register("drawSlidesCode.checkDeck", (target) => this.check(target));
		this.register("drawSlidesCode.outlineDeck", (target) =>
			this.showOutline(target)
		);
		this.register("drawSlidesCode.importColorsFromTex", (target) =>
			this.importColors(target)
		);
		this.register("drawSlidesCode.exportColorsToTex", (target) =>
			this.exportColors(target)
		);
		this.register("drawSlidesCode.installBrowser", () =>
			this.installBrowser()
		);
		this.register("drawSlidesCode.normalizeSections", (target) =>
			this.normalize(target)
		);
		this.dispose.track({
			dispose: () => {
				for (const watch of this.watches.values()) {
					watch.controller.abort();
					watch.statusBarItem.dispose();
				}
			},
		});
	}

	private register(
		command: string,
		run: (target: unknown) => Promise<void> | void
	): void {
		this.dispose.track(registerFailableCommand(command, run));
	}

	/** The options of a build of the deck, with the browser of the setting. */
	private buildOptions(
		deck: Deck,
		reporter: BuildReporter,
		signal: AbortSignal | undefined
	): DeckBuildOptions {
		const browserPath = workspace
			.getConfiguration(settingSection)
			.get<string>(browserPathSetting, "")
			.trim();
		return {
			project: deck,
			extensionRoot: this.extensionRoot,
			browser: browserPath === "" ? {} : { executablePath: browserPath },
			reporter,
			signal,
		};
	}

	/** A reporter that writes the lines and the warnings into the output channel, and counts the warnings. */
	private logReporter(
		progress?: Progress<{ message?: string }>
	): BuildReporter & { readonly warnings: () => number } {
		let warnings = 0;
		return {
			onLine: (line) => this.log.appendLine(line),
			onWarning: (warning) => {
				warnings += 1;
				this.log.appendLine(`warning: ${warning}`);
			},
			onFailure: (reason) =>
				this.log.appendLine(`build failed: ${reason}`),
			onProgress: (step) =>
				progress?.report({ message: progressText(step) }),
			warnings: () => warnings,
		};
	}

	/**
	 * The deck that a command runs on, as `chooseDeck` finds it, or undefined, after a message, when
	 * the workspace is untrusted or the command has no deck.
	 */
	private async chooseDeck(
		target: unknown,
		title: string
	): Promise<Deck | undefined> {
		if (!workspace.isTrusted) {
			window.showErrorMessage(
				`${title} runs a browser on the files of the workspace and reads its settings, so the command runs only in a trusted workspace. Trust the workspace with the command Workspaces: Manage Workspace Trust, then run the command again.`
			);
			return undefined;
		}
		return chooseDeck(target, title, this.extensionRoot);
	}

	/** Whether the deck is free, after a message that names what runs on it when it is not. */
	public isFree(deck: Deck): boolean {
		const { name, key } = deck;
		if (this.watches.has(key)) {
			window.showWarningMessage(
				`${name} is watched, so the command leaves it to the watch. The command Stop Watching the Presentation stops the watch.`
			);
			return false;
		}
		const running = this.busyDecks.get(key);
		if (running !== undefined) {
			window.showWarningMessage(
				`${name} has ${running} running. Run the command again after it.`
			);
			return false;
		}
		return true;
	}

	/**
	 * Runs a step on the deck with a notification of its progress whose button Cancel aborts the
	 * signal, and keeps other builds of the deck out while it runs.
	 */
	private async withProgress<T>(
		deck: Deck,
		running: string,
		title: string,
		run: (
			progress: Progress<{ message?: string }>,
			signal: AbortSignal
		) => Promise<T>
	): Promise<T> {
		this.busyDecks.set(deck.key, running);
		try {
			return await window.withProgress(
				{
					location: ProgressLocation.Notification,
					title,
					cancellable: true,
				},
				(progress, token: CancellationToken) => {
					const controller = new AbortController();
					token.onCancellationRequested(() => controller.abort());
					return run(progress, controller.signal);
				}
			);
		} finally {
			this.busyDecks.delete(deck.key);
		}
	}

	/**
	 * Says why a command stopped, and offers what helps: the installation of a browser, or the
	 * output. An error other than `DeckError` is reported in the same way, with its message.
	 */
	private showStop(action: string, error: unknown): void {
		if (error instanceof BuildCancelled) {
			this.log.appendLine(`${action}: ${error.message}`);
			window.showInformationMessage(`${action} was cancelled.`);
			return;
		}
		const reason = failureText(error);
		this.log.appendLine(`${action} stopped: ${reason}`);
		if (error instanceof BrowserNotFound) {
			window
				.showErrorMessage(
					`${action} stopped: ${error.message}`,
					installButton,
					browserSettingButton
				)
				.then((choice) => {
					if (choice === installButton) {
						this.installBrowser();
					} else if (choice === browserSettingButton) {
						commands.executeCommand(
							"workbench.action.openSettings",
							`${settingSection}.${browserPathSetting}`
						);
					}
				});
			return;
		}
		this.showErrorWithOutput(`${action} stopped: ${reason}`);
	}

	private showErrorWithOutput(message: string): void {
		window.showErrorMessage(message, showOutputButton).then((choice) => {
			if (choice === showOutputButton) {
				this.log.show();
			}
		});
	}

	private async build(build: BuildCommand, target: unknown): Promise<void> {
		const deck = await this.chooseDeck(target, build.title);
		if (deck === undefined || !this.isFree(deck)) {
			return;
		}
		const { name } = deck;
		const action = `${build.title} on ${name}`;
		this.log.appendLine(`${build.title}: ${deck.key}`);
		let warnings = 0;
		let result: DeckBuildResult;
		try {
			result = await this.withProgress(
				deck,
				"a build",
				`${build.action} ${name}`,
				(progress, signal) => {
					const reporter = this.logReporter(progress);
					return build
						.run(this.buildOptions(deck, reporter, signal))
						.finally(() => (warnings = reporter.warnings()));
				}
			);
		} catch (error) {
			return this.showStop(action, error);
		}
		const written = [result.htmlFile, result.pdfFile].filter(
			(file): file is string => file !== undefined
		);
		const buttons = [
			...(result.htmlFile === undefined ? [] : [openHtmlButton]),
			...(result.pdfFile === undefined ? [] : [openPdfButton]),
			...(warnings > 0 ? [showOutputButton] : []),
		];
		const choice = await window.showInformationMessage(
			`${written
				.map((file) => path.relative(deck.folder, file))
				.join(" and ")} of ${name} written${
				warnings > 0
					? `, with ${warnings} warning${
							warnings > 1 ? "s" : ""
					  } in the output`
					: ""
			}.`,
			...buttons
		);
		if (choice === openHtmlButton) {
			env.openExternal(Uri.file(result.htmlFile!));
		} else if (choice === openPdfButton) {
			env.openExternal(Uri.file(result.pdfFile!));
		} else if (choice === showOutputButton) {
			this.log.show();
		}
	}

	/**
	 * Starts a watch of the deck, which writes the HTML file again after every save until the
	 * command Stop Watching the Presentation, or a click on its item in the status bar, stops it.
	 */
	private async watch(target: unknown): Promise<void> {
		const title = "Watch the Presentation";
		const deck = await this.chooseDeck(target, title);
		if (deck === undefined || !this.isFree(deck)) {
			return;
		}
		const { name } = deck;
		const statusBarItem = window.createStatusBarItem(
			StatusBarAlignment.Left
		);
		const watching = `$(eye) ${name}`;
		statusBarItem.text = watching;
		statusBarItem.tooltip = `Watching ${deck.key}: the HTML file is written again after every save. Click to stop the watch.`;
		statusBarItem.command = {
			title: "Stop Watching the Presentation",
			command: "drawSlidesCode.stopWatchingDeck",
			arguments: [deck.key],
		};
		statusBarItem.show();
		const controller = new AbortController();
		this.watches.set(deck.key, { controller, statusBarItem });
		this.log.appendLine(`${title}: ${deck.key}`);
		const reporter: BuildReporter = {
			...this.logReporter(),
			onProgress: (progress) => {
				statusBarItem.text =
					progress.step === BuildStep.HTML
						? watching
						: `$(sync~spin) ${name}: ${progressText(progress)}`;
			},
			onFailure: (reason) => {
				this.log.appendLine(`build failed: ${reason}`);
				statusBarItem.text = `$(warning) ${name}`;
				statusBarItem.tooltip = `Watching ${deck.key}: the last build failed: ${reason}. Click to stop the watch.`;
			},
		};
		watchDeck(this.buildOptions(deck, reporter, controller.signal))
			.catch((error) => this.showStop(`${title} on ${name}`, error))
			.finally(() => {
				statusBarItem.dispose();
				this.watches.delete(deck.key);
				this.log.appendLine(`${title}: ${deck.key} stopped`);
			});
		window.showInformationMessage(
			`Watching ${name}: the HTML file is written again after every save. A click on the item ${name} in the status bar stops the watch.`
		);
	}

	private async stopWatching(key: string | undefined): Promise<void> {
		const keys = [...this.watches.keys()];
		const chosen =
			key ??
			(keys.length <= 1
				? keys[0]
				: await window.showQuickPick(keys, {
						placeHolder: "The presentation whose watch stops",
				  }));
		if (chosen === undefined) {
			if (keys.length === 0) {
				window.showInformationMessage("No presentation is watched.");
			}
			return;
		}
		this.watches.get(chosen)?.controller.abort();
	}

	/** Checks the language of the deck, and puts each issue into the Problems view at its cell. */
	private async check(target: unknown): Promise<void> {
		const title = "Check the Spelling and Grammar of the Presentation";
		const deck = await this.chooseDeck(target, title);
		if (deck === undefined || !this.isFree(deck)) {
			return;
		}
		const { name } = deck;
		this.log.appendLine(`${title}: ${deck.key}`);
		const issues = new Array<LanguageIssue>();
		let count: number;
		try {
			count = await this.withProgress(
				deck,
				"a check",
				`Checking the spelling and the grammar of ${name}`,
				(progress, signal) =>
					checkDeck(
						this.buildOptions(
							deck,
							{
								...this.logReporter(progress),
								onIssue: (issue) => issues.push(issue),
							},
							signal
						)
					)
			);
		} catch (error) {
			return this.showStop(`${title} on ${name}`, error);
		}
		this.showIssues(deck, issues);
		const choice = await window.showInformationMessage(
			count === 0
				? `The check found no issue in ${name}.`
				: `The check found ${count} issue${
						count > 1 ? "s" : ""
				  } in ${name}, in the Problems view.`,
			...(count === 0 ? [] : [showProblemsButton])
		);
		if (choice === showProblemsButton) {
			commands.executeCommand("workbench.actions.view.problems");
		}
	}

	/**
	 * Replaces the problems of the deck by the issues, each at its cell. The problems of another deck
	 * of the same folder stay.
	 */
	private showIssues(deck: Deck, issues: readonly LanguageIssue[]): void {
		for (const file of [
			...(this.checkedFiles.get(deck.key) ?? []),
			...currentSlideFiles(deck),
		]) {
			this.problems.delete(Uri.file(file));
		}
		const byFile = new Map<string, Diagnostic[]>();
		const texts = new Map<string, string>();
		for (const issue of issues) {
			if (!texts.has(issue.file)) {
				texts.set(issue.file, fs.readFileSync(issue.file, "utf8"));
			}
			const place = cellPlace(
				texts.get(issue.file)!,
				issue.pagePosition,
				issue.cellId
			);
			const diagnostic = new Diagnostic(
				new Range(
					place.line,
					place.character,
					place.line,
					place.character + place.length
				),
				issueText(issue),
				DiagnosticSeverity.Warning
			);
			diagnostic.source = "LanguageTool";
			byFile.set(issue.file, [
				...(byFile.get(issue.file) ?? []),
				diagnostic,
			]);
		}
		for (const [file, diagnostics] of byFile) {
			this.problems.set(Uri.file(file), diagnostics);
		}
		this.checkedFiles.set(deck.key, [...byFile.keys()]);
	}

	/**
	 * Shows the problems of the last check of a folder deck that moved to a settings file on its
	 * drawings under their new names, and keeps them for the next check of the file deck to replace.
	 */
	public followMove({ source, target, renames }: DeckFileMove): void {
		const newNames = new Map(renames.map(({ from, to }) => [from, to]));
		const files = (this.checkedFiles.get(source.key) ?? []).map((file) => {
			const place = newNames.get(file) ?? file;
			const diagnostics = this.problems.get(Uri.file(file));
			this.problems.delete(Uri.file(file));
			this.problems.set(Uri.file(place), diagnostics);
			return place;
		});
		this.checkedFiles.delete(source.key);
		this.checkedFiles.set(target.key, files);
	}

	/** Writes the outline of the deck into the output channel, and shows the channel. */
	private async showOutline(target: unknown): Promise<void> {
		const title = "Show the Outline of the Presentation";
		const deck = await this.chooseDeck(target, title);
		if (deck === undefined) {
			return;
		}
		this.log.appendLine(`${title}: ${deck.key}`);
		this.log.show(true);
		try {
			reportDeckOutline(
				this.buildOptions(deck, this.logReporter(), undefined)
			);
		} catch (error) {
			this.showStop(`${title} of ${deck.name}`, error);
		}
	}

	/**
	 * Writes the colors of TeX files that the user chooses into `drawSlidesCode.colors` of the
	 * deck, after a confirmation, since the colors replace those of the setting.
	 */
	private async importColors(target: unknown): Promise<void> {
		const title = "Import Colors from TeX";
		const deck = await this.chooseDeck(target, title);
		if (deck === undefined) {
			return;
		}
		const files = await window.showOpenDialog({
			title: `${title}: the TeX files whose \\definecolor lines give the colors of ${
				deck.name
			}`,
			defaultUri: Uri.file(deck.folder),
			canSelectFiles: true,
			canSelectFolders: false,
			canSelectMany: true,
			filters: { TeX: ["tex", "sty"] },
			openLabel: "Import Colors",
		});
		if (files === undefined || files.length === 0) {
			return;
		}
		const settings = deck.settingsFile;
		if (isUnsaved(settings)) {
			window.showErrorMessage(
				`${settings} has unsaved changes, so ${title} leaves it as it is. Save or revert the file, then run the command again.`
			);
			return;
		}
		const paths = files.map((file) => file.fsPath);
		let count: number;
		try {
			count = colorsFromTex(paths).colors.members.length;
		} catch (error) {
			return this.showStop(title, error);
		}
		const answer = await window.showInformationMessage(
			`Replace the colors of ${COLORS} in ${settings} with the ${count} colors of ${paths
				.map((file) => path.basename(file))
				.join(", ")}?`,
			{
				modal: true,
				detail: `The other settings of the file and its comments stay as they are.`,
			},
			importButton
		);
		if (answer !== importButton) {
			return;
		}
		try {
			const result = importColorsFromTex(deck, paths);
			this.log.appendLine(result.line);
			result.warnings.forEach((warning) =>
				this.log.appendLine(`warning: ${warning}`)
			);
			if (result.warnings.length > 0) {
				this.showErrorWithOutput(
					`${result.line}, with ${result.warnings.length} warnings in the output.`
				);
			} else {
				window.showInformationMessage(`${result.line}.`);
			}
		} catch (error) {
			this.showStop(title, error);
		}
	}

	/** Writes the colors of `drawSlidesCode.colors` of the deck into a TeX file that the user names. */
	private async exportColors(target: unknown): Promise<void> {
		const title = "Export Colors to TeX";
		const deck = await this.chooseDeck(target, title);
		if (deck === undefined) {
			return;
		}
		const file = await window.showSaveDialog({
			title: `${title}: the TeX file of the colors of ${
				deck.name
			}`,
			defaultUri: Uri.file(path.join(deck.folder, "colors.tex")),
			filters: { TeX: ["tex"] },
			saveLabel: "Export Colors",
		});
		if (file === undefined) {
			return;
		}
		try {
			const result = exportColorsToTex(deck, file.fsPath);
			this.log.appendLine(result.line);
			const choice = await window.showInformationMessage(
				`${result.line}.`,
				openFileButton
			);
			if (choice === openFileButton) {
				window.showTextDocument(file);
			}
		} catch (error) {
			this.showStop(title, error);
		}
	}

	/**
	 * Writes the section files of the deck that are not in the form of the editor in that form, as
	 * `slideFileForms.ts` says, after a confirmation that names them. A file with unsaved changes
	 * stays as it is, since the text on disk is not the one that the editor holds.
	 */
	private async normalize(target: unknown): Promise<void> {
		const title = "Normalize Section Files";
		const deck = await this.chooseDeck(target, title);
		if (deck === undefined || !this.isFree(deck)) {
			return;
		}
		const { name } = deck;
		this.log.appendLine(`${title}: ${deck.key}`);
		let forms: SlideFileForm[];
		try {
			forms = await this.withProgress(
				deck,
				"a normalization",
				`Reading the section files of ${name} in the draw.io editor`,
				(progress, signal) =>
					readDeckSlideFileForms(
						this.buildOptions(
							deck,
							this.logReporter(progress),
							signal
						)
					)
			);
		} catch (error) {
			return this.showStop(`${title} on ${name}`, error);
		}
		const unsaved = forms.filter((form) => isUnsaved(form.file));
		const writable = forms.filter(
			(form) =>
				form.normal !== undefined &&
				!isNormal(form) &&
				!unsaved.includes(form)
		);
		const fileList = (listed: readonly SlideFileForm[]) =>
			listed.map((form) => path.relative(deck.folder, form.file)).join(", ");
		let written: SlideFileForm[] = [];
		if (writable.length > 0) {
			const answer = await window.showWarningMessage(
				`Write ${writable.length} section file${
					writable.length > 1 ? "s" : ""
				} of ${name} in the form that the editor writes?`,
				{
					modal: true,
					detail: `${fileList(
						writable
					)}. The editor would write this form for each page at its first edit. The cells, their geometry and their text stay as they are.`,
				},
				writeButton
			);
			if (answer !== writeButton) {
				return;
			}
			written = writeNormalForms(writable);
		}
		const report = normalizationReport(
			forms.filter((form) => !unsaved.includes(form)),
			written,
			deck.folder
		);
		report.lines.forEach((line) => this.log.appendLine(line));
		const warnings = [
			...report.warnings,
			...unsaved.map(
				(form) =>
					`${path.relative(
						deck.folder,
						form.file
					)} has unsaved changes, so it stays as it is. Save or revert it, then run the command again.`
			),
		];
		warnings.forEach((warning) =>
			this.log.appendLine(`warning: ${warning}`)
		);
		const summary =
			written.length > 0
				? `${written.length} section file${
						written.length > 1 ? "s" : ""
				  } of ${name} written in the form of the editor`
				: writable.length === 0 && warnings.length === 0
				? `Every section file of ${name} is in the form of the editor`
				: `No section file of ${name} written`;
		if (warnings.length > 0) {
			this.showErrorWithOutput(
				`${summary}, with ${warnings.length} warning${
					warnings.length > 1 ? "s" : ""
				} in the output.`
			);
		} else {
			window.showInformationMessage(`${summary}.`);
		}
	}

	/**
	 * Installs the Chromium of the version of `playwright-core` of the extension into the cache of
	 * Playwright, where the build looks first, with the command line of Playwright, run by the
	 * Node.js of VS Code. The output goes to the output channel.
	 */
	private async installBrowser(): Promise<void> {
		const title = "Install Chromium for the Build";
		const cli = path.join(
			this.extensionRoot,
			"node_modules",
			"playwright-core",
			"cli.js"
		);
		const args = ["install", "chromium"];
		this.log.appendLine(`${title}: node ${cli} ${args.join(" ")}`);
		this.log.show(true);
		const status = await window.withProgress(
			{
				location: ProgressLocation.Notification,
				title: "Installing Chromium for the build",
				cancellable: true,
			},
			(_progress, token) =>
				new Promise<number | string>((resolve) => {
					const child = fork(cli, args, {
						silent: true,
						env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
					});
					child.stdout?.on("data", (data) =>
						this.log.append(String(data))
					);
					child.stderr?.on("data", (data) =>
						this.log.append(String(data))
					);
					token.onCancellationRequested(() => child.kill());
					child.on("error", (error) => resolve(error.message));
					child.on("exit", (code, signal) =>
						resolve(code ?? `stopped by ${signal}`)
					);
				})
		);
		if (status === 0) {
			window.showInformationMessage(
				"Chromium is installed for the build of the presentations."
			);
		} else {
			this.showErrorWithOutput(
				`${title} stopped: the installation ended with ${
					typeof status === "number"
						? `exit status ${status}`
						: status
				}.`
			);
		}
	}
}
