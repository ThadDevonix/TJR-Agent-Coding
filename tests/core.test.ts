import { describe, it, expect } from 'vitest';
import { mkdtemp, mkdir, writeFile, symlink, rm, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  selectSmallTaskAgent,
  selectQuestionAgent,
  validatePlan,
} from '../packages/orchestrator/src/index';
import { scopedPath, redact, listFiles, within } from '../packages/security/src/index';
import { translateEvent } from '../packages/providers/src/index';
import { Store } from '../apps/server/src/store';
import { EventBus } from '../packages/event-system/src/index';
describe('security boundary', () => {
  it('blocks traversal, secrets and symlink escape', async () => {
    const root = await realpath(await mkdtemp(path.join(tmpdir(), 'tjr-sec-')));
    try {
      await mkdir(path.join(root, 'workspace'));
      await writeFile(path.join(root, 'outside.txt'), 'private');
      await writeFile(path.join(root, 'workspace', 'safe.ts'), 'ok');
      await symlink(path.join(root, 'outside.txt'), path.join(root, 'workspace', 'escape'));
      await expect(scopedPath(path.join(root, 'workspace'), '../outside.txt')).rejects.toThrow();
      await expect(scopedPath(path.join(root, 'workspace'), 'escape')).rejects.toThrow();
      await expect(scopedPath(path.join(root, 'workspace'), '.env')).rejects.toThrow();
      expect(await listFiles(path.join(root, 'workspace'))).toEqual(['safe.ts']);
      expect(within('/tmp/a', '/tmp/ab')).toBe(false);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
  it('redacts common credential formats', () => {
    expect(redact('api_key=superprivate sk-abcdefghijklmnop ghp_abcdefghijklmnopq')).not.toContain(
      'superprivate',
    );
    expect(redact('password=hello')).toContain('[REDACTED]');
  });
});
describe('planning', () => {
  const t = (id: string, deps: string[] = []) => ({
    id,
    agentId: 'backend',
    title: id,
    instructions: 'Implement a scoped change',
    dependencies: deps,
  });
  it('accepts a dependency DAG', () =>
    expect(validatePlan({ tasks: [t('a'), t('b', ['a'])] }, ['backend']).tasks).toHaveLength(2));
  it('rejects cycles, unknown roles, duplicates and missing dependencies', () => {
    for (const tasks of [[t('a', ['b']), t('b', ['a'])], [t('a'), t('a')], [t('a', ['missing'])]])
      expect(() => validatePlan({ tasks }, ['backend'])).toThrow();
    expect(() => validatePlan({ tasks: [t('a')] }, ['qa'])).toThrow();
  });
});
describe('runtime evidence', () => {
  it('keeps real exit codes and never exposes private reasoning', () => {
    expect(
      translateEvent({ type: 'item.completed', item: { type: 'reasoning', text: 'private' } }),
    ).toEqual([]);
    expect(
      translateEvent({
        type: 'item.completed',
        item: {
          type: 'command_execution',
          command: 'npm test',
          exit_code: 1,
          aggregated_output: 'failed',
        },
      })[0],
    ).toMatchObject({ type: 'command.completed', payload: { exitCode: 1, output: 'failed' } });
    expect(
      translateEvent({ type: 'turn.completed', usage: { input_tokens: 42 } })[0].payload.usage,
    ).toEqual({ input_tokens: 42 });
  });
  it('persists ordered events across restart and replays without execution', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'tjr-store-'));
    try {
      let store = new Store(dir);
      const bus = new EventBus(store);
      const a = bus.publish({
        projectId: 'p',
        runId: 'r',
        type: 'run.created',
        payload: {},
        source: 'test',
      });
      const b = bus.publish({
        projectId: 'p',
        runId: 'r',
        type: 'command.completed',
        payload: { exitCode: 0 },
        source: 'test',
      });
      expect(b.seq).toBeGreaterThan(a.seq);
      store.close();
      store = new Store(dir);
      expect(store.events(a.seq, 'r')).toEqual([b]);
      expect(store.agents).toHaveLength(17);
      store.close();
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe('question routing', () => {
  it('routes Thai UI questions and backend questions without a planner', () => {
    expect(selectQuestionAgent('หน้าหลักมีอะไรบ้าง', ['master', 'frontend', 'backend'])).toBe(
      'frontend',
    );
    expect(selectQuestionAgent('API นี้ทำอะไร', ['master', 'frontend', 'backend'])).toBe('backend');
  });
  it('uses enabled specialists and returns no selection if only Master is enabled', () => {
    expect(selectQuestionAgent('หน้าหลักมีอะไรบ้าง', ['master', 'architect'])).toBe('architect');
    expect(selectQuestionAgent('hello', ['master'])).toBeUndefined();
  });
});

describe('small implementation routing', () => {
  it('routes bounded UI work directly', () => {
    expect(selectSmallTaskAgent('ทำปุ่มค้นหา', ['frontend', 'master'])).toBe('frontend');
    expect(selectSmallTaskAgent('เปลี่ยนสีปุ่ม', ['frontend'])).toBe('frontend');
  });
  it('leaves cross-service, unknown and unavailable work to planning', () => {
    expect(selectSmallTaskAgent('ทำปุ่มค้นหาเชื่อม API', ['frontend'])).toBeUndefined();
    expect(selectSmallTaskAgent('ทำปุ่มทุกหน้าทั้งระบบ', ['frontend'])).toBeUndefined();
    expect(selectSmallTaskAgent('ทำปุ่มค้นหา', ['master'])).toBeUndefined();
    expect(selectSmallTaskAgent('Build a feature', ['frontend'])).toBeUndefined();
  });
});
