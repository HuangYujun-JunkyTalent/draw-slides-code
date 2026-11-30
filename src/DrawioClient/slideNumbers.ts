/**
 * The slide numbers of the editor of a section file outside its webview: the item of the status bar
 * that shows the place of the current page in the saved deck, and the choice of the slide number
 * that the command Export asks for before it exports the current page. The file belongs to the
 * fork alone, and `slide-numbers.plugin.js` numbers the pages and asks for the choice in the editor.
 */
import { StatusBarAlignment, StatusBarItem, window } from "vscode";

/** The client of an editor as the export of a chosen slide number uses it. */
export interface ExportNumbersClient {
	chooseExportNumbers(): Promise<ExportNumbersEvent["choice"]>;
	armExportNumbers(choice: ExportNumbersChoice): void;
	endExportNumbers(): void;
}

/** The clients that have received an outline of their deck, whose plugins therefore number the slides. */
const numberedClients = new WeakSet<object>();

/** Records that the client has received an outline of its deck, as `deckSession.ts` sends it. */
export function noteDeckOutline(client: object): void {
	numberedClients.add(client);
}

/** Whether an export to the target extension draws the labels of the page, which may hold a slide number. */
function drawsLabels(client: object, targetExtension: string): boolean {
	return numberedClients.has(client) && /\.(png|svg)$/.test(targetExtension);
}

/**
 * Runs an export of the current page, which writes the file of the target extension. An export to
 * PNG or SVG first asks in the editor what the image draws in place of the slide number, and the
 * editor draws the numbers again after the export. Returns undefined when the user closes the
 * dialog without a choice, so that nothing is exported. A drawing that received no outline, such
 * as one outside a deck, draws no number, so its export asks nothing.
 */
export async function withExportNumbers<T>(
	client: ExportNumbersClient,
	targetExtension: string,
	run: () => Promise<T>
): Promise<T | undefined> {
	if (!drawsLabels(client, targetExtension)) {
		return run();
	}
	const choice = await client.chooseExportNumbers();
	if (choice === null) {
		return undefined;
	}
	if (choice === "none") {
		return run();
	}
	try {
		return await run();
	} finally {
		client.endExportNumbers();
	}
}

/**
 * Runs the export of the command Convert, whose picture draws `%slide%` and `%slides%` as the XML
 * of the converted file holds them, without a dialog.
 */
export async function withPlaceholderNumbers<T>(
	client: ExportNumbersClient,
	targetExtension: string,
	run: () => Promise<T>
): Promise<T> {
	if (!drawsLabels(client, targetExtension)) {
		return run();
	}
	client.armExportNumbers("placeholders");
	try {
		return await run();
	} finally {
		client.endExportNumbers();
	}
}

/** The text and the tooltip of the status bar for the place of the current page in the saved deck. */
export function slideStatus(position: SlidePosition): {
	text: string;
	tooltip: string;
} {
	const section =
		position.section === null
			? ""
			: `, in section ${position.section.number} ${position.section.name}`;
	let text: string;
	let tooltip: string;
	if (position.problem !== undefined) {
		text = "No slide numbers";
		tooltip = `The deck does not read, so the editor draws %slide% and %slides%: ${position.problem}`;
	} else if (!position.saved) {
		text = "Page not saved";
		tooltip =
			"The saved section file lacks this page, so it draws %slide% and %slides% until the file is saved.";
	} else if (position.hidden || position.slide === null) {
		text = "Hidden page";
		tooltip = `The name of the page ends in -hide, so the page takes no number${section}.`;
	} else {
		text = `Slide ${position.slide}/${position.slides}`;
		const steps = `step ${position.step} of ${position.steps}${section}`;
		tooltip = position.backup
			? `Backup slide ${position.slide}, of ${position.slides} slides with the backup slides, ${steps}.`
			: `Slide ${position.slide} of ${position.slides}, ${steps}.`;
	}
	if (position.unsaved.length > 0) {
		text = `$(warning) ${text}`;
		tooltip += ` The numbers count the saved section files, and ${position.unsaved.join(
			", "
		)} ${position.unsaved.length === 1 ? "has" : "have"} unsaved changes.`;
	} else if (position.problem !== undefined) {
		text = `$(warning) ${text}`;
	}
	return { text, tooltip };
}

/** The client of an editor as the status bar reads it. */
export interface SlidePositionSource {
	readonly onSlidePosition?: {
		sub(listener: (event: { position: SlidePosition }) => void): {
			dispose(): void;
		};
	};
}

/** The panel of an editor, whose state tells whether the editor is the active one. */
export interface SlideNumberPanel {
	readonly active?: boolean;
	onDidChangeViewState?(listener: () => void): { dispose(): unknown };
}

/**
 * The item of the status bar that shows the place of the current page of the active editor of a
 * section file, and is hidden while no such editor is active.
 */
export class SlideNumberStatus {
	private item: StatusBarItem | undefined;
	private readonly positions = new Map<
		SlideNumberPanel,
		SlidePosition | undefined
	>();

	/** Follows the editor of the client and the panel, and returns the function that stops. */
	public track(
		client: SlidePositionSource,
		panel: SlideNumberPanel
	): () => void {
		if (client.onSlidePosition === undefined) {
			return () => {};
		}
		this.positions.set(panel, undefined);
		const subscriptions = [
			client.onSlidePosition.sub(({ position }) => {
				this.positions.set(panel, position);
				this.update();
			}),
			panel.onDidChangeViewState?.(() => this.update()),
		];
		return () => {
			subscriptions.forEach((subscription) => subscription?.dispose());
			this.positions.delete(panel);
			this.update();
		};
	}

	private update(): void {
		const active = [...this.positions].find(
			([panel, position]) => panel.active && position !== undefined
		);
		if (active === undefined) {
			this.item?.hide();
			return;
		}
		const { text, tooltip } = slideStatus(active[1]!);
		if (this.item === undefined) {
			this.item = window.createStatusBarItem(
				"drawSlidesCode.slideNumber",
				StatusBarAlignment.Right,
				100
			);
			this.item.name = "DrawSlidesCode Slide Number";
		}
		this.item.text = text;
		this.item.tooltip = tooltip;
		this.item.show();
	}
}
