import { EventEmitter } from "@hediet/std/events";
import { DrawioClient } from "./DrawioClient";

/**
 * Enhances the drawio client with custom events and methods.
 * They require modifications of the official drawio source or plugins.
 */
export class CustomizedDrawioClient extends DrawioClient<
	CustomDrawioAction,
	CustomDrawioEvent
> {
	private readonly onNodeSelectedEmitter = new EventEmitter<{
		label: string;
		linkedData: unknown;
	}>();
	public readonly onNodeSelected = this.onNodeSelectedEmitter.asEvent();

	private readonly onCustomPluginLoadedEmitter = new EventEmitter<{
		pluginId: string;
	}>();
	public readonly onCustomPluginLoaded =
		this.onCustomPluginLoadedEmitter.asEvent();

	private readonly onCursorChangeEmitter = new EventEmitter<{
		newPosition: Point | undefined;
	}>();
	public readonly onCursorChanged = this.onCursorChangeEmitter.asEvent();

	private readonly onSelectedCellsChangedEmitter = new EventEmitter<{
		selectedCellIds: string[];
	}>();
	public readonly onSelectedCellsChanged =
		this.onSelectedCellsChangedEmitter.asEvent();

	private readonly onSelectedRectangleChangedEmitter = new EventEmitter<{
		rectangle: { start: Point; end: Point } | undefined;
	}>();
	public readonly onSelectedRectangleChanged =
		this.onSelectedRectangleChangedEmitter.asEvent();

	private readonly onFocusChangedEmitter = new EventEmitter<{
		hasFocus: boolean;
	}>();
	public readonly onFocusChanged = this.onFocusChangedEmitter.asEvent();

	private readonly onInvokeCommandEmitter = new EventEmitter<{
		command: InvokeCommandEvent["command"];
	}>();
	public readonly onInvokeCommand = this.onInvokeCommandEmitter.asEvent();

	private readonly onDeckColorEditEmitter = new EventEmitter<{
		edit: DeckColorEdit;
	}>();
	/** An edit of the colors of the deck, which `deck-colors-section.plugin.js` sends. */
	public readonly onDeckColorEdit = this.onDeckColorEditEmitter.asEvent();

	private readonly onDeckStyleEditEmitter = new EventEmitter<{
		edit: DeckStyleEdit;
	}>();
	/** An edit of the styles of the deck, which `deck-styles-section.plugin.js` sends. */
	public readonly onDeckStyleEdit = this.onDeckStyleEditEmitter.asEvent();

	private readonly onSlidePositionEmitter = new EventEmitter<{
		position: SlidePosition;
	}>();
	/** The place of the current page in the saved deck, which `slide-numbers.plugin.js` sends. */
	public readonly onSlidePosition = this.onSlidePositionEmitter.asEvent();

	private readonly onOpenSlideEmitter = new EventEmitter<{
		file: string;
		page: SlidePageTarget;
	}>();
	/**
	 * A click on a row of another section file in the Slides list, which `slide-navigator.plugin.js`
	 * sends with the file, relative to the deck folder, and the page to select there.
	 */
	public readonly onOpenSlide = this.onOpenSlideEmitter.asEvent();

	private readonly onSectionPagesEmitter = new EventEmitter<{
		file: unknown;
		pageIds: unknown;
	}>();
	/**
	 * The request of `slide-navigator.plugin.js` for saved pages of another section file, whose
	 * previews the Slides list draws.
	 */
	public readonly onSectionPages = this.onSectionPagesEmitter.asEvent();

	public linkSelectedNodeWithData(linkedData: unknown) {
		this.sendCustomAction({
			action: "linkSelectedNodeWithData",
			linkedData,
		});
	}

	public async getVertices(): Promise<{ id: string; label: string }[]> {
		const response = await this.sendCustomActionExpectResponse({
			action: "getVertices",
		});
		if (response.event !== "getVertices") {
			throw new Error("Invalid Response");
		}

		return response.vertices;
	}

	public setNodeSelectionEnabled(enabled: boolean): void {
		this.sendCustomAction({
			action: "setNodeSelectionEnabled",
			enabled,
		});
	}

	public updateVertices(verticesToUpdate: { id: string; label: string }[]) {
		this.sendCustomAction({
			action: "updateVertices",
			verticesToUpdate,
		});
	}

	public addVertices(vertices: { label: string }[]) {
		this.sendCustomAction({
			action: "addVertices",
			vertices,
		});
	}

	/** Gives `insert-slide.plugin.js` the pages of the templates again. */
	public updateSlideTemplates(
		templates: SlideTemplatesAction["templates"]
	): void {
		this.sendCustomAction({ action: "drawSlidesCodeTemplates", templates });
	}

	/**
	 * Gives the slide plugins the colors, the list styles and the list markers of the deck
	 * again.
	 */
	public updateSlideSettings(
		settings: SlideSettingsAction["settings"]
	): void {
		this.sendCustomAction({ action: "drawSlidesCodeSettings", settings });
	}

	/** Gives `deck-styles-section.plugin.js` the edit of the cells linked to a style. */
	public applyStyleUseEdit(edit: StyleUseAction["edit"]): void {
		this.sendCustomAction({ action: "drawSlidesCodeStyleUse", edit });
	}

	/** Gives the slide plugins the outline of the deck as saved on disk. */
	public updateDeckOutline(outline: DeckOutlineAction["outline"]): void {
		this.sendCustomAction({ action: "drawSlidesCodeDeckOutline", outline });
	}

	/** Gives `slide-navigator.plugin.js` the saved pages of a section file that it asked for. */
	public sendSectionPages(
		file: string,
		pages: { id: string; diagram: string }[]
	): void {
		this.sendCustomAction({
			action: "drawSlidesCodeSectionPages",
			file,
			pages,
		});
	}

	/**
	 * Has `slide-navigator.plugin.js` select the page, once the editor has loaded its file, and
	 * scroll the Slides list to it.
	 */
	public selectDeckPage(page: SlidePageTarget): void {
		this.sendCustomAction({
			action: "drawSlidesCodeSelectPage",
			pageId: page.pageId,
			pageName: page.pageName,
		});
	}

	/**
	 * Asks `slide-numbers.plugin.js` what an export of the current page draws in place of the
	 * slide number, which a dialog of the editor asks when the page draws a number.
	 */
	public async chooseExportNumbers(): Promise<ExportNumbersEvent["choice"]> {
		const response = await this.sendCustomActionExpectResponse({
			action: "drawSlidesCodeExportNumbers",
			phase: "choose",
		});
		if (response.event !== "drawSlidesCodeExportNumbers") {
			throw new Error("Invalid Response");
		}
		return response.choice;
	}

	/** Has `slide-numbers.plugin.js` draw the slide number as the choice says in the next export, without a dialog. */
	public armExportNumbers(choice: ExportNumbersChoice): void {
		this.sendCustomAction({
			action: "drawSlidesCodeExportNumbers",
			phase: "arm",
			choice,
		});
	}

	/** Tells `slide-numbers.plugin.js` that the export of the chosen slide number has ended. */
	public endExportNumbers(): void {
		this.sendCustomAction({
			action: "drawSlidesCodeExportNumbers",
			phase: "end",
		});
	}

	public updateLiveshareViewState(update: {
		cursors: ParticipantCursorInfo[];
		selectedCells: ParticipantSelectedCellsInfo[];
		selectedRectangles: ParticipantSelectedRectangleInfo[];
	}) {
		this.sendCustomAction({
			action: "updateLiveshareViewState",
			...update,
		});
	}

	protected async handleEvent(evt: CustomDrawioEvent): Promise<void> {
		if (evt.event === "nodeSelected") {
			this.onNodeSelectedEmitter.emit({
				label: evt.label,
				linkedData: evt.linkedData,
			});
		} else if (evt.event === "pluginLoaded") {
			this.onCustomPluginLoadedEmitter.emit({ pluginId: evt.pluginId });
		} else if (evt.event === "focusChanged") {
			this.onFocusChangedEmitter.emit({ hasFocus: evt.hasFocus });
		} else if (evt.event === "cursorChanged") {
			this.onCursorChangeEmitter.emit({ newPosition: evt.position });
		} else if (evt.event === "selectedCellsChanged") {
			this.onSelectedCellsChangedEmitter.emit({
				selectedCellIds: evt.selectedCellIds,
			});
		} else if (evt.event === "invokeCommand") {
			this.onInvokeCommandEmitter.emit({ command: evt.command });
		} else if (evt.event === "selectedRectangleChanged") {
			this.onSelectedRectangleChangedEmitter.emit({
				rectangle: evt.rect,
			});
		} else if (evt.event === "drawSlidesCodeEditColor") {
			this.onDeckColorEditEmitter.emit({ edit: evt });
		} else if (evt.event === "drawSlidesCodeEditStyle") {
			this.onDeckStyleEditEmitter.emit({ edit: evt });
		} else if (evt.event === "drawSlidesCodeSlidePosition") {
			this.onSlidePositionEmitter.emit({ position: evt.position });
		} else if (evt.event === "drawSlidesCodeSectionPages") {
			this.onSectionPagesEmitter.emit({
				file: evt.file,
				pageIds: evt.pageIds,
			});
		} else if (evt.event === "drawSlidesCodeOpenSlide") {
			this.onOpenSlideEmitter.emit({
				file: evt.file,
				page: { pageId: evt.pageId, pageName: evt.pageName },
			});
		} else {
			await super.handleEvent(evt);
		}
	}
}

interface Point {
	x: number;
	y: number;
}
