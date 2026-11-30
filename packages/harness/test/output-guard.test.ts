import { afterEach, describe, expect, it, vi } from "vitest";
import {
	flushRawStdout,
	restoreStdout,
	takeOverStdout,
	waitForRawStdoutBackpressure,
	writeRawStdout,
} from "../src/output-guard.ts";

const chunks: string[] = [];

function mockWrites(): { stdout: ReturnType<typeof vi.spyOn>; stderr: ReturnType<typeof vi.spyOn> } {
	const stdout = vi.spyOn(process.stdout, "write").mockImplementation(((
		chunk: string | Uint8Array,
		encodingOrCallback?: BufferEncoding | ((error?: Error | null) => void),
		callback?: (error?: Error | null) => void,
	) => {
		chunks.push(String(chunk));
		const cb = typeof encodingOrCallback === "function" ? encodingOrCallback : callback;
		cb?.();
		return true;
	}) as typeof process.stdout.write);
	const stderr = vi.spyOn(process.stderr, "write").mockImplementation((() => true) as typeof process.stderr.write);
	return { stdout, stderr };
}

afterEach(() => {
	restoreStdout();
	vi.restoreAllMocks();
	chunks.length = 0;
});

describe("output guard", () => {
	it("redirects normal stdout writes to stderr after takeover", async () => {
		const { stderr } = mockWrites();
		takeOverStdout();

		process.stdout.write("plain log\n");
		writeRawStdout("protocol\n");
		await flushRawStdout();

		expect(chunks.filter((chunk) => chunk.length > 0)).toEqual(["protocol\n"]);
		expect(stderr).toHaveBeenCalledWith("plain log\n", undefined);
	});

	it("keeps protocol writes ordered", async () => {
		mockWrites();
		takeOverStdout();

		writeRawStdout("one\n");
		writeRawStdout("two\n");
		await waitForRawStdoutBackpressure();

		expect(chunks).toEqual(["one\n", "two\n"]);
	});

	it("restores the original write function", () => {
		const { stdout } = mockWrites();
		takeOverStdout();
		restoreStdout();

		process.stdout.write("after\n");
		expect(stdout).toHaveBeenLastCalledWith("after\n");
	});
});
