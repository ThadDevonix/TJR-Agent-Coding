import { conversationContext } from '../packages/orchestrator/src/index';
import type { Run } from '../packages/shared/src/types';
import { describe, it, expect } from 'vitest';
import { sumTokenUsage } from '../packages/shared/src/usage';
import { mkdtemp, mkdir, writeFile, symlink, rm, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  selectSmallTaskAgent,
  selectQuestionAgent,
  validatePlan,
  focusInstruction,
} from '../packages/orchestrator/src/index';
import { scopedPath, redact, redactValue, listFiles, within } from '../packages/security/src/index';
import {
  translateEvent,
  translateClaudeEvent,
  claudeSchema,
} from '../packages/providers/src/index';
import { modelFor } from '../packages/orchestrator/src/index';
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
    // Real-world crash: a route file containing `authForgotPassword: "/(auth)/..."` inside an
    // engine event used to corrupt the serialized JSON and take down the server.
    const event = {
      payload: { text: 'authForgotPassword: "/(auth)/forgot-password",\n  password: "hunter2"' },
    };
    const clean = redactValue(event);
    expect(() => JSON.parse(JSON.stringify(clean))).not.toThrow();
    expect(clean.payload.text).not.toContain('hunter2');
    expect(redactValue({ nested: ['api_key=superprivate'], n: 1 })).toEqual({
      nested: ['api_key=[REDACTED]'],
      n: 1,
    });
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
  it('keeps the scope returned with a plan and accepts plans without it', () => {
    const scope = {
      understanding: 'ปรับ Dark Mode เฉพาะปฏิทิน',
      include: ['CalendarSheet'],
      exclude: ['theme ส่วนกลาง'],
      outsideImpacts: [],
    };
    expect(validatePlan({ tasks: [t('a')], scope }, ['backend']).scope).toEqual(scope);
    expect(validatePlan({ tasks: [t('a')] }, ['backend']).scope).toBeUndefined();
  });
  it('asks Master for scope in plain language', () =>
    expect(focusInstruction(null)).toContain('scope.outsideImpacts'));
  it('keeps the feature focus returned with a plan', () => {
    const focus = { feature: 'ปฏิทินเลือกวันเช่า', areas: ['DateRangePicker'] };
    expect(validatePlan({ tasks: [t('a')], focus }, ['backend']).focus).toEqual(focus);
  });
  it('tells Master to stay on the current focus unless another feature is named', () => {
    const text = focusInstruction({ feature: 'ปฏิทิน', areas: ['CalendarSheet'], updatedAt: '' });
    expect(text).toContain('"feature":"ปฏิทิน"');
    expect(text).toContain('Only switch focus');
    expect(focusInstruction(null)).toContain('CURRENT FOCUS from the previous conversation: none');
  });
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
    expect(selectSmallTaskAgent('ทำปุ่มค้นหา', ['frontend', 'master'])).toBeUndefined();
    expect(selectSmallTaskAgent('เปลี่ยนสีปุ่ม', ['frontend'])).toBe('frontend');
  });
  it('leaves cross-service, unknown and unavailable work to planning', () => {
    expect(selectSmallTaskAgent('ทำปุ่มค้นหาเชื่อม API', ['frontend'])).toBeUndefined();
    expect(selectSmallTaskAgent('ทำปุ่มทุกหน้าทั้งระบบ', ['frontend'])).toBeUndefined();
    expect(selectSmallTaskAgent('ทำปุ่มค้นหา', ['master'])).toBeUndefined();
    expect(selectSmallTaskAgent('Build a feature', ['frontend'])).toBeUndefined();
    expect(selectSmallTaskAgent('เพิ่มช่องค้นหาในหน้าแรก', ['frontend'])).toBeUndefined();
    expect(selectSmallTaskAgent('ทำปุ่มค้นหาทุกหน้า', ['frontend'])).toBeUndefined();
    expect(selectSmallTaskAgent('ทำช่องค้นหาที่ดึงจาก api', ['frontend'])).toBeUndefined();
  });
});
describe('claude engine', () => {
  it('maps Claude stream events without exposing private reasoning', () => {
    const tools = new Map<string, string>();
    expect(
      translateClaudeEvent(
        {
          type: 'assistant',
          message: {
            content: [
              { type: 'thinking', thinking: 'private' },
              { type: 'text', text: 'Looking' },
              { type: 'tool_use', id: 't1', name: 'Bash', input: { command: 'npm test' } },
              { type: 'tool_use', id: 't2', name: 'Edit', input: { file_path: '/w/a.ts' } },
            ],
          },
        },
        tools,
      ).map((e) => e.type),
    ).toEqual(['agent.output', 'command.started', 'file.modified']);
    expect(
      translateClaudeEvent(
        {
          type: 'user',
          message: {
            content: [
              { type: 'tool_result', tool_use_id: 't1', content: 'failed', is_error: true },
            ],
          },
        },
        tools,
      )[0],
    ).toMatchObject({ type: 'command.completed', payload: { output: 'failed', status: 'failed' } });
    expect(
      translateClaudeEvent({ type: 'result', subtype: 'success', usage: { output_tokens: 5 } }),
    ).toEqual([{ type: 'usage.updated', payload: { usage: { output_tokens: 5 } } }]);
    expect(
      translateClaudeEvent({ type: 'result', subtype: 'error_max_turns', is_error: true }).map(
        (e) => e.type,
      ),
    ).toEqual(['usage.updated', 'runtime.error']);
  });
  it('applies an agent model only to its own engine', () => {
    expect(modelFor('codex', '')).toBeUndefined();
    expect(modelFor('codex', 'gpt-5')).toBe('gpt-5');
    expect(modelFor('claude', 'gpt-5')).toBeUndefined();
    expect(modelFor('claude', 'sonnet')).toBe('sonnet');
    expect(modelFor('codex', 'claude-opus-5-5')).toBeUndefined();
  });
});

describe('conversation context', () => {
  it('includes earlier project replies but excludes other projects, future runs and Master planning', () => {
    const current = { id: 'now', projectId: 'p', createdAt: '2026-12-17T02:00:00Z' } as Run;
    const previous = {
      id: 'old',
      projectId: 'p',
      createdAt: '2026-12-17T01:00:00Z',
      prompt: 'สีไหนดี',
      status: 'completed',
      mode: 'automatic',
      tasks: [
        { agentId: 'master', output: 'PLAN_JSON' },
        { agentId: 'frontend', status: 'completed', output: 'แนะนำสีฟ้า' },
      ],
    } as Run;
    const context = conversationContext(
      [
        previous,
        { ...previous, id: 'other', projectId: 'q', prompt: 'OTHER_PROJECT' },
        { ...previous, id: 'future', createdAt: '2026-12-18', prompt: 'FUTURE' },
        current,
      ],
      current,
    );
    expect(context).toContain('แนะนำสีฟ้า');
    expect(context).not.toMatch(/PLAN_JSON|OTHER_PROJECT|FUTURE/);
  });
});
describe('claude structured output', () => {
  it('drops the draft 2020-12 declaration Claude Code rejects', () => {
    const raw = JSON.stringify({
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      properties: { ok: { type: 'boolean' } },
    });
    expect(JSON.parse(claudeSchema(raw))).toEqual({
      type: 'object',
      properties: { ok: { type: 'boolean' } },
    });
  });
});

describe('sumTokenUsage', () => {
  it('sums Codex and Claude usage as reported without estimating', () => {
    const t = sumTokenUsage([
      { input_tokens: 100, cached_input_tokens: 40, output_tokens: 20 },
      {
        input_tokens: 10,
        cache_creation_input_tokens: 5,
        cache_read_input_tokens: 30,
        output_tokens: 7,
      },
      null,
      { foo: 1 },
    ]);
    expect(t).toEqual({ input: 145, output: 27, cached: 70, total: 172, reports: 2 });
  });
  it('returns zero reports when engines report nothing', () => {
    expect(sumTokenUsage([]).reports).toBe(0);
  });
});
