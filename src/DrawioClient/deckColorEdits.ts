import * as jsoncParser from "jsonc-parser";
import {
	COLOR_NAME,
	COLOR_VALUE,
	LIST_KINDS,
	SCHEME_COLOR_KEYS,
} from "../deck/deckColors";
import { ColorUseEdit, withLinkedStyleStringEdit } from "../deck/deckColorLinks";

export { COLOR_NAME, COLOR_VALUE, LIST_KINDS, SCHEME_COLOR_KEYS };

const COLORS = "drawSlidesCode.colors";
const LIST_STYLES = "drawSlidesCode.listStyles";
const COLOR_SCHEMES = "drawSlidesCode.customColorSchemes";
const DECK_STYLES = "drawSlidesCode.deckStyles";
const OPERATIONS: Record<DeckColorEdit["operation"], true> = {
	set: true,
	rename: true,
	remove: true,
};

/** An edit of `drawSlidesCode.colors` that the extension refuses, with the reason. */
export class RefusedColorEdit extends Error {
	public readonly name = "RefusedColorEdit";
}

/**
 * The colors of `drawSlidesCode.colors` after the edit, in the order of the setting, with a renamed
 * color in its place and a new color last.
 */
export function withColorEdit(
	colors: Record<string, unknown>,
	edit: DeckColorEdit
): Record<string, unknown> {
	checkColorEdit(colors, edit);
	return Object.keys(colors)
		.concat(
			edit.operation === "set" && !hasColor(colors, edit.name)
				? [edit.name]
				: []
		)
		.reduce((result, name) => {
			if (edit.operation === "remove" && name === edit.name) {
				return result;
			}
			if (edit.operation === "rename" && name === edit.name) {
				return { ...result, [edit.newName]: colors[name] };
			}
			if (edit.operation === "set" && name === edit.name) {
				return { ...result, [name]: edit.value };
			}
			return { ...result, [name]: colors[name] };
		}, {} as Record<string, unknown>);
}

/**
 * The text of a settings file of VS Code after the edit of its member `drawSlidesCode.colors`, with
 * every other member and every comment as they were. A rename also renames the color where
 * `drawSlidesCode.listStyles` and `drawSlidesCode.customColorSchemes` of the file name it. Each
 * style of `drawSlidesCode.deckStyles` of the file that links to the color takes the edit as a
 * linked cell does: the new value, the new name, or the last value without the link.
 */
export function withColorEditInSettings(
	text: string,
	edit: DeckColorEdit
): string {
	const root = parseSettings(text);
	const colorsNode = root && jsoncParser.findNodeAtLocation(root, [COLORS]);
	const colors: unknown = colorsNode
		? jsoncParser.getNodeValue(colorsNode)
		: {};
	if (!isPlainObject(colors)) {
		throw new RefusedColorEdit(
			`The settings file gives drawSlidesCode.colors the value ${JSON.stringify(
				colors
			)}, where an object of names and colors was expected, so the file stays as it is.`
		);
	}
	checkColorEdit(colors, edit);
	const options = { formattingOptions: formattingOf(text) };
	if (edit.operation === "rename" && edit.newName === edit.name) {
		return text;
	}
	return withStyleColorLinksEdited(
		withColorsEdited(text, root!, edit, options),
		useEditOf(edit, colors),
		options
	);
}

/**
 * The text of the settings file of a deck after the edit of its colors, as `withColorEditInSettings`
 * writes it. `values` holds the values that the drawing has of the settings that may name a color, by
 * their full names. A setting of the file replaces the value of VS Code whole, so a file that lacks
 * the colors first takes them from `values`, and with them each other setting that it lacks and
 * whose value names the color, which would otherwise keep the old name or the old value.
 */
export function withColorEditInDeckFile(
	text: string,
	edit: DeckColorEdit,
	values: Readonly<Record<string, unknown>>
): string {
	const withColors = withMissingSettings(text, { [COLORS]: values[COLORS] });
	const withAll = withMissingSettings(withColors, values);
	const before = settingsOf(withAll);
	const after = settingsOf(withColorEditInSettings(withAll, edit));
	const changed = Object.entries(values).filter(
		([setting]) =>
			JSON.stringify(before[setting]) !== JSON.stringify(after[setting])
	);
	return withColorEditInSettings(
		withMissingSettings(withColors, Object.fromEntries(changed)),
		edit
	);
}

/** The settings of the text of a settings file, by their full names. */
function settingsOf(text: string): Record<string, unknown> {
	const root = parseSettings(text);
	const settings: unknown = root && jsoncParser.getNodeValue(root);
	return isPlainObject(settings) ? settings : {};
}

/** The text of a settings file after the edit of `drawSlidesCode.colors` and of the settings that name a color. */
function withColorsEdited(
	text: string,
	root: jsoncParser.Node,
	edit: DeckColorEdit,
	options: jsoncParser.ModificationOptions
): string {
	if (edit.operation === "set") {
		return jsoncParser.applyEdits(
			text,
			jsoncParser.modify(text, [COLORS, edit.name], edit.value, options)
		);
	}
	const property = jsoncParser.findNodeAtLocation(root, [COLORS, edit.name])!
		.parent!;
	if (edit.operation === "remove") {
		return withoutProperty(text, property);
	}
	const key = property.children![0];
	const renamed =
		text.slice(0, key.offset) +
		JSON.stringify(edit.newName) +
		text.slice(key.offset + key.length);
	return pathsNamingColor(parseSettings(renamed)!, edit.name).reduce(
		(result, path) =>
			jsoncParser.applyEdits(
				result,
				jsoncParser.modify(result, path, edit.newName, options)
			),
		renamed
	);
}

/** The edit of the linked uses of a color that an edit of the colors makes. */
function useEditOf(
	edit: DeckColorEdit,
	colors: Record<string, unknown>
): ColorUseEdit {
	switch (edit.operation) {
		case "set":
			return edit;
		case "rename":
			return edit;
		case "remove":
			return { ...edit, value: String(colors[edit.name]) };
	}
}

/**
 * The text of a settings file with each style of `drawSlidesCode.deckStyles` that links to the
 * color edited as a linked cell is.
 */
function withStyleColorLinksEdited(
	text: string,
	edit: ColorUseEdit,
	options: jsoncParser.ModificationOptions
): string {
	const root = parseSettings(text);
	const node = root && jsoncParser.findNodeAtLocation(root, [DECK_STYLES]);
	const styles: unknown = node && jsoncParser.getNodeValue(node);
	if (!isPlainObject(styles)) {
		return text;
	}
	const changes = Object.entries(styles).flatMap(([kind, named]) =>
		isPlainObject(named)
			? Object.entries(named).flatMap(([name, style]) => {
					if (typeof style !== "string") {
						return [];
					}
					const edited = withLinkedStyleStringEdit(style, edit);
					return edited === style
						? []
						: [{ path: [DECK_STYLES, kind, name], edited }];
			  })
			: []
	);
	return changes.reduce(
		(result, { path, edited }) =>
			jsoncParser.applyEdits(
				result,
				jsoncParser.modify(result, path, edited, options)
			),
		text
	);
}

/** Whether a settings file of VS Code holds the member `drawSlidesCode.colors`. */
export function hasColorsMember(text: string): boolean {
	return hasSetting(text, COLORS);
}

/** Whether a settings file holds the setting of the full name. */
export function hasSetting(text: string, setting: string): boolean {
	const root = parseSettings(text);
	return (
		root !== undefined &&
		jsoncParser.findNodeAtLocation(root, [setting]) !== undefined
	);
}

/** The text of a settings file with the value of the setting of the full name, and with every other member and comment as they were. */
function withSetting(
	text: string,
	setting: string,
	value: unknown
): string {
	return jsoncParser.applyEdits(
		text,
		jsoncParser.modify(text, [setting], value, {
			formattingOptions: formattingOf(text),
		})
	);
}

/** The text of a settings file with each setting of the values that it lacks, by the full names of the settings, and without those whose value is empty. */
export function withMissingSettings(
	text: string,
	values: Readonly<Record<string, unknown>>
): string {
	return Object.entries(values)
		.filter(
			([setting, value]) =>
				!hasSetting(text, setting) &&
				typeof value === "object" &&
				value !== null &&
				Object.keys(value).length > 0
		)
		.reduce(
			(result, [setting, value]) => withSetting(result, setting, value),
			text
		);
}

function checkColorEdit(
	colors: Record<string, unknown>,
	edit: DeckColorEdit
): void {
	if (!Object.prototype.hasOwnProperty.call(OPERATIONS, edit.operation)) {
		throw new RefusedColorEdit(
			`The edit of drawSlidesCode.colors names the operation ${JSON.stringify(
				edit.operation
			)}, where set, rename or remove was expected, so the setting stays as it is.`
		);
	}
	if (edit.operation === "set") {
		if (typeof edit.name !== "string" || !COLOR_NAME.test(edit.name)) {
			throw new RefusedColorEdit(
				`The name ${JSON.stringify(
					edit.name
				)} is not letters and digits that start with a letter, so drawSlidesCode.colors stays as it is.`
			);
		}
		if (typeof edit.value !== "string" || !COLOR_VALUE.test(edit.value)) {
			throw new RefusedColorEdit(
				`The value ${JSON.stringify(edit.value)} of ${
					edit.name
				} is not # and six hexadecimal digits, so drawSlidesCode.colors stays as it is.`
			);
		}
		return;
	}
	if (!hasColor(colors, edit.name)) {
		throw new RefusedColorEdit(
			`drawSlidesCode.colors defines no color ${JSON.stringify(
				edit.name
			)}, so the setting stays as it is.`
		);
	}
	if (edit.operation === "rename") {
		if (
			typeof edit.newName !== "string" ||
			!COLOR_NAME.test(edit.newName)
		) {
			throw new RefusedColorEdit(
				`The name ${JSON.stringify(
					edit.newName
				)} is not letters and digits that start with a letter, so ${
					edit.name
				} keeps its name.`
			);
		}
		if (edit.newName !== edit.name && hasColor(colors, edit.newName)) {
			throw new RefusedColorEdit(
				`drawSlidesCode.colors already defines a color ${edit.newName}, so ${edit.name} keeps its name.`
			);
		}
	}
}

/**
 * The text without a member of an object and its comma, and without its line when nothing else is
 * left on it. The comments around the member stay, which `jsoncParser.modify` removes before the
 * first member of an object.
 */
export function withoutProperty(text: string, property: jsoncParser.Node): string {
	const siblings = property.parent!.children!;
	const index = siblings.indexOf(property);
	const start = property.offset;
	const end = property.offset + property.length;
	const isLast = index === siblings.length - 1;
	const trailingComma = isLast ? nextTokenOffset(text, end) : undefined;
	const commaAfter = isLast
		? text[trailingComma!] === ","
			? trailingComma
			: undefined
		: nextTokenOffset(text, end);
	const commaBefore =
		isLast && index > 0 && commaAfter === undefined
			? nextTokenOffset(
					text,
					siblings[index - 1].offset + siblings[index - 1].length
			  )
			: undefined;
	const removedEnd = commaAfter === undefined ? end : commaAfter + 1;
	const lineStart = text.lastIndexOf("\n", start - 1) + 1;
	const newline = text.indexOf("\n", removedEnd);
	const lineEnd = newline < 0 ? text.length : newline + 1;
	const isAloneOnLine =
		text.slice(lineStart, start).trim() === "" &&
		text.slice(removedEnd, lineEnd).trim() === "";
	const [cutStart, cutEnd] = isAloneOnLine
		? [lineStart, lineEnd]
		: [start, removedEnd];
	const withoutMember = text.slice(0, cutStart) + text.slice(cutEnd);
	return commaBefore === undefined
		? withoutMember
		: withoutMember.slice(0, commaBefore) +
				withoutMember.slice(commaBefore + 1);
}

/** The offset of the first token after an offset, past white space and comments. */
function nextTokenOffset(text: string, offset: number): number {
	const scanner = jsoncParser.createScanner(text.slice(offset), false);
	let token = scanner.scan();
	while (
		token === jsoncParser.SyntaxKind.Trivia ||
		token === jsoncParser.SyntaxKind.LineBreakTrivia ||
		token === jsoncParser.SyntaxKind.LineCommentTrivia ||
		token === jsoncParser.SyntaxKind.BlockCommentTrivia
	) {
		token = scanner.scan();
	}
	return offset + scanner.getTokenOffset();
}

export function parseSettings(text: string): jsoncParser.Node | undefined {
	if (jsoncParser.stripComments(text).trim() === "") {
		return undefined;
	}
	const errors = new Array<jsoncParser.ParseError>();
	const root = jsoncParser.parseTree(text, errors, {
		allowTrailingComma: true,
		disallowComments: false,
	});
	if (errors.length > 0) {
		const [error] = errors;
		throw new RefusedColorEdit(
			`The settings file does not read as JSON with comments, with the error ${jsoncParser.printParseErrorCode(
				error.error
			)} at offset ${error.offset}, so the file stays as it is.`
		);
	}
	return root;
}

/**
 * The places of `drawSlidesCode.listStyles` and `drawSlidesCode.customColorSchemes` that name the
 * color: the color of a level of a list, and a color of a swatch.
 */
function pathsNamingColor(
	root: jsoncParser.Node,
	name: string
): jsoncParser.JSONPath[] {
	const valueAt = (path: jsoncParser.JSONPath): unknown => {
		const node = jsoncParser.findNodeAtLocation(root, path);
		return node && jsoncParser.getNodeValue(node);
	};
	const listStyles = valueAt([LIST_STYLES]);
	const listPaths = LIST_KINDS.reduce((paths, kind) => {
		const levels = isPlainObject(listStyles) ? listStyles[kind] : [];
		return Array.isArray(levels)
			? paths.concat(
					levels
						.map((level, index) => ({ level, index }))
						.filter(
							({ level }) =>
								isPlainObject(level) && level.color === name
						)
						.map(({ index }) => [LIST_STYLES, kind, index, "color"])
			  )
			: paths;
	}, new Array<jsoncParser.JSONPath>());
	const schemes = valueAt([COLOR_SCHEMES]);
	const schemePaths = (Array.isArray(schemes) ? schemes : []).reduce(
		(paths: jsoncParser.JSONPath[], page: unknown, pageIndex: number) =>
			Array.isArray(page)
				? paths.concat(
						...page.map((scheme: unknown, schemeIndex: number) =>
							SCHEME_COLOR_KEYS.filter(
								(key) =>
									isPlainObject(scheme) &&
									scheme[key] === name
							).map((key) => [
								COLOR_SCHEMES,
								pageIndex,
								schemeIndex,
								key,
							])
						)
				  )
				: paths,
		new Array<jsoncParser.JSONPath>()
	);
	return [...listPaths, ...schemePaths];
}

/** The indentation and the line ends of a settings file, which an added member follows. */
export function formattingOf(text: string): jsoncParser.FormattingOptions {
	const indent = /^([ \t]+)\S/m.exec(text)?.[1] ?? "  ";
	return {
		insertSpaces: !indent.includes("\t"),
		tabSize: indent.includes("\t") ? 4 : indent.length,
		eol: text.includes("\r\n") ? "\r\n" : "\n",
	};
}

/**
 * Whether the colors define a color of the name, which a name of the prototype of an object,
 * such as `constructor`, does not make them do.
 */
function hasColor(colors: Record<string, unknown>, name: string): boolean {
	return Object.prototype.hasOwnProperty.call(colors, name);
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}
