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
  executions: { permission: Execution['permission']; planning: boolean }[] = [];
  requests: { prompt: string; model?: string }[] = [];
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
    this.executions.push({ permission: o.permission, planning: !!o.schema });
    this.requests.push({ prompt: o.prompt, model: o.model });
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
        permission: 'workspace-write',
      });
      const run = response.json();
      await delay(350);
      expect(provider.calls).toBe(0);
      await request('POST', `/api/runs/${run.id}/approval`, { approved: true });
      await waitFor(() => ctx.store.get<Run>('runs', run.id)?.status === 'completed');
      const saved = ctx.store.get<Run>('runs', run.id)!;
      expect(saved.tasks).toHaveLength(4);
      expect(provider.calls).toBe(4);
      expect(provider.peak).toBe(1);
      expect(
        ctx.store.events(0, run.id).filter((e) => e.type === 'agent.message').length,
      ).toBeGreaterThan(0);
      const calls = provider.calls;
      await request('GET', '/api/events?runId=' + run.id);
      expect(provider.calls).toBe(calls);
      const question = (
        await request('POST', '/api/runs', {
          projectId: p.id,
          prompt: 'หน้าหลักมีอะไรบ้าง',
          permission: 'read-only',
        })
      ).json();
      expect(question.tasks).toHaveLength(1);
      expect(question.tasks[0].agentId).toBe('frontend');
      await request('POST', `/api/runs/${question.id}/approval`, { approved: true });
      await waitFor(() => ctx.store.get<Run>('runs', question.id)?.status === 'completed');
      expect(provider.calls).toBe(calls + 1);
      expect(provider.executions.at(-1)).toEqual({ permission: 'read-only', planning: false });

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

it('validates a chosen folder without registering it and handles cancellation', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'tjr-picker-'));
  let cancelled = false;
  let calls = 0;
  const ctx = await createApp({
    dataDir: path.join(dir, 'data'),
    chooseWorkspace: async () => {
      calls++;
      return cancelled ? null : dir;
    },
  });
  try {
    const response = await ctx.app.inject({
      method: 'POST',
      url: '/api/workspace/pick',
      headers,
      payload: {},
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ cancelled: false, name: path.basename(dir) });
    expect(ctx.store.projects).toHaveLength(0);
    cancelled = true;
    expect(
      (
        await ctx.app.inject({ method: 'POST', url: '/api/workspace/pick', headers, payload: {} })
      ).json(),
    ).toEqual({ cancelled: true });
    const before = calls;
    expect(
      (
        await ctx.app.inject({
          method: 'POST',
          url: '/api/workspace/pick',
          headers: { ...headers, origin: 'https://evil.example' },
          payload: {},
        })
      ).statusCode,
    ).toBe(403);
    expect(calls).toBe(before);
  } finally {
    await ctx.app.close();
    await rm(dir, { recursive: true, force: true });
  }
});

it('opens a native-selected directory directly and reuses its existing identity', async () => {
  const data = await mkdtemp(path.join(tmpdir(), 'tjr-open-data-'));
  const workspace = await mkdtemp(path.join(tmpdir(), 'tjr-open-workspace-'));
  let cancel = false;
  const ctx = await createApp({
    dataDir: data,
    chooseWorkspace: async () => (cancel ? null : workspace),
  });
  try {
    const open = () =>
      ctx.app.inject({ method: 'POST', url: '/api/projects/open', headers, payload: {} });
    const first = await open();
    expect(first.statusCode).toBe(200);
    const project = first.json().project;
    expect(project.name).toBe(path.basename(workspace));
    expect(ctx.store.projects).toHaveLength(1);
    ctx.store.put('projects', project.id, {
      ...project,
      name: 'My existing name',
      memory: 'Keep context',
      archived: true,
    });
    const reused = (await open()).json().project;
    expect(reused).toMatchObject({
      id: project.id,
      name: 'My existing name',
      memory: 'Keep context',
      archived: false,
    });
    expect(ctx.store.projects).toHaveLength(1);
    cancel = true;
    expect((await open()).json()).toEqual({ cancelled: true });
    expect(ctx.store.projects).toHaveLength(1);
  } finally {
    await ctx.app.close();
    await rm(data, { recursive: true, force: true });
    await rm(workspace, { recursive: true, force: true });
  }
});

it('grants write access only after explicit run approval, without changing agents or carrying it into retries', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'tjr-run-grant-'));
  const provider = new TestProvider();
  const ctx = await createApp({
    dataDir: path.join(dir, 'data'),
    projectsDir: path.join(dir, 'projects'),
    provider,
  });
  const approve = (id: string, grantWorkspaceWrite: boolean) =>
    ctx.app.inject({
      method: 'POST',
      url: `/api/runs/${id}/approval`,
      headers,
      payload: { approved: true, grantWorkspaceWrite },
    });
  try {
    const project = (
      await ctx.app.inject({
        method: 'POST',
        url: '/api/projects',
        headers,
        payload: { name: 'Scoped grant', create: true },
      })
    ).json();
    const originalAgents = ctx.store.agents;
    const run = ctx.orchestrator.create(project, 'Implement and verify', 'workspace-write', []);
    await delay(350);
    expect(provider.calls).toBe(0);
    expect((await approve(run.id, true)).statusCode).toBe(200);
    await waitFor(() => ctx.store.get<Run>('runs', run.id)?.status === 'completed');
    expect(provider.executions.map((e) => e.permission)).toEqual([
      'read-only',
      'workspace-write',
      'workspace-write',
      'read-only',
    ]);
    expect(ctx.store.agents).toEqual(originalAgents);
    expect(
      ctx.store.events(0, run.id).find((e) => e.type === 'approval.resolved')?.payload.writeGrant,
    ).toMatchObject({ agentIds: expect.arrayContaining(['backend', 'qa']) });
    const plain = ctx.orchestrator.create(
      project,
      'Legacy approval without write grant',
      'workspace-write',
      ['qa'],
    );
    await approve(plain.id, false);
    await waitFor(() => ctx.store.get<Run>('runs', plain.id)?.status === 'completed');
    expect(provider.executions.at(-1)?.permission).toBe('read-only');
    const readOnly = ctx.orchestrator.create(project, 'Read only', 'read-only', ['qa']);
    expect((await approve(readOnly.id, true)).statusCode).toBe(400);
    expect(ctx.store.get<Run>('runs', readOnly.id)?.status).toBe('waiting_approval');
    ctx.orchestrator.approve(readOnly.id, false);
    provider.fail = true;
    const failed = ctx.orchestrator.create(project, 'Try scoped change', 'workspace-write', ['qa']);
    await approve(failed.id, true);
    await waitFor(() => ctx.store.get<Run>('runs', failed.id)?.status === 'failed');
    ctx.orchestrator.retry(failed.id, failed.tasks[0].id);
    expect(ctx.store.get<Run>('runs', failed.id)?.writeGrant).toBeUndefined();
    provider.fail = false;
    await approve(failed.id, false);
    await waitFor(() => ctx.store.get<Run>('runs', failed.id)?.status === 'completed');
    expect(provider.executions.at(-1)?.permission).toBe('read-only');
    expect(ctx.store.agents).toEqual(originalAgents);
  } finally {
    await ctx.app.close();
    await rm(dir, { recursive: true, force: true });
  }
});

it('runs on the engine the user selected and never falls back to another engine', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'tjr-engine-'));
  const codex = new TestProvider();
  const claude = new TestProvider();
  const ctx = await createApp({
    dataDir: path.join(dir, 'data'),
    projectsDir: path.join(dir, 'projects'),
    provider: codex,
    claudeProvider: claude,
  });
  const request = (method: any, url: string, payload?: any) =>
    ctx.app.inject({ method, url, headers, payload });
  try {
    const p = (await request('POST', '/api/projects', { name: 'Engines', create: true })).json();
    const run = (
      await request('POST', '/api/runs', {
        projectId: p.id,
        prompt: 'หน้าหลักมีอะไรบ้าง',
        permission: 'read-only',
        engine: 'claude',
      })
    ).json();
    expect(run.engine).toBe('claude');
    await request('POST', `/api/runs/${run.id}/approval`, { approved: true });
    await waitFor(() => ctx.store.get<Run>('runs', run.id)?.status === 'completed');
    expect(claude.calls).toBe(1);
    expect(codex.calls).toBe(0);
    expect(ctx.store.events(0, run.id).find((e) => e.type === 'command.completed')?.source).toBe(
      'claude',
    );
    expect(
      (await request('POST', '/api/runs', { projectId: p.id, prompt: 'x', engine: 'gemini' }))
        .statusCode,
    ).toBeGreaterThanOrEqual(400);
  } finally {
    await ctx.app.close();
    await rm(dir, { recursive: true, force: true });
  }
});

it('answers quick questions lightly and adds an opt-in QA review after code changes', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'tjr-quick-'));
  const codex = new TestProvider();
  const claude = new TestProvider();
  const ctx = await createApp({
    dataDir: path.join(dir, 'data'),
    projectsDir: path.join(dir, 'projects'),
    provider: codex,
    claudeProvider: claude,
  });
  const request = (method: any, url: string, payload?: any) =>
    ctx.app.inject({ method, url, headers, payload });
  try {
    const p = (await request('POST', '/api/projects', { name: 'Quick', create: true })).json();
    const question = (
      await request('POST', '/api/runs', {
        projectId: p.id,
        prompt: 'ชื่อแอพชื่ออะไร',
        engine: 'claude',
        lightModel: true,
      })
    ).json();
    expect(question.mode).toBe('manual');
    expect(question.tasks).toHaveLength(1);
    await request('POST', `/api/runs/${question.id}/approval`, { approved: true });
    await waitFor(() => ctx.store.get<Run>('runs', question.id)?.status === 'completed');
    expect(claude.requests[0].model).toBe('haiku');
    expect(claude.requests[0].prompt).toContain('QUESTION:\nชื่อแอพชื่ออะไร');
    expect(claude.requests[0].prompt).not.toContain('EXECUTION POLICY');

    const small = (
      await request('POST', '/api/runs', {
        projectId: p.id,
        prompt: 'เปลี่ยนสีปุ่ม',
        permission: 'workspace-write',
      })
    ).json();
    expect(small.tasks.map((t: any) => t.agentId)).toEqual(['frontend']);
    const feature = (
      await request('POST', '/api/runs', {
        projectId: p.id,
        prompt: 'เพิ่มระบบค้นหารถ',
        permission: 'workspace-write',
        qaReview: false,
      })
    ).json();
    expect(feature.tasks[0].agentId).toBe('master');
    expect(feature.qaReview).toBe(true);
    const apiFeature = (
      await request('POST', '/api/runs', {
        projectId: p.id,
        prompt: 'เพิ่ม API เช่ารถ',
        permission: 'workspace-write',
        agentIds: ['backend'],
      })
    ).json();
    expect(apiFeature.tasks.map((task: any) => task.agentId)).toEqual([
      'backend',
      'reviewer',
      'security',
      'qa',
    ]);
    await request('POST', `/api/runs/${apiFeature.id}/approval`, { approved: false });

    await request('POST', `/api/runs/${feature.id}/approval`, { approved: false });

    const reviewed = (
      await request('POST', '/api/runs', {
        projectId: p.id,
        prompt: 'ปรับสีปุ่ม',
        permission: 'workspace-write',
        qaReview: true,
      })
    ).json();
    expect(reviewed.tasks.map((t: any) => t.agentId)).toEqual(['frontend', 'qa']);
    expect(reviewed.tasks[1].dependencies).toEqual([reviewed.tasks[0].id]);
    await request('POST', `/api/runs/${small.id}/approval`, { approved: false });
    await request('POST', `/api/runs/${reviewed.id}/approval`, {
      approved: true,
      grantWorkspaceWrite: true,
    });
    await waitFor(() => ctx.store.get<Run>('runs', reviewed.id)?.status === 'completed');
    expect(codex.requests).toHaveLength(2);
    expect(codex.requests[0].prompt).toContain('EXECUTION POLICY');
    expect(codex.requests[1].prompt).toContain('Independently verify');
  } finally {
    await ctx.app.close();
    await rm(dir, { recursive: true, force: true });
  }
});

it('protects LAN routes and preserves host/origin checks', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'tjr-lan-'));
  const ctx = await createApp({
    dataDir: dir,
    provider: new TestProvider(),
    lanAccess: { hosts: ['192.168.1.20'], password: 'test-only-password' },
  });
  const authorization = 'Basic ' + Buffer.from('studio:test-only-password').toString('base64');
  try {
    expect(
      (await ctx.app.inject({ url: '/api/health', headers: { host: '192.168.1.20:4317' } }))
        .statusCode,
    ).toBe(401);
    expect(
      (
        await ctx.app.inject({
          url: '/api/health',
          headers: { host: '192.168.1.20:4317', authorization },
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (
        await ctx.app.inject({
          url: '/api/health',
          headers: { host: 'evil.example', authorization },
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (
        await ctx.app.inject({
          url: '/api/health',
          headers: { host: '192.168.1.20:4317', origin: 'http://evil.example', authorization },
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (
        await ctx.app.inject({
          url: '/api/health',
          headers: { host: '192.168.1.20:4317', origin: 'http://192.168.1.20:4317', authorization },
        })
      ).statusCode,
    ).toBe(200);
  } finally {
    await ctx.app.close();
    await rm(dir, { recursive: true, force: true });
  }
});
