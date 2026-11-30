import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";

export interface GitPaths {
	/** 当前工作树根目录。 */
	repoDir: string;
	/** 与其它工作树共享的 .git 目录。 */
	commonGitDir: string;
}

function isDirectory(path: string): boolean {
	try {
		return statSync(path).isDirectory();
	} catch {
		return false;
	}
}

/** 解析 gitdir 文件里的 `gitdir: <path>`。 */
function readGitdirFile(gitFile: string): string | null {
	try {
		const content = readFileSync(gitFile, "utf-8").trim();
		if (!content.startsWith("gitdir: ")) return null;
		return resolve(dirname(gitFile), content.slice(8).trim());
	} catch {
		return null;
	}
}

/** 逐级向上找 .git，解析出工作树根与共享 git 目录。 */
export function findGitPaths(startDir: string): GitPaths | null {
	let current = resolve(startDir);
	while (true) {
		const dotGit = resolve(current, ".git");
		if (existsSync(dotGit)) {
			if (isDirectory(dotGit)) {
				if (!existsSync(resolve(dotGit, "HEAD"))) return null;
				return { repoDir: current, commonGitDir: dotGit };
			}

			const gitDir = readGitdirFile(dotGit);
			if (gitDir) {
				if (!existsSync(resolve(gitDir, "HEAD"))) return null;
				const commonDirFile = resolve(gitDir, "commondir");
				const commonGitDir = existsSync(commonDirFile)
					? resolve(gitDir, readFileSync(commonDirFile, "utf-8").trim())
					: gitDir;
				return { repoDir: current, commonGitDir };
			}
		}
		const parent = dirname(current);
		if (parent === current) return null;
		current = parent;
	}
}

/** 解析后的 git source。 */
export type GitSource = {
	type: "git";
	/** 可直接交给 `git clone` 的地址，不含 ref 后缀。 */
	repo: string;
	/** 主机名，例如 `github.com`。 */
	host: string;
	/** 仓库路径，例如 `user/repo`。 */
	path: string;
	/** 分支、tag 或 commit。 */
	ref?: string;
	/** 是否固定了 ref；固定的包不自动更新。 */
	pinned: boolean;
};

function splitRef(url: string): { repo: string; ref?: string } {
	const scpLikeMatch = url.match(/^git@([^:]+):(.+)$/);
	if (scpLikeMatch) {
		const pathWithMaybeRef = scpLikeMatch[2] ?? "";
		const refSeparator = pathWithMaybeRef.indexOf("@");
		if (refSeparator < 0) return { repo: url };
		const repoPath = pathWithMaybeRef.slice(0, refSeparator);
		const ref = pathWithMaybeRef.slice(refSeparator + 1);
		if (!repoPath || !ref) return { repo: url };
		return { repo: `git@${scpLikeMatch[1] ?? ""}:${repoPath}`, ref };
	}

	if (url.includes("://")) {
		try {
			const parsed = new URL(url);
			const pathWithMaybeRef = parsed.pathname.replace(/^\/+/, "");
			const refSeparator = pathWithMaybeRef.indexOf("@");
			if (refSeparator < 0) return { repo: url };
			const repoPath = pathWithMaybeRef.slice(0, refSeparator);
			const ref = pathWithMaybeRef.slice(refSeparator + 1);
			if (!repoPath || !ref) return { repo: url };
			parsed.pathname = `/${repoPath}`;
			return { repo: parsed.toString().replace(/\/$/, ""), ref };
		} catch {
			return { repo: url };
		}
	}

	const slashIndex = url.indexOf("/");
	if (slashIndex < 0) return { repo: url };
	const host = url.slice(0, slashIndex);
	const pathWithMaybeRef = url.slice(slashIndex + 1);
	const refSeparator = pathWithMaybeRef.indexOf("@");
	if (refSeparator < 0) return { repo: url };
	const repoPath = pathWithMaybeRef.slice(0, refSeparator);
	const ref = pathWithMaybeRef.slice(refSeparator + 1);
	if (!repoPath || !ref) return { repo: url };
	return { repo: `${host}/${repoPath}`, ref };
}

function decodeForValidation(value: string): string | null {
	try {
		return decodeURIComponent(value);
	} catch {
		return null;
	}
}

function hasUnsafeGitInstallPart(value: string, allowSlash: boolean): boolean {
	const decoded = decodeForValidation(value);
	if (decoded === null) return true;
	for (const candidate of [value, decoded]) {
		if (candidate.includes("\0") || candidate.includes("\\") || candidate.startsWith("/")) return true;
		if (!allowSlash && candidate.includes("/")) return true;
		if (candidate.split("/").includes("..")) return true;
	}
	return false;
}

function buildGitSource(args: { repo: string; host: string; path: string; ref?: string }): GitSource | null {
	if (args.path.startsWith("/")) return null;
	const normalizedPath = args.path.replace(/\.git$/, "").replace(/^\/+/, "");
	if (!args.host || !normalizedPath || normalizedPath.split("/").length < 2) return null;
	if (hasUnsafeGitInstallPart(args.host, false) || hasUnsafeGitInstallPart(normalizedPath, true)) return null;
	return {
		type: "git",
		repo: args.repo,
		host: args.host,
		path: normalizedPath,
		ref: args.ref,
		pinned: Boolean(args.ref),
	};
}

/**
 * 解析 git source。
 *
 * 带 `git:` 前缀时接受简写；没有前缀时只接受显式协议 URL，避免把本地路径误判成仓库。
 */
export function parseGitUrl(source: string): GitSource | null {
	const trimmed = source.trim();
	const hasGitPrefix = trimmed.startsWith("git:");
	const url = hasGitPrefix ? trimmed.slice(4).trim() : trimmed;
	if (!hasGitPrefix && !/^(https?|ssh|git):\/\//i.test(url)) return null;

	const split = splitRef(url);
	let host = "";
	let path = "";
	const repoWithoutRef = split.repo;

	const scpLikeMatch = repoWithoutRef.match(/^git@([^:]+):(.+)$/);
	if (scpLikeMatch) {
		host = scpLikeMatch[1] ?? "";
		path = scpLikeMatch[2] ?? "";
	} else if (/^(https?|ssh|git):\/\//i.test(repoWithoutRef)) {
		try {
			const parsed = new URL(repoWithoutRef);
			host = parsed.hostname;
			path = parsed.pathname.replace(/^\/+/, "");
		} catch {
			return null;
		}
	} else {
		const slashIndex = repoWithoutRef.indexOf("/");
		if (slashIndex < 0) return null;
		host = repoWithoutRef.slice(0, slashIndex);
		path = repoWithoutRef.slice(slashIndex + 1);
		if (!host.includes(".") && host !== "localhost") return null;
	}

	const hasProtocol = /^(https?|ssh|git):\/\//i.test(repoWithoutRef) || repoWithoutRef.startsWith("git@");
	const repo = hasProtocol ? repoWithoutRef : `https://${repoWithoutRef}`;
	return buildGitSource({ repo, host, path, ref: split.ref });
}
