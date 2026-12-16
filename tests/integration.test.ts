import { describe, it, expect } from 'vitest';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createApp } from '../apps/server/src/app';
import type { Provider, Execution } from '../packages/providers/src/index';
import type { Run } from '../packages/shared/src/types';
const headers = { host: '127.0.0.1:4317', 'x-studio-request': '1' };
const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));
// Test-only deterministic adapter. Never used by the application or cited as real engine evidence.
class TestProvider implements Provider {
  calls = 0;
  active = 0;
  peak = 0;
  fail = false;
  wait = false;
  async status() {
    return {
      connected: true,
      authenticated: true,
      version: 'test-only',
      message: 'test fixture',
      capabilities: {},
    };
  }
  async execute(o: Execution) {
    this.calls++;
    this.active++;
    this.peak = Math.max(this.peak, this.active);
    try {
      if (this.wait) {
        await new Promise<void>((resolve, reject) => {
          o.signal.addEventListener('abort', () => reject(new Error('Cancelled')), { once: true });
          setTimeout(resolve, 1000);
        });
      } else await delay(30);
      if (this.fail) throw new Error('fixture failure');
      o.onEvent('command.completed', {
        command: 'fixture command',
        exitCode: 0,
        output: 'fixture',
      });
      return {
        output: o.schema
          ? JSON.stringify({
              tasks: [
                {
                  id: 'one',
                  agentId: 'backend',
                  title: 'Backend task',
                  instructions: 'Do work',
                  dependencies: [],
                },
                {
                  id: 'two',
                  agentId: 'qa',
                  title: 'Verify work',
                  instructions: 'Check work',
                  dependencies: ['one'],
                },
              ],
            })
          : 'completed fixture task',
        threadId: 'fixture-session',
      };
    } finally {
      this.active--;
    }
  }
}
async function waitFor(fn: () => boolean) {
  const start = Date.now();
  while (!fn()) {
    if (Date.now() - start > 8000) throw new Error('Timed out');
    await delay(40);
  }
}
describe('local API and scheduler', () => {
  it('requires approval, executes a validated plan and records genuine scheduler handoffs', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'tjr-api-'));
    const provider = new TestProvider();
    const ctx = await createApp({
      dataDir: path.join(dir, 'data'),
      projectsDir: path.join(dir, 'projects'),
      provider,
    });
    const request = (method: any, url: string, payload?: any) =>
      ctx.app.inject({ method, url, headers, payload });
    try {
      let response = await request('POST', '/api/projects', { name: 'Sample', create: true });
      expect(response.statusCode).toBe(200);
      const p = response.json();
      response = await request('POST', '/api/runs', {
        projectId: p.id,
        prompt: 'Build and verify a feature',
        permission: 'read-only',
      });
      const run = response.json();
      await delay(350);
      expect(provider.calls).toBe(0);
      await request('POST', `/api/runs/${run.id}/approval`, { approved: true });
      await waitFor(() => ctx.store.get<Run>('runs', run.id)?.status === 'completed');
      const saved = ctx.store.get<Run>('runs', run.id)!;
      expect(saved.tasks).toHaveLength(3);
      expect(provider.calls).toBe(3);
      expect(provider.peak).toBe(1);
      expect(
        ctx.store.events(0, run.id).filter((e) => e.type === 'agent.message').length,
      ).toBeGreaterThan(0);
      const calls = provider.calls;
      await request('GET', '/api/events?runId=' + run.id);
      expect(provider.calls).toBe(calls);
      await writeFile(path.join(p.path, 'hello.ts'), 'export const answer=42;');
      expect(
        (await request('GET', `/api/projects/${p.id}/file?path=hello.ts`)).json().content,
      ).toContain('42');
      expect(
        (await request('GET', `/api/projects/${p.id}/file?path=..%2Foutside`)).statusCode,
      ).toBe(400);
      expect(
        (
          await ctx.app.inject({
            method: 'POST',
            url: '/api/projects',
            headers: { host: '127.0.0.1:4317', origin: 'https://evil.example' },
            payload: { name: 'x', create: true },
          })
        ).statusCode,
      ).toBe(403);
      expect(
        (
          await ctx.app.inject({
            method: 'GET',
            url: '/api/state',
            headers: { host: 'evil.example' },
          })
        ).statusCode,
      ).toBe(403);
    } finally {
      await ctx.app.close();
      await rm(dir, { recursive: true, force: true });
    }
  });
  it('cancels running processes and never overwrites cancellation with completion', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'tjr-cancel-'));
    const provider = new TestProvider();
    provider.wait = true;
    const ctx = await createApp({
      dataDir: path.join(dir, 'data'),
      projectsDir: path.join(dir, 'projects'),
      provider,
    });
    try {
      const p = (
        await ctx.app.inject({
          method: 'POST',
          url: '/api/projects',
          headers,
          payload: { name: 'Cancel test', create: true },
        })
      ).json();
      const run = ctx.orchestrator.create(p, 'Inspect project', 'read-only', ['qa']);
      ctx.orchestrator.approve(run.id, true);
      await waitFor(() => provider.active === 1);
      ctx.orchestrator.cancel(run.id);
      await waitFor(() => provider.active === 0);
      expect(ctx.store.get<Run>('runs', run.id)?.status).toBe('cancelled');
      expect(ctx.store.get<Run>('runs', run.id)?.tasks[0].status).toBe('cancelled');
    } finally {
      await ctx.app.close();
      await rm(dir, { recursive: true, force: true });
    }
  });
  it('pauses the queue and bounds retries with fresh approval', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'tjr-retry-'));
    const provider = new TestProvider();
    provider.fail = true;
    const ctx = await createApp({
      dataDir: path.join(dir, 'data'),
      projectsDir: path.join(dir, 'projects'),
      provider,
    });
    try {
      const p = (
        await ctx.app.inject({
          method: 'POST',
          url: '/api/projects',
          headers,
          payload: { name: 'Retries', create: true },
        })
      ).json();
      ctx.store.put('settings', 'global', {
        ...ctx.store.settings,
        queuePaused: true,
        maxRetries: 0,
      });
      const run = ctx.orchestrator.create(p, 'Inspect', 'read-only', ['qa']);
      ctx.orchestrator.approve(run.id, true);
      await delay(400);
      expect(provider.calls).toBe(0);
      ctx.store.put('settings', 'global', { ...ctx.store.settings, queuePaused: false });
      await waitFor(() => ctx.store.get<Run>('runs', run.id)?.status === 'failed');
      expect(() => ctx.orchestrator.retry(run.id, run.tasks[0].id)).toThrow('Retry limit');
      ctx.store.put('settings', 'global', { ...ctx.store.settings, maxRetries: 1 });
      ctx.orchestrator.retry(run.id, run.tasks[0].id);
      expect(ctx.store.get<Run>('runs', run.id)?.status).toBe('waiting_approval');
      await delay(400);
      expect(provider.calls).toBe(1);
    } finally {
      await ctx.app.close();
      await rm(dir, { recursive: true, force: true });
    }
  });
});
it('honors the global concurrency limit across distinct projects', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'tjr-parallel-'));
  const provider = new TestProvider();
  provider.wait = true;
  const ctx = await createApp({
    dataDir: path.join(dir, 'data'),
    projectsDir: path.join(dir, 'projects'),
    provider,
  });
  try {
    ctx.store.put('settings', 'global', { ...ctx.store.settings, maxConcurrent: 2 });
    const projects = [];
    for (let i = 0; i < 3; i++)
      projects.push(
        (
          await ctx.app.inject({
            method: 'POST',
            url: '/api/projects',
            headers,
            payload: { name: 'Parallel ' + i, create: true },
          })
        ).json(),
      );
    const runs = projects.map((p) =>
      ctx.orchestrator.create(p, 'Inspect project', 'read-only', ['qa']),
    );
    for (const run of runs) ctx.orchestrator.approve(run.id, true);
    await waitFor(() => provider.active === 2);
    expect(provider.peak).toBe(2);
    await waitFor(() =>
      runs.every((r) => ctx.store.get<Run>('runs', r.id)?.status === 'completed'),
    );
    expect(provider.peak).toBe(2);
  } finally {
    await ctx.app.close();
    await rm(dir, { recursive: true, force: true });
  }
});
