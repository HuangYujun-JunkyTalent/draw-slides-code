/**
 * The uses of a color of `drawSlidesCode.colors` in the drawing files of a deck, read and edited one
 * page at a time by `deckColorLinks.ts`.
 *
 * The drawing files of a deck are its section files, or its multi-page file, its templates, and
 * the open drawings of the deck whose text is the XML of draw.io.
 * A page that defines a color itself in its layer of definitions keeps the formulas that name it,
 * because its own definition colors them.
 */
import * as fs from "fs";
import * as path from "path";
import { pageDefinitions } from "./deckAssembly";
import {
	addedColorUses,
	ColorUseEdit,
	ColorUses,
	formulaUsesOfPage,
	linkedUsesOf,
	NO_COLOR_USES,
	withFormulaUseEdit,
	withLinkedUseEdit,
} from "./deckColorLinks";
import {
	deckSlidesLocation,
	DIAGRAM,
	inSectionOrder,
	isSectionFileName,
	slideFolderFiles,
	SlidesLocationKind,
} from "./deckFiles";

/** The text of a drawing file after the edit of the uses of a color, page by page. */
export function withColorUseEditInDrawing(
	text: string,
	edit: ColorUseEdit
): string {
	return text.replace(new RegExp(DIAGRAM.source, "g"), (page) => {
		const linked = withLinkedUseEdit(page, edit);
		return edit.operation === "set" || definesColor(page, edit.name)
			? linked
			: withFormulaUseEdit(linked, edit);
	});
}

/** The text of a drawing file after the edits of the uses of colors, one after the other. */
export function withColorUseEditsInDrawing(
	text: string,
	edits: readonly ColorUseEdit[]
): string {
	return edits.reduce(withColorUseEditInDrawing, text);
}

/** The uses of a color in the pages of a drawing file. */
export function colorUsesInDrawing(text: string, name: string): ColorUses {
	return (text.match(new RegExp(DIAGRAM.source, "g")) ?? []).reduce(
		(uses, page) =>
			addedColorUses(uses, {
				...linkedUsesOf(page, name),
				formula: definesColor(page, name)
					? 0
					: formulaUsesOfPage(page, name),
			}),
		NO_COLOR_USES
	);
}

/** The endings of the names of the drawing files whose text is the XML of draw.io. */
const XML_DRAWING_ENDINGS = [".drawio", ".dio", ".drawio.xml"];

/**
 * The drawing files of a deck, once each: the section files, the templates, and each open drawing
 * of the deck whose name ends in `.drawio`, `.dio` or `.drawio.xml`. A `.drawio.png` holds no
 * text and a `.drawio.svg` holds the XML escaped, so an edit of the uses of a color leaves both
 * out.
 */
export function deckDrawingFiles(
	sectionFiles: readonly string[],
	templates: readonly string[],
	openDrawings: readonly string[]
): string[] {
	const xmlDrawings = openDrawings.filter((file) =>
		XML_DRAWING_ENDINGS.some((ending) => file.toLowerCase().endsWith(ending))
	);
	return [...new Set([...sectionFiles, ...templates, ...xmlDrawings])];
}

/**
 * The files of the slides of a deck folder, as `config` of its `package.json` names them: every
 * slide file of the folder of its main file in the order of the names, so that a slide file that
 * the main file leaves out takes a change of a color as well, or else its section files in the
 * order of their section numbers, or else its multi-page file, or none for a folder that holds
 * none of them.
 */
export function deckSectionFiles(folder: string): string[] {
	const location = deckSlidesLocation(folder);
	switch (location?.kind) {
		case undefined:
			return [];
		case SlidesLocationKind.MAIN_FILE:
			return slideFolderFiles(location.location);
		case SlidesLocationKind.SINGLE_FILE:
			return [location.location];
		case SlidesLocationKind.SECTION_FOLDER:
			return inSectionOrder(
				fs.readdirSync(location.location).filter(isSectionFileName)
			).map((name) => path.join(location.location, name));
	}
}

function definesColor(page: string, name: string): boolean {
	return pageDefinitions(page).includes(`\\definecolor{${name}}`);
}
