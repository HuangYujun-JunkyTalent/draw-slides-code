/** The writing of files that must not exist yet, all of them or none. */
import * as fs from "fs";
import * as path from "path";
import { DeckError, failureText } from "./deckError";

/** A file to create, with its text. */
export interface NewFile {
	readonly file: string;
	readonly text: string;
}

/** Whether the disk holds anything at the path, a symbolic link without its target included. */
export function isPresent(file: string): boolean {
	return fs.lstatSync(file, { throwIfNoEntry: false }) !== undefined;
}

/**
 * Creates the files in their order, with the folders that they lack. Raises `DeckError` when one
 * exists or the disk does not take it, after the files that the call created are removed.
 */
export function writeNewFiles(files: readonly NewFile[]): void {
	const created = new Array<string>();
	for (const { file, text } of files) {
		try {
			fs.mkdirSync(path.dirname(file), { recursive: true });
			// The flag wx creates the file or fails, so no file that another program created since
			// the last look is replaced.
			const descriptor = fs.openSync(file, "wx");
			created.push(file);
			try {
				fs.writeFileSync(descriptor, text, "utf8");
			} finally {
				fs.closeSync(descriptor);
			}
		} catch (error) {
			created.forEach((other) => fs.rmSync(other, { force: true }));
			throw new DeckError(
				`${file} cannot be created: ${failureText(error)}`
			);
		}
	}
}
