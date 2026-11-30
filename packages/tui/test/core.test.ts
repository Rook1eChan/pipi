import { describe, expect, it } from "vitest";
import { matchesKey, parseKey } from "../src/keys.ts";
import { StdinBuffer } from "../src/stdin-buffer.ts";
import type { Terminal } from "../src/terminal.ts";
import { isOsc11BackgroundColorResponse, parseOsc11BackgroundColor } from "../src/terminal-colors.ts";
import type { Component } from "../src/tui.ts";
import { TuiMainScreen } from "../src/tui-main-screen.ts";
import { sliceByColumn, truncateToWidth, visibleWidth, wrapTextWithAnsi } from "../src/utils.ts";

describe("terminal text utils", () => {
	it("counts wide characters and ignores ANSI", () => {
		expect(visibleWidth("你好")).toBe(4);
		expect(visibleWidth("\x1b[31mred\x1b[0m")).toBe(3);
	});

	it("truncates and slices by columns", () => {
		expect(visibleWidth(truncateToWidth("你好世界", 4))).toBeLessThanOrEqual(4);
		expect(sliceByColumn("abcdef", 1, 3)).toBe("bcd");
	});

	it("wraps text without losing visible content", () => {
		const lines = wrapTextWithAnsi("hello world", 5);
		expect(lines.join("").replace(/\s/g, "")).toBe("helloworld");
	});
});

describe("key parsing", () => {
	it("matches common keys", () => {
		expect(matchesKey("\x03", "ctrl+c")).toBe(true);
		expect(matchesKey("\r", "enter")).toBe(true);
		expect(matchesKey("\x1b[A", "up")).toBe(true);
		expect(matchesKey("a", "a")).toBe(true);
	});

	it("parses printable and control keys", () => {
		expect(parseKey("\x1b[A")).toBe("up");
		expect(parseKey("x")).toBe("x");
	});
});

describe("stdin buffer", () => {
	it("emits complete sequences", () => {
		const buffer = new StdinBuffer();
		const seen: string[] = [];
		buffer.on("data", (data) => seen.push(data));

		buffer.process("\x1b[A");

		expect(seen).toContain("\x1b[A");
	});

	it("emits bracketed paste content", () => {
		const buffer = new StdinBuffer();
		const pasted: string[] = [];
		buffer.on("paste", (data) => pasted.push(data));

		buffer.process("\x1b[200~hello\nworld\x1b[201~");

		expect(pasted).toEqual(["hello\nworld"]);
	});
});

describe("terminal colors", () => {
	it("parses OSC 11 background responses", () => {
		const response = "\x1b]11;rgb:1a1a/2b2b/3c3c\x07";
		expect(isOsc11BackgroundColorResponse(response)).toBe(true);
		expect(parseOsc11BackgroundColor(response)).toEqual({ r: 26, g: 43, b: 60 });
	});
});

function createFakeTerminal(): { terminal: Terminal; writes: string[] } {
	const writes: string[] = [];
	const terminal: Terminal = {
		start: () => {},
		stop: () => {},
		drainInput: async () => {},
		write: (data) => writes.push(data),
		get columns() {
			return 40;
		},
		get rows() {
			return 10;
		},
		get kittyProtocolActive() {
			return false;
		},
		moveBy: () => {},
		hideCursor: () => {},
		showCursor: () => {},
		clearLine: () => {},
		clearFromCursor: () => {},
		clearScreen: () => {},
		setTitle: () => {},
		setProgress: () => {},
	};
	return { terminal, writes };
}

describe("TuiMainScreen", () => {
	it("renders component lines to the terminal", async () => {
		const { terminal, writes } = createFakeTerminal();
		const tui = new TuiMainScreen(terminal);
		const component: Component = { render: () => ["hello tui"], invalidate: () => {} };
		tui.addChild(component);

		tui.start();
		tui.requestRender();
		await new Promise((resolve) => setTimeout(resolve, 50));
		tui.stop({ preserveScreen: true });

		expect(writes.join("")).toContain("hello tui");
	});
});
