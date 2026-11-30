import { describe, expect, it } from "vitest";
import { AltScreenSearchIndex, findAltScreenSearchMatches } from "../src/alt-screen-search.ts";
import { renderLayoutFrame } from "../src/layout.ts";
import type { Terminal } from "../src/terminal.ts";
import type { Component } from "../src/tui.ts";
import { TuiAltScreen } from "../src/tui-alt-screen.ts";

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

function createTextComponent(lines: string[]): Component {
	return {
		render: () => [...lines],
		invalidate: () => {},
	};
}

describe("layout", () => {
	it("renders a component into a fixed frame", () => {
		const frame = renderLayoutFrame(createTextComponent(["hello layout"]), 20, 4, () => {});

		expect(frame.width).toBe(20);
		expect(frame.height).toBe(4);
		expect(frame.lines).toHaveLength(4);
		expect(frame.lines.join("\n")).toContain("hello layout");
	});
});

describe("alt screen", () => {
	it("constructs with a fake terminal and renders children", () => {
		const { terminal } = createFakeTerminal();
		const tui = new TuiAltScreen(terminal);
		tui.addChild(createTextComponent(["alt screen line"]));

		expect(tui.mode).toBe("fullscreen");
		expect(tui.render(20).join("\n")).toContain("alt screen line");
	});
});

describe("alt screen search", () => {
	it("finds matches and caches the search index", () => {
		const lines = ["hello world", "second world"];
		const matches = findAltScreenSearchMatches(lines, "world");
		expect(matches).toHaveLength(2);
		expect(matches[0]?.segments[0]?.row).toBe(0);

		const index = new AltScreenSearchIndex();
		const first = index.search(lines, "world");
		expect(first.changed).toBe(true);
		expect(first.matches).toHaveLength(2);

		const second = index.search(lines, "world");
		expect(second.changed).toBe(false);
		expect(second.matches).toHaveLength(2);
	});
});
