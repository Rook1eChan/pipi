#!/usr/bin/env node

/** 从 src/providers/data/*.json 生成 src/models.generated.ts。 */

import {
	loadModelData,
	renderGeneratedSource,
	validateModelData,
	writeGeneratedSource,
} from "./model-data.ts";

const providers = loadModelData();
const errors = validateModelData(providers);
if (errors.length > 0) {
	console.error("Invalid model data:");
	for (const error of errors) console.error(`  ${error}`);
	process.exit(1);
}

writeGeneratedSource(renderGeneratedSource(providers));

const count = [...providers.values()].reduce((total, models) => total + models.length, 0);
console.log(`Generated ${providers.size} provider catalogs (${count} models) in src/models.generated.ts`);
