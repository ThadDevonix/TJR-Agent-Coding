import { readdir, readFile, realpath } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';

export interface QuotaWindow {
  usedPercent: number;
  windowMinutes: number;
  resetsAt: number; // unix seconds
}
export interface CodexQuota {
  engine: 'codex';
  primary?: QuotaWindow;
  secondary?: QuotaWindow;
}

const window = (w: any): QuotaWindow | undefined =>
  w && typeof w.used_percent === 'number' && typeof w.window_minutes === 'number'
    ? {
        usedPercent: w.used_percent,
        windowMinutes: w.window_minutes,
        resetsAt: typeof w.resets_at === 'number' ? w.resets_at : 0,
      }
    : undefined;

/** Extracts only the latest rate_limits from a Codex rollout JSONL; all other content is ignored. */
export function parseCodexRateLimits(jsonl: string): CodexQuota | undefined {
  const lines = jsonl.split('\n');
  for (let i = lines.length - 1; i >= 0; i--) {
    if (!lines[i].includes('"rate_limits"')) continue;
    try {
      const limits = JSON.parse(lines[i])?.payload?.rate_limits;
      const quota: CodexQuota = {
        engine: 'codex',
        primary: window(limits?.primary),
        secondary: window(limits?.secondary),
      };
      if (quota.primary || quota.secondary) return quota;
    } catch {}
  }
  return undefined;
}

/**
 * Reads the account quota Codex itself recorded for one session (read-only).
 * Only the rollout file of the given thread under <CODEX_HOME>/sessions is opened;
 * never auth or config files.
 */
export async function readCodexQuota(
  threadId: string | undefined,
  home = process.env.CODEX_HOME || path.join(homedir(), '.codex'),
): Promise<CodexQuota | undefined> {
  if (!threadId || !/^[0-9a-f-]{16,64}$/i.test(threadId)) return undefined;
  const root = await realpath(path.join(home, 'sessions')).catch(() => undefined);
  if (!root) return undefined;
  const recentDirs = async (dir: string) =>
    (await readdir(dir).catch(() => [] as string[]))
      .filter((n) => /^\d+$/.test(n))
      .sort((a, b) => Number(b) - Number(a))
      .slice(0, 2)
      .map((n) => path.join(dir, n));
  // Newest year/month/day folders first; a session started today or just before midnight.
  for (const year of await recentDirs(root))
    for (const month of await recentDirs(year))
      for (const day of await recentDirs(month)) {
        const name = (await readdir(day).catch(() => [] as string[])).find(
          (n) => n.startsWith('rollout-') && n.endsWith(`-${threadId}.jsonl`),
        );
        if (!name) continue;
        const file = await realpath(path.join(day, name)).catch(() => undefined);
        if (!file || !file.startsWith(root + path.sep)) return undefined;
        return parseCodexRateLimits(await readFile(file, 'utf8'));
      }
  return undefined;
}
