#!/usr/bin/env node

/** 把公开包打成 tarball 到指定目录，供发布 workflow 作为 artifact 上传。 */

import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { packReleasePackages } from "./coding-agent-consumer.mjs";
import { getPublicWorkspacePackages } from "./release-packages.mjs";

const destination = resolve(process.argv[2] ?? ".artifacts/tarballs");
mkdirSync(destination, { recursive: true });

const tarballs = packReleasePackages(getPublicWorkspacePackages(), destination);
for (const [name, path] of tarballs) {
	console.log(`${name}: ${path}`);
}
