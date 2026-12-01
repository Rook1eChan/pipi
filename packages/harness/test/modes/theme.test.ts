import { describe, expect, it } from "vitest";
import { getAvailableThemes, getThemeByName } from "../../src/modes/interactive/theme/theme.ts";

describe("theme loading", () => {
	it("lists built-in JSON themes", () => {
		expect(getAvailableThemes()).toEqual(expect.arrayContaining(["dark", "light"]));
	});

	it("loads colors from JSON", () => {
		const dark = getThemeByName("dark");
		expect(dark).toBeDefined();
		expect(dark?.fg("accent", "x")).toContain("x");
	});

	it("returns undefined for a missing theme", () => {
		expect(getThemeByName("missing-theme")).toBeUndefined();
	});
});
