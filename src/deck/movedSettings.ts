/**
 * The text of the settings file of a deck that moves from a folder, `package.json` and
 * `.vscode/settings.json` to one file, `<name>.drawslides.jsonc`. The members of
 * `.vscode/settings.json` that the settings file may hold are copied as they are written, with the
 * comments on them, so
 *
 *     {
 *       "files.associations": { "*.drawio.xml": "drawio" }, // for the text editor
 *       // The accent of the group.
 *       "drawSlidesCode.colors": { "accent": "#B30000" } // red
 *     }
 *
 * gives, for a deck with the title `My talk` and the slides `sections`,
 *
 *     {
 *       "title": "My talk",
 *       "slides": "sections",
 *       // The accent of the group.
 *       "drawSlidesCode.colors": { "accent": "#B30000" } // red
 *     }
 */
import {
	JsonWithCommentsError,
	jsonTokens,
	objectLayout,
	Token,
	TokenKind,
} from "./jsonWithComments";

/** A member of the object at the top of a JSON text with comments, by its places in the text. */
interface MemberPlace {
	readonly key: string;
	/** The end of the member before, with the comments after it on its line, or of the opening brace. */
	readonly start: number;
	readonly keyStart: number;
	readonly valueStart: number;
	readonly valueEnd: number;
	/** The place of the comma after the value, or undefined for a last member without one. */
	readonly comma: number | undefined;
	/** The end of the member with the comments after it on its line. */
	readonly end: number;
}

/** The own keys of the settings file of a deck, each optional. */
export interface OwnKeys {
	readonly title: string;
	readonly slides: string;
	/** The items of `words`, each as a word or as a comment line above the next word. */
	readonly words: readonly WordLine[];
}

/** A line of a list of words: a word, or a comment, or a blank line without either. */
export interface WordLine {
	readonly word?: string;
	readonly comment?: string;
}

/** What `movedSettingsText` copies. */
export interface MovedMembers {
	readonly isMoved: (key: string) => boolean;
	/** The texts that take the place of the texts of the setting of each key, wherever they stand in its value. */
	readonly replacements: ReadonlyMap<string, ReadonlyMap<string, string>>;
}

function isComment(token: Token): boolean {
	return (
		token.kind === TokenKind.LineComment ||
		token.kind === TokenKind.BlockComment
	);
}

/** The index of the token after the value that starts at the token `first`. */
function indexAfterValue(
	text: string,
	tokens: readonly Token[],
	first: number
): number {
	let depth = 0;
	for (let index = first; index < tokens.length; index++) {
		const piece = text[tokens[index].start];
		if (tokens[index].kind === TokenKind.Punctuation) {
			depth += "{[".includes(piece) ? 1 : "}]".includes(piece) ? -1 : 0;
		}
		if (depth === 0) {
			return index + 1;
		}
	}
	throw new JsonWithCommentsError(
		`the value at character ${tokens[first].start} does not end`
	);
}

/**
 * The members of the object at the top of a text, in their order, and the end of the last of them.
 * Every comment lies in one member or after the last: a comment on the line of a member, after its
 * value, lies in that member, and any other comment lies in the member after it.
 */
function memberPlaces(text: string): MemberPlace[] {
	const { opening, closing } = objectLayout(text);
	const tokens = jsonTokens(text).filter(
		(token) => token.start > opening && token.start < closing
	);
	const members = new Array<MemberPlace>();
	const nextPlain = (from: number): number => {
		const next = tokens.findIndex(
			(token, index) => index >= from && !isComment(token)
		);
		return next < 0 ? tokens.length : next;
	};
	let start = opening + 1;
	let index = nextPlain(0);
	while (index < tokens.length) {
		const key = tokens[index];
		const value = nextPlain(nextPlain(index + 1) + 1);
		const afterValue = indexAfterValue(text, tokens, value);
		const valueEnd = tokens[afterValue - 1].end;
		const next = nextPlain(afterValue);
		const comma =
			next < tokens.length && text[tokens[next].start] === ","
				? tokens[next].start
				: undefined;
		let after = comma === undefined ? afterValue : next + 1;
		let end = comma === undefined ? valueEnd : comma + 1;
		while (
			after < tokens.length &&
			isComment(tokens[after]) &&
			!text.slice(end, tokens[after].start).includes("\n")
		) {
			end = tokens[after].end;
			after += 1;
		}
		members.push({
			key: JSON.parse(text.slice(key.start, key.end)),
			start,
			keyStart: key.start,
			valueStart: tokens[value].start,
			valueEnd,
			comma,
			end,
		});
		start = end;
		index = nextPlain(after);
	}
	return members;
}

/** The indent of the key of the first member that starts a line, or two spaces. */
function indentOf(text: string, members: readonly MemberPlace[]): string {
	for (const { keyStart } of members) {
		const lineStart = text.lastIndexOf("\n", keyStart - 1) + 1;
		const indent = text.slice(lineStart, keyStart);
		if (/^[ \t]+$/.test(indent)) {
			return indent;
		}
	}
	return "  ";
}

/** The part of a value with each text of the replacements in the place of its key. */
function withReplacedTexts(
	value: string,
	replacements: ReadonlyMap<string, string>
): string {
	return jsonTokens(value)
		.filter((token) => token.kind === TokenKind.String)
		.reverse()
		.reduce((current, { start, end }) => {
			const replaced = replacements.get(
				JSON.parse(value.slice(start, end))
			);
			return replaced === undefined
				? current
				: current.slice(0, start) +
						JSON.stringify(replaced) +
						current.slice(end);
		}, value);
}

/** The comments before a key with the indent of the key, without the end of the line of the member before. */
function textBeforeKey(before: string, indent: string): string {
	const lineEnd = before.indexOf("\n");
	if (lineEnd < 0) {
		return indent + before.trimStart();
	}
	// A comment on the line of the opening brace takes a line of its own, and at most one blank line
	// stays above the comments.
	const first = before.slice(0, lineEnd + 1).trimStart();
	return (
		(first === "" ? "" : indent + first) +
		before.slice(lineEnd + 1).replace(/^(?:[ \t]*(\r?\n))+/, "$1")
	);
}

/** The own keys of the settings file of a deck as members, each on a line of its own, without the commas after them. */
function ownMembers(own: OwnKeys, indent: string): string[] {
	const lastWord = own.words
		.map(({ word }) => word !== undefined)
		.lastIndexOf(true);
	const wordLines = own.words.map(({ word, comment }, index) =>
		word !== undefined
			? indent +
			  indent +
			  JSON.stringify(word) +
			  (index < lastWord ? "," : "")
			: comment !== undefined
			? `${indent}${indent}// ${comment}`.trimEnd()
			: ""
	);
	return [
		`${indent}"title": ${JSON.stringify(own.title)}`,
		`${indent}"slides": ${JSON.stringify(own.slides)}`,
		...(lastWord < 0
			? []
			: [[`${indent}"words": [`, ...wordLines, `${indent}]`].join("\n")]),
	];
}

/** The members that move, in their order: of a key that the text holds twice the last, which is the one that counts. */
function movedMembers(
	members: readonly MemberPlace[],
	isMoved: (key: string) => boolean
): MemberPlace[] {
	const last = new Map(members.map((member) => [member.key, member]));
	return members.filter(
		(member) => isMoved(member.key) && last.get(member.key) === member
	);
}

/** The part of the text after the last member, up to the closing brace, when it moves with that member, or an empty part. */
function closingPart(
	text: string,
	members: readonly MemberPlace[],
	moved: readonly MemberPlace[]
): { readonly start: number; readonly end: number } {
	const final = members[members.length - 1];
	const { closing } = objectLayout(text);
	return final !== undefined && moved.includes(final)
		? { start: final.end, end: closing }
		: { start: closing, end: closing };
}

/**
 * The comments of the text of `.vscode/settings.json` that `movedSettingsText` does not copy, each
 * as it is written: those on the members that stay, and those before and after the object. Raises
 * `JsonWithCommentsError` for a text that does not read.
 */
export function commentsLeft(
	source: string,
	isMoved: (key: string) => boolean
): string[] {
	const text = source.replace(/^\uFEFF/, "");
	const members = memberPlaces(text);
	const moved = movedMembers(members, isMoved);
	const copied = [...moved, closingPart(text, members, moved)];
	return jsonTokens(text)
		.filter(
			(token) =>
				isComment(token) &&
				!copied.some(
					({ start, end }) => token.start >= start && token.end <= end
				)
		)
		.map(({ start, end }) => text.slice(start, end).trimEnd());
}

/**
 * The text of a settings file with the own keys given and with the moved members of the text of
 * `.vscode/settings.json`, in their order. The members keep their comments, their layout and their
 * line breaks. The comments after the last member move with that member. Raises
 * `JsonWithCommentsError` for a text that does not read.
 */
export function movedSettingsText(
	source: string,
	own: OwnKeys,
	{ isMoved, replacements }: MovedMembers
): string {
	const text = source.replace(/^\uFEFF/, "");
	const lineBreak = /\r?\n/.exec(text)?.[0] ?? "\n";
	const members = memberPlaces(text);
	const indent = indentOf(text, members);
	const moved = movedMembers(members, isMoved);
	const parts = [
		...ownMembers(own, indent).map((member) => ({
			member: member.replace(/\n/g, lineBreak),
			comments: "",
		})),
		...moved.map((member) => {
			const value = text.slice(member.valueStart, member.valueEnd);
			const replaced = replacements.get(member.key);
			return {
				member:
					textBeforeKey(
						text.slice(member.start, member.keyStart),
						indent
					) +
					text.slice(member.keyStart, member.valueStart) +
					(replaced === undefined
						? value
						: withReplacedTexts(value, replaced)),
				comments: (member.comma === undefined
					? text.slice(member.valueEnd, member.end)
					: text.slice(member.valueEnd, member.comma).trimEnd() +
					  text.slice(member.comma + 1, member.end)
				).trimEnd(),
			};
		}),
	];
	const closing = closingPart(text, members, moved);
	const closingComments = text.slice(closing.start, closing.end).trimEnd();
	return (
		"{" +
		lineBreak +
		parts
			.map(
				({ member, comments }, index) =>
					member + (index < parts.length - 1 ? "," : "") + comments
			)
			.join(lineBreak) +
		closingComments +
		lineBreak +
		"}" +
		lineBreak
	);
}
