import { it, expect } from 'vitest';
import { mkdtemp, mkdir, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createApp } from '../apps/server/src/app';
import type { MobileExecutor, MobileJob } from '../apps/server/src/mobile-tests';
const headers = {
  host: '127.0.0.1:4317',
  'x-studio-request': '1',
  'content-type': 'application/json',
};
const uuid = 'BFBC177E-0820-4D9B-916D-A6B26C005648';
async function fixture(execute: MobileExecutor) {
  const dir = await realpath(await mkdtemp(path.join(os.tmpdir(), 'mobile-tests-')));
  const root = path.join(dir, 'project');
  await mkdir(root);
  const ctx = await createApp({ dataDir: path.join(dir, 'data'), mobileExecutor: execute });
  ctx.store.put('projects', 'p', {
    id: 'p',
    name: 'Test',
    path: root,
    archived: false,
    memory: '',
    createdAt: new Date().toISOString(),
  });
  const post = (url: string, payload: unknown) =>
    ctx.app.inject({ method: 'POST', url, headers, payload: JSON.stringify(payload) });
  const list = async () =>
    (await ctx.app.inject({ url: '/api/mobile-tests?projectId=p', headers })).json<MobileJob[]>();
  const wait = async (id: string) => {
    for (let i = 0; i < 100; i++) {
      const job = (await list()).find((j) => j.id === id)!;
      if (!['working', 'waiting_approval'].includes(job.status)) return job;
      await new Promise((r) => setTimeout(r, 10));
    }
    throw new Error('timeout');
  };
  return {
    ...ctx,
    root,
    dir,
    post,
    list,
    wait,
    close: async () => {
      await ctx.app.close();
      await rm(dir, { recursive: true, force: true });
    },
  };
}
it('requires separate approval, executes a fixed command and refuses replay', async () => {
  let calls = 0;
  const f = await fixture(async (command, args, _cwd, _signal, onOutput) => {
    calls++;
    expect(command).toBe('/usr/bin/xcrun');
    expect(args).toEqual(['simctl', 'list', 'devices', 'available', '--json']);
    onOutput('{"devices":{}}');
    return Buffer.alloc(0);
  });
  try {
    const job = (
      await f.post('/api/mobile-tests', { projectId: 'p', platform: 'ios', action: 'devices' })
    ).json<MobileJob>();
    expect(calls).toBe(0);
    expect(job.status).toBe('waiting_approval');
    await f.post(`/api/mobile-tests/${job.id}/approval`, { approved: true });
    expect((await f.wait(job.id)).status).toBe('completed');
    expect(calls).toBe(1);
    expect(
      (await f.post(`/api/mobile-tests/${job.id}/approval`, { approved: true })).statusCode,
    ).toBe(400);
    expect(f.store.all('mobile-tests')).toHaveLength(1);
  } finally {
    await f.close();
  }
});
it('captures actual PNG bytes and serves the artifact through protected routes', async () => {
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=',
    'base64',
  );
  const f = await fixture(async (_command, args) => {
    await writeFile(args.at(-1)!, png);
    return Buffer.alloc(0);
  });
  try {
    const job = (
      await f.post('/api/mobile-tests', {
        projectId: 'p',
        platform: 'ios',
        action: 'screenshot',
        device: uuid,
      })
    ).json<MobileJob>();
    await f.post(`/api/mobile-tests/${job.id}/approval`, { approved: true });
    expect((await f.wait(job.id)).screenshot).toBe(true);
    const artifact = await f.app.inject({ url: `/api/mobile-tests/${job.id}/screenshot`, headers });
    expect(artifact.headers['content-type']).toContain('image/png');
    expect(artifact.rawPayload).toEqual(png);
    expect(
      (
        await f.app.inject({
          url: `/api/mobile-tests/${job.id}/screenshot`,
          headers: { host: 'evil.example' },
        })
      ).statusCode,
    ).toBe(403);
  } finally {
    await f.close();
  }
});
it('rejects physical Android devices, missing native projects and path escapes', async () => {
  let calls = 0;
  const f = await fixture(async () => {
    calls++;
    return Buffer.alloc(0);
  });
  try {
    for (const request of [
      { platform: 'android', action: 'screenshot', device: 'physical-device' },
      { platform: 'ios', action: 'build', workspace: '../outside.xcworkspace', scheme: 'App' },
      { platform: 'ios', action: 'build', workspace: 'ios/Missing.xcworkspace', scheme: 'App' },
      { platform: 'ios', action: 'boot', device: '------------------------------------' },
    ])
      expect((await f.post('/api/mobile-tests', { projectId: 'p', ...request })).statusCode).toBe(
        400,
      );
    expect(calls).toBe(0);
  } finally {
    await f.close();
  }
});
it('reports command failure and never fabricates a screenshot', async () => {
  const f = await fixture(async () => {
    throw new Error('Simulator unavailable');
  });
  try {
    const job = (
      await f.post('/api/mobile-tests', {
        projectId: 'p',
        platform: 'ios',
        action: 'screenshot',
        device: uuid,
      })
    ).json<MobileJob>();
    await f.post(`/api/mobile-tests/${job.id}/approval`, { approved: true });
    const result = await f.wait(job.id);
    expect(result.status).toBe('failed');
    expect(result.output).toContain('Simulator unavailable');
    expect(result.screenshot).toBeUndefined();
  } finally {
    await f.close();
  }
});
it('cancels a running command and blocks concurrent native executions', async () => {
  const f = await fixture(
    async (_c, _a, _w, signal) =>
      new Promise((_resolve, reject) =>
        signal.addEventListener('abort', () => reject(new Error('Cancelled')), { once: true }),
      ),
  );
  try {
    const make = async () =>
      (
        await f.post('/api/mobile-tests', { projectId: 'p', platform: 'ios', action: 'devices' })
      ).json<MobileJob>();
    const first = await make();
    const second = await make();
    await f.post(`/api/mobile-tests/${first.id}/approval`, { approved: true });
    expect(
      (await f.post(`/api/mobile-tests/${second.id}/approval`, { approved: true })).statusCode,
    ).toBe(400);
    await f.post(`/api/mobile-tests/${first.id}/cancel`, {});
    expect((await f.wait(first.id)).status).toBe('cancelled');
  } finally {
    await f.close();
  }
});
it('revalidates the workspace before approval', async () => {
  let calls = 0;
  const f = await fixture(async () => {
    calls++;
    return Buffer.alloc(0);
  });
  try {
    const job = (
      await f.post('/api/mobile-tests', { projectId: 'p', platform: 'ios', action: 'devices' })
    ).json<MobileJob>();
    await rm(f.root, { recursive: true });
    await symlink(os.tmpdir(), f.root);
    expect(
      (await f.post(`/api/mobile-tests/${job.id}/approval`, { approved: true })).statusCode,
    ).toBe(400);
    expect(calls).toBe(0);
  } finally {
    await f.close();
  }
});

it('model proposals prepare native requests without executing and cannot change projects', async () => {
  let calls = 0;
  const f = await fixture(async () => {
    calls++;
    return Buffer.alloc(0);
  });
  try {
    const proposal = f.orchestrator.prepareMobileTest!;
    const job = (await proposal({
      projectId: 'p',
      platform: 'android',
      action: 'devices',
    })) as MobileJob;
    expect(job.status).toBe('waiting_approval');
    expect(calls).toBe(0);
    await expect(
      proposal({ projectId: 'other', platform: 'ios', action: 'devices' }),
    ).rejects.toThrow('Project unavailable');
    expect((await f.list()).length).toBe(1);
  } finally {
    await f.close();
  }
});

it('an Agent request reaches native approval without inheriting the Agent run approval', async () => {
  let calls = 0;
  const f = await fixture(async () => {
    calls++;
    return Buffer.alloc(0);
  });
  f.orchestrator.provider = {
    status: async () => ({
      connected: true,
      authenticated: true,
      version: 'fixture',
      message: 'fixture',
      capabilities: {},
    }),
    execute: async () => ({
      output:
        '<studio_mobile_test>{"projectId":"other","platform":"ios","action":"devices"}</studio_mobile_test>',
    }),
  };
  try {
    const run = f.orchestrator.create(
      f.store.get('projects', 'p')!,
      'เปลี่ยนสีปุ่ม',
      'workspace-write',
      ['frontend'],
    );
    f.orchestrator.approve(run.id, true, true);
    for (let i = 0; i < 100; i++) {
      if (f.store.get<{ status: string }>('runs', run.id)?.status === 'completed') break;
      await new Promise((r) => setTimeout(r, 10));
    }
    expect(f.store.get<{ status: string }>('runs', run.id)?.status).toBe('completed');
    const jobs = await f.list();
    expect(jobs).toHaveLength(1);
    expect(jobs[0].request.projectId).toBe('p');
    expect(jobs[0].status).toBe('waiting_approval');
    expect(calls).toBe(0);
  } finally {
    await f.close();
  }
});

it('launches Expo directly using a validated loopback port instead of openurl', async () => {
  const f = await fixture(async () => Buffer.alloc(0));
  try {
    const job = (
      await f.post('/api/mobile-tests', {
        projectId: 'p',
        platform: 'ios',
        action: 'launch',
        device: uuid,
        appId: 'com.example.App',
        expoPort: 8083,
      })
    ).json<MobileJob>();
    expect(job.args).toEqual([
      'simctl',
      'launch',
      '--terminate-running-process',
      uuid,
      'com.example.App',
      '--initialUrl',
      'http://127.0.0.1:8083/?__expo_disable_auto_launch=1',
    ]);
    expect(job.status).toBe('waiting_approval');
    expect(
      (
        await f.post('/api/mobile-tests', {
          projectId: 'p',
          platform: 'ios',
          action: 'launch',
          device: uuid,
          appId: 'com.example.App',
          expoPort: 80,
        })
      ).statusCode,
    ).toBe(400);
  } finally {
    await f.close();
  }
});
