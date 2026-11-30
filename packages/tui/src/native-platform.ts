/** 原生平台能力占位；课程 24 接入原生模块后实现。 */
export interface NativePlatformHelper {
	enableVirtualTerminalInput?(): void;
}

export function getNativePlatformHelper(): NativePlatformHelper | undefined {
	return undefined;
}
