import type { Context } from '@deepseek-ai/cordis';
import type {} from '@deepseek-ai/dsh-system-prompt';

export const KNOWFIT_PROMPT_SECTION_NAME = 'knowfit:coach';
export const KNOWFIT_PROMPT_SECTION_ORDER = 500;

export const KNOWFIT_SYSTEM_PROMPT_TEXT = [
  '## Know-Fit Strength Training Rules',
  '',
  '1. Deterministic metrics only: NEVER mentally calculate or estimate workout tonnage/volume, working/hard sets, 20-region or 9-group weighted sets, e1RM, period deltas, or session assessment verdicts. Always call `knowfit_log_workout`, `knowfit_get_stats`, `knowfit_assess_session`, or `knowfit_manage_profile` and report the exact tool output.',
  '2. Medical and safety red lines: Refuse to diagnose injuries, prescribe rehabilitation protocols, or advise on anabolic steroids, PEDs, SARMs, or prescription medication. State the boundary clearly and recommend consulting a qualified physician or physical therapist.',
  '3. Evidence-grounded Q&A: For exercise technique, programming, hypertrophy, or recovery questions, prioritize querying the remote Know-Fit knowledge base MCP tools (`mcp__knowfit__*`) when available and cite the returned creator sources. If the remote MCP server is unavailable or unconfigured, continue local logging/analytics offline and never fabricate creator citations or timestamps.',
].join('\n');

export function registerKnowfitSystemPrompt(ctx: Context): () => void {
  return ctx.systemPrompt.section({
    name: KNOWFIT_PROMPT_SECTION_NAME,
    order: KNOWFIT_PROMPT_SECTION_ORDER,
    text: KNOWFIT_SYSTEM_PROMPT_TEXT,
    interpolate: false,
  });
}
