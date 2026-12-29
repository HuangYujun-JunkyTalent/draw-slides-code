/**
 * The folders that the build of a deck makes in its build folder, and the names that they take from
 * the decks beside a folder deck: `media.drawslides.jsonc` builds into `build/media/`, into which
 * the build of the folder deck of the same folder writes its videos.
 */
import {
	currentDeckSlides,
	Deck,
	DeckKind,
	folderDeckSlides,
	SLIDES_FOLDER,
} from "./deckReference";
import { MEDIA_FOLDER } from "./htmlDeck";

/** The folder of the SVG of each page, kept for the next build. */
export const EXPORT_CACHE = "export-cache";
/** The folder of a picture of each embedded page. */
export const PAGE_SNAPSHOTS = "page-snapshots";
const BUILD_SUBFOLDERS: readonly string[] = [
	SLIDES_FOLDER,
	MEDIA_FOLDER,
	EXPORT_CACHE,
	PAGE_SNAPSHOTS,
];

/**
 * The slides of the folder deck whose build writes into the build folder of a file deck as well, or
 * undefined when the build folder is that of the file deck alone. A folder deck of the same slides
 * is the same presentation, so it shares nothing with another.
 */
export function slidesOfSharedBuildFolder(deck: Deck): string | undefined {
	if (
		deck.kind === DeckKind.FOLDER ||
		// The disks of Windows and macOS take two names that differ in their case for one.
		!BUILD_SUBFOLDERS.includes(deck.name.toLowerCase())
	) {
		return undefined;
	}
	const others = folderDeckSlides(deck.folder);
	return others === currentDeckSlides(deck)?.location ? undefined : others;
}
