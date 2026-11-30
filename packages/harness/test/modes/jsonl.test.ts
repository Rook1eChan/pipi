import { Readable } from "node:stream";
import { describe, expect, it } from "vitest";
import { attachJsonlLineReader, serializeJsonLine } from "../../src/modes/rpc/jsonl.ts";

describe("JSONL framing", () => {
	it("serializes one record and keeps Unicode separators", () => {
		const line = serializeJsonLine({ text: "a\u2028b\u2029c" });

		expect(line).toContain("a\u2028b\u2029c");
		expect(line.endsWith("\n")).toBe(true);
		expect(JSON.parse(line.trim())).toEqual({ text: "a\u2028b\u2029c" });
	});

	it("splits on LF only", async () => {
		const lines: string[] = [];
		const stream = Readable.from([serializeJsonLine({ text: "a\u2028b\u2029c" })]);
		const done = new Promise<void>((resolve) => stream.on("end", resolve));

		attachJsonlLineReader(stream, (line) => lines.push(line));
		await done;

		expect(lines).toHaveLength(1);
		expect(JSON.parse(lines[0])).toEqual({ text: "a\u2028b\u2029c" });
	});

	it("handles CRLF", async () => {
		const lines: string[] = [];
		const stream = Readable.from([Buffer.from('{"a":1}\r\n{"b":2}\r\n')]);
		const done = new Promise<void>((resolve) => stream.on("end", resolve));

		attachJsonlLineReader(stream, (line) => lines.push(line));
		await done;

		expect(lines).toEqual(['{"a":1}', '{"b":2}']);
	});

	it("keeps a final line without trailing newline", async () => {
		const lines: string[] = [];
		const stream = Readable.from(['{"a":1}']);
		const done = new Promise<void>((resolve) => stream.on("end", resolve));

		attachJsonlLineReader(stream, (line) => lines.push(line));
		await done;

		expect(lines).toEqual(['{"a":1}']);
	});

	it("decodes multibyte characters split across chunks", async () => {
		const lines: string[] = [];
		const buffer = Buffer.from('{"text":"汉"}\n', "utf-8");
		const first = buffer.subarray(0, buffer.length - 2);
		const second = buffer.subarray(buffer.length - 2);
		const stream = Readable.from([first, second]);
		const done = new Promise<void>((resolve) => stream.on("end", resolve));

		attachJsonlLineReader(stream, (line) => lines.push(line));
		await done;

		expect(JSON.parse(lines[0])).toEqual({ text: "汉" });
	});
});
