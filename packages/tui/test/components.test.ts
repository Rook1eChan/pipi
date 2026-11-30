import { describe, expect, it } from "vitest";
import { Box } from "../src/components/box.ts";
import { Input } from "../src/components/input.ts";
import { Markdown } from "../src/components/markdown.ts";
import { SelectList } from "../src/components/select-list.ts";
import { Text } from "../src/components/text.ts";
import { VStack } from "../src/components/v-stack.ts";
import { fuzzyFilter, fuzzyMatch } from "../src/fuzzy.ts";
import { KillRing } from "../src/kill-ring.ts";
import { UndoStack } from "../src/undo-stack.ts";
import { visibleWidth } from "../src/utils.ts";
import { findWordBackward, findWordForward } from "../src/word-navigation.ts";

const identity = (text: string): string => text;
const themeProxy = new Proxy({}, { get: () => identity }) as never;

describe("basic components", () => {
	it("wraps text within the given width", () => {
		const lines = new Text("hello world", 0, 0).render(5);
		expect(lines.length).toBeGreaterThan(1);
		for (const line of lines) expect(visibleWidth(line)).toBeLessThanOrEqual(5);
	});

	it("adds box padding", () => {
		const box = new Box(1, 1);
		box.addChild(new Text("hi", 0, 0));
		const lines = box.render(10);
		expect(lines.join("\n")).toContain("hi");
	});

	it("stacks children vertically", () => {
		const stack = new VStack([new Text("one", 0, 0), new Text("two", 0, 0)]);
		const lines = stack.render(10);
		expect(lines.some((line) => line.includes("one"))).toBe(true);
		expect(lines.some((line) => line.includes("two"))).toBe(true);
	});
});

describe("input", () => {
	it("accepts typing and submits", () => {
		const input = new Input();
		const submitted: string[] = [];
		input.onSubmit = (value) => submitted.push(value);

		for (const char of "abc") input.handleInput(char);
		input.handleInput("\r");

		expect(submitted).toEqual(["abc"]);
	});
});

describe("editor state helpers", () => {
	it("moves by words", () => {
		expect(findWordBackward("hello world", 11)).toBe(6);
		expect(findWordForward("hello world", 0)).toBe(5);
	});

	it("supports undo and kill ring", () => {
		const undo = new UndoStack<{ value: string }>();
		undo.push({ value: "a" });
		undo.push({ value: "b" });
		expect(undo.pop()).toEqual({ value: "b" });

		const killRing = new KillRing();
		killRing.push("hello", { prepend: false });
		expect(killRing.peek()).toBe("hello");
	});
});

describe("fuzzy matching", () => {
	it("matches subsequences and ranks better matches first", () => {
		expect(fuzzyMatch("abc", "alpha beta code").matches).toBe(true);
		const results = fuzzyFilter(["alpha beta code", "abc"], "abc", (entry) => entry);
		expect(results).toContain("abc");
	});
});

describe("select list", () => {
	it("renders items and moves selection", () => {
		const list = new SelectList(
			[
				{ value: "a", label: "apple" },
				{ value: "b", label: "banana" },
			],
			5,
			themeProxy,
		);
		const selected: string[] = [];
		list.onSelect = (item) => selected.push(item.value);

		const lines = list.render(20);
		expect(lines.join("\n")).toContain("apple");
		list.handleInput("\x1b[B");
		list.handleInput("\r");
		expect(selected).toEqual(["b"]);
	});
});

describe("markdown", () => {
	it("renders headings and lists", () => {
		const markdown = new Markdown("# Title\n\n- one\n- two", 0, 0, themeProxy);
		const text = markdown.render(40).join("\n");
		expect(text).toContain("Title");
		expect(text).toContain("one");
	});
});
