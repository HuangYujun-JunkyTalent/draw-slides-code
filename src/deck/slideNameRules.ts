/**
 * The rules of the page names and the section names of a deck, which number the slides and give
 * each slide its title. The plain script `slide-name-rules.js` of the plugins of the editor holds
 * them, so that the editor and the build number a slide alike, and webpack bundles the script into
 * the extension and the command line through `require`.
 */

/** The labels that `%slide%` and `%slides%` take on one slide. */
export interface NumberLabels {
	readonly slide: string;
	readonly slides: string;
}

/** The functions that `slideNameRules()` of `slide-name-rules.js` returns. */
export interface SlideNameRules {
	splitStep(pageName: string): { name: string; step: number };
	isHidden(pageName: string): boolean;
	isBackupSection(sectionName: string): boolean;
	slideStarts(slideNames: readonly string[]): boolean[];
	numberSlides(slideNames: readonly string[]): {
		numbers: number[];
		total: number;
	};
	mainTotal(
		numbers: readonly number[],
		backupFlags: readonly boolean[]
	): number;
	numberLabels(
		number: number,
		total: number,
		everything: number,
		isBackup: boolean
	): NumberLabels;
	fillNumbers(text: string, labels: NumberLabels): string;
	titleOf(name: string): string;
}

export const nameRules: SlideNameRules =
	require("../../drawio-custom-plugins/slides/slide-name-rules.js")();
