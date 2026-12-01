import { expect } from "vitest";
import { describeEval } from "vitest-evals";
import { createPiCodingAgentHarness } from "./pi-harness.ts";

const pipiHarness = createPiCodingAgentHarness({ noTools: "all" });

describeEval("Pipi Coding Agent smoke", { harness: pipiHarness }, (it) => {
	it("runs a basic prompt end to end", async ({ run }) => {
		const result = await run("What's the capital of France? Respond with only the city name.");

		expect(result.output.trim()).toBe("Paris");
		expect(result.errors).toEqual([]);
		expect(result.usage.provider).toBe(process.env.PIPI_PROVIDER);
		expect(result.usage.model).toBe(process.env.PIPI_MODEL);
		expect(result.usage.totalTokens).toBeGreaterThan(0);
	});
});
