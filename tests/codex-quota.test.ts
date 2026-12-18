import { describe, it, expect } from 'vitest';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { parseCodexRateLimits, readCodexQuota } from '../packages/providers/src/codex-quota';

const line = (primary: number, secondary: number) =>
  JSON.stringify({
    type: 'event_msg',
    payload: {
      type: 'token_count',
      info: {},
      rate_limits: {
        primary: { used_percent: primary, window_minutes: 300, resets_at: 1797575615 },
        secondary: { used_percent: secondary, window_minutes: 10080, resets_at: 1798049721 },
      },
    },
  });

describe('Codex quota', () => {
  it('uses the latest rate_limits line and ignores other content', () => {
    const text = [
      line(10, 50),
      '{"type":"response_item","payload":{"text":"secret"}}',
      line(34, 60),
    ].join('\n');
    expect(parseCodexRateLimits(text)).toEqual({
      engine: 'codex',
      primary: { usedPercent: 34, windowMinutes: 300, resetsAt: 1797575615 },
      secondary: { usedPercent: 60, windowMinutes: 10080, resetsAt: 1798049721 },
    });
  });
  it('returns nothing when no quota was recorded', () => {
    expect(parseCodexRateLimits('{"type":"session_meta"}')).toBeUndefined();
  });
  it('reads only the rollout of the given thread and rejects unsafe ids', async () => {
    const home = await mkdtemp(path.join(tmpdir(), 'codex-home-'));
    const id = '01a28735-4aae-7ac2-88b7-4734e1f67553';
    const day = path.join(home, 'sessions', '2026', '12', '18');
    await mkdir(day, { recursive: true });
    await writeFile(path.join(day, `rollout-2026-12-18T10-32-26-${id}.jsonl`), line(34, 60));
    expect((await readCodexQuota(id, home))?.primary?.usedPercent).toBe(34);
    expect(await readCodexQuota('../../auth', home)).toBeUndefined();
    expect(await readCodexQuota('01a28735-0000-0000-0000-000000000000', home)).toBeUndefined();
    await rm(home, { recursive: true, force: true });
  });
});

import { claudeQuota, translateClaudeEvent } from '../packages/providers/src/index';
describe('Claude quota', () => {
  const info = {
    status: 'allowed_warning',
    rateLimitType: 'seven_day',
    utilization: 0.96,
    resetsAt: 1797591600,
    unifiedWindows: {
      five_hour: { utilization: 0.08, resetsAt: 1797574800, status: 'allowed' },
      seven_day: { utilization: 0.96, resetsAt: 1797591600, status: 'allowed_warning' },
    },
  };
  it('converts reported utilization windows to percent used', () => {
    expect(claudeQuota(info)).toEqual({
      engine: 'claude',
      primary: { usedPercent: 8, windowMinutes: 300, resetsAt: 1797574800 },
      secondary: { usedPercent: 96, windowMinutes: 10080, resetsAt: 1797591600 },
    });
  });
  it('still reports a limit error when rejected', () => {
    expect(
      translateClaudeEvent({
        type: 'rate_limit_event',
        rate_limit_info: { ...info, status: 'rejected' },
      }).map((e) => e.type),
    ).toEqual(['usage.quota', 'runtime.error']);
  });
  it('emits nothing when no utilization is reported', () => {
    expect(
      translateClaudeEvent({ type: 'rate_limit_event', rate_limit_info: { status: 'allowed' } }),
    ).toEqual([]);
  });
});
