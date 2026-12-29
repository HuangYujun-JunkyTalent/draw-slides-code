import { formatXml } from "../vendor/xml-formatter/formatXml";

/** The host that the extension writes into the `<mxfile>` of a drawing, to mark the files it wrote. */
export const EXTENSION_HOST = "65bd71144e";

/**
 * The XML of a drawing in the form that its text document holds: one element per line, indented
 * by four spaces, with the line separator of the document. The text ends with the line separator
 * when the text of the document ends with one, so that a save keeps the end of the file.
 */
export function formatDrawioXml(
	xml: string,
	lineSeparator: string,
	documentText: string
): string {
	const formatted = formatXml(xml, { lineSeparator });
	return documentText.endsWith(lineSeparator)
		? formatted + lineSeparator
		: formatted;
}

/** The start of the `<mxfile>` of a drawing, up to the end of its start tag outside the quoted values. */
const MXFILE_START = /^<mxfile(?=[\s/>])((?:[^>"']|"[^"]*"|'[^']*')*)/;
/** An attribute of a start tag, with the white space before it and its quoted value. */
const ATTRIBUTE = /\s+([^\s=]+)\s*=\s*(?:"[^"]*"|'[^']*')/g;

/**
 * The XML of a drawing with `EXTENSION_HOST` as the first attribute of its `<mxfile>`, in place
 * of the host that draw.io wrote, wherever it stands among the attributes, or added when draw.io
 * wrote none.
 */
export function withExtensionHost(xml: string): string {
	return xml.replace(MXFILE_START, (_start, attributes: string) => {
		const others = attributes.replace(ATTRIBUTE, (attribute, name) =>
			name === "host" ? "" : attribute
		);
		return `<mxfile host="${EXTENSION_HOST}"${others}`;
	});
}
