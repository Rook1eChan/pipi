#!/usr/bin/env node

/** 校验模型数据，并确认生成文件与数据一致。 */

import {
	loadModelData,
	readGeneratedSource,
	renderGeneratedSource,
	validateModelData,
} from "./model-data.ts";

const providers = loadModelData();
const errors = validateModelData(providers);

if (errors.length === 0) {
	const expected = renderGeneratedSource(providers);
	if (readGeneratedSource() !== expected) {
		errors.push("src/models.generated.ts is out of date; run npm run generate:models");
	}
}

if (errors.length > 0) {
	console.error("Model data check failed:");
	for (const error of errors) console.error(`  ${error}`);
	process.exit(1);
}

const count = [...providers.values()].reduce((total, models) => total + models.length, 0);
console.log(`Model data is valid (${providers.size} providers, ${count} models).`);
