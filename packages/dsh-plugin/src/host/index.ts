import type { Context } from '@deepseek-ai/cordis';
import type {} from '@deepseek-ai/dsh-host-webserver';
import type {} from '@deepseek-ai/dsh-system-prompt';
import type {} from '@deepseek-ai/dsh-tools';
import { registerKnowfitSystemPrompt } from './prompt.js';
import { registerKnowfitHttpRoutes } from './routes.js';
import { registerKnowfitTools } from './tools.js';

export const name = 'knowfit';
export const inject = ['tools', 'systemPrompt'];

export function apply(ctx: Context): void {
  ctx.effect(() => registerKnowfitTools(ctx), 'knowfit:tools');
  ctx.effect(() => registerKnowfitSystemPrompt(ctx), 'knowfit:system-prompt');
  ctx.inject(['webServer'], (webCtx) => {
    webCtx.effect(() => registerKnowfitHttpRoutes(webCtx), 'knowfit:http-routes');
  });
}

export {
  KNOWFIT_PROMPT_SECTION_NAME,
  KNOWFIT_PROMPT_SECTION_ORDER,
  KNOWFIT_SYSTEM_PROMPT_TEXT,
  registerKnowfitSystemPrompt,
} from './prompt.js';
export { createKnowfitHttpHandler, registerKnowfitHttpRoutes } from './routes.js';
export {
  getSettingsSnapshot,
  maskSecretToken,
  readPersistedSettings,
  resolveEffectiveDataDir,
  resolveEffectiveMcpConfig,
  resolveSettingsFilePath,
  testMcpConnectivity,
  updateSettings,
  writePersistedSettings,
  type HostSettingsOptions,
  type PersistedPluginSettings,
} from './settings.js';
export { createKnowfitTools, registerKnowfitTools } from './tools.js';
