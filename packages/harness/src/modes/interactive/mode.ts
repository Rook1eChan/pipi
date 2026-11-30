/**
 * 交互模式：把 AgentSession、TUI、组件、选择器与扩展 UI 组织成常驻终端应用。
 *
 * 默认使用备用屏；设置 `tuiMode: "regular"` 或 `--tui-mode regular` 时使用主屏。
 */

import {
	type Component,
	Container,
	isFocusable,
	ProcessTerminal,
	setKeybindings,
	type Terminal,
	Text,
	type TUI,
	TuiAltScreen,
	TuiMainScreen,
} from "@pipi/tui";
import type { AgentSessionEvent } from "../../agent-session/events.ts";
import type { ExtensionHost } from "../../agent-session/extension-host.ts";
import type { AgentSessionRuntime } from "../../agent-session/runtime.ts";
import type { AgentSession } from "../../agent-session/session.ts";
import { processFileArguments } from "../../cli/file-processor.ts";
import { execCommand } from "../../core/exec.ts";
import type { ExtensionUIContext } from "../../core/extensions/types.ts";
import { FooterDataProvider } from "../../core/footer-data-provider.ts";
import { KeybindingsManager as AppKeybindingsManager } from "../../core/keybindings.ts";
import { listSessions } from "../../session/discovery.ts";
import { getDefaultSessionDir } from "../../session/manager.ts";
import { createChatViewport } from "./chat-viewport.ts";
import {
	AssistantMessageComponent,
	BashExecutionComponent,
	CustomEditor,
	FooterComponent,
	ToolExecutionComponent,
	UserMessageComponent,
} from "./components/index.ts";
import {
	ModelSelectorComponent,
	SessionSelectorComponent,
	ThinkingSelectorComponent,
	TreeSelectorComponent,
} from "./selectors/index.ts";
import { getEditorTheme, getMarkdownTheme, initTheme, theme } from "./theme/theme.ts";

export interface InteractiveModeOptions {
	initialMessage?: string;
	initialMessages?: string[];
	tuiMode?: "regular" | "fullscreen";
	/** 测试注入；省略时使用 ProcessTerminal。 */
	terminal?: Terminal;
}

interface PendingTool {
	component: ToolExecutionComponent;
}

export class InteractiveMode {
	private readonly runtimeHost: AgentSessionRuntime;
	private readonly options: InteractiveModeOptions;
	private readonly keybindings: AppKeybindingsManager;
	private readonly footerData: FooterDataProvider;
	private tui!: TUI;
	private editor!: CustomEditor;
	private footer!: FooterComponent;
	private root!: Container;
	private documentContainer!: Container;
	private pendingContainer!: Container;
	private statusContainer!: Container;
	private overlayContainer!: Container;
	private widgetAbove!: Container;
	private widgetBelow!: Container;
	private unsubscribe?: () => void;
	private streamingComponent?: AssistantMessageComponent;
	private pendingTools = new Map<string, PendingTool>();
	private inputResolver?: (text: string) => void;
	private quit = false;
	private initialized = false;
	private toolExpanded = false;

	constructor(runtimeHost: AgentSessionRuntime, options: InteractiveModeOptions = {}) {
		this.runtimeHost = runtimeHost;
		this.options = options;
		this.keybindings = AppKeybindingsManager.create();
		setKeybindings(this.keybindings);
		this.footerData = new FooterDataProvider(runtimeHost.session.projectDir);
	}

	private get session(): AgentSession {
		return this.runtimeHost.session;
	}

	async init(): Promise<void> {
		if (this.initialized) return;
		this.initialized = true;
		initTheme(this.session.settingsManager.getTheme());
		this.footerData.setCwd(this.session.projectDir);

		const terminal = this.options.terminal ?? new ProcessTerminal();
		const mode = this.options.tuiMode ?? this.session.settingsManager.getTuiMode();
		this.tui = mode === "fullscreen" ? new TuiAltScreen(terminal, false) : new TuiMainScreen(terminal, false);

		this.documentContainer = new Container();
		this.pendingContainer = new Container();
		this.statusContainer = new Container();
		this.overlayContainer = new Container();
		this.widgetAbove = new Container();
		this.widgetBelow = new Container();

		this.editor = new CustomEditor(this.tui, getEditorTheme(), this.keybindings);
		this.editor.onSubmit = (text) => this.onSubmit(text);
		this.footer = new FooterComponent(this.session, this.footerData);

		if (mode === "fullscreen") {
			const viewport = createChatViewport({
				document: this.documentContainer,
				pendingMessages: this.pendingContainer,
				status: this.statusContainer,
				editor: this.editor,
				footer: this.footer,
				widgetsAbove: this.widgetAbove,
				widgetsBelow: this.widgetBelow,
			});
			this.root = new Container();
			this.root.addChild(viewport.root);
			this.root.addChild(this.overlayContainer);
			this.tui.addChild(this.root);
		} else {
			this.root = this.tui as unknown as Container;
			this.root.addChild(this.documentContainer);
			this.root.addChild(this.pendingContainer);
			this.root.addChild(this.statusContainer);
			this.root.addChild(this.widgetAbove);
			this.root.addChild(this.editor);
			this.root.addChild(this.widgetBelow);
			this.root.addChild(this.overlayContainer);
			this.root.addChild(this.footer);
		}

		this.bindSession();
		this.tui.setFocus(this.editor);
		this.tui.start();
		await this.bindExtensions();
		this.tui.requestRender();

		if (this.options.initialMessage) await this.handleInput(this.options.initialMessage);
		for (const message of this.options.initialMessages ?? []) await this.handleInput(message);
	}

	private bindSession(): void {
		this.unsubscribe?.();
		this.unsubscribe = this.session.subscribe((event) => void this.handleEvent(event));
	}

	private async bindExtensions(): Promise<void> {
		const host = this.session.extensionHost as ExtensionHost | undefined;
		if (!host?.runner) return;
		host.runner.setUIContext(this.createUIContext(), "tui");
	}

	private createUIContext(): ExtensionUIContext {
		const noop = () => {};
		return {
			select: async (title, options) => {
				if (options.length === 0) return undefined;
				return new Promise<string | undefined>((resolve) => {
					this.showOverlay(
						new Text(`${title}\n\n${options.map((option, index) => `${index + 1}. ${option}`).join("\n")}`, 1, 1),
						() => resolve(undefined),
					);
					this.pendingSelect = { options, resolve };
				});
			},
			confirm: async (title, message) => {
				return new Promise<boolean>((resolve) => {
					this.showOverlay(new Text(`${title}\n\n${message}\n\nEnter = yes, Esc = no`, 1, 1), () =>
						resolve(false),
					);
					this.pendingConfirm = resolve;
				});
			},
			input: async (_title, placeholder) => {
				return new Promise<string | undefined>((resolve) => {
					const input = new (class extends Text {})("", 1, 1);
					this.showOverlay(input, () => resolve(undefined));
					void placeholder;
					this.pendingInput = { resolve };
				});
			},
			notify: (message, type = "info") => {
				this.statusContainer.addChild(
					new Text(theme.fg(type === "error" ? "error" : type === "warning" ? "warning" : "muted", message), 0, 0),
				);
				this.tui.requestRender();
			},
			onTerminalInput: () => noop,
			setStatus: (key, text) => {
				this.footerData.setExtensionStatus(key, text);
				this.tui.requestRender();
			},
			setWorkingMessage: noop,
			setWorkingVisible: noop,
			setWorkingIndicator: noop,
			setHiddenThinkingLabel: noop,
			setWidget: (_key, content) => {
				if (content === undefined) return;
				if (Array.isArray(content)) this.widgetAbove.addChild(new Text((content as string[]).join("\n"), 0, 0));
			},
			setFooter: noop,
			setHeader: noop,
			setTitle: (title) => this.tui.terminal.setTitle(title),
			custom: async () => undefined as never,
			pasteToEditor: (text) => this.editor.setText(text),
			setEditorText: (text) => this.editor.setText(text),
			getEditorText: () => this.editor.getText(),
			editor: async (title, prefill) => {
				void title;
				this.editor.setText(prefill ?? "");
				return undefined;
			},
			addAutocompleteProvider: noop,
			setEditorComponent: noop,
			getEditorComponent: () => undefined,
			get theme() {
				return theme as never;
			},
			getToolsExpanded: () => this.toolExpanded,
			setToolsExpanded: (expanded) => {
				this.toolExpanded = expanded;
			},
		};
	}

	private pendingSelect?: { options: string[]; resolve: (value: string | undefined) => void };
	private pendingConfirm?: (value: boolean) => void;
	private pendingInput?: { resolve: (value: string | undefined) => void };

	private showOverlay(component: Component, onCancel: () => void): void {
		this.overlayContainer.clear();
		this.overlayContainer.addChild(component);
		this.cancelOverlay = onCancel;
		if (isFocusable(component)) this.tui.setFocus(component);
		this.tui.requestRender();
	}

	private cancelOverlay?: () => void;

	private closeOverlay(): void {
		this.cancelOverlay?.();
		this.cancelOverlay = undefined;
		this.pendingSelect = undefined;
		this.pendingConfirm = undefined;
		this.pendingInput = undefined;
		this.overlayContainer.clear();
		this.tui.setFocus(this.editor);
		this.tui.requestRender();
	}

	async run(): Promise<void> {
		await this.init();
		while (!this.quit) {
			const text = await this.waitForInput();
			await this.handleInput(text);
		}
	}

	private waitForInput(): Promise<string> {
		return new Promise((resolve) => {
			this.inputResolver = resolve;
		});
	}

	private onSubmit(text: string): void {
		if (this.pendingSelect) {
			const index = Number.parseInt(text.trim(), 10) - 1;
			const value = this.pendingSelect.options[index];
			const resolve = this.pendingSelect.resolve;
			this.pendingSelect = undefined;
			this.closeOverlay();
			resolve(value);
			return;
		}
		if (this.pendingConfirm) {
			const resolve = this.pendingConfirm;
			this.pendingConfirm = undefined;
			const yes = /^(y|yes)$/i.test(text.trim());
			this.closeOverlay();
			resolve(yes);
			return;
		}
		if (this.pendingInput) {
			const resolve = this.pendingInput.resolve;
			this.pendingInput = undefined;
			this.closeOverlay();
			resolve(text);
			return;
		}
		if (this.session.isStreaming) {
			void this.handleInput(text);
			return;
		}
		const resolve = this.inputResolver;
		this.inputResolver = undefined;
		this.editor.addToHistory?.(text);
		resolve?.(text);
	}

	private async handleInput(text: string): Promise<void> {
		const trimmed = text.trim();
		if (!trimmed) return;
		if (trimmed.startsWith("/")) {
			await this.handleCommand(trimmed.slice(1));
			return;
		}
		if (trimmed.startsWith("!")) {
			await this.handleBash(
				trimmed.startsWith("!!") ? trimmed.slice(2) : trimmed.slice(1),
				trimmed.startsWith("!!"),
			);
			return;
		}
		const { prompt, images } = await this.expandFiles(trimmed);
		if (this.session.isStreaming) {
			await this.session.prompt(prompt, { images, source: "interactive", streamingBehavior: "followUp" });
			return;
		}
		await this.session.prompt(prompt, { images, source: "interactive" });
	}

	private async expandFiles(
		text: string,
	): Promise<{ prompt: string; images: Awaited<ReturnType<typeof processFileArguments>>["images"] | undefined }> {
		const tokens = text.split(/\s+/);
		const fileTokens = tokens.filter((token) => token.startsWith("@") && token.length > 1);
		if (fileTokens.length === 0) return { prompt: text, images: undefined };
		const files = await processFileArguments(fileTokens.map((token) => token.slice(1)));
		const prompt = [text, files.text].filter(Boolean).join("\n\n");
		return { prompt, images: files.images.length > 0 ? files.images : undefined };
	}

	private async handleCommand(commandLine: string): Promise<void> {
		const [name, ...rest] = commandLine.split(/\s+/);
		const args = rest.join(" ");
		const host = this.session.extensionHost as ExtensionHost | undefined;
		if (host?.executeCommand && (await host.executeCommand(name ?? "", args))) return;

		switch (name) {
			case "quit":
			case "exit":
				this.quit = true;
				this.tui.stop();
				this.inputResolver?.("");
				return;
			case "model":
				this.openModelSelector();
				return;
			case "thinking":
				this.openThinkingSelector();
				return;
			case "session":
			case "resume":
				this.openSessionSelector();
				return;
			case "tree":
				this.openTreeSelector();
				return;
			case "compact":
				this.statusContainer.addChild(new Text(theme.fg("muted", "Compacting..."), 0, 0));
				try {
					await this.session.compact(args || undefined);
				} catch (error) {
					this.showError(error instanceof Error ? error.message : String(error));
				}
				return;
			case "new":
				await this.runtimeHost.newSession();
				await this.rebind();
				return;
			case "reload":
				await this.session.reload();
				await this.rebind();
				return;
			case "name":
				if (args) this.session.setSessionName(args);
				return;
			case "export":
				this.statusContainer.addChild(new Text(this.session.exportToJsonl(args || undefined), 0, 0));
				return;
			case "help":
				this.showHelp();
				return;
			default:
				this.showError(`Unknown command: /${name}`);
		}
	}

	private async rebind(): Promise<void> {
		this.bindSession();
		await this.bindExtensions();
		this.footer = new FooterComponent(this.session, this.footerData);
		this.tui.invalidate();
		this.tui.requestRender();
	}

	private async handleBash(command: string, excludeFromContext: boolean): Promise<void> {
		if (!command.trim()) return;
		const component = new BashExecutionComponent(command, this.tui, excludeFromContext);
		this.documentContainer.addChild(component);
		this.tui.requestRender();
		const result = await execCommand("bash", ["-lc", command], this.session.projectDir);
		component.appendOutput(result.stdout);
		component.appendOutput(result.stderr);
		component.setComplete(result.code, result.killed);
		this.tui.requestRender();
		if (!excludeFromContext) {
			const text = [result.stdout, result.stderr].filter(Boolean).join("\n").trim();
			await this.session.prompt(`Command: ${command}\n\n${text}`, { source: "interactive" });
		}
	}

	private openModelSelector(): void {
		const models = this.session.getAvailableModels();
		const selector = new ModelSelectorComponent({
			currentModel: this.session.model,
			models,
			scopedModels: this.session.scopedModels,
			onSelect: (model) => {
				this.closeOverlay();
				void this.session.setModel(model).then(() => this.tui.requestRender());
			},
			onCancel: () => this.closeOverlay(),
			tui: this.tui,
		});
		this.showOverlay(selector, () => this.closeOverlay());
	}

	private openThinkingSelector(): void {
		const selector = new ThinkingSelectorComponent({
			currentLevel: this.session.thinkingLevel,
			availableLevels: this.session.getAvailableThinkingLevels(),
			onSelect: (level) => {
				this.closeOverlay();
				this.session.setThinkingLevel(level);
				this.tui.requestRender();
			},
			onCancel: () => this.closeOverlay(),
		});
		this.showOverlay(selector, () => this.closeOverlay());
	}

	private openSessionSelector(): void {
		const projectDir = this.session.projectDir;
		const selector = new SessionSelectorComponent({
			loadCurrentSessions: async () => listSessions(getDefaultSessionDir(projectDir), projectDir),
			loadAllSessions: async () => listSessions(getDefaultSessionDir(projectDir)),
			currentSessionFilePath: this.session.sessionFile,
			requestRender: () => this.tui.requestRender(),
			onSelect: (path) => {
				this.closeOverlay();
				void this.runtimeHost.switchSession(path).then(() => this.rebind());
			},
			onCancel: () => this.closeOverlay(),
		});
		this.showOverlay(selector, () => this.closeOverlay());
	}

	private openTreeSelector(): void {
		const selector = new TreeSelectorComponent({
			tree: this.session.sessionManager.getTree(),
			currentLeafId: this.session.sessionManager.getLeafId(),
			terminalHeight: this.tui.terminal.rows,
			onSelect: (entryId) => {
				this.closeOverlay();
				void this.session.navigateTree(entryId).then(() => this.tui.requestRender());
			},
			onCancel: () => this.closeOverlay(),
		});
		this.showOverlay(selector, () => this.closeOverlay());
	}

	private showHelp(): void {
		this.statusContainer.addChild(
			new Text(
				"/model /thinking /session /tree /compact /new /reload /name /export /quit\n!cmd  !!cmd  @file",
				0,
				0,
			),
		);
		this.tui.requestRender();
	}

	private showError(message: string): void {
		this.statusContainer.addChild(new Text(theme.fg("error", message), 0, 0));
		this.tui.requestRender();
	}

	private async handleEvent(event: AgentSessionEvent): Promise<void> {
		switch (event.type) {
			case "message_start":
				if (event.message.role === "user") {
					this.documentContainer.addChild(new UserMessageComponent(textOf(event.message), getMarkdownTheme()));
				} else if (event.message.role === "assistant") {
					this.streamingComponent = new AssistantMessageComponent(event.message, false, getMarkdownTheme());
					this.documentContainer.addChild(this.streamingComponent);
				}
				break;
			case "message_update":
				if (event.message.role === "assistant" && this.streamingComponent) {
					this.streamingComponent.updateContent(event.message, true);
					for (const block of event.message.content) {
						if (block.type !== "toolCall") continue;
						if (this.pendingTools.has(block.id)) continue;
						const component = new ToolExecutionComponent(
							block.name,
							block.id,
							block.arguments,
							{},
							undefined,
							this.tui,
							this.session.projectDir,
						);
						component.setExpanded(this.toolExpanded);
						this.documentContainer.addChild(component);
						this.pendingTools.set(block.id, { component });
					}
				}
				break;
			case "message_end":
				if (event.message.role === "assistant" && this.streamingComponent) {
					this.streamingComponent.updateContent(event.message, false);
					this.streamingComponent = undefined;
				}
				break;
			case "tool_execution_start": {
				let pending = this.pendingTools.get(event.toolCallId);
				if (!pending) {
					const component = new ToolExecutionComponent(
						event.toolName,
						event.toolCallId,
						event.args,
						{},
						undefined,
						this.tui,
						this.session.projectDir,
					);
					component.setExpanded(this.toolExpanded);
					this.documentContainer.addChild(component);
					pending = { component };
					this.pendingTools.set(event.toolCallId, pending);
				}
				pending.component.markExecutionStarted();
				break;
			}
			case "tool_execution_update": {
				{
					const partial = event.partialResult as { content?: unknown; details?: unknown };
					this.pendingTools
						.get(event.toolCallId)
						?.component.updateResult(
							{ content: (partial.content ?? []) as never, details: partial.details, isError: false },
							true,
						);
				}
				break;
			}
			case "tool_execution_end": {
				const pending = this.pendingTools.get(event.toolCallId);
				if (pending) {
					const result = event.result as { content?: unknown; details?: unknown };
					pending.component.updateResult({
						content: (result.content ?? []) as never,
						details: result.details,
						isError: event.isError,
					});
					this.pendingTools.delete(event.toolCallId);
				}
				break;
			}
			case "agent_end":
				this.pendingTools.clear();
				this.streamingComponent = undefined;
				break;
			case "agent_settled":
				this.editor.setText("");
				break;
			default:
				break;
		}
		this.tui.requestRender();
	}

	stop(): void {
		this.quit = true;
		this.unsubscribe?.();
		this.footer?.dispose?.();
		this.footerData.dispose();
		this.tui?.stop();
	}
}

function textOf(message: { content: unknown }): string {
	if (typeof message.content === "string") return message.content;
	if (Array.isArray(message.content)) {
		return message.content
			.filter(
				(block): block is { type: "text"; text: string } =>
					typeof block === "object" && block !== null && block.type === "text",
			)
			.map((block) => block.text)
			.join("\n");
	}
	return "";
}
