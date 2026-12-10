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
	shownName(pageName: string): string;
	hiddenName(pageName: string): string;
	isBackupSection(sectionName: string): boolean;
	backupFlags(
		sectionNames: readonly string[],
		slideNames: readonly string[]
	): boolean[];
	slideStarts(slideNames: readonly string[]): boolean[];
	numberSlides(slideNames: readonly string[]): {
		numbers: number[];
		total: number;
	};
	repeatedNames(
		slideNames: readonly string[]
	): { name: string; numbers: number[] }[];
	stepProblems(
		slideNames: readonly string[],
		steps: readonly number[]
	): { number: number; name: string; steps: number[] }[];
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
	holdsNumberTokens(text: unknown): boolean;
	fillNumbers(text: string, labels: NumberLabels): string;
	titleOf(name: string): string;
	numberDeck(
		sections: readonly {
			name: string;
			pages: readonly { id?: string; name: string }[];
		}[]
	): NumberedDeck;
}

/** The numbers of a whole deck, as `numberDeck` gives them. */
export interface NumberedDeck {
	/** The number of slides that are no backup slides. */
	readonly total: number;
	/** The number of slides with the backup slides. */
	readonly everything: number;
	readonly sections: readonly {
		/** Whether the name of the section makes all its pages backup slides. */
		readonly backup: boolean;
		readonly pages: readonly NumberedPage[];
	}[];
}

/** A page of a deck with its number, as `numberDeck` gives it, or null in place of the numbers of a hidden page. */
export interface NumberedPage {
	readonly id?: string;
	readonly name: string;
	readonly slideName: string;
	readonly step: number;
	readonly hidden: boolean;
	/** Whether the shown page is a backup slide, false on a hidden page. */
	readonly backup: boolean;
	readonly number: number | null;
	readonly labels: NumberLabels | null;
	/** Whether the page starts its slide. */
	readonly starts: boolean;
	/** The place of the page among the shown pages of its slide, from 1, or 0 on a hidden page. */
	readonly stepIndex: number;
	readonly stepCount: number;
}

export const nameRules: SlideNameRules =
	require("../../drawio-custom-plugins/slides/slide-name-rules.js")();
