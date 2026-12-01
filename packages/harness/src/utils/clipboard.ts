import { spawn } from "node:child_process";
import { platform } from "node:os";

const MAX_OSC52_ENCODED_LENGTH = 100_000;
const COMMAND_TIMEOUT_MS = 4_000;

interface ClipboardCommandResult {
	stdout: string;
	code: number | null;
}

function isRemoteSession(env: NodeJS.ProcessEnv = process.env): boolean {
	return Boolean(env.SSH_CONNECTION || env.SSH_CLIENT || env.MOSH_CONNECTION);
}

function runClipboardCommand(
	command: string,
	args: string[],
	input?: string,
): Promise<ClipboardCommandResult | undefined> {
	return new Promise((resolve) => {
		let stdout = "";
		let settled = false;
		const finish = (result: ClipboardCommandResult | undefined) => {
			if (settled) return;
			settled = true;
			resolve(result);
		};

		const child = spawn(command, args, { stdio: ["pipe", "pipe", "ignore"] });
		const timer = setTimeout(() => {
			child.kill("SIGKILL");
			finish(undefined);
		}, COMMAND_TIMEOUT_MS);
		timer.unref?.();

		child.stdout?.on("data", (chunk: Buffer) => {
			stdout += chunk.toString("utf8");
		});
		child.on("error", () => {
			clearTimeout(timer);
			finish(undefined);
		});
		child.on("close", (code) => {
			clearTimeout(timer);
			if (code === 0) finish({ stdout, code });
			else finish(undefined);
		});
		if (input !== undefined) child.stdin?.end(input);
		else child.stdin?.end();
	});
}

function emitOsc52(text: string): boolean {
	const encoded = Buffer.from(text).toString("base64");
	if (encoded.length > MAX_OSC52_ENCODED_LENGTH) return false;
	process.stdout.write(`\x1b]52;c;${encoded}\x07`);
	return true;
}

/** 读取系统剪贴板文本；没有可用命令时返回 null。 */
export async function readClipboardText(): Promise<string | null> {
	const commands: Array<[string, string[]]> = [];
	if (platform() === "darwin") {
		commands.push(["pbpaste", []]);
	} else if (platform() === "win32") {
		commands.push(["powershell.exe", ["-NoProfile", "-Command", "Get-Clipboard"]]);
	} else {
		if (process.env.TERMUX_VERSION) commands.push(["termux-clipboard-get", []]);
		if (process.env.WAYLAND_DISPLAY) commands.push(["wl-paste", ["--no-newline", "--type", "text"]]);
		if (process.env.DISPLAY) {
			commands.push(["xclip", ["-selection", "clipboard", "-out"]], ["xsel", ["--clipboard", "--output"]]);
		}
	}

	for (const [command, args] of commands) {
		const result = await runClipboardCommand(command, args);
		if (result) return result.stdout || null;
	}
	return null;
}

/** 写入系统剪贴板；命令失败时回退到 OSC 52。 */
export async function copyToClipboard(text: string): Promise<void> {
	const commands: Array<[string, string[]]> = [];
	if (platform() === "darwin") {
		commands.push(["pbcopy", []]);
	} else if (platform() === "win32") {
		commands.push(["clip", []]);
	} else {
		if (process.env.TERMUX_VERSION) commands.push(["termux-clipboard-set", []]);
		if (process.env.WAYLAND_DISPLAY) commands.push(["wl-copy", []]);
		if (process.env.DISPLAY) {
			commands.push(["xclip", ["-selection", "clipboard"]], ["xsel", ["--clipboard", "--input"]]);
		}
	}

	let copied = false;
	for (const [command, args] of commands) {
		if (await runClipboardCommand(command, args, text)) {
			copied = true;
			break;
		}
	}
	if (isRemoteSession() || !copied) copied = emitOsc52(text) || copied;
	if (!copied) throw new Error("Failed to copy to clipboard");
}
