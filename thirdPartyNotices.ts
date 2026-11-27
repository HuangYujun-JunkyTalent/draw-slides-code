/**
 * The notices of the code of others that the bundles of `webpack.config.ts` hold: the packages of
 * `node_modules/`, and the ports of packages in the folders of `src/vendor/`, each of which holds
 * the license of its package in its file `LICENSE`.
 */
import * as webpack from "webpack";
import fs = require("fs");
import path = require("path");

/** A package of `node_modules/` or a folder of `src/vendor/` that a bundle holds code of. */
interface BundledPackage {
	readonly name: string;
	/** The version that its package.json names, or undefined for a folder of `src/vendor/`. */
	readonly version: string | undefined;
	readonly license: string;
	/** The author that its package.json names, which stands for the copyright holder without a license file. */
	readonly author: string | undefined;
	/** The texts of its files LICENSE, LICENCE, COPYING and NOTICE, each with its name. */
	readonly files: readonly { name: string; text: string }[];
}

const LICENSE_FILE = /^(licen[cs]e|copying|notice)(\.(md|txt))?$/i;

/** The folder below `src/vendor/` that holds the ports of packages, each with its license. */
const VENDOR = ["src", "vendor"];

/**
 * The folder whose notice the file needs: the folder of its package right below `node_modules/`
 * or its scope, or its folder right below `src/vendor/`, or undefined for any other file.
 */
export function bundledFolder(file: string): string | undefined {
	const parts = file.split(path.sep);
	const at = parts.lastIndexOf("node_modules");
	if (at >= 0) {
		if (at + 1 >= parts.length) {
			return undefined;
		}
		const length = parts[at + 1].startsWith("@") ? at + 3 : at + 2;
		return parts.slice(0, length).join(path.sep);
	}
	for (let index = parts.length - 3; index >= 0; index--) {
		if (parts[index] === VENDOR[0] && parts[index + 1] === VENDOR[1]) {
			return parts.slice(0, index + 3).join(path.sep);
		}
	}
	return undefined;
}

function licenseFiles(folder: string): BundledPackage["files"] {
	return fs
		.readdirSync(folder)
		.filter((name) => LICENSE_FILE.test(name))
		.sort()
		.map((name) => ({
			name,
			text: fs.readFileSync(path.join(folder, name), "utf8").trim(),
		}));
}

function readBundledPackage(folder: string): BundledPackage {
	if (!fs.existsSync(path.join(folder, "package.json"))) {
		return {
			name: `${VENDOR.join("/")}/${path.basename(folder)}`,
			version: undefined,
			license: "the license of the ported package in the file below",
			author: undefined,
			files: licenseFiles(folder),
		};
	}
	const manifest = JSON.parse(
		fs.readFileSync(path.join(folder, "package.json"), "utf8")
	);
	return {
		name: manifest.name,
		version: manifest.version,
		license:
			typeof manifest.license === "string"
				? manifest.license
				: "not named in its package.json",
		author:
			typeof manifest.author === "string"
				? manifest.author
				: manifest.author?.name,
		files: licenseFiles(folder),
	};
}

/**
 * The text of `THIRD-PARTY-NOTICES.md` for the folders that `bundledFolder` gives: the name, the
 * version, the license and the license files of each package, in the order of the names.
 */
export function noticesText(folders: Iterable<string>): string {
	const packages = [...new Set(folders)]
		.map(readBundledPackage)
		.sort((a, b) => a.name.localeCompare(b.name));
	const unique = packages.filter(
		(item, index) =>
			index === 0 ||
			item.name !== packages[index - 1].name ||
			item.version !== packages[index - 1].version
	);
	const sections = unique.map((item) =>
		[
			item.version === undefined
				? `## ${item.name}`
				: `## ${item.name} ${item.version}`,
			"",
			`License: ${item.license}.`,
			...(item.author === undefined
				? []
				: ["", `Author: ${item.author}.`]),
			...item.files.flatMap((file) => [
				"",
				`${file.name}:`,
				"",
				"```text",
				file.text,
				"```",
			]),
		].join("\n")
	);
	return [
		"# The packages whose code the files of dist/ bundle",
		"",
		"The build of DrawSlidesCode writes this file with webpack.config.ts, from the packages of node_modules/ and the ported packages of src/vendor/ that the bundles hold, with the license files of each.",
		"",
		...sections.map((section) => section + "\n"),
	].join("\n");
}

/**
 * Writes `dist/THIRD-PARTY-NOTICES.md`, with the notice of each package whose code a bundle holds,
 * so that the vsix carries the notices that their licenses ask for. One instance serves every
 * configuration, and each compiler that finishes writes the packages of all the compilations so far.
 */
export class ThirdPartyNoticesPlugin {
	private readonly folders = new Map<string, Set<string>>();

	constructor(private readonly target: string) {}

	public apply(compiler: webpack.Compiler): void {
		const bundle = compiler.options.output.path ?? compiler.context;
		compiler.hooks.compilation.tap("ThirdPartyNotices", (compilation) => {
			compilation.hooks.finishModules.tap(
				"ThirdPartyNotices",
				(modules) => {
					const folders = new Set<string>();
					for (const module of modules) {
						const resource = (module as webpack.NormalModule)
							.resource;
						const folder =
							resource === undefined
								? undefined
								: bundledFolder(resource);
						if (folder !== undefined) {
							folders.add(folder);
						}
					}
					this.folders.set(bundle, folders);
				}
			);
		});
		compiler.hooks.done.tap("ThirdPartyNotices", () => this.write());
	}

	private write(): void {
		fs.mkdirSync(path.dirname(this.target), { recursive: true });
		fs.writeFileSync(
			this.target,
			noticesText([...this.folders.values()].flatMap((set) => [...set]))
		);
	}
}
