export interface TokenTotals {
  input: number;
  output: number;
  cached: number;
  total: number;
  reports: number;
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);

/**
 * Sums token counts exactly as reported by the engines; nothing is estimated.
 * Codex: input_tokens already includes cached_input_tokens.
 * Claude: input_tokens excludes cache_creation_input_tokens and cache_read_input_tokens.
 */
export function sumTokenUsage(usages: unknown[]): TokenTotals {
  const t: TokenTotals = { input: 0, output: 0, cached: 0, total: 0, reports: 0 };
  for (const u of usages) {
    if (!u || typeof u !== 'object') continue;
    const r = u as Record<string, unknown>;
    const input =
      num(r.input_tokens) + num(r.cache_creation_input_tokens) + num(r.cache_read_input_tokens);
    const output = num(r.output_tokens);
    if (!input && !output) continue;
    t.input += input;
    t.output += output;
    t.cached += num(r.cached_input_tokens) + num(r.cache_read_input_tokens);
    t.reports++;
  }
  t.total = t.input + t.output;
  return t;
}
