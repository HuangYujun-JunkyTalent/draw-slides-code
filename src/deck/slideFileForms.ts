/**
 * The form in which the editor of the extension writes a section file, and the check of each
 * section file of a deck against it.
 *
 * The editor of the extension writes the page of each edit in the form of draw.io, from its cells,
 * and keeps the text of every other page, as `undo-history.plugin.js` says. A page whose text on
 * disk is not the one that the editor writes therefore changes in more lines than the edit at its
 * first edit. A text that an agent, a script or an older version of the extension wrote then shows
 * in git as changes that nobody made. The section "The command Normalize Section Files writes the section files in the form of
 * the editor" of `docs/presentations.md` lists the forms seen in the decks. The plugins
 * `view-position.plugin.js` and `page-attribute-order.plugin.js` give two of them, and the editor
 * keeps the end of a file, as `formatDrawioXml` says.
 *
 * The normal form of a file is therefore the text that the editor writes after every page of
 * the file has been shown once. `readSlideFileForms` loads each file into the draw.io editor of
 * the submodule in the headless browser of the build, with the two plugins above, which are the
 * plugins that change how a page is written. It shows every page in turn, as a click on each page
 * tab does, reads the file data that the autosave of the editor sends, and formats it as the
 * editor of the extension formats it. A second load of the normal form gives the normal form
 * again.
 *
 * The normal form must hold the cells of the file: the same pages under the same names and ids,
 * and in each page the same cells in the same order, with the same attributes, the same geometry
 * and the same text, as the codec of draw.io decodes them. Each attribute of a `<diagram>` and of
 * an `<mxGraphModel>` keeps its value, except `dx` and `dy`, which vanish, and the normal form
 * adds no size of a page that the file lacks. Two labels are the same when their
 * HTML reads the same in a browser, and the attributes of an element may change their order. A
 * page that holds no cells takes the two cells of a new model of draw.io, `0` and the layer `1`,
 * which draw.io adds when it shows the page. A file whose normal form changes a cell
 * otherwise has no normal form, and is named with the cells, so that nothing writes it. So is a
 * file that the editor does not open, such as one with two pages of one id.
 *
 * The browser loads the editor from the files of the extension through routes of Playwright, so
 * the check opens no port, and every request of the page stays inside the browser.
 */
import * as crypto from "crypto";
import * as fs from "fs";
import * as path from "path";
import type { Browser, Page, Route } from "playwright-core";
import { throwIfCancelled } from "./buildEvents";
import { DeckError } from "./deckError";
import { DIAGRAM, pageAttributes } from "./deckFiles";
import { Deck } from "./deckReference";
import { formatDrawioXml, withExtensionHost } from "../utils/formatDrawioXml";

/** The plugins of the slides that change how the editor writes a page. */
export const FORM_PLUGINS: readonly string[] = [
	"view-position.plugin.js",
	"page-attribute-order.plugin.js",
];

/**
 * The code of the check that its result depends on, which the key of the cache holds, so that a
 * change of the check checks every file again.
 */
const FORM_FORMAT = "slideFileForms 2";

/** The origin under which the routes serve the editor, which no request leaves the browser for. */
const EDITOR_ORIGIN = "http://drawio.localhost";
/**
 * The query of the editor page, which the tests of the plugins open as well: embedded, without a
 * splash or the network. Without offline=1, draw.io installs Draw.loadPlugin, which takes the
 * plugins.
 */
export const EDITOR_QUERY =
	"embed=1&proto=json&spin=0&stealth=1&pwa=0&lang=en&dev=0";
const EDITOR_PAGE = `${EDITOR_ORIGIN}/index.html?${EDITOR_QUERY}&ui=kennedy`;
const PLUGIN_PREFIX = "/slides/";
const WEBAPP = path.join("drawio", "src", "main", "webapp");
const PLUGIN_FOLDER = path.join("drawio-custom-plugins", "slides");
const EDITOR_WAIT_MS = 120000;

/** The content types of the files of the editor by their extensions, which the tests serve as well. */
export const CONTENT_TYPES: Readonly<Record<string, string>> = {
	".html": "text/html",
	".js": "text/javascript",
	".css": "text/css",
	".svg": "image/svg+xml",
	".png": "image/png",
	".gif": "image/gif",
	".json": "application/json",
	".xml": "application/xml",
	".txt": "text/plain",
};

/**
 * The function that the editor page defines as `window.drawSlidesCodeForm`. Called with the text
 * of a file and its name, it loads the file, shows every page, and returns the file data that the
 * autosave of the editor would send, or else the cells that differ from those of the text, or the
 * reason why the editor does not open the file.
 */
const FORM_SCRIPT = String.raw`(() => {
  function htmlForm(value) {
    var template = document.createElement('template');
    template.innerHTML = value;
    return template.innerHTML;
  }
  function nodeForm(node) {
    if (node.nodeType === 3 || node.nodeType === 4) {
      return /\S/.test(node.nodeValue) ? JSON.stringify(node.nodeValue) : '';
    }
    if (node.nodeType !== 1) {
      return '';
    }
    var attributes = Array.prototype.map.call(node.attributes, function (attribute) {
      var value = attribute.name === 'value' || attribute.name === 'label'
        ? htmlForm(attribute.value) : attribute.value;
      return attribute.name + '=' + JSON.stringify(value);
    }).sort();
    return '<' + node.nodeName + ' ' + attributes.join(' ') + '>' +
      Array.prototype.map.call(node.childNodes, nodeForm).join('') + '</' + node.nodeName + '>';
  }
  function cellsOf(root) {
    return Array.prototype.filter.call(root.childNodes, function (node) {
      return node.nodeType === 1;
    }).map(function (node) {
      return { id: node.getAttribute('id'), form: nodeForm(node) };
    });
  }
  // The <mxGraphModel> of a page, from its compressed text when it has one, or null.
  function modelNode(diagram) {
    var node = diagram.getElementsByTagName('mxGraphModel')[0];
    if (node == null) {
      var text = mxUtils.getTextContent(diagram).trim();
      if (text !== '') {
        node = mxUtils.parseXml(Graph.decompress(text)).documentElement;
      }
    }
    return node == null ? null : node;
  }
  // The cells of a page as the codec of draw.io decodes and encodes them, so that a value that
  // the codec leaves out as its default, such as x="0" of a point, reads as the value itself.
  // A page without a model or a root takes the root of a new model: the cell 0 and the layer 1.
  function pageCells(diagram) {
    var node = modelNode(diagram);
    // Each model decodes from a document of its own, since the codec looks a cell up by its id
    // in the whole document, and two pages may hold the same ids.
    var model = new mxGraphModel();
    if (node != null) {
      var own = mxUtils.parseXml(mxUtils.getXml(node));
      new mxCodec(own).decode(own.documentElement, model);
    }
    var root = new mxCodec().encode(model).getElementsByTagName('root')[0];
    return root == null ? [] : cellsOf(root);
  }
  function diagramsOf(xml, what) {
    var parsed = mxUtils.parseXml(xml);
    if (parsed.getElementsByTagName('parsererror').length > 0) {
      throw new Error(what + ' is no well-formed XML');
    }
    return Array.prototype.slice.call(parsed.documentElement.getElementsByTagName('diagram'));
  }
  function attributesOf(node) {
    var result = {};
    Array.prototype.forEach.call(node.attributes, function (attribute) {
      result[attribute.name] = attribute.value;
    });
    return result;
  }
  // The attributes of the model whose change the normal form may make: dx and dy, which
  // view-position.plugin.js leaves out.
  var VANISHING = { dx: true, dy: true };
  // The attributes of the model that the normal form may not add: the size of the page, which
  // draw.io would write from its default format of paper.
  var PAGE_FORMAT = { pageWidth: true, pageHeight: true };
  // The names of the attributes of the element that the normal form changes: a value changed or
  // removed, other than dx and dy, and a size of the page added.
  function changedAttributes(before, after) {
    var old = attributesOf(before);
    var now = attributesOf(after);
    var names = [];
    Object.keys(old).forEach(function (name) {
      if (now[name] !== old[name] && !(VANISHING[name] && !(name in now))) {
        names.push(name);
      }
    });
    Object.keys(now).forEach(function (name) {
      if (!(name in old) && PAGE_FORMAT[name]) {
        names.push(name);
      }
    });
    return names;
  }
  function changedCells(text, xml) {
    var before = diagramsOf(text, 'the file');
    var after = diagramsOf(xml, 'the file data of the editor');
    if (before.length !== after.length) {
      throw new Error('the editor read ' + after.length + ' of the ' + before.length + ' pages');
    }
    var changed = [];
    before.forEach(function (diagram, index) {
      var name = diagram.getAttribute('name');
      var other = after[index];
      if (other.getAttribute('name') !== name || other.getAttribute('id') !== diagram.getAttribute('id')) {
        throw new Error('the editor read the page ' + name + ' as ' + other.getAttribute('name'));
      }
      changedAttributes(diagram, other).forEach(function (attribute) {
        changed.push('the attribute ' + attribute + ' of the page ' + name);
      });
      // A page without a model takes the model of a new page, as the editor gives it.
      var model = modelNode(diagram);
      var otherModel = modelNode(other);
      if (model != null && otherModel != null) {
        changedAttributes(model, otherModel).forEach(function (attribute) {
          changed.push('the attribute ' + attribute + ' of the model of the page ' + name);
        });
      }
      var cells = pageCells(diagram);
      var others = pageCells(other);
      var formsBefore = {};
      cells.forEach(function (cell) { formsBefore[cell.id] = cell.form; });
      var formsAfter = {};
      others.forEach(function (cell) { formsAfter[cell.id] = cell.form; });
      var count = changed.length;
      cells.concat(others).forEach(function (cell) {
        var label = 'the cell ' + cell.id + ' of the page ' + name;
        if (formsBefore[cell.id] !== formsAfter[cell.id] && changed.indexOf(label) < 0) {
          changed.push(label);
        }
      });
      var order = function (list) { return JSON.stringify(list.map(function (cell) { return cell.id; })); };
      if (changed.length === count && order(cells) !== order(others)) {
        changed.push('the order of the cells of the page ' + name);
      }
    });
    return changed;
  }
  window.drawSlidesCodeChangedCells = changedCells;
  window.drawSlidesCodeForm = function (text, name) {
    var ui = window.drawSlidesCodeUi;
    // Closes the file before, so that a file that does not load leaves no file open, where
    // fileLoaded would open the file before again and drop the reason.
    var before = ui.getCurrentFile();
    if (before != null) {
      before.removeListener(ui.descriptorChangedListener);
      before.close();
      ui.setCurrentFile(null);
    }
    var file = new LocalFile(ui, text, name, true);
    if (!ui.fileLoaded(file, true) || ui.getCurrentFile() !== file) {
      var reason = ui.fileLoadedError == null ? 'it did not load the file'
        : String(ui.fileLoadedError.message || ui.fileLoadedError);
      return { problem: 'the draw.io editor does not open the file: ' + reason };
    }
    var pages = ui.pages || [];
    pages.forEach(function (page) {
      ui.selectPage(page);
      ui.getFileData(true);
    });
    if (pages.length > 0) {
      ui.selectPage(pages[0]);
    }
    var xml = ui.getFileData(true);
    file.setModified(false);
    var changed = changedCells(text, xml);
    return changed.length === 0 ? { xml: xml } : { changedCells: changed };
  };
})()`;

/** A section file with its text, and its text in the normal form when it has one. */
export interface SlideFileForm {
	readonly file: string;
	/** The text of the file. */
	readonly text: string;
	/** The text in the form that the editor writes, or undefined when the file has no such form. */
	readonly normal: string | undefined;
	/** The names of the pages whose text the normal form changes, in the order of the file. */
	readonly changedPages: readonly string[];
	/** Why the file has no normal form: the editor does not open it, or changes a cell of it. */
	readonly problem?: string;
}

/** What the check of the section files takes. */
export interface FormInputs {
	/** The folder of the extension, whose draw.io and plugins write the files. */
	readonly extensionRoot: string;
	/** The browser of the build, launched at its first use. */
	readonly browser: () => Promise<Browser>;
	readonly signal?: AbortSignal;
}

/** Whether a file is in the normal form. */
export function isNormal(form: SlideFileForm): boolean {
	return form.normal === form.text;
}

/** The text of a file with its line breaks as they are, as the text document of the editor holds it. */
function readFileText(file: string): string {
	return fs.readFileSync(file, "utf8");
}

/** The line separator of a text: CRLF when it holds one, as VS Code reads it, or else LF. */
function lineSeparatorOf(text: string): string {
	return text.includes("\r\n") ? "\r\n" : "\n";
}

/** The pages of a text, each with its name and its text. */
function pagesOf(text: string): { name: string; text: string }[] {
	return [...text.matchAll(DIAGRAM)].map(([diagram]) => ({
		name: pageAttributes(diagram).name ?? "",
		text: diagram,
	}));
}

/** The names of the pages whose text differs between the two texts of one file. */
function changedPageNames(text: string, normal: string): string[] {
	const after = pagesOf(normal);
	return pagesOf(text)
		.filter((page, index) => page.text !== after[index]?.text)
		.map((page) => page.name);
}

/** The names joined as a list in a sentence, such as "a, b and c". */
function joined(names: readonly string[]): string {
	return names.length < 2
		? names.join("")
		: `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** The pages that the normal form changes, such as "the pages a and b". */
export function changedPagesText(pages: readonly string[]): string {
	if (pages.length === 0) {
		return "the lines outside its pages";
	}
	return `the page${pages.length > 1 ? "s" : ""} ${joined(pages)}`;
}

/** Serves a request of the editor page from the files of the extension, and refuses any other. */
function serveEditorFile(extensionRoot: string, route: Route): Promise<void> {
	const url = new URL(route.request().url());
	if (url.origin !== EDITOR_ORIGIN) {
		return route.abort();
	}
	const [root, relative] = url.pathname.startsWith(PLUGIN_PREFIX)
		? [
				path.join(extensionRoot, PLUGIN_FOLDER),
				url.pathname.slice(PLUGIN_PREFIX.length),
		  ]
		: [path.join(extensionRoot, WEBAPP), url.pathname.slice(1)];
	const file = path.resolve(root, decodeURIComponent(relative));
	if (
		!file.startsWith(root + path.sep) ||
		!fs.existsSync(file) ||
		!fs.statSync(file).isFile()
	) {
		return route.fulfill({ status: 404, body: "" });
	}
	return route.fulfill({
		path: file,
		contentType:
			CONTENT_TYPES[path.extname(file)] ?? "application/octet-stream",
	});
}

/**
 * A page of the browser with the editor, its plugins of the form, `window.drawSlidesCodeForm`, and
 * `window.drawSlidesCodeChangedCells`, which compares the cells of two texts of a file.
 */
export async function openFormEditor(
	browser: Browser,
	extensionRoot: string
): Promise<Page> {
	const root = path.resolve(extensionRoot);
	const editor = await browser.newPage({
		viewport: { width: 1400, height: 900 },
	});
	try {
		await editor.route("**/*", (route) => serveEditorFile(root, route));
		await editor.goto(EDITOR_PAGE, { timeout: EDITOR_WAIT_MS });
		// Without offline=1, draw.io installs Draw.loadPlugin, which takes the plugins.
		await editor.waitForFunction(
			"typeof window.Draw === 'object' && !!window.Draw.loadPlugin",
			undefined,
			{ timeout: EDITOR_WAIT_MS }
		);
		for (const plugin of FORM_PLUGINS) {
			await editor.addScriptTag({
				url: `${EDITOR_ORIGIN}${PLUGIN_PREFIX}${plugin}`,
			});
		}
		// The editor of the extension configures draw.io with compact: true, which keeps the
		// attributes of the <mxfile> of the file.
		await editor.addScriptTag({
			content:
				"Draw.loadPlugin(function (ui) { ui.defaultCompact = true; window.drawSlidesCodeUi = ui; });",
		});
		await editor.waitForFunction(
			"window.drawSlidesCodeUi !== undefined",
			undefined,
			{ timeout: EDITOR_WAIT_MS }
		);
		await editor.evaluate(FORM_SCRIPT);
		return editor;
	} catch (error) {
		await editor.close();
		throw new DeckError(
			`the draw.io editor of ${root} did not start in the browser: ${
				(error as Error).message.split("\n")[0]
			}`
		);
	}
}

/** What the editor page returns for a file. */
interface EditorForm {
	readonly xml?: string;
	readonly changedCells?: readonly string[];
	readonly problem?: string;
}

/** The form of a file whose text the editor page loads. */
async function formOf(
	editor: Page,
	file: string,
	text: string
): Promise<SlideFileForm> {
	let written: EditorForm;
	try {
		written = (await editor.evaluate(
			`window.drawSlidesCodeForm(${JSON.stringify(
				text
			)}, ${JSON.stringify(path.basename(file))})`
		)) as EditorForm;
	} catch (error) {
		written = {
			problem: `the draw.io editor does not read the file: ${
				(error as Error).message.split("\n")[0]
			}`,
		};
	}
	if (written.xml === undefined) {
		const cells = written.changedCells ?? [];
		return {
			file,
			text,
			normal: undefined,
			changedPages: [],
			problem:
				written.problem ??
				`the draw.io editor changes ${joined(
					cells
				)} at the first edit of the page${cells.length > 1 ? "s" : ""}`,
		};
	}
	const normal = formatDrawioXml(
		withExtensionHost(written.xml),
		lineSeparatorOf(text),
		text
	);
	return {
		file,
		text,
		normal,
		changedPages: changedPageNames(text, normal),
	};
}

/**
 * The form of each file, read in the editor of the headless browser, in the order of the files.
 * Raises `DeckError` when the editor does not start in the browser.
 */
export async function readSlideFileForms(
	files: readonly string[],
	inputs: FormInputs
): Promise<SlideFileForm[]> {
	if (files.length === 0) {
		return [];
	}
	const editor = await openFormEditor(
		await inputs.browser(),
		inputs.extensionRoot
	);
	try {
		const forms = new Array<SlideFileForm>();
		for (const file of files) {
			throwIfCancelled(inputs.signal);
			forms.push(await formOf(editor, file, readFileText(file)));
		}
		return forms;
	} finally {
		await editor.close();
	}
}

/** The lines and the warnings of a normalization of the files of a deck. */
export interface NormalizationReport {
	readonly lines: readonly string[];
	readonly warnings: readonly string[];
}

/**
 * Writes each file that is not in the normal form in that form, unless its text on disk has
 * changed since it was read, and returns the files written.
 */
export function writeNormalForms(
	forms: readonly SlideFileForm[]
): SlideFileForm[] {
	return forms.filter((form) => {
		if (form.normal === undefined || isNormal(form)) {
			return false;
		}
		if (readFileText(form.file) !== form.text) {
			return false;
		}
		fs.writeFileSync(form.file, form.normal, "utf8");
		return true;
	});
}

/**
 * The report of the forms of the files of a deck: a line for each file written, or for each file
 * not in the normal form when nothing was written, a warning for each file without a normal form,
 * and a line of the counts.
 */
export function normalizationReport(
	forms: readonly SlideFileForm[],
	written: readonly SlideFileForm[] | undefined,
	project: string
): NormalizationReport {
	const name = (form: SlideFileForm) => path.relative(project, form.file);
	const outOfForm = forms.filter(
		(form) => form.normal !== undefined && !isNormal(form)
	);
	const listed = written ?? outOfForm;
	const lines = listed.map(
		(form) =>
			`${name(form)}${
				written === undefined ? " is not" : " written"
			} in the form of the editor, which changes ${changedPagesText(
				form.changedPages
			)}`
	);
	const counts = [
		written === undefined
			? `${outOfForm.length} not in the form of the editor`
			: `${written.length} written in the form of the editor`,
		`${forms.filter(isNormal).length} already in it`,
	];
	const problems = forms.filter((form) => form.problem !== undefined);
	if (problems.length > 0) {
		counts.push(`${problems.length} without that form`);
	}
	const unwritten =
		written === undefined
			? []
			: outOfForm.filter((form) => !written.includes(form));
	if (unwritten.length > 0) {
		counts.push(`${unwritten.length} changed while they were read`);
	}
	lines.push(
		`${forms.length} section file${
			forms.length === 1 ? "" : "s"
		}: ${counts.join(", ")}`
	);
	return {
		lines,
		warnings: [
			...problems.map(
				(form) =>
					`${name(form)}: ${form.problem}, so the file stays as it is`
			),
			...unwritten.map(
				(form) =>
					`${name(
						form
					)} changed while it was read, so it stays as it is. Run the normalization again.`
			),
		],
	};
}

const FORM_CACHE_NAME = "slide-file-forms.json";
/** The cache of the forms of the section files of a folder deck, below the deck folder. */
export const FORM_CACHE = path.join("build", FORM_CACHE_NAME);

/** The cache of the forms of the section files of a deck, in its build folder. */
export function formCacheFile(deck: Deck): string {
	return path.join(deck.buildFolder, FORM_CACHE_NAME);
}

/**
 * The files whose texts the last build found out of the form of the editor, as the cache of the
 * deck records them, which is that of the folder deck of the folder unless another is given. A
 * file whose text no build has checked, and a file without a normal form, are left out.
 */
export function filesOutOfForm(
	deckFolder: string,
	files: readonly string[],
	cacheFile = path.join(deckFolder, FORM_CACHE)
): string[] {
	let cache: Partial<FormCache>;
	try {
		cache = JSON.parse(fs.readFileSync(cacheFile, "utf8"));
	} catch {
		return [];
	}
	const records = cache?.files;
	if (typeof records !== "object" || records === null) {
		return [];
	}
	return files.filter((file) => {
		let text: string;
		try {
			text = readFileText(file);
		} catch {
			return false;
		}
		const record = records[hashOf(text)];
		return (
			record !== undefined &&
			record.problem === undefined &&
			Array.isArray(record.pages) &&
			record.pages.length > 0
		);
	});
}

/** The record of the files that the build has checked, by a hash of their text. */
interface FormCache {
	readonly key: string;
	readonly files: Record<string, { pages: string[]; problem?: string }>;
}

function hashOf(text: string): string {
	return crypto.createHash("sha256").update(text).digest("hex");
}

/**
 * The key of the cache: the code of the check, the version of draw.io and the plugins of the
 * form, so that a change of any of them checks every file again.
 */
function cacheKey(extensionRoot: string): string {
	const versionFile = path.join(extensionRoot, "drawio", "VERSION");
	const parts = [
		FORM_FORMAT,
		fs.existsSync(versionFile) ? fs.readFileSync(versionFile, "utf8") : "",
		...FORM_PLUGINS.map((plugin) =>
			fs.readFileSync(
				path.join(extensionRoot, PLUGIN_FOLDER, plugin),
				"utf8"
			)
		),
	];
	return hashOf(parts.join("\0"));
}

function readCache(file: string, key: string): FormCache {
	try {
		const cache = JSON.parse(fs.readFileSync(file, "utf8")) as FormCache;
		if (cache.key === key && typeof cache.files === "object") {
			return cache;
		}
	} catch {
		// A cache that is missing or unreadable is checked again.
	}
	return { key, files: {} };
}

/** The way to write the normal form, which the warnings of the build name. */
export const NORMALIZE_HINT =
	"The command Normalize Section Files, or the mode normalize of the command line, writes every section file in that form once, with no change to a cell";

/**
 * The warnings of the build on the files that are not in the normal form, each naming the pages
 * that the editor would rewrite and the command that writes the form, and on the files without
 * a normal form. The cache file keeps the result for each text, so a build checks only the files
 * that changed since the last one.
 */
export async function slideFileFormWarnings(
	files: readonly string[],
	project: string,
	cacheFile: string,
	inputs: FormInputs
): Promise<string[]> {
	const key = cacheKey(inputs.extensionRoot);
	const cache = readCache(cacheFile, key);
	const hashes = new Map(
		files.map((file) => [file, hashOf(readFileText(file))])
	);
	const forms = await readSlideFileForms(
		files.filter((file) => !(hashes.get(file)! in cache.files)),
		inputs
	);
	const kept: FormCache = { key, files: {} };
	for (const file of files) {
		const hash = hashes.get(file)!;
		const form = forms.find((checked) => checked.file === file);
		kept.files[hash] =
			form === undefined
				? cache.files[hash]
				: {
						pages: isNormal(form) ? [] : [...form.changedPages],
						...(form.problem === undefined
							? {}
							: { problem: form.problem }),
				  };
	}
	fs.mkdirSync(path.dirname(cacheFile), { recursive: true });
	fs.writeFileSync(cacheFile, JSON.stringify(kept, null, "\t") + "\n");
	return files.flatMap((file) => {
		const { pages, problem } = kept.files[hashes.get(file)!];
		const name = path.relative(project, file);
		if (problem !== undefined) {
			return [`${name}: ${problem}`];
		}
		return pages.length === 0
			? []
			: [
					`${name} is not in the form that the editor writes, so the editor rewrites ${changedPagesText(
						pages
					)} at the first edit of each. ${NORMALIZE_HINT}.`,
			  ];
	});
}
