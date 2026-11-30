/**
 * The formatter of `xml-formatter` 2.3.0, by Chris Bottin, under the MIT License of `LICENSE` in
 * this folder, ported to TypeScript.
 *
 * The copy reads the XML with the parser of `xmlParser.ts` beside it, which takes time in the
 * length of the text, where the package loads `xml-parser-xo` from `node_modules`. The output is
 * the output of the package.
 */
import { parseXml, XmlNode } from "./xmlParser";

export interface XmlFormatterOptions {
	/** The value used for indentation, four spaces by default. */
	indentation?: string;
	/** Returns false to exclude the node. */
	filter?: (node: XmlNode) => boolean;
	/** True to keep content in the same line as the element, when the element holds a text node. */
	collapseContent?: boolean;
	/** The line separator, `\r\n` by default. */
	lineSeparator?: string;
	/** True to end a self-closing tag with `<tag />` in place of `<tag/>`. */
	whiteSpaceAtEndOfSelfclosingTag?: boolean;
}

interface FormatterState {
	content: string;
	level: number;
	options: Required<Omit<XmlFormatterOptions, "filter">>;
}

function newLine(state: FormatterState): void {
	state.content += state.options.lineSeparator;
	let i;
	for (i = 0; i < state.level; i++) {
		state.content += state.options.indentation;
	}
}

function appendContent(state: FormatterState, content: string): void {
	state.content += content;
}

function processNode(
	node: XmlNode,
	state: FormatterState,
	preserveSpace: boolean
): void {
	if (typeof node.content === "string") {
		processContentNode(node, state, preserveSpace);
	} else if (node.type === "Element") {
		processElementNode(node, state, preserveSpace);
	} else if (node.type === "ProcessingInstruction") {
		processProcessingIntruction(node, state);
	} else {
		throw new Error("Unknown node type: " + node.type);
	}
}

function processContentNode(
	node: XmlNode,
	state: FormatterState,
	preserveSpace: boolean
): void {
	if (!preserveSpace) {
		node.content = node.content!.trim();
	}
	if (node.content!.length > 0) {
		if (!preserveSpace && state.content.length > 0) {
			newLine(state);
		}
		appendContent(state, node.content!);
	}
}

function processElementNode(
	node: XmlNode,
	state: FormatterState,
	preserveSpace: boolean
): void {
	if (!preserveSpace && state.content.length > 0) {
		newLine(state);
	}

	appendContent(state, "<" + node.name);
	processAttributes(state, node.attributes!);

	if (node.children === null) {
		const selfClosingNodeClosingTag = state.options
			.whiteSpaceAtEndOfSelfclosingTag
			? " />"
			: "/>";
		// self-closing node
		appendContent(state, selfClosingNodeClosingTag);
	} else if (node.children!.length === 0) {
		// empty node
		appendContent(state, "></" + node.name + ">");
	} else {
		appendContent(state, ">");

		state.level++;

		let nodePreserveSpace = node.attributes!["xml:space"] === "preserve";

		if (!nodePreserveSpace && state.options.collapseContent) {
			const containsTextNodes = node.children!.some(function (child) {
				return child.type === "Text" && child.content!.trim() !== "";
			});

			if (containsTextNodes) {
				nodePreserveSpace = true;
			}
		}

		node.children!.forEach(function (child) {
			processNode(child, state, preserveSpace || nodePreserveSpace);
		});

		state.level--;

		if (!preserveSpace && !nodePreserveSpace) {
			newLine(state);
		}
		appendContent(state, "</" + node.name + ">");
	}
}

function processAttributes(
	state: FormatterState,
	attributes: Record<string, string>
): void {
	Object.keys(attributes).forEach(function (attr) {
		const escaped = attributes[attr].replace(/"/g, "&quot;");
		appendContent(state, " " + attr + '="' + escaped + '"');
	});
}

function processProcessingIntruction(
	node: XmlNode,
	state: FormatterState
): void {
	if (state.content.length > 0) {
		newLine(state);
	}
	appendContent(state, "<?" + node.name);
	processAttributes(state, node.attributes!);
	appendContent(state, "?>");
}

/** Converts the given XML into human readable format. */
export function formatXml(
	xml: string,
	options: XmlFormatterOptions = {}
): string {
	const state: FormatterState = {
		content: "",
		level: 0,
		options: {
			indentation: options.indentation || "    ",
			collapseContent: options.collapseContent === true,
			lineSeparator: options.lineSeparator || "\r\n",
			whiteSpaceAtEndOfSelfclosingTag:
				!!options.whiteSpaceAtEndOfSelfclosingTag,
		},
	};
	const parsedXml = parseXml(xml, { filter: options.filter });

	if (parsedXml.declaration) {
		processProcessingIntruction(parsedXml.declaration, state);
	}

	parsedXml.children.forEach(function (child) {
		processNode(child, state, false);
	});

	return state.content;
}
