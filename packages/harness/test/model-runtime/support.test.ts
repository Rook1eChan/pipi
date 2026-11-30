import { describe, expect, it } from "vitest";
import { resolveConfigValue, resolveHeaders } from "../../src/resolve-config-value.ts";
import { raceWithAbortSignal } from "../../src/utils/abort.ts";
import { stripJsonComments } from "../../src/utils/json.ts";

describe("stripJsonComments", () => {
	it("removes line comments and trailing commas without touching URLs", () => {
		const input = `{
			// comment
			"baseUrl": "https://example.test/v1",
			"models": ["a",],
		}`;

		const parsed = JSON.parse(stripJsonComments(input));

		expect(parsed.baseUrl).toBe("https://example.test/v1");
		expect(parsed.models).toEqual(["a"]);
	});
});

describe("resolveConfigValue", () => {
	it("resolves env templates and literals", () => {
		expect(resolveConfigValue("$TEST_VALUE", { TEST_VALUE: "abc" })).toBe("abc");
		expect(resolveConfigValue("$" + "{TEST_VALUE}-suffix", { TEST_VALUE: "abc" })).toBe("abc-suffix");
		expect(resolveConfigValue("literal")).toBe("literal");
	});

	it("resolves command values", () => {
		expect(resolveConfigValue("!printf command-value")).toBe("command-value");
	});

	it("resolves header maps", () => {
		expect(resolveHeaders({ Authorization: "Bearer $TOKEN", Static: "yes" }, { TOKEN: "t" })).toEqual({
			Authorization: "Bearer t",
			Static: "yes",
		});
	});
});

describe("raceWithAbortSignal", () => {
	it("rejects when the signal aborts", async () => {
		const controller = new AbortController();
		const pending = new Promise<void>(() => {});
		const raced = raceWithAbortSignal(pending, controller.signal);

		controller.abort();

		await expect(raced).rejects.toMatchObject({ name: "AbortError" });
	});
});
