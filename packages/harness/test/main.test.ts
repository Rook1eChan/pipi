import { describe, expect, it } from "vitest";
import type { Args } from "../src/cli/args.ts";
import { resolveAppMode } from "../src/main.ts";

function args(overrides: Partial<Args> = {}): Args {
	return {
		messages: [],
		fileArgs: [],
		unknownFlags: new Map(),
		diagnostics: [],
		...overrides,
	};
}

describe("resolveAppMode", () => {
	it("honors explicit rpc and json", () => {
		expect(resolveAppMode(args({ mode: "rpc" }), true, true)).toBe("rpc");
		expect(resolveAppMode(args({ mode: "json" }), true, true)).toBe("json");
	});

	it("uses print when --print is set", () => {
		expect(resolveAppMode(args({ print: true }), true, true)).toBe("print");
	});

	it("falls back to print when stdin or stdout is not a TTY", () => {
		expect(resolveAppMode(args(), false, true)).toBe("print");
		expect(resolveAppMode(args(), true, false)).toBe("print");
	});

	it("uses interactive for a TTY without overrides", () => {
		expect(resolveAppMode(args(), true, true)).toBe("interactive");
	});

	it("does not treat --mode text as non-interactive", () => {
		expect(resolveAppMode(args({ mode: "text" }), true, true)).toBe("interactive");
	});
});
