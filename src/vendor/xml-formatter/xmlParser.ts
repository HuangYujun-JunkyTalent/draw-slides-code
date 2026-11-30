/**
 * The parser of `xml-parser-xo` 3.1.0, by Chris Bottin, under the MIT License of `LICENSE` in this
 * folder, ported to TypeScript for `formatXml.ts` beside it.
 *
 * The one change of behavior is in `is`, which tests the prefix with `startsWith` where the
 * package searches the rest of the text with `indexOf`. The package therefore takes time in the
 * number of attributes times the length of the text, and this copy takes time in the length of
 * the text, with the same result.
 */

export interface XmlNode {
	type: string;
	name?: string;
	attributes?: Record<string, string>;
	/** The children of an element, or null for a self-closing element. */
	children?: XmlNode[] | null;
	content?: string;
}

export interface ParsingOptions {
	/** Returns false to exclude a node. Default is true. */
	filter?: (node: XmlNode) => boolean;
}

export interface ParsedXml {
	declaration: XmlNode | null;
	root: XmlNode;
	children: XmlNode[];
}

interface ParsedChild {
	excluded: boolean;
	node: XmlNode;
}

/** Parses the given XML string into an object. */
export function parseXml(xml: string, options: ParsingOptions = {}): ParsedXml {
	const filter = options.filter || (() => true);

	function nextChild(): ParsedChild | undefined {
		return tag() || content() || comment() || cdata();
	}

	function nextRootChild(): ParsedChild | undefined {
		match(/\s*/);
		return (
			tag(true) || comment() || doctype() || processingInstruction(false)
		);
	}

	function document(): ParsedXml {
		const decl = declaration();
		const children: XmlNode[] = [];
		let documentRootNode: XmlNode | undefined;
		let child = nextRootChild();

		while (child) {
			if (child.node.type === "Element") {
				if (documentRootNode) {
					throw new Error("Found multiple root nodes");
				}
				documentRootNode = child.node;
			}

			if (!child.excluded) {
				children.push(child.node);
			}

			child = nextRootChild();
		}

		if (!documentRootNode) {
			throw new Error("Failed to parse XML");
		}

		return {
			declaration: decl ? decl.node : null,
			root: documentRootNode,
			children,
		};
	}

	function declaration(): ParsedChild | undefined {
		return processingInstruction(true);
	}

	function processingInstruction(
		matchDeclaration: boolean
	): ParsedChild | undefined {
		const m = matchDeclaration
			? match(/^<\?(xml)\s*/)
			: match(/^<\?([\w-:.]+)\s*/);
		if (!m) return;

		// tag
		const node: XmlNode = {
			name: m[1],
			type: "ProcessingInstruction",
			attributes: {},
		};

		// attributes
		while (!(eos() || is("?>"))) {
			const attr = attribute();
			// The package returns the node itself here, which its callers read as a child.
			if (!attr) return node as unknown as ParsedChild;
			node.attributes![attr.name] = attr.value;
		}

		match(/\?>/);

		return {
			excluded: matchDeclaration ? false : filter(node) === false,
			node,
		};
	}

	function tag(matchRoot?: boolean): ParsedChild | undefined {
		const m = match(/^<([\w-:.]+)\s*/);
		if (!m) return;

		// name
		const node: XmlNode = {
			type: "Element",
			name: m[1],
			attributes: {},
			children: [],
		};

		// attributes
		while (!(eos() || is(">") || is("?>") || is("/>"))) {
			const attr = attribute();
			// The package returns the node itself here, which its callers read as a child.
			if (!attr) return node as unknown as ParsedChild;
			node.attributes![attr.name] = attr.value;
		}

		const excluded = matchRoot ? false : filter(node) === false;

		// self closing tag
		if (match(/^\s*\/>/)) {
			node.children = null;
			return {
				excluded,
				node,
			};
		}

		match(/\??>/);

		if (!excluded) {
			// children
			let child = nextChild();
			while (child) {
				if (!child.excluded) {
					node.children!.push(child.node);
				}
				child = nextChild();
			}
		}

		// closing
		match(/^<\/[\w-:.]+>/);

		return {
			excluded,
			node,
		};
	}

	function doctype(): ParsedChild | undefined {
		const m = match(/^<!DOCTYPE\s+[^>]*>/);
		if (m) {
			const node: XmlNode = {
				type: "DocumentType",
				content: m[0],
			};
			return {
				excluded: filter(node) === false,
				node,
			};
		}
	}

	function cdata(): ParsedChild | undefined {
		const m = match(/^<!\[CDATA\[[^\]\]>]*]]>/);
		if (m) {
			const node: XmlNode = {
				type: "CDATA",
				content: m[0],
			};
			return {
				excluded: filter(node) === false,
				node,
			};
		}
	}

	function comment(): ParsedChild | undefined {
		const m = match(/^<!--[\s\S]*?-->/);
		if (m) {
			const node: XmlNode = {
				type: "Comment",
				content: m[0],
			};
			return {
				excluded: filter(node) === false,
				node,
			};
		}
	}

	function content(): ParsedChild | undefined {
		const m = match(/^([^<]+)/);
		if (m) {
			const node: XmlNode = {
				type: "Text",
				content: m[1],
			};
			return {
				excluded: filter(node) === false,
				node,
			};
		}
	}

	function attribute(): { name: string; value: string } | undefined {
		const m = match(/([\w:-]+)\s*=\s*("[^"]*"|'[^']*'|\w+)\s*/);
		if (!m) return;
		return { name: m[1], value: strip(m[2]) };
	}

	/** Strips the quotes from `val`. */
	function strip(val: string): string {
		return val.replace(/^['"]|['"]$/g, "");
	}

	/** Matches `re` and advances the string. */
	function match(re: RegExp): RegExpMatchArray | undefined {
		const m = xml.match(re);
		if (!m) return;
		xml = xml.slice(m[0].length);
		return m;
	}

	/** Whether the source has ended. */
	function eos(): boolean {
		return 0 === xml.length;
	}

	/** Whether the rest of the source starts with `prefix`. */
	function is(prefix: string): boolean {
		return xml.startsWith(prefix);
	}

	xml = xml.trim();

	return document();
}
