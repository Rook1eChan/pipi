import type { Provider } from "../models.ts";
import { deepseekProvider } from "./deepseek.ts";
import { openaiProvider } from "./openai.ts";

/** 随版本发布的内置 provider，每次调用返回新实例。 */
export function builtinProviders(): Provider[] {
	return [openaiProvider(), deepseekProvider()];
}
