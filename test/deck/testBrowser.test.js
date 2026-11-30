// The rule of the tests for a requirement that the machine lacks, such as a browser that does not
// start: a skip on a machine without it, and a failure on CI.
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { browserFor, lacks } = require("./testBrowser");

/** A stand-in for the context of a test that keeps the reasons of its skips. */
function context() {
	const skipped = [];
	return { skipped, skip: (reason) => skipped.push(reason) };
}

/** Runs `run` with the variable CI set to `value`, or unset for undefined, and restores it. */
async function withCi(value, run) {
	const before = process.env.CI;
	if (value === undefined) {
		delete process.env.CI;
	} else {
		process.env.CI = value;
	}
	try {
		return await run();
	} finally {
		if (before === undefined) {
			delete process.env.CI;
		} else {
			process.env.CI = before;
		}
	}
}

const launchFailure = new Error("browserType.launch: Executable doesn't exist at /nowhere/chrome\nmore lines");

test("a browser that does not start skips the test without CI, and fails it on CI with the first line of the cause", async () => {
	for (const value of [undefined, "", "false", "0"]) {
		const t = context();
		const launched = await withCi(value, () => browserFor(t, Promise.resolve({ error: launchFailure })));
		assert.equal(launched, undefined);
		assert.deepEqual(t.skipped, ["no headless browser starts on this machine"], `CI=${value}`);
	}
	for (const value of ["true", "1", "TRUE"]) {
		const t = context();
		const failure = await withCi(value, () =>
			browserFor(t, Promise.resolve({ error: launchFailure })).then(
				() => assert.fail("no error on CI"),
				(error) => error
			)
		);
		assert.equal(
			failure.message,
			"no headless browser starts on this machine, and CI runs every test, so the test fails: browserType.launch: Executable doesn't exist at /nowhere/chrome"
		);
		assert.equal(failure.cause, launchFailure);
		assert.deepEqual(t.skipped, [], `CI=${value}`);
	}
});

test("a browser that starts goes to the test, on CI and elsewhere, and a requirement without an error names its text", async () => {
	const browser = { name: "a browser" };
	for (const value of [undefined, "true"]) {
		const t = context();
		assert.equal(await withCi(value, () => browserFor(t, Promise.resolve({ launched: browser }))), browser);
		assert.deepEqual(t.skipped, []);
	}
	await withCi("true", async () => {
		assert.throws(() => lacks(context(), "git is not installed", "git --version did not run"), {
			message: "git is not installed, and CI runs every test, so the test fails: git --version did not run",
		});
	});
});
