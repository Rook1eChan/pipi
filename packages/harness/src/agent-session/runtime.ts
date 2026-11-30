import { constants, copyFileSync, existsSync, mkdirSync, statSync } from "node:fs";
import { basename, dirname, join, parse, resolve } from "node:path";
import { contentText } from "../compaction/utils.ts";
import { loadEntriesFromFile, SessionManager } from "../session/manager.ts";
import { resolvePath } from "../utils/paths.ts";
import type { CreateAgentSessionResult } from "./factory.ts";
import type { AgentSession } from "./session.ts";
import type { AgentSessionServices } from "./types.ts";

export interface CreateAgentSessionRuntimeOptions {
	projectDir: string;
	agentDir: string;
	sessionManager: SessionManager;
}

export type CreateAgentSessionRuntimeFactory = (
	options: CreateAgentSessionRuntimeOptions,
) => Promise<CreateAgentSessionResult>;

export type SessionRebind = (session: AgentSession) => void | Promise<void>;

/** `/import` 引用的文件不存在。 */
export class SessionImportFileNotFoundError extends Error {
	readonly filePath: string;

	constructor(filePath: string) {
		super(`File not found: ${filePath}`);
		this.name = "SessionImportFileNotFoundError";
		this.filePath = filePath;
	}
}

function assertProjectDirExists(projectDir: string): void {
	if (!existsSync(projectDir) || !statSync(projectDir).isDirectory()) {
		throw new Error(`Project directory does not exist: ${projectDir}`);
	}
}

function readSessionProjectDir(sessionPath: string, fallback: string): string {
	const header = loadEntriesFromFile(sessionPath)[0];
	if (header && header.type === "session" && header.projectDir) return header.projectDir;
	return fallback;
}

/**
 * 当前会话的容器：负责新建、恢复、分叉、导入，以及切换时重建服务。
 * 单次对话行为仍在 AgentSession。
 */
export class AgentSessionRuntime {
	private _session: AgentSession;
	private _services: AgentSessionServices;
	private _rebind?: SessionRebind;
	private _modelFallbackMessage?: string;
	private readonly createRuntime: CreateAgentSessionRuntimeFactory;

	constructor(
		session: AgentSession,
		services: AgentSessionServices,
		createRuntime: CreateAgentSessionRuntimeFactory,
		modelFallbackMessage?: string,
	) {
		this._session = session;
		this._services = services;
		this.createRuntime = createRuntime;
		this._modelFallbackMessage = modelFallbackMessage;
	}

	get session(): AgentSession {
		return this._session;
	}

	get services(): AgentSessionServices {
		return this._services;
	}

	get projectDir(): string {
		return this._services.projectDir;
	}

	get diagnostics(): AgentSessionServices["diagnostics"] {
		return this._services.diagnostics;
	}

	get modelFallbackMessage(): string | undefined {
		return this._modelFallbackMessage;
	}

	setRebindSession(rebind?: SessionRebind): void {
		this._rebind = rebind;
	}

	/** 打开一个已有会话文件；采用会话头里的项目目录。 */
	async switchSession(
		sessionPath: string,
		options: { projectDirOverride?: string } = {},
	): Promise<{ cancelled: boolean }> {
		const resolvedPath = resolvePath(sessionPath);
		if (!existsSync(resolvedPath)) {
			throw new Error(`Session file not found: ${resolvedPath}`);
		}

		const beforeResult = await this.emitBeforeSwitch("resume", resolvedPath);
		if (beforeResult.cancelled) return beforeResult;

		const projectDir = options.projectDirOverride ?? readSessionProjectDir(resolvedPath, this.projectDir);
		assertProjectDirExists(projectDir);
		const sessionManager = SessionManager.open(projectDir, resolvedPath, {
			sessionDir: dirname(resolvedPath),
		});

		await this.teardownCurrent("resume", resolvedPath);
		await this.replace({
			projectDir,
			agentDir: this._services.agentDir,
			sessionManager,
		});
		return { cancelled: false };
	}

	/** 新建空会话；可指定父会话文件。 */
	async newSession(
		options: { parentSession?: string; setup?: (sessionManager: SessionManager) => Promise<void> | void } = {},
	): Promise<{ cancelled: boolean }> {
		const beforeResult = await this.emitBeforeSwitch("new");
		if (beforeResult.cancelled) return beforeResult;

		const current = this._session.sessionManager;
		const sessionManager = current.isPersisted()
			? new SessionManager(this.projectDir, { sessionDir: current.getSessionDir() })
			: SessionManager.inMemory(this.projectDir);
		if (options.parentSession) {
			sessionManager.newSession({ parentSession: options.parentSession });
		}

		await this.teardownCurrent("new", sessionManager.getSessionFile());
		await this.replace({
			projectDir: this.projectDir,
			agentDir: this._services.agentDir,
			sessionManager,
		});
		if (options.setup) {
			await options.setup(this._session.sessionManager);
			this._session.agent.state.messages = this._session.sessionManager.getSessionContext().messages;
		}
		return { cancelled: false };
	}

	/** 从当前会话的某条记录分叉；默认在条目之前分叉。 */
	async fork(
		entryId: string,
		options: { position?: "before" | "at" } = {},
	): Promise<{ cancelled: boolean; selectedText?: string }> {
		const position = options.position ?? "before";
		const beforeResult = await this.emitBeforeFork(entryId, position);
		if (beforeResult.cancelled) return { cancelled: true };

		const selectedEntry = this._session.sessionManager.getEntry(entryId);
		if (!selectedEntry) throw new Error("Invalid entry ID for forking");

		let targetLeafId: string | null;
		let selectedText: string | undefined;
		if (position === "at") {
			targetLeafId = selectedEntry.id;
		} else {
			if (selectedEntry.type !== "message" || selectedEntry.message.role !== "user") {
				throw new Error("Invalid entry ID for forking");
			}
			targetLeafId = selectedEntry.parentId;
			selectedText = contentText(selectedEntry.message.content, "");
		}

		const current = this._session.sessionManager;
		const previousSessionFile = this._session.sessionFile;
		let sessionManager: SessionManager;

		if (current.isPersisted()) {
			const currentSessionFile = previousSessionFile;
			if (!currentSessionFile) throw new Error("Persisted session is missing a session file");

			if (targetLeafId === null) {
				sessionManager = new SessionManager(this.projectDir, { sessionDir: current.getSessionDir() });
				sessionManager.newSession({ parentSession: currentSessionFile });
			} else {
				if (!existsSync(currentSessionFile)) {
					throw new Error(
						"This session has not been saved yet. Wait for the first assistant response before forking it.",
					);
				}
				sessionManager = SessionManager.open(this.projectDir, currentSessionFile, {
					sessionDir: current.getSessionDir(),
				});
				if (!sessionManager.createBranchedSession(targetLeafId)) {
					throw new Error("Failed to create forked session");
				}
			}
		} else {
			sessionManager = current;
			if (targetLeafId === null) {
				sessionManager.newSession({ parentSession: previousSessionFile });
			} else {
				sessionManager.createBranchedSession(targetLeafId);
			}
		}

		await this.teardownCurrent("fork", sessionManager.getSessionFile());
		await this.replace({
			projectDir: this.projectDir,
			agentDir: this._services.agentDir,
			sessionManager,
		});
		return { cancelled: false, selectedText };
	}

	/** 把外部 JSONL 复制到当前会话目录后打开。 */
	async importFromJsonl(
		inputPath: string,
		options: { projectDirOverride?: string } = {},
	): Promise<{ cancelled: boolean }> {
		const resolvedPath = resolvePath(inputPath);
		if (!existsSync(resolvedPath)) throw new SessionImportFileNotFoundError(resolvedPath);

		const sessionDir = this._session.sessionManager.getSessionDir();
		if (!existsSync(sessionDir)) mkdirSync(sessionDir, { recursive: true });

		let destinationPath = join(sessionDir, basename(resolvedPath));
		const sourceAlreadyStored = resolve(destinationPath) === resolvedPath;
		if (!sourceAlreadyStored) {
			const { name, ext } = parse(destinationPath);
			let suffix = 1;
			while (existsSync(destinationPath)) {
				destinationPath = join(sessionDir, `${name}-${suffix++}${ext}`);
			}
		}

		const beforeResult = await this.emitBeforeSwitch("resume", destinationPath);
		if (beforeResult.cancelled) return beforeResult;

		if (!sourceAlreadyStored) {
			copyFileSync(resolvedPath, destinationPath, constants.COPYFILE_EXCL);
		}

		const projectDir = options.projectDirOverride ?? readSessionProjectDir(destinationPath, this.projectDir);
		assertProjectDirExists(projectDir);
		const sessionManager = SessionManager.open(projectDir, destinationPath, { sessionDir });

		await this.teardownCurrent("resume", destinationPath);
		await this.replace({
			projectDir,
			agentDir: this._services.agentDir,
			sessionManager,
		});
		return { cancelled: false };
	}

	async dispose(): Promise<void> {
		await this.teardownCurrent("quit");
	}

	private async emitBeforeSwitch(
		reason: "new" | "resume",
		targetSessionFile?: string,
	): Promise<{ cancelled: boolean }> {
		if (!this._session.hasExtensionHandlers("session_before_switch")) return { cancelled: false };
		const result = await this._session.requestExtensionEvent<{ cancel?: boolean }>({
			type: "session_before_switch",
			reason,
			targetSessionFile,
		});
		return { cancelled: result?.cancel === true };
	}

	private async emitBeforeFork(entryId: string, position: "before" | "at"): Promise<{ cancelled: boolean }> {
		if (!this._session.hasExtensionHandlers("session_before_fork")) return { cancelled: false };
		const result = await this._session.requestExtensionEvent<{ cancel?: boolean }>({
			type: "session_before_fork",
			entryId,
			position,
		});
		return { cancelled: result?.cancel === true };
	}

	/** 先让旧会话结束，再释放订阅；避免旧 Agent 继续运行。 */
	private async teardownCurrent(
		reason: "new" | "resume" | "fork" | "quit",
		targetSessionFile?: string,
	): Promise<void> {
		await this._session.abort();
		if (this._session.hasExtensionHandlers("session_shutdown")) {
			await this._session.requestExtensionEvent({
				type: "session_shutdown",
				reason,
				targetSessionFile,
			});
		}
		this._session.dispose();
	}

	private async replace(options: CreateAgentSessionRuntimeOptions): Promise<void> {
		const result = await this.createRuntime(options);
		this._session = result.session;
		this._services = result.services;
		this._modelFallbackMessage = result.modelFallbackMessage;
		await this._rebind?.(result.session);
	}
}

/** 用运行时工厂与初始会话目标创建 Runtime。 */
export async function createAgentSessionRuntime(
	createRuntime: CreateAgentSessionRuntimeFactory,
	options: CreateAgentSessionRuntimeOptions,
): Promise<AgentSessionRuntime> {
	assertProjectDirExists(options.projectDir);
	const result = await createRuntime(options);
	return new AgentSessionRuntime(result.session, result.services, createRuntime, result.modelFallbackMessage);
}
