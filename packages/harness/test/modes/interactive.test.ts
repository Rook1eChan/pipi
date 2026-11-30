import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Terminal } from "@pipi/tui";
import { afterEach, describe, expect, it } from "vitest";
import { createAgentSession } from "../../src/agent-session/factory.ts";
import { AgentSessionRuntime } from "../../src/agent-session/runtime.ts";
import type { AgentModelRuntime } from "../../src/agent-session/types.ts";
import { InteractiveMode } from "../../src/modes/interactive/interactive-mode.ts";
import { SessionManager } from "../../src/session/manager.ts";
import { assistantMessage, model, streamFrom } from "../compaction/fixtures.ts";

const dirs: string[] = [];

async function tempDir(): Promise<string> {
	const dir = await mkdtemp(join(tmpdir(), "pipi-interactive-"));
	dirs.push(dir);
	return dir;
}

afterEach(async () => {
	await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

function fakeTerminal(): Terminal {
	return {
		start: () => {},
		stop: () => {},
		drainInput: async () => {},
		write: () => {},
		get columns() {
			return 80;
		},
		get rows() {
			return 24;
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
}

function fakeRuntime(): AgentModelRuntime {
	const stream = streamFrom([assistantMessage("reply")]);
	return {
		getModel: () => model(),
		hasConfiguredAuth: () => true,
		getAuth: async () => undefined,
		streamSimple: (_model, _context, _options) => stream(_model, _context, _options) as never,
	};
}

describe("InteractiveMode", () => {
	it("mounts and stops without a real TTY", async () => {
		const projectDir = await tempDir();
		const agentDir = await tempDir();
		const modelRuntime = fakeRuntime();
		const sessionManager = SessionManager.inMemory(projectDir);
		const created = await createAgentSession({ projectDir, agentDir, sessionManager, modelRuntime });
		const host = new AgentSessionRuntime(created.session, created.services, async (options) =>
			createAgentSession({ ...options, modelRuntime }),
		);
		const mode = new InteractiveMode(host, { terminal: fakeTerminal(), tuiMode: "regular" });

		await mode.init();
		mode.stop();

		expect(host.session).toBe(created.session);
	});
});
