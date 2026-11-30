import { getAgentDir } from "../config.ts";
import { ModelRuntime } from "../model-runtime/runtime.ts";
import { ResourceLoader } from "../resources/loader.ts";
import { DefaultPackageManager } from "../resources/package-manager.ts";
import { collectSettingsDiagnostics } from "../settings/diagnostics.ts";
import { SettingsManager } from "../settings/manager.ts";
import { toResourceSettings } from "../settings/resource-settings.ts";
import { resolvePath } from "../utils/paths.ts";
import type { AgentSessionServices, CreateAgentSessionServicesOptions } from "./types.ts";

/**
 * 在createAgentSession之前，先组建基础设施：settings、model runtime、resource loader
 * 切换会话或项目时要重建
 */
export async function createAgentSessionServices(
	options: CreateAgentSessionServicesOptions,
): Promise<AgentSessionServices> {
	const projectDir = resolvePath(options.projectDir);
	const agentDir = resolvePath(options.agentDir ?? getAgentDir());
	const settingsManager = options.settingsManager ?? SettingsManager.create(projectDir, agentDir);
	const modelRuntime = options.modelRuntime ?? (await ModelRuntime.create({ agentDir }));
	const packageManager = new DefaultPackageManager({ cwd: projectDir, agentDir, settingsManager });

	// 复用或新建loader
	const resourceLoader =
		options.resourceLoader ??
		new ResourceLoader({
			...(options.resourceLoaderOptions ?? {}),
			projectDir,
			agentDir,
			settings: toResourceSettings(settingsManager),
			packageProvider: packageManager,
		});
	await resourceLoader.reload();

	const diagnostics = collectSettingsDiagnostics(settingsManager);
	const runtimeError = modelRuntime instanceof ModelRuntime ? modelRuntime.getError() : undefined;
	if (runtimeError) diagnostics.push({ type: "error", message: runtimeError });

	return {
		projectDir,
		agentDir,
		settingsManager,
		modelRuntime,
		resourceLoader,
		packageManager,
		diagnostics,
	};
}
