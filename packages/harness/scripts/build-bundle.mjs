#!/usr/bin/env node
/** 将 CLI 与 RPC 入口打成发布用 bundle。 */

import { chmodSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { build } from "esbuild";

mkdirSync("dist/bundle", { recursive: true });

await build({
	entryPoints: ["src/cli.ts", "src/rpc-entry.ts"],
	outdir: "dist/bundle",
	bundle: true,
	platform: "node",
	format: "esm",
	target: "node22",
	sourcemap: true,
	packages: "external",
	logLevel: "info",
});

for (const entry of ["cli.js", "rpc-entry.js"]) {
	chmodSync(join("dist/bundle", entry), 0o755);
}
