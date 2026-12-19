// Keep host-specific details out of SKILL.md. A custom label can span tools.
export function currentSession(env = process.env) {
  const override = env.NEXTBOARD_SESSION?.trim();
  if (override) return override;

  const codex = env.CODEX_THREAD_ID?.trim() || env.CODEX_SESSION_ID?.trim();
  const claude = env.CLAUDE_CODE_SESSION_ID?.trim() || env.CLAUDE_SESSION_ID?.trim();
  // Nested tools can inherit an unrelated parent session. Do not guess.
  if (codex && claude && codex !== claude) return '';
  return codex || claude || '';
}
