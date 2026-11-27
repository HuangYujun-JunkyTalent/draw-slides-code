const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const { loadTsModule } = require("../loadTsModule");

const { bundledFolder, noticesText } = loadTsModule("../thirdPartyNotices.ts");

const root = path.resolve(__dirname, "../..");
const vendor = path.join(root, "src", "vendor");

test("each folder of src/vendor/ gets the notice of its file LICENSE, as a package of node_modules/ does", () => {
	const folders = fs
		.readdirSync(vendor)
		.filter((name) => fs.statSync(path.join(vendor, name)).isDirectory());
	assert.ok(folders.length > 0);
	const files = folders.map((name) => {
		const file = fs
			.readdirSync(path.join(vendor, name))
			.find((entry) => entry.endsWith(".ts"));
		assert.ok(file, `src/vendor/${name} holds code`);
		return path.join(vendor, name, file);
	});
	const found = files.map(bundledFolder);
	assert.deepEqual(
		found,
		folders.map((name) => path.join(vendor, name))
	);
	const packageFolder = path.join(root, "node_modules", "xml-formatter");
	assert.equal(
		bundledFolder(path.join(packageFolder, "dist", "index.js")),
		packageFolder
	);
	assert.equal(bundledFolder(path.join(root, "src", "Config.ts")), undefined);

	const text = noticesText([...found, packageFolder]);
	for (const name of folders) {
		assert.match(text, new RegExp(`^## src/vendor/${name}$`, "m"));
		const license = fs
			.readFileSync(path.join(vendor, name, "LICENSE"), "utf8")
			.trim();
		assert.ok(text.includes(license), `the notice of src/vendor/${name} holds its LICENSE`);
	}
	assert.match(text, /^## xml-formatter \d+\.\d+\.\d+$/m);
	assert.match(text, /The MIT License/);
});
