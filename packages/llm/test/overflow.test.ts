import { describe, expect, it } from "vitest";
import type { AssistantMessage, Usage } from "../src/types.ts";
import { isContextOverflow, isRecoverableLength } from "../src/utils/overflow.ts";

function usage(input: number, output = 0, cacheRead = 0): Usage {
	return {
		input,
		output,
		cacheRead,
		cacheWrite: 0,
		totalTokens: input + output + cacheRead,
		cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
	};
}

function assistant(overrides: Partial<AssistantMessage> = {}): AssistantMessage {
	return {
		role: "assistant",
		content: [],
		api: "openai-completions",
		provider: "faux",
		model: "faux-model",
		usage: usage(10),
		stopReason: "stop",
		timestamp: 1,
		...overrides,
	};
}

describe("isContextOverflow", () => {
	it("matches common provider overflow messages", () => {
		expect(
			isContextOverflow(
				assistant({ stopReason: "error", errorMessage: "prompt is too long: 200 tokens > 100 maximum" }),
			),
		).toBe(true);
		expect(
			isContextOverflow(
				assistant({
					stopReason: "error",
					errorMessage: "Your input exceeds the context window of this model",
				}),
			),
		).toBe(true);
	});

	it("does not treat rate limits as overflow", () => {
		expect(
			isContextOverflow(assistant({ stopReason: "error", errorMessage: "Rate limit exceeded, too many tokens" })),
		).toBe(false);
	});

	it("detects silent overflow from usage", () => {
		expect(isContextOverflow(assistant({ usage: usage(120) }), 100)).toBe(true);
		expect(isContextOverflow(assistant({ usage: usage(90) }), 100)).toBe(false);
	});

	it("detects a full context with zero output", () => {
		expect(isContextOverflow(assistant({ stopReason: "length", usage: usage(100) }), 100)).toBe(true);
	});
});

describe("isRecoverableLength", () => {
	it("requires a length stop below the output limit", () => {
		expect(isRecoverableLength(assistant({ stopReason: "length", usage: usage(10, 1) }), 4096)).toBe(true);
		expect(isRecoverableLength(assistant({ stopReason: "stop", usage: usage(10, 1) }), 4096)).toBe(false);
		expect(isRecoverableLength(assistant({ stopReason: "length", usage: usage(10, 4096) }), 4096)).toBe(false);
	});
});
