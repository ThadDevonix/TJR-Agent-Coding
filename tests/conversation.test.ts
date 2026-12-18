import { describe, it, expect } from 'vitest';
import { masterConversation } from '../packages/shared/src/conversation';

const task = (o: Record<string, unknown>) => ({
  runId: 'r',
  title: 'T',
  instructions: '',
  dependencies: ['m'],
  attempt: 1,
  output: '',
  ...o,
});
describe('masterConversation', () => {
  it('orders assignments and replies oldest first', () => {
    const run: any = {
      id: 'r',
      mode: 'automatic',
      tasks: [
        task({ id: 'm', agentId: 'master', dependencies: [], status: 'completed' }),
        task({
          id: 'a',
          agentId: 'frontend',
          title: 'UI',
          instructions: 'Build UI',
          status: 'completed',
          output: 'done UI',
          startedAt: '2026-12-18T10:00:00Z',
          endedAt: '2026-12-18T10:05:00Z',
        }),
        task({
          id: 'b',
          agentId: 'qa',
          status: 'failed',
          error: 'tests failed',
          startedAt: '2026-12-18T10:01:00Z',
          endedAt: '2026-12-18T10:03:00Z',
        }),
        task({ id: 'c', agentId: 'backend', status: 'queued' }),
      ],
    };
    expect(masterConversation(run).map((m) => [m.id, m.text])).toEqual([
      ['a:to', 'Build UI'],
      ['b:to', 'T'],
      ['b:back', 'tests failed'],
      ['a:back', 'done UI'],
    ]);
  });
  it('is empty for manual runs', () => {
    expect(masterConversation({ mode: 'manual', tasks: [] } as any)).toEqual([]);
  });
});
