import { Range, TextDocument, window, workspace, WorkspaceEdit } from "vscode";
import { changedPart } from "./changedPart";

/**
 * Writes the texts of a drawing into its text document, each after the writes before it have
 * been applied, as an edit of the changed span alone in place of a replacement of the whole text.
 */
export class DocumentTextWriter {
	/**
	 * The text of the document that the drawing holds: the text that the writer wrote last, or the
	 * text of the last change from outside the drawing, which the listener of the document sets.
	 */
	public lastText: string;
	/** Whether an edit of the writer is being applied, so that the listener ignores its own change. */
	public isWriting = false;

	private queue: Promise<void> = Promise.resolve();

	constructor(private readonly document: TextDocument) {
		this.lastText = document.getText();
	}

	/**
	 * Writes the text that `produce` gives, once the writes before it have been applied, and
	 * resolves when the text is in the document. Rejects with `DocumentNotWritten` after VS Code
	 * refuses the edit, so that a save does not write a document behind the drawing. Two autosaves of the drawing that arrive together
	 * therefore reach the document in their order, and the span of each is computed from the text
	 * that the one before it left.
	 */
	public write(produce: () => Promise<string>): Promise<void> {
		const written = this.queue.then(async () =>
			this.apply(await produce())
		);
		this.queue = written.catch(() => undefined);
		return written;
	}

	private async apply(output: string): Promise<void> {
		const before = this.document.getText();
		if (output !== before) {
			const change = changedPart(before, output);
			let applied = await this.replace(
				change.start,
				change.end,
				change.text
			);
			// Another edit may have reached the document between the span and the edit.
			if (applied && this.document.getText() !== output) {
				applied = await this.replace(
					0,
					this.document.getText().length,
					output
				);
			}
			if (!applied || this.document.getText() !== output) {
				window.showErrorMessage(
					"Could not apply Draw.io document changes to the underlying document. Try to save again!"
				);
				throw new DocumentNotWritten();
			}
		}
		this.lastText = output;
	}

	private async replace(
		start: number,
		end: number,
		text: string
	): Promise<boolean> {
		const edit = new WorkspaceEdit();
		edit.replace(
			this.document.uri,
			new Range(
				this.document.positionAt(start),
				this.document.positionAt(end)
			),
			text
		);
		this.isWriting = true;
		try {
			return await workspace.applyEdit(edit);
		} finally {
			this.isWriting = false;
		}
	}
}

/** The error of a write whose edit VS Code refused, after the message that asks the user to save again. */
export class DocumentNotWritten extends Error {
	constructor() {
		super("The text of the drawing did not reach its document.");
	}
}
