/**
 * The JSON schema of the settings file of a deck, `<name>.drawslides.jsonc`, with which VS Code
 * completes, checks and describes its keys and shows a swatch beside each color. `webpack.config.ts`
 * writes the schema into `dist/extension/`, where `jsonValidation` of the `package.json` of the
 * extension names it. The settings come from `contributes.configuration` of that `package.json`,
 * so a setting has one description.
 */
import { DeckError } from "./deckError";
import { isPlainObject } from "./deckFiles";
import { DECK_FILE_SETTINGS } from "./deckReference";
import { SETTING_PREFIX } from "./deckSettings";

/** The schema by its name in `dist/extension/`. */
export const DECK_FILE_SCHEMA = "drawslides.schema.json";

/** The keys of a declaration of a setting that say where VS Code shows and stores the setting, which a schema has no use for. */
const KEYS_OF_SETTINGS_ALONE: readonly string[] = ["scope", "order"];

const OWN_PROPERTIES = {
	title: {
		type: "string",
		description:
			"The title of the presentation, which the HTML file shows. The name of the settings file by default.",
	},
	slides: {
		type: "string",
		description:
			"The slides of the presentation: a draw.io file, or a folder of section files such as `1-opening.drawslides.xml`. A relative path is read from the folder of the settings file. `<name>.drawslides.xml` beside `<name>.drawslides.jsonc` by default.",
	},
	words: {
		type: "array",
		items: { type: "string" },
		description:
			"The words that the check of the spelling and the grammar accepts in this presentation, such as names, in capitals or not.",
	},
};

/**
 * The schema of the settings file of a deck, from the content of the `package.json` of the
 * extension. Raises `DeckError` when it declares no setting of the name of a setting of the file.
 */
export function deckFileSchema(manifest: unknown): Record<string, unknown> {
	const contributes = isPlainObject(manifest) ? manifest.contributes : {};
	const sections = isPlainObject(contributes)
		? contributes.configuration
		: [];
	const declared: Record<string, unknown> = Object.assign(
		{},
		...(Array.isArray(sections) ? sections : [sections]).map((section) =>
			isPlainObject(section) ? section.properties : {}
		)
	);
	const settings = DECK_FILE_SETTINGS.map((name) => {
		const key = SETTING_PREFIX + name;
		const declaration = declared[key];
		if (!isPlainObject(declaration)) {
			throw new DeckError(
				`the package.json of the extension declares no setting ${key}`
			);
		}
		return [
			key,
			Object.fromEntries(
				Object.entries(declaration).filter(
					([property]) => !KEYS_OF_SETTINGS_ALONE.includes(property)
				)
			),
		];
	});
	return {
		$schema: "http://json-schema.org/draft-07/schema#",
		title: "The settings file of a presentation of DrawSlidesCode",
		description:
			"The title, the slides, the words and the settings of a presentation. Every key is optional.",
		type: "object",
		allowComments: true,
		allowTrailingCommas: true,
		properties: { ...OWN_PROPERTIES, ...Object.fromEntries(settings) },
		additionalProperties: false,
	};
}
