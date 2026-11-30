/**
 * RPC 模式：通过 stdin/stdout 的 JSONL 协议进行无界面操作。
 *
 * 命令从 stdin 读入，事件与响应从 stdout 输出。
 */

import type { AgentSessionRuntime } from "../../agent-session/runtime.ts";
import { flushRawStdout, takeOverStdout, waitForRawStdoutBackpressure, writeRawStdout } from "../../output-guard.ts";
import { killTrackedDetachedChildren } from "../../tools/support/shell.ts";
import { type JsonAgentSessionEvent, toJsonEvent } from "../json-event.ts";
import { attachJsonlLineReader, serializeJsonLine } from "./jsonl.ts";
import type { RpcCommand, RpcResponse, RpcSessionState, RpcSlashCommand } from "./rpc-types.ts";

export type { RpcCommand, RpcResponse, RpcSessionState } from "./rpc-types.ts";

type RpcWriter = (value: RpcResponse | JsonAgentSessionEvent) => void;

function errorResponse(id: string | undefined, command: string, message: string): RpcResponse {
	return { id, type: "response", command, success: false, error: message };
}

function successResponse<T extends RpcCommand["type"]>(
	id: string | undefined,
	command: T,
	data?: object | null,
): RpcResponse {
	if (data === undefined) return { id, type: "response", command, success: true } as RpcResponse;
	return { id, type: "response", command, success: true, data } as RpcResponse;
}

export interface RpcCommandHandler {
	handleLine(line: string): Promise<void>;
}

/**
 * 命令处理器；`runRpcMode` 负责进程与订阅，处理器只做命令分发。
 * `rebind` 在会话被替换后调用，让外层重新订阅新会话。
 */
export function createRpcCommandHandler(
	runtimeHost: AgentSessionRuntime,
	write: RpcWriter,
	options: { rebind?: () => Promise<void> } = {},
): RpcCommandHandler {
	const rebind = async (): Promise<void> => {
		await options.rebind?.();
	};

	const handleCommand = async (command: RpcCommand): Promise<RpcResponse | undefined> => {
		const id = command.id;
		const session = runtimeHost.session;

		switch (command.type) {
			case "prompt": {
				let preflightSucceeded = false;
				void session
					.prompt(command.message, {
						images: command.images,
						preflightResult: (didSucceed) => {
							if (!didSucceed) return;
							preflightSucceeded = true;
							write(successResponse(id, "prompt"));
						},
					})
					.catch((error: unknown) => {
						if (!preflightSucceeded) write(errorResponse(id, "prompt", errorMessage(error)));
					});
				return undefined;
			}

			case "steer": {
				await session.steer(command.message, command.images);
				return successResponse(id, "steer");
			}

			case "follow_up": {
				await session.followUp(command.message, command.images);
				return successResponse(id, "follow_up");
			}

			case "abort": {
				await session.abort();
				return successResponse(id, "abort");
			}

			case "clear_queue": {
				return successResponse(id, "clear_queue", await session.clearQueue());
			}

			case "new_session": {
				const result = await runtimeHost.newSession(
					command.parentSession ? { parentSession: command.parentSession } : undefined,
				);
				if (!result.cancelled) await rebind();
				return successResponse(id, "new_session", result);
			}

			case "get_state": {
				const state: RpcSessionState = {
					model: session.model,
					thinkingLevel: session.thinkingLevel,
					isStreaming: session.isStreaming,
					isCompacting: session.isCompacting,
					steeringMode: session.steeringMode,
					followUpMode: session.followUpMode,
					sessionFile: session.sessionFile,
					sessionId: session.sessionId,
					sessionName: session.sessionName,
					autoCompactionEnabled: session.autoCompactionEnabled,
					messageCount: session.messages.length,
					pendingMessageCount: session.pendingMessageCount,
				};
				return successResponse(id, "get_state", state);
			}

			case "set_model": {
				const model = session.modelRuntime.getModel(command.provider, command.modelId);
				if (!model)
					return errorResponse(id, "set_model", `Model not found: ${command.provider}/${command.modelId}`);
				await session.setModel(model);
				return successResponse(id, "set_model", model);
			}

			case "get_available_models": {
				return successResponse(id, "get_available_models", { models: session.getAvailableModels() });
			}

			case "set_thinking_level": {
				session.setThinkingLevel(command.level);
				return successResponse(id, "set_thinking_level");
			}

			case "get_available_thinking_levels": {
				return successResponse(id, "get_available_thinking_levels", {
					levels: session.getAvailableThinkingLevels(),
				});
			}

			case "set_steering_mode": {
				session.setSteeringMode(command.mode);
				return successResponse(id, "set_steering_mode");
			}

			case "set_follow_up_mode": {
				session.setFollowUpMode(command.mode);
				return successResponse(id, "set_follow_up_mode");
			}

			case "compact": {
				return successResponse(id, "compact", await session.compact(command.customInstructions));
			}

			case "set_auto_compaction": {
				session.setAutoCompactionEnabled(command.enabled);
				return successResponse(id, "set_auto_compaction");
			}

			case "set_auto_retry": {
				session.setAutoRetryEnabled(command.enabled);
				return successResponse(id, "set_auto_retry");
			}

			case "abort_retry": {
				session.abortRetry();
				return successResponse(id, "abort_retry");
			}

			case "get_session_stats": {
				return successResponse(id, "get_session_stats", session.getSessionStats());
			}

			case "switch_session": {
				const result = await runtimeHost.switchSession(command.sessionPath);
				if (!result.cancelled) await rebind();
				return successResponse(id, "switch_session", result);
			}

			case "fork": {
				const result = await runtimeHost.fork(command.entryId);
				if (!result.cancelled) await rebind();
				return successResponse(id, "fork", { text: result.selectedText, cancelled: result.cancelled });
			}

			case "clone": {
				const leafId = session.sessionManager.getLeafId();
				if (!leafId) return errorResponse(id, "clone", "Cannot clone session: no current entry selected");
				const result = await runtimeHost.fork(leafId, { position: "at" });
				if (!result.cancelled) await rebind();
				return successResponse(id, "clone", { cancelled: result.cancelled });
			}

			case "get_fork_messages": {
				return successResponse(id, "get_fork_messages", { messages: session.getUserMessagesForForking() });
			}

			case "get_entries": {
				const sessionManager = session.sessionManager;
				let entries = sessionManager.getEntries();
				if (command.since !== undefined) {
					const sinceIndex = entries.findIndex((entry) => entry.id === command.since);
					if (sinceIndex === -1) return errorResponse(id, "get_entries", `Entry not found: ${command.since}`);
					entries = entries.slice(sinceIndex + 1);
				}
				return successResponse(id, "get_entries", { entries, leafId: sessionManager.getLeafId() });
			}

			case "get_tree": {
				const sessionManager = session.sessionManager;
				return successResponse(id, "get_tree", {
					tree: sessionManager.getTree(),
					leafId: sessionManager.getLeafId(),
				});
			}

			case "get_last_assistant_text": {
				return successResponse(id, "get_last_assistant_text", {
					text: session.getLastAssistantText() ?? null,
				});
			}

			case "set_session_name": {
				const name = command.name.trim();
				if (!name) return errorResponse(id, "set_session_name", "Session name cannot be empty");
				session.setSessionName(name);
				return successResponse(id, "set_session_name");
			}

			case "get_messages": {
				return successResponse(id, "get_messages", { messages: session.messages });
			}

			case "get_commands": {
				const commands: RpcSlashCommand[] = [];
				for (const command of session.getCommands()) {
					commands.push({
						name: command.name,
						description: command.description,
						source: command.source,
						sourceInfo: command.sourceInfo,
					});
				}
				for (const template of session.resourceLoader.getPrompts().prompts) {
					commands.push({
						name: template.name,
						description: template.description,
						source: "prompt",
						sourceInfo: template.sourceInfo,
					});
				}
				for (const skill of session.resourceLoader.getSkills().skills) {
					commands.push({
						name: `skill:${skill.name}`,
						description: skill.description,
						source: "skill",
						sourceInfo: skill.sourceInfo,
					});
				}
				return successResponse(id, "get_commands", { commands });
			}

			default: {
				const unknown = command as { type: string };
				return errorResponse(id, unknown.type, `Unknown command: ${unknown.type}`);
			}
		}
	};

	const handleLine = async (line: string): Promise<void> => {
		let parsed: unknown;
		try {
			parsed = JSON.parse(line);
		} catch (parseError: unknown) {
			write(errorResponse(undefined, "parse", `Failed to parse command: ${errorMessage(parseError)}`));
			return;
		}

		const command = parsed as RpcCommand;
		try {
			const response = await handleCommand(command);
			if (response) write(response);
		} catch (commandError: unknown) {
			write(errorResponse(command.id, command.type, errorMessage(commandError)));
		}
	};

	return { handleLine };
}

function errorMessage(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

/** 启动 RPC 循环；进程靠 stdin 结束或信号退出。 */
export async function runRpcMode(runtimeHost: AgentSessionRuntime): Promise<never> {
	takeOverStdout();
	let unsubscribe: (() => void) | undefined;
	let unsubscribeBackpressure: (() => void) | undefined;
	let shuttingDown = false;
	let detachInput = () => {};
	const signalCleanupHandlers: Array<() => void> = [];

	const write: RpcWriter = (value) => writeRawStdout(serializeJsonLine(value));

	runtimeHost.setRebindSession(async () => {
		await rebindSession();
	});

	const rebindSession = async (): Promise<void> => {
		const session = runtimeHost.session;
		await session.bindExtensions();

		unsubscribe?.();
		unsubscribeBackpressure?.();
		unsubscribe = session.subscribe((event) => {
			write(toJsonEvent(event));
		});
		unsubscribeBackpressure = session.agent.subscribe(async () => {
			await waitForRawStdoutBackpressure();
		});
	};

	const shutdown = async (exitCode = 0, signal?: NodeJS.Signals): Promise<never> => {
		if (shuttingDown) process.exit(exitCode);
		shuttingDown = true;
		for (const cleanup of signalCleanupHandlers) cleanup();
		unsubscribe?.();
		unsubscribeBackpressure?.();
		await runtimeHost.dispose();
		detachInput();
		process.stdin.pause();
		// SIGTERM 下调用方通常已停止读取，等待排空可能卡住。
		if (signal !== "SIGTERM") await flushRawStdout();
		process.exit(exitCode);
	};

	await rebindSession();

	const handler = createRpcCommandHandler(runtimeHost, write, { rebind: rebindSession });

	const registerSignalHandlers = (): void => {
		const signals: NodeJS.Signals[] = ["SIGTERM"];
		if (process.platform !== "win32") signals.push("SIGHUP");

		for (const signal of signals) {
			const signalHandler = () => {
				killTrackedDetachedChildren();
				void shutdown(signal === "SIGHUP" ? 129 : 143, signal);
			};
			process.on(signal, signalHandler);
			signalCleanupHandlers.push(() => process.off(signal, signalHandler));
		}
	};

	registerSignalHandlers();

	const onInputEnd = () => {
		void shutdown();
	};
	process.stdin.on("end", onInputEnd);

	const detachJsonl = attachJsonlLineReader(process.stdin, (line) => {
		void handler.handleLine(line).then(() => waitForRawStdoutBackpressure());
	});
	detachInput = () => {
		detachJsonl();
		process.stdin.off("end", onInputEnd);
	};

	return new Promise(() => {});
}
