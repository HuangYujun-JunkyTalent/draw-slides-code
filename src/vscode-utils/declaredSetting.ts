import * as packageJson from "../../package.json";

/** The declaration of a setting in `contributes.configuration` of `package.json`, by its full name. */
export function declaredSetting(name: string): Record<string, unknown> {
	const sections = packageJson.contributes.configuration as unknown as {
		properties: Record<string, Record<string, unknown>>;
	}[];
	const section = sections.find((each) => name in each.properties);
	if (section === undefined) {
		throw new Error(`package.json declares no setting ${name}.`);
	}
	return section.properties[name];
}
