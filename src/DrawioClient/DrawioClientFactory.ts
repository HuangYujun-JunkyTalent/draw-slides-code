import {
	commands,
	Disposable,
	env,
	RelativePattern,
	Webview,
	WebviewOptions,
	OutputChannel,
	Uri,
	window,
	SecretStorage,
	WebviewPanel,
	workspace,
} from "vscode";
import { CustomizedDrawioClient, DrawioConfig, simpleDrawioLibrary } from ".";
import {
	applyDialogConfig,
	mergeDrawioConfig,
	readConfigSecrets,
	readConfigState,
} from "../drawioConfiguration";
import { DeferredReloads } from "./DeferredReloads";
import { Config, DiagramConfig, SlideSize } from "../Config";
import { VSCODE_PASSTHROUGH_KEYS } from "../vscodeShortcuts";
import { appendEmbedParams } from "../utils/appendEmbedParams";
import html from "./webview-content.html";
import { formatValue } from "../utils/formatValue";
import {
	autorun,
	comparer,
	observable,
	reaction,
	runInAction,
	untracked,
} from "mobx";
import { sha256 } from "js-sha256";
import { getDrawioExtensions } from "../DrawioExtensionApi";
import { BufferImpl } from "../utils/buffer";
import {
	LiveSlideSettings,
	readLiveSlideSettings,
	readMathCommands,
	readTemplates,
	SlideTemplate,
	templateFiles,
	checkDeckColorEdit,
	plannedStyleSettingsWrite,
	writeDeckColorEdit,
} from "./slideSettings";
import { RefusedColorEdit } from "./deckColorEdits";
import { writeDeckColorEditWithUses } from "./deckColorUseEdits";
import { DeckColorValueWatch } from "./deckColorValueWatch";
import { DeckStyleRules, DeckStyles, loadDeckStyleRules } from "../deck/deckStyles";
import { templateFile } from "../deck/deckSetUp";
import { currentSlideFiles, Deck, DeckKind } from "../deck/deckReference";
import { RefusedStyleEdit } from "./deckStyleEdits";
import { writeDeckStyleEditWithUses } from "./deckStyleUseEdits";
import { COLOR_LINK_KEYS, TEXT_COLOR_LINK } from "../deck/deckColors";
import { deckDrawingFiles } from "../deck/deckColorFiles";
import { isAtOrBelow } from "../deck/deckFiles";
import { DeckSessions, SLIDE_PLUGINS } from "./deckSession";
import * as path from "path";

/** The watch of the colors of a deck, shared by the open drawings of the deck. */
interface DeckColorWatchEntry {
	readonly watch: DeckColorValueWatch;
	/** The settings of each open drawing of the deck. */
	readonly drawings: Set<DiagramConfig>;
}

/** What the slide plugins of a page of the webview read once, when the page loads. */
interface Slides {
	readonly plugins: { jsCode: string }[];
	readonly deck: Deck;
	readonly templates: SlideTemplate[];
	/** The files that the settings named when `templates` was read. */
	readonly templateNames: TemplateNames;
	readonly mathCommands: string[];
	readonly slideSize: SlideSize;
	readonly languageTool: string;
}

/** The files that the editor reads before it writes the HTML of the webview. */
interface PageFiles {
	/** Undefined for a drawing that is no slide of a deck. */
	readonly slides: Slides | undefined;
	/** The plugins of the settings and of other extensions. */
	readonly otherPlugins: { jsCode: string }[];
	/** The deck and the settings from which the files were read, as `pageKey` gives them. */
	readonly key: PageKey;
}

/** The deck and the settings of a page that the page reads once, each as a text to compare. */
interface PageKey {
	/** Undefined for a drawing of no file deck. */
	readonly deck: string | undefined;
	readonly plugins: string;
}

export class DrawioClientFactory {
	/** The clients of the open drawings of each deck, by the key of the deck. */
	private readonly deckClients = new Map<string, Set<CustomizedDrawioClient>>();

	/** The watch of the colors of each deck with an open drawing, by the key of the deck. */
	private readonly deckColorWatches = new Map<string, DeckColorWatchEntry>();

	/** The problems of each settings file of a deck that the log named last, by the path of the file. */
	private readonly loggedDeckProblems = new Map<string, string>();

	// Reloads of all editors while the Configuration dialog writes the settings
	private readonly dialogReloads = new DeferredReloads();

	private readonly deckSessions = new DeckSessions(
		(line) => this.log.appendLine(line),
		undefined,
		undefined,
		this.config.deckSettingsFiles
	);

	constructor(
		private readonly config: Config,
		private readonly log: OutputChannel,
		private readonly extensionUri: Uri,
		// Stores the API keys of the Configuration dialog
		private readonly secrets: SecretStorage
	) { }

	private loadedStyleRules: DeckStyleRules | undefined;

	/** The rules of the styles of a deck, from `deck-style-rules.js` of the extension, read once. */
	private get styleRules(): DeckStyleRules {
		this.loadedStyleRules ??= loadDeckStyleRules(
			Uri.joinPath(
				this.extensionUri,
				"drawio-custom-plugins",
				"slides",
				"deck-style-rules.js"
			).fsPath
		);
		return this.loadedStyleRules;
	}

	public async createDrawioClientInWebview(
		uri: Uri,
		webviewPanel: WebviewPanel,
		options: DrawioClientOptions
	): Promise<CustomizedDrawioClient> {
		const config = this.config.getDiagramConfig(uri);
		// The files of the page in the webview, which another deck of the drawing replaces.
		const page = observable.box(await this.loadPage(config), {
			deep: false,
		});
		// The templates as last saved, from which each new page of the webview starts. The
		// variable is no observable, so that a save of a template reaches the page in use through
		// `updateSlideTemplates` and reloads no webview, which would lose the zoom and the undo.
		let slideTemplates = page.get().slides?.templates ?? [];
		// The templates that the HTML of the webview holds.
		let htmlTemplates = slideTemplates;
		const readLiveSettings = () => {
			const { slides } = page.get();
			return (
				slides &&
				readLiveSlideSettings(
					config,
					slides.mathCommands,
					this.styleRules
				)
			);
		};
		// The live settings that the HTML of the webview holds, which the configuration of
		// draw.io takes as well, so that the two agree at every load of the page, also at a load
		// that VS Code starts from the same HTML.
		let htmlSettings: LiveSlideSettings | undefined;
		// The live settings that the page in the webview holds, the settings of its HTML or the
		// settings sent last.
		let pageSettings: LiveSlideSettings | undefined;
		// Whether the slide plugins of the page listen for the live settings, from the event
		// init of draw.io until the next reload.
		let isPageListening = false;
		// The settings of the settings file of the deck in the configuration that draw.io received
		// last, whose options its Configuration dialog hides.
		let dialogDeckSettings = config.deckFileSettings;
		readLiveSettings()?.problems.forEach((problem) =>
			this.log.appendLine(problem)
		);

		const webview = webviewPanel.webview;

		webview.options = this.webviewOptions(page.get().slides?.deck);
		const reloadId = observable({ id: 0 });
		const reload = () => {
			runInAction("Reload after configuration", () => {
				reloadId.id++;
			});
		};
		let i = 0;
		const disposeAutorun = autorun(
			() => {
				reloadId.id;
				const { slides, otherPlugins } = page.get();
				// these getters triggers a reload on change
				config.customLibraries;
				config.customFonts;
				config.styles;
				config.defaultVertexStyle;
				config.defaultEdgeStyle;
				config.simpleLabels;
				config.zoomFactor;
				config.globalVars;
				config.showTooltipIcons;
				config.showLinkIcons;
				config.showConnectHandle;
				config.resizeImages;
				config.drawioConfig;
				config.outrankedOptions;
				// Reload on theme/appearance SETTING changes, but NOT on system
				// dark-mode changes: getHtml reads config.resolvedTheme untracked, so
				// an OS appearance change is handled live by draw.io's dark=auto
				// instead of forcing a full webview reload (which loses zoom/undo).
				config.theme;
				config.appearance;
				config.appearanceFollowsSystem;
				// The slide plugins of a drawing of slides in the offline mode follow a change of
				// its live settings without a reload, through the reaction below, so the zoom and
				// the undo history stay. Every other drawing reloads when its colors change.
				const isUpdatedInPlace =
					slides !== undefined && config.mode.kind === "offline";
				if (!isUpdatedInPlace) {
					config.presetColors;
					config.customColorSchemes;
					config.colorNames;
				}
				const settings = isUpdatedInPlace
					? untracked(readLiveSettings)?.settings
					: readLiveSettings()?.settings;
				const plugins =
					slides && settings
						? [
								{
									jsCode: slideSettingsScript(
										slides.deck.folder,
										{
											...settings,
											templates: slideTemplates,
											slideSize: slides.slideSize,
											languageTool: slides.languageTool,
										}
									),
								},
								...slides.plugins,
								...otherPlugins,
						  ]
						: otherPlugins;
				const html =
					this.getHtml(config, options, webview, plugins) +
					" ".repeat(i++);

				if (config.isResizeImageUpdating) {
					config.isResizeImageUpdating = false;
				} else if (!this.dialogReloads.defer(reload)) {
					// Else reloads once the Configuration dialog wrote the settings
					htmlSettings = settings;
					htmlTemplates = slideTemplates;
					pageSettings = settings;
					isPageListening = false;
					webview.html = html;
				}
			},
			{ name: "Update Webview Html" }
		);

		const drawioClient = new CustomizedDrawioClient(
			{
				sendMessage: (msg) => {
					this.log.appendLine("vscode -> drawio: " + prettify(msg));
					webview.postMessage(msg);
				},
				registerMessageHandler: (handler) => {
					return webview.onDidReceiveMessage((msg) => {
						this.log.appendLine(
							"vscode <- drawio: " + prettify(msg)
						);
						handler(msg);
					});
				},
			},
			async () => {
				const { libraries, problems } = await config.customLibraries;
				problems.forEach((problem) => this.log.appendLine(problem));
				dialogDeckSettings = config.deckFileSettings;
				const hostConfig: Record<string, unknown> = {
					compressXml: false,
					customFonts: config.customFonts,
					presetColors:
						htmlSettings?.presetColors ?? config.presetColors,
					customColorSchemes:
						htmlSettings?.colorSchemes ?? config.customColorSchemes,
					styles: config.styles,
					defaultVertexStyle: config.defaultVertexStyle,
					defaultEdgeStyle: config.defaultEdgeStyle,
					colorNames: htmlSettings?.colorNames ?? config.colorNames,
					simpleLabels: config.simpleLabels,
					defaultLibraries: "general",
					libraries: simpleDrawioLibrary(libraries),
					zoomFactor: config.zoomFactor,
					globalVars: (config.globalVars as Record<string, string>) ?? undefined,
					// Chords draw.io should forward to VS Code instead of handling
					// itself (online/cross-origin path; offline uses the injected
					// keydown listener in webview-content.html). See vscodeShortcuts.ts.
					passThroughKeys: VSCODE_PASSTHROUGH_KEYS,
					// The VS Code webview blocks new windows/tabs: draw.io forwards
					// link clicks via {event:'openLink'} (handled below) instead of
					// window.open. (Print can't work in the sandbox either — it needs
					// a popup/modal — so it stays hidden via hideMenuItems.) See
					// drawio-dev Editor.suppressNewWindows.
					suppressNewWindows: true,
					showTooltipIcons: config.showTooltipIcons || undefined,
					showLinkIcons: config.showLinkIcons || undefined,
					showConnectHandle: config.showConnectHandle || undefined,
					compact: true,
					noAutoFocus: true,
					hideMenuItems: ["exportAs", "importFrom", "print",
						"saveAndExit", "plugins", "exit"],
					hideMenus: ["language", "help"],
				};

				// Adds the config setting and the Configuration dialog
				return mergeDrawioConfig(hostConfig,
					readConfigState(config.uri, dialogDeckSettings),
					await readConfigSecrets(this.secrets, (message) =>
						this.log.appendLine(message))) as DrawioConfig;
			},
			() => {
				runInAction("Force reload", () => {
					reloadId.id++;
				});
			},
			() => config.svgAppearance
		);

		drawioClient.onUnknownMessage.sub(({ message }) => {
			if (message.event === "updateLocalStorage") {
				const newLocalStorage = message.newLocalStorage;
				config.setLocalStorage(newLocalStorage);
			} else if (
				((message as any).event === "vscodeShortcut" ||
					(message as any).event === "shortcut") &&
				(message as any).command
			) {
				// Forwarded VS Code chord (e.g. Ctrl+P): either from the offline
				// webview keydown interceptor (vscodeShortcut) or draw.io's native
				// embed passthrough (shortcut, online/cross-origin). Run it.
				commands.executeCommand((message as any).command);
			} else if (
				(message as any).event === "openLink" &&
				(message as any).href
			) {
				// Link click forwarded from draw.io (suppressNewWindows mode):
				// open it in the host's default browser instead of a new tab.
				env.openExternal(Uri.parse((message as any).href));
			} else if ((message as any).event === "configuration") {
				// Apply in the Configuration dialog: stores the options in the
				// user settings and the API keys in the secret storage. The open
				// editors reload once for the settings (also after an error, for
				// the settings that were written), and this one also for the API
				// keys, which no setting tracks. If the change events of the
				// settings come after the writes, the editors reload for them as
				// usual.
				this.dialogReloads.run(async () => {
					const changes = await applyDialogConfig(config.uri,
						(message as any).config, this.secrets,
						dialogDeckSettings);

					if (changes.secrets > 0) {
						this.dialogReloads.defer(reload);
					}
				}).catch((e) => {
					window.showErrorMessage(`Could not store the Draw.io configuration: ${e}`);
				});
			}
		});

		// The edits of the colors and of the styles of a drawing run one after the other, so that
		// each reads the settings file that the edit before it saved.
		let pendingEdit = Promise.resolve();
		drawioClient.onDeckColorEdit.sub(({ edit }) => {
			pendingEdit = pendingEdit
				.then(async () => {
					const { slides } = page.get();
					if (slides) {
						await this.editDeckColors(
							config,
							edit,
							slides.deck,
							untracked(readLiveSettings)!.settings.colors
						);
					}
				})
				.catch((error) => this.log.appendLine(`${error}`));
		});
		drawioClient.onDeckStyleEdit.sub(({ edit }) => {
			pendingEdit = pendingEdit
				.then(async () => {
					const { slides } = page.get();
					if (slides) {
						await this.editDeckStyles(
							config,
							edit,
							slides.deck,
							untracked(readLiveSettings)!.settings.styles
						);
					}
				})
				.catch((error) => this.log.appendLine(`${error}`));
		});

		// Joins the drawing to the other open drawings of its deck, and returns the function that
		// takes it out.
		const joinDeck = (): (() => void) => {
			const { slides } = page.get();
			if (slides === undefined) {
				return () => {};
			}
			const { deck } = slides;
			const leaves = [
				this.holdDeckColorWatch(deck, config),
				this.deckSessions.open(
					uri,
					deck,
					drawioClient,
					webviewPanel,
					options
				),
				this.holdDeckClient(deck, drawioClient),
				this.followTemplates(config, slides, (templates) => {
					slideTemplates = templates;
					drawioClient.updateSlideTemplates(templates);
				}),
			];
			return () => leaves.forEach((leave) => leave());
		};
		let leaveDeck = joinDeck();
		const disposeFollowedPage = options.isExport
			? () => {}
			: this.followPage(config, page.get(), (files) => {
					leaveDeck();
					const webviewOptions = this.webviewOptions(
						files.slides?.deck
					);
					if (!hasSameRoots(webview.options, webviewOptions)) {
						webview.options = webviewOptions;
					}
					slideTemplates = files.slides?.templates ?? [];
					runInAction("Load the page of another deck", () =>
						page.set(files)
					);
					leaveDeck = joinDeck();
			  });
		const disposeDeckProblems = this.logDeckProblems(config);

		// A change of the live settings goes to the page that listens, and a page that starts
		// after the change gets the settings when it is ready, at the event init.
		const sendLiveSettings = (settings: LiveSlideSettings) => {
			if (
				isPageListening &&
				!comparer.structural(settings, pageSettings)
			) {
				pageSettings = settings;
				drawioClient.updateSlideSettings(settings);
			}
		};
		const disposeLiveSettings = reaction(
			readLiveSettings,
			(reading) => {
				if (reading) {
					reading.problems.forEach((problem) =>
						this.log.appendLine(problem)
					);
					sendLiveSettings(reading.settings);
				}
			},
			{
				name: "Update Slide Settings",
				equals: comparer.structural,
			}
		);
		drawioClient.onInit.sub(() => {
			// A page that has just loaded holds the settings of its HTML.
			pageSettings = htmlSettings;
			isPageListening = page.get().slides !== undefined;
			const reading = untracked(readLiveSettings);
			if (reading) {
				sendLiveSettings(reading.settings);
			}
			// A page that was still loading has missed the templates read meanwhile.
			if (isPageListening && slideTemplates !== htmlTemplates) {
				drawioClient.updateSlideTemplates(slideTemplates);
			}
		});

		webviewPanel.onDidDispose(() => {
			disposeAutorun();
			disposeLiveSettings();
			disposeFollowedPage();
			disposeDeckProblems();
			leaveDeck();
			this.dialogReloads.forget(reload);
			drawioClient.dispose();
		});

		return drawioClient;
	}

	/** Reads the files of the page of a drawing, with the plugins given, or else those of the settings. */
	private async loadPage(
		config: DiagramConfig,
		plugins?: { jsCode: string }[]
	): Promise<PageFiles> {
		const key = pageKey(config);
		const deck = config.slides ? config.deck : undefined;
		return {
			key,
			slides: deck && (await this.getSlides(config, deck)),
			otherPlugins: plugins ?? (await this.getPlugins(config)),
		};
	}

	/**
	 * Gives `load` the files of a new page each time the drawing takes another file deck, as after
	 * the creation of a settings file that claims it, and each time a setting changes that a page of
	 * a file deck reads once. Returns the function that stops.
	 */
	private followPage(
		config: DiagramConfig,
		loaded: PageFiles,
		load: (files: PageFiles) => void
	): () => void {
		let current = loaded;
		/** The key of the last page that was read, also when reading it failed. */
		let lastKey = loaded.key;
		let isReading = false;
		let isStopped = false;
		const readChangedPage = async () => {
			if (isReading) {
				return;
			}
			isReading = true;
			try {
				let key = untracked(() => pageKey(config));
				while (!isStopped && key.deck !== lastKey.deck) {
					lastKey = key;
					const files = await this.loadPage(
						config,
						key.plugins === current.key.plugins
							? current.otherPlugins
							: undefined
					);
					if (!isStopped) {
						current = files;
						load(files);
					}
					key = untracked(() => pageKey(config));
				}
			} catch (error) {
				this.log.appendLine(
					`The editor of ${config.uri.fsPath} does not load its deck: ${error}`
				);
			} finally {
				isReading = false;
			}
		};
		const stop = reaction(() => pageKey(config).deck, readChangedPage, {
			name: "Follow the deck of the drawing",
			fireImmediately: true,
		});
		return () => {
			isStopped = true;
			stop();
		};
	}

	/**
	 * The options of the webview of a drawing of the deck. VS Code lets a webview read the workspace
	 * folders and the folder of the extension by default, so the options name folders only for a file
	 * deck whose folder lies outside them.
	 */
	private webviewOptions(deck: Deck | undefined): WebviewOptions {
		const roots = [
			...(workspace.workspaceFolders ?? []).map(({ uri }) => uri),
			this.extensionUri,
		];
		if (
			deck?.kind !== DeckKind.FILE ||
			roots.some((root) => isAtOrBelow(root.fsPath, deck.folder))
		) {
			return { enableScripts: true };
		}
		return {
			enableScripts: true,
			localResourceRoots: [...roots, Uri.file(deck.folder)],
		};
	}

	/** Names each problem of a settings file that a drawing may belong to once in the log, for all the drawings. */
	private logDeckProblems(config: DiagramConfig): () => void {
		return reaction(
			() => config.deckFileProblems,
			(files) => {
				for (const { file, problems } of files) {
					const text = problems.join("\n");
					if ((this.loggedDeckProblems.get(file) ?? "") !== text) {
						this.loggedDeckProblems.set(file, text);
						if (text !== "") {
							this.log.appendLine(text);
						}
					}
				}
			},
			{
				name: "Log the problems of the settings files of decks",
				equals: comparer.structural,
				fireImmediately: true,
			}
		);
	}

	/** Keeps the client among those of the deck, and returns the function that gives it up. */
	private holdDeckClient(
		deck: Deck,
		client: CustomizedDrawioClient
	): () => void {
		const clients =
			this.deckClients.get(deck.key) ?? new Set<CustomizedDrawioClient>();
		this.deckClients.set(deck.key, clients);
		clients.add(client);
		return () => {
			clients.delete(client);
			if (clients.size === 0) {
				this.deckClients.delete(deck.key);
			}
		};
	}

	/**
	 * Keeps a watch of the colors of the deck while a drawing of the deck is open, one watch per
	 * deck, and returns the function that gives the drawing up.
	 */
	private holdDeckColorWatch(deck: Deck, config: DiagramConfig): () => void {
		const entry =
			this.deckColorWatches.get(deck.key) ??
			this.startDeckColorWatch(deck, config);
		runInAction("Add a drawing of the deck", () =>
			entry.drawings.add(config)
		);
		return () => {
			runInAction("Remove a drawing of the deck", () =>
				entry.drawings.delete(config)
			);
			if (entry.drawings.size === 0) {
				entry.watch.dispose();
				this.deckColorWatches.delete(deck.key);
			}
		};
	}

	/**
	 * Starts the watch of the colors of the deck with the drawing as its first drawing, so that the
	 * watch reads the colors of the deck through it from the start.
	 */
	private startDeckColorWatch(
		deck: Deck,
		config: DiagramConfig
	): DeckColorWatchEntry {
		const drawings: Set<DiagramConfig> = observable.set([config], {
			deep: false,
		});
		const colorsOf = (drawing: DiagramConfig) =>
			readLiveSlideSettings(
				drawing,
				[],
				this.styleRules
			).settings.colors.map(({ name, value }): [string, string] => [
				name,
				value,
			]);
		// A drawing that a settings file has just claimed for another deck has the colors of that deck.
		const drawingOfDeck = () =>
			[...drawings].find((drawing) => drawing.deck?.key === deck.key);
		const watch = new DeckColorValueWatch(
			Uri.file(deck.folder),
			() => new Map(colorsOf(drawingOfDeck() ?? config)),
			() =>
				this.deckDrawingFiles(deck, drawingOfDeck() ?? config, [
					...drawings,
				]),
			(line) => this.log.appendLine(line),
			deck.kind === DeckKind.FOLDER
				? undefined
				: (listener) => ({
						dispose: reaction(
							() => {
								const drawing = drawingOfDeck();
								return drawing && colorsOf(drawing);
							},
							(colors) => {
								if (colors !== undefined) {
									listener();
								}
							},
							{
								name: "Follow the colors of a deck",
								equals: comparer.structural,
							}
						),
				  })
		);
		const entry = { watch, drawings };
		this.deckColorWatches.set(deck.key, entry);
		return entry;
	}

	/**
	 * The drawing files of a deck that an edit of its colors or of its styles changes: its section
	 * files, or its multi-page file, its templates, and the open drawings of the deck whose text is
	 * the XML of draw.io, such as a drawing of the deck outside its slides folder. `config` holds the
	 * settings of a drawing of the deck, which may be closed. A template that the settings file of
	 * another deck claims has the colors of that deck, so it stays as it is.
	 */
	private async deckDrawingFiles(
		deck: Deck,
		config: DiagramConfig,
		drawings: readonly DiagramConfig[]
	): Promise<string[]> {
		const templates = (
			await templateFiles(config.templatePatterns(deck))
		).filter((file) => {
			const owner = this.config.deckSettingsFiles.claimingDeck(
				file.fsPath,
				this.config.extensionRoot
			);
			return owner === undefined || owner.key === deck.key;
		});
		return deckDrawingFiles(
			currentSlideFiles(
				deck,
				this.config.deckSettingsFiles.readingOf(deck)
			),
			templates.map((file) => file.fsPath),
			drawings
				.map((drawing) => drawing.uri)
				.filter((uri) => uri.scheme === "file")
				.map((uri) => uri.fsPath)
		);
	}

	/**
	 * The pages of the templates of a deck. A file deck whose settings file names no template and
	 * whose folder holds none takes the pages of the template of the extension.
	 */
	private async readDeckTemplates(
		config: DiagramConfig,
		deck: Deck
	): Promise<SlideTemplate[]> {
		const { isNamed, patterns } = templateNames(config, deck);
		const takesTemplateOfExtension =
			deck.kind === DeckKind.FILE &&
			!isNamed &&
			(await templateFiles(patterns)).length === 0;
		return readTemplates(
			takesTemplateOfExtension
				? [templateFile(this.extensionUri.fsPath)]
				: patterns,
			this.log
		);
	}

	private async getPlugins(
		config: DiagramConfig
	): Promise<{ jsCode: string }[]> {
		const pluginsToLoad = new Array<{ jsCode: string }>();
		const promises = new Array<Promise<void>>();

		for (const ext of getDrawioExtensions()) {
			promises.push(
				(async () => {
					pluginsToLoad.push(
						...(await ext.getDrawioPlugins({ uri: config.uri }))
					);
				})()
			);
		}

		for (const p of config.plugins) {
			let jsCode: string;
			try {
				jsCode = BufferImpl.from(
					await workspace.fs.readFile(p.file)
				).toString("utf-8");
			} catch (e) {
				window.showErrorMessage(
					`Could not read plugin file "${p.file}"!`
				);
				continue;
			}

			const fingerprint = sha256.hex(jsCode);
			const pluginId = p.file.toString();

			const isAllowed = this.config.isPluginAllowed(
				pluginId,
				fingerprint
			);
			if (isAllowed) {
				pluginsToLoad.push({ jsCode });
			} else if (isAllowed === undefined) {
				promises.push(
					(async () => {
						const result = await window.showWarningMessage(
							`Found unknown plugin "${pluginId}" with fingerprint "${fingerprint}"`,
							{},
							{
								title: "Allow",
								action: async () => {
									pluginsToLoad.push({ jsCode });
									await this.config.addKnownPlugin(
										pluginId,
										fingerprint,
										true
									);
								},
							},
							{
								title: "Disallow",
								action: async () => {
									await this.config.addKnownPlugin(
										pluginId,
										fingerprint,
										false
									);
								},
							}
						);

						if (result) {
							await result.action();
						}
					})()
				);
			}
		}

		await Promise.all(promises);
		return pluginsToLoad;
	}

	/**
	 * The slide plugins, the deck, the pages of its templates, the commands that
	 * MathJax lacks and the settings that the plugins read once, which `slideSettingsScript`
	 * gives the plugins. The extension ships the plugins, so they load without the question that
	 * a plugin of the settings asks.
	 */
	private async getSlides(config: DiagramConfig, deck: Deck): Promise<Slides> {
		const { slideSize, languageTool } = config;
		const readNames = templateNames(config, deck);
		const templates = await this.readDeckTemplates(config, deck);
		const mathCommands = await readMathCommands(this.extensionUri);
		const plugins = await Promise.all(
			SLIDE_PLUGINS.map(async (name) => ({
				jsCode: BufferImpl.from(
					await workspace.fs.readFile(
						Uri.joinPath(
							this.extensionUri,
							"drawio-custom-plugins",
							"slides",
							name
						)
					)
				).toString("utf-8"),
			}))
		);
		return {
			plugins,
			deck,
			templates,
			templateNames: readNames,
			mathCommands,
			slideSize,
			languageTool,
		};
	}

	/**
	 * Writes an edit of the colors that the section Deck colors of the Format panel sends into the
	 * settings and into the uses of the color in the drawing files of the deck, after a question
	 * before a removal, and says in VS Code why the extension refuses an edit.
	 */
	private async editDeckColors(
		config: DiagramConfig,
		edit: DeckColorEdit,
		deck: Deck,
		colors: LiveSlideSettings["colors"]
	): Promise<void> {
		const deckColorWatch = this.deckColorWatches.get(deck.key);
		const watch = deckColorWatch?.watch;
		const write = async () => {
			await checkDeckColorEdit(config, edit);
			await writeDeckColorEditWithUses(
				edit,
				await this.deckDrawingFiles(deck, config, [
					config,
					...(deckColorWatch?.drawings ?? []),
				]),
				new Map(colors.map(({ name, value }) => [name, value])),
				() => writeDeckColorEdit(config, edit)
			);
		};
		try {
			await (watch === undefined ? write() : watch.whileSectionEdits(write));
		} catch (error) {
			const message = error instanceof Error ? error.message : `${error}`;
			this.log.appendLine(message);
			if (error instanceof RefusedColorEdit) {
				window.showWarningMessage(message);
			} else {
				window.showErrorMessage(message);
			}
		}
	}

	/**
	 * Writes an edit of the styles that the section Deck styles of the Format panel sends into the
	 * settings and into the cells linked to the style in the drawing files of the deck, after a
	 * question before a removal, and says in VS Code why the extension refuses an edit.
	 */
	private async editDeckStyles(
		config: DiagramConfig,
		edit: DeckStyleEdit,
		deck: Deck,
		styles: LiveSlideSettings["styles"]
	): Promise<void> {
		try {
			const write = await plannedStyleSettingsWrite(
				config,
				edit,
				this.styleRules
			);
			const useEdit = await writeDeckStyleEditWithUses(
				edit,
				await this.deckDrawingFiles(deck, config, [
					config,
					...(this.deckColorWatches.get(deck.key)?.drawings ??
						[]),
				]),
				stylesByKind(styles),
				this.styleRules,
				write
			);
			// An open drawing merges a change of its file relative to the file as it was loaded, so
			// a cell linked since then takes the edit from its own plugin alone.
			if (useEdit) {
				this.deckClients
					.get(deck.key)
					?.forEach((client) => client.applyStyleUseEdit(useEdit));
			}
		} catch (error) {
			const message = error instanceof Error ? error.message : `${error}`;
			this.log.appendLine(message);
			if (error instanceof RefusedStyleEdit) {
				window.showWarningMessage(message);
			} else {
				window.showErrorMessage(message);
			}
		}
	}

	/**
	 * Watches the template files of a drawing, and gives `update` their pages again after a file
	 * is saved, added or deleted, and after the settings file of a file deck names other files than
	 * those that the page has read. Returns the function that stops.
	 */
	private followTemplates(
		config: DiagramConfig,
		{ deck, templateNames: readNames }: Slides,
		update: (templates: SlideTemplate[]) => void
	): () => void {
		let isStopped = false;
		let lastRead = 0;
		const send = async () => {
			const read = ++lastRead;
			const templates = await this.readDeckTemplates(config, deck);
			// A later reading takes the place of one that ends after it.
			if (!isStopped && read === lastRead) {
				update(templates);
			}
		};
		let watchers = watchTemplates(config.templatePatterns(deck), send);
		const stopWatchers = () =>
			watchers.forEach((watcher) => watcher.dispose());
		const stopPatterns =
			deck.kind === DeckKind.FOLDER
				? () => {}
				: reaction(
						() => templateNames(config, deck),
						({ patterns }) => {
							stopWatchers();
							watchers = watchTemplates(patterns, send);
							send();
						},
						{
							name: "Follow the templates of a deck",
							equals: comparer.structural,
						}
				  );
		// The settings file may have changed while the other files of the page were read.
		if (
			deck.kind === DeckKind.FILE &&
			!comparer.structural(templateNames(config, deck), readNames)
		) {
			send();
		}
		return () => {
			isStopped = true;
			stopPatterns();
			stopWatchers();
		};
	}

	private getHtml(
		config: DiagramConfig,
		options: DrawioClientOptions,
		webview: Webview,
		plugins: { jsCode: string }[]
	): string {
		if (config.mode.kind === "offline") {
			return this.getOfflineHtml(config, options, webview, plugins);
		} else {
			return this.getOnlineHtml(config, config.mode.url);
		}
	}

	private getOfflineHtml(
		config: DiagramConfig,
		options: DrawioClientOptions,
		webview: Webview,
		plugins: { jsCode: string }[]
	): string {
		const vsuri = webview.asWebviewUri(
			Uri.joinPath(this.extensionUri, "drawio/src/main/webapp")
		);
		const customPluginsPath = webview.asWebviewUri(
			// See webpack configuration.
			Uri.joinPath(
				this.extensionUri,
				"dist/custom-drawio-plugins/index.js"
			)
		);

		const localStorage = untracked(() => config.localStorage);

		// Read theme values UNTRACKED so a system dark-mode change (which flips
		// vscodeTheme.kind via resolvedTheme) does NOT trigger a full webview
		// reload — draw.io's dark=auto re-themes live. The theme/appearance
		// *settings* are tracked separately in the reload autorun.
		const themeVals = untracked(() => {
			const rt = config.resolvedTheme;
			return {
				theme: rt.themeName,
				appearance: rt.getAppearanceDrawioValue(),
				dark: rt.getDarkDrawioValue(config.appearanceFollowsSystem),
			};
		});

		return withPlaceholders(html, {
			"literal-vsuri": vsuri.toString(),
			theme: scriptText(themeVals.theme),
			appearance: scriptText(themeVals.appearance),
			dark: scriptText(themeVals.dark),
			lang: scriptText(config.drawioLanguage),
			simpleLabels: scriptText(config.simpleLabels),
			chrome: scriptText(options.isReadOnly ? "0" : "1"),
			customPluginPaths: scriptText([customPluginsPath.toString()]),
			localStorage: scriptText(localStorage),
			additionalCode: scriptText(plugins.map((p) => p.jsCode)),
		});
	}

	private getOnlineHtml(config: DiagramConfig, drawioUrl: string): string {
		// Untracked: a system dark-mode change must not reload (dark=auto handles it).
		const themeVals = untracked(() => {
			const rt = config.resolvedTheme;
			return {
				theme: rt.themeName,
				dark: rt.getDarkDrawioValue(config.appearanceFollowsSystem),
			};
		});
		// The bridge below only sends to and accepts messages from the origin
		// of the configured app, so diagram data can't reach a page the frame
		// navigated to. A URL without an http(s) origin keeps the unpinned
		// bridge. frame-src stays open since a self-hosted app may pass
		// through a sign-in page on another origin.
		let drawioOrigin = "*";
		try {
			const url = new URL(drawioUrl);
			if (url.protocol === "https:" || url.protocol === "http:") {
				drawioOrigin = url.origin;
			}
		} catch {
			// Not an absolute URL
		}
		const nonce = getNonce();
		return `
			<html>
			<head>
			<meta charset="UTF-8">
			<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; frame-src *;">
			<style>
				html { height: 100%; width: 100%; padding: 0; margin: 0; }
				body { height: 100%; width: 100%; padding: 0; margin: 0; }
				iframe { height: 100%; width: 100%; padding: 0; margin: 0; border: 0; display: block; }
			</style>
			</head>
			<body>
				<script nonce="${nonce}">
					const api = window.VsCodeApi = acquireVsCodeApi();
					const drawioOrigin = ${JSON.stringify(drawioOrigin)};
					window.addEventListener('message', event => {
						
						if (event.source === window.frames[0]) {
							//console.log("frame -> vscode", event.data);
							if (drawioOrigin === "*" || event.origin === drawioOrigin) {
								api.postMessage(event.data);
							}
						} else {
							//console.log("vscode -> frame", event.data);
							window.frames[0].postMessage(event.data, drawioOrigin);
						}
					});
				</script>

				<iframe src="${appendEmbedParams(drawioUrl, `embed=1&ui=${encodeURIComponent(
			themeVals.theme
		)}&proto=json&configure=1&dark=${encodeURIComponent(
			themeVals.dark
		)}&noSaveBtn=0&noExitBtn=1&simpleLabels=${encodeURIComponent(
			config.simpleLabels
		)}&lang=${encodeURIComponent(config.drawioLanguage)}`)}"></iframe>
			</body>
		</html>
			`;
	}
}

export interface DrawioClientOptions {
	isReadOnly: boolean;
	/** Whether the client draws a file for an export alone, which takes no part in the session of its deck. */
	isExport?: boolean;
}

/** The files that the setting `drawSlidesCode.templates` of a drawing of a deck names. */
interface TemplateNames {
	/** Whether the settings file of the deck names them, also when it names none. */
	readonly isNamed: boolean;
	readonly patterns: string[];
}

function templateNames(config: DiagramConfig, deck: Deck): TemplateNames {
	return {
		isNamed: config.namesTemplates,
		patterns: config.templatePatterns(deck),
	};
}

/**
 * The deck and the settings of a drawing that the page in its webview reads once. Only a file deck
 * has a key, because a drawing of a folder deck and a plain drawing take a change of these settings
 * when they open again.
 */
function pageKey(config: DiagramConfig): PageKey {
	const plugins = config.plugins.map(({ file }) => file.toString());
	return {
		deck:
			config.deck?.kind === DeckKind.FILE
				? JSON.stringify([
						config.deck.key,
						config.slides,
						config.slideSize,
						config.languageTool,
						plugins,
				  ])
				: undefined,
		plugins: JSON.stringify(plugins),
	};
}

/**
 * The template with each `$$name$$` of the values replaced by its value, in one pass, so that a value
 * that holds such a name or a pattern of `String.replace`, such as `$&`, stays as it is.
 */
function withPlaceholders(
	template: string,
	values: Readonly<Record<string, string>>
): string {
	return template.replace(
		/\$\$([\w-]+)\$\$/g,
		(placeholder, name) => values[name] ?? placeholder
	);
}

/**
 * A value as JSON for a script in the HTML of the webview. A `<` of a text is escaped, because
 * `</script>` in a value, such as a word of the settings file of a deck, would end the script and
 * start one of the value.
 */
function scriptText(value: unknown): string {
	return (JSON.stringify(value) ?? "undefined").replace(/</g, "\\u003c");
}

/** Whether the options of two webviews name the same folders. */
function hasSameRoots(first: WebviewOptions, second: WebviewOptions): boolean {
	const rootsOf = ({ localResourceRoots }: WebviewOptions) =>
		localResourceRoots?.map((root) => root.toString());
	return comparer.structural(rootsOf(first), rootsOf(second));
}

/** Watches the files of the patterns of template files, which have absolute paths. */
function watchTemplates(
	patterns: readonly string[],
	changed: () => void
): Disposable[] {
	return patterns.map((pattern) => {
		const watcher = workspace.createFileSystemWatcher(
			new RelativePattern(
				Uri.file(path.dirname(pattern)),
				path.basename(pattern)
			)
		);
		watcher.onDidChange(changed);
		watcher.onDidCreate(changed);
		watcher.onDidDelete(changed);
		return watcher;
	});
}

/**
 * The script of two lines, loaded before the slide plugins, that gives them the folder of the deck
 * and the settings of the slides, with the keys of the links to the colors of the deck.
 */
function slideSettingsScript(
	deckFolder: string,
	settings: LiveSlideSettings & {
		templates: SlideTemplate[];
		slideSize: SlideSize;
		languageTool: string;
	}
): string {
	const deckFolders = JSON.stringify([deckFolder]);
	const colorLinks = {
		keys: Object.fromEntries(
			Object.entries(COLOR_LINK_KEYS).map(([key, { link }]) => [key, link])
		),
		textAttribute: TEXT_COLOR_LINK,
	};
	return (
		`window.mediaPluginDeckFolders = ${deckFolders};\n` +
		`window.drawSlidesCodeSettings = ${JSON.stringify({
			...settings,
			colorLinks,
		})};`
	);
}

/** The styles of the live settings, by kind, as the setting holds them. */
function stylesByKind(styles: LiveSlideSettings["styles"]): DeckStyles {
	const byKind: Record<string, Record<string, string>> = {};
	for (const { kind, name, style } of styles) {
		byKind[kind] = { ...byKind[kind], [name]: style };
	}
	return byKind;
}

function getNonce(): string {
	let text = "";
	const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
	for (let i = 0; i < 32; i++) {
		text += chars.charAt(Math.floor(Math.random() * chars.length));
	}
	return text;
}

/**
 * The length from which the log names a message by its event or its action and its length, so
 * that a message that holds a whole drawing is not parsed a second time for the log alone.
 */
const LONG_MESSAGE = 64 * 1024;

function prettify(msg: unknown): string {
	try {
		if (typeof msg === "string" && msg.length > LONG_MESSAGE) {
			const kind = /"(event|action)"\s*:\s*"([^"]*)"/.exec(msg);
			const name = kind ? `${kind[1]} "${kind[2]}"` : "a message";
			return `${name} of ${msg.length} characters`;
		}
		if (typeof msg === "string") {
			const obj = JSON.parse(msg as string);
			return formatValue(obj, process.env.DEV === "1" ? 500 : 80);
		}
		return formatValue(msg, process.env.DEV === "1" ? 500 : 80);
	} catch { }
	return "" + msg;
}
