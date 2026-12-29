/**
 * The parts of the value of a setting that have another type than the declaration of the setting in
 * `contributes.configuration` of the `package.json` of the extension gives. VS Code marks such a
 * part in a settings file and still hands it over, and the editor leaves it out.
 */
import { isPlainObject } from "./deckFiles";

/** The types of JSON Schema that the declarations name, each with its test and with its name in a message. */
const TYPES: Readonly<
	Record<string, { is: (value: unknown) => boolean; name: string }>
> = {
	array: { is: Array.isArray, name: "a list" },
	object: { is: isPlainObject, name: "an object" },
	string: { is: (value) => typeof value === "string", name: "a text" },
	number: { is: (value) => typeof value === "number", name: "a number" },
	integer: { is: Number.isInteger, name: "a whole number" },
	boolean: {
		is: (value) => typeof value === "boolean",
		name: "true or false",
	},
};

/** A value without its parts of a wrong type, with one line for each of those parts. */
export interface CheckedValue {
	/** Undefined when the whole value has a wrong type. */
	readonly value: unknown;
	readonly problems: readonly string[];
}

/**
 * The value without each part whose type is not that of the declaration, a JSON schema: the whole
 * value, a member of an object or an item of a list. `place` names the value in the problems, such
 * as `drawSlidesCode.listStyles`. For the declaration `{"type": "array", "items": {"type":
 * "string"}}`, the value `["FF0000", 5]` gives `["FF0000"]` and one problem.
 */
export function withoutWrongTypes(
	declaration: unknown,
	value: unknown,
	place: string
): CheckedValue {
	const schema = isPlainObject(declaration) ? declaration : {};
	const type = typeof schema.type === "string" ? TYPES[schema.type] : undefined;
	const wrong = (expected: string): CheckedValue => ({
		value: undefined,
		problems: [
			`${place} holds ${JSON.stringify(
				value
			)}, where ${expected} was expected, so it is left out`,
		],
	});
	if (type !== undefined && !type.is(value)) {
		return wrong(type.name);
	}
	if (Array.isArray(value)) {
		const items = value.map((item, index) =>
			withoutWrongTypes(schema.items, item, `${place}[${index}]`)
		);
		const kept = items
			.map((item) => item.value)
			.filter((item) => item !== undefined);
		return typeof schema.minItems === "number" &&
			kept.length < schema.minItems
			? wrong(`a list of ${schema.minItems} items`)
			: { value: kept, problems: items.flatMap((item) => item.problems) };
	}
	if (isPlainObject(value)) {
		const properties = isPlainObject(schema.properties)
			? schema.properties
			: {};
		const members = Object.entries(value).map(([key, member]) => ({
			key,
			...withoutWrongTypes(properties[key], member, `${place}.${key}`),
		}));
		return {
			value: Object.fromEntries(
				members
					.filter((member) => member.value !== undefined)
					.map((member) => [member.key, member.value])
			),
			problems: members.flatMap((member) => member.problems),
		};
	}
	return { value, problems: [] };
}
