import { Range, TextDocument, window, workspace, WorkspaceEdit } from "vscode";
import { BufferImpl } from "./buffer";
import { changedPart } from "./changedPart";

/** The byte order mark of UTF-8, which VS Code leaves out of the text of a document and writes at each save of a file that starts with it. */
const UTF8_BOM = [0xef, 0xbb, 0xbf];

/**
 * Writes the texts of a drawing into its text document, each after the writes before it have
 * been applied, as an edit of the changed span alone in place of a replacement of the whole text.
 *
 * VS Code marks a document unmodified again only after its own undo, so a write that brings the
 * text back to the file on disk, such as an undo in the drawing of every change since the save,
 * would leave it marked modified.  The writer then saves the document, which writes the same bytes
 * and clears the mark.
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
		await this.saveWhenOnDisk(output);
	}

	/**
	 * Saves the document when it is marked modified and its text is the file on disk byte for
	 * byte, after the byte order mark of UTF-8 when the file starts with one.  The size of the file
	 * is compared first, so that most writes read nothing and encode nothing.  A document of a
	 * file system that cannot be written, such as an untitled document or a file of the views of a
	 * change, or a file that cannot be read, is left as it is.  A file of a virtual workspace of
	 * the web host of VS Code is saved as a file on disk is.
	 */
	private async saveWhenOnDisk(output: string): Promise<void> {
		if (
			!this.document.isDirty ||
			workspace.fs.isWritableFileSystem(this.document.uri.scheme) !== true
		) {
			return;
		}
		try {
			const size = BufferImpl.byteLength(output, "utf8");
			const stat = await workspace.fs.stat(this.document.uri);
			if (stat.size !== size && stat.size !== size + UTF8_BOM.length) {
				return;
			}
			const onDisk = await workspace.fs.readFile(this.document.uri);
			const markSize = onDisk.byteLength - size;
			const hasMark =
				markSize === UTF8_BOM.length &&
				UTF8_BOM.every((byte, index) => onDisk[index] === byte);
			if (markSize !== 0 && !hasMark) {
				return;
			}
			const text = BufferImpl.from(onDisk.buffer, onDisk.byteOffset + markSize, size);
			if (
				text.equals(BufferImpl.from(output, "utf8")) &&
				this.document.getText() === output &&
				this.document.isDirty
			) {
				await this.document.save();
			}
		} catch {
			// The file cannot be read, so the document stays marked modified.
		}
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
