import {
	CancellationToken,
	CustomTextEditorProvider,
	EndOfLine,
	TextDocument,
	WebviewPanel,
	window,
	workspace,
} from "vscode";
import { DrawioEditorService } from "./DrawioEditorService";
import { DocumentTextWriter } from "./utils/DocumentTextWriter";
import {
	EXTENSION_HOST,
	formatDrawioXml,
	withExtensionHost,
} from "./utils/formatDrawioXml";

export class DrawioEditorProviderText implements CustomTextEditorProvider {
	constructor(private readonly drawioEditorService: DrawioEditorService) {}

	public async resolveCustomTextEditor(
		document: TextDocument,
		webviewPanel: WebviewPanel,
		token: CancellationToken
	): Promise<void> {
		try {
			const readonlySchemes = new Set(["git", "conflictResolution"]);
			const isReadOnly = readonlySchemes.has(document.uri.scheme);

			const editor =
				await this.drawioEditorService.createDrawioEditorInWebview(
					webviewPanel,
					{
						kind: "text",
						document,
					},
					{ isReadOnly }
				);
			const drawioClient = editor.drawioClient;

			const writer = new DocumentTextWriter(document);

			workspace.onDidChangeTextDocument(async (evt) => {
				if (evt.document !== document) {
					return;
				}
				if (writer.isWriting) {
					// We don't want to process our own changes.
					return;
				}
				if (evt.contentChanges.length === 0) {
					// Sometimes VS Code reports a document change without a change.
					return;
				}

				const newText = evt.document.getText();
				if (newText === writer.lastText) {
					return;
				}
				writer.lastText = newText;

				await drawioClient.mergeXmlLike(newText);
			});

			// Tracks the most recent onChange edit so a save can wait for it to be
			// applied to the document before persisting (see onSave below). The
			// writer applies the edits in order, so the last one comes after the others.
			let pendingChange: Promise<void> = Promise.resolve();

			drawioClient.onChange.sub(({ newXml }) => {
				pendingChange = applyChange(newXml);
				// The writer has shown the message of a refused edit, and the save below reads it.
				pendingChange.catch(() => undefined);
				return pendingChange;
			});

			// We format the xml so that it can be easily edited in a second text editor.
			function format(xml: string): string {
				return formatDrawioXml(
					xml,
					document.eol === EndOfLine.CRLF ? "\r\n" : "\n",
					document.getText()
				);
			}

			async function applyChange(newXml: string): Promise<void> {
				async function getOutput(): Promise<string> {
					if (document.uri.path.endsWith(".svg")) {
						const svg =
							await drawioClient.exportAsSvgWithEmbeddedXml();
						newXml = svg.toString("utf-8");

						// This adds a host to track which files are created by this extension and which by draw.io desktop.
						newXml = newXml.replace(
							/^<svg /,
							() => `<svg host="${EXTENSION_HOST}" `
						);

						return format(newXml);
					} else {
						// This normalizes the host
						return format(withExtensionHost(newXml));
					}
				}

				// The writer calls getOutput once the edits before it have been
				// applied, so that the format reads the text that they left.
				return writer.write(getOutput);
			}

			drawioClient.onSave.sub(async () => {
				// A save may have just emitted an onChange (above) carrying an edit
				// that autosave hadn't reported yet. Wait for that edit to be
				// applied to the document before persisting, so a single Save both
				// updates and saves the file in one step (no second click needed).
				try {
					await pendingChange;
				} catch {
					// The pending edit failed to apply, and the writer has asked the
					// user to save again. A save now would write a document without
					// the last change of the drawing.
					return;
				}
				await document.save();
			});

			drawioClient.onInit.sub(async () => {
				drawioClient.loadXmlLike(document.getText());
			});
		} catch (e) {
			window.showErrorMessage(`Failed to open diagram: ${e}`);
			throw e;
		}
	}
}
