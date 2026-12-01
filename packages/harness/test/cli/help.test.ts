import { describe, expect, it } from "vitest";
import { formatHelp, formatModels, formatVersion } from "../../src/cli/help.ts";
import { model } from "../compaction/fixtures.ts";

describe("CLI metadata", () => {
	it("prints version and help", () => {
		expect(formatVersion()).toBe("0.0.0");
		const help = formatHelp();
		expect(help).toContain("Usage:");
		expect(help).toContain("--list-models");
		expect(help).toContain("--tui-mode");
	});

	it("filters and formats models", () => {
		const models = [model({ provider: "alpha", id: "one", name: "One" }), model({ provider: "beta", id: "two" })];
		expect(formatModels(models)).toContain("alpha/one");
		expect(formatModels(models, "beta")).toContain("beta/two");
		expect(formatModels(models, "missing")).toBe("No models found.");
	});
});
