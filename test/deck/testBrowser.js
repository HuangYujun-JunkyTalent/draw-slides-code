// The headless browser of the build for the tests that need one, and the rule for a requirement of
// a test that the machine lacks: the test is skipped on a machine without it, and fails on CI, whose
// runners provide every requirement, so that a run of CI never passes with a check left out.
const { after } = require("node:test");
const { loadTsModule } = require("../loadTsModule");
const { isCi } = require("./editorServer");

const browser = loadTsModule("deck/deckBrowser.ts");

/**
 * Starts the browser once for the test file, and gives `{ launched }` with the browser, or
 * `{ error }` with the error of its start.  The browser closes after the tests of the file, or at
 * once with `keep` false, for the tests that only need to know that a browser starts, such as those
 * of a build, which starts its own.
 */
function startBrowser({ keep = true } = {}) {
	const started = browser.launchBrowser().then(
		async (launched) => {
			if (!keep) {
				await launched.close();
				return { launched: true };
			}
			return { launched };
		},
		(error) => ({ error })
	);
	if (keep) {
		after(async () => {
			const { launched } = await started;
			await launched?.close();
		});
	}
	return started;
}

/**
 * Leaves out the test `t` for the requirement that the machine lacks: skips it, or on CI throws an
 * error that names the requirement and the cause, which fails the test.
 */
function lacks(t, requirement, cause) {
	if (isCi(process.env.CI)) {
		const reason = cause instanceof Error ? cause.message.split("\n")[0] : String(cause ?? "no cause given");
		throw new Error(`${requirement}, and CI runs every test, so the test fails: ${reason}`, { cause });
	}
	t.skip(requirement);
}

/** The browser that `started` of `startBrowser` gives, or undefined after `lacks` when none starts. */
async function browserFor(t, started) {
	const { launched, error } = await started;
	if (launched === undefined) {
		lacks(t, "no headless browser starts on this machine", error);
	}
	return launched;
}

module.exports = { startBrowser, browserFor, lacks };
