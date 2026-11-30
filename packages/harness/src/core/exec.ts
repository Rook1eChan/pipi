/** 扩展与自定义工具共用的命令执行工具。 */

import { spawn } from "node:child_process";
import { waitForChildProcess } from "../utils/child-process.ts";

export interface ExecOptions {
	/** 取消命令。 */
	signal?: AbortSignal;
	/** 超时毫秒数。 */
	timeout?: number;
	/** 工作目录。 */
	cwd?: string;
}

export interface ExecResult {
	stdout: string;
	stderr: string;
	code: number;
	killed: boolean;
}

/** 执行外部命令，返回 stdout、stderr、退出码与是否被终止。 */
export async function execCommand(
	command: string,
	args: string[],
	cwd: string,
	options?: ExecOptions,
): Promise<ExecResult> {
	return new Promise((resolve) => {
		const proc = spawn(command, args, { cwd, shell: false, stdio: ["ignore", "pipe", "pipe"] });

		let stdout = "";
		let stderr = "";
		let killed = false;
		let timeoutId: NodeJS.Timeout | undefined;

		const killProcess = () => {
			if (killed) return;
			killed = true;
			proc.kill("SIGTERM");
			setTimeout(() => {
				if (!proc.killed) proc.kill("SIGKILL");
			}, 5000);
		};

		if (options?.signal) {
			if (options.signal.aborted) killProcess();
			else options.signal.addEventListener("abort", killProcess, { once: true });
		}

		if (options?.timeout && options.timeout > 0) {
			timeoutId = setTimeout(killProcess, options.timeout);
		}

		proc.stdout?.on("data", (data) => {
			stdout += data.toString();
		});
		proc.stderr?.on("data", (data) => {
			stderr += data.toString();
		});

		waitForChildProcess(proc)
			.then((code) => {
				if (timeoutId) clearTimeout(timeoutId);
				options?.signal?.removeEventListener("abort", killProcess);
				resolve({ stdout, stderr, code: code ?? 0, killed });
			})
			.catch(() => {
				if (timeoutId) clearTimeout(timeoutId);
				options?.signal?.removeEventListener("abort", killProcess);
				resolve({ stdout, stderr, code: 1, killed });
			});
	});
}
