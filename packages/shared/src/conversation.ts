import type { Run } from './types';

export interface MasterMessage {
  id: string;
  direction: 'to-agent' | 'to-master';
  agentId: string;
  title: string;
  text: string;
  at: string;
  failed?: boolean;
}

/**
 * Master ↔ Agent exchanges of an automatic run, oldest first, built only from recorded
 * task data: an assignment when a Master-planned task starts, a reply when it ends.
 */
export function masterConversation(run: Run | undefined): MasterMessage[] {
  if (!run || run.mode !== 'automatic') return [];
  const masterTasks = new Set(run.tasks.filter((t) => t.agentId === 'master').map((t) => t.id));
  const messages: MasterMessage[] = [];
  for (const task of run.tasks) {
    if (task.agentId === 'master' || !task.dependencies.some((id) => masterTasks.has(id))) continue;
    if (task.startedAt)
      messages.push({
        id: task.id + ':to',
        direction: 'to-agent',
        agentId: task.agentId,
        title: task.title,
        text: task.instructions || task.title,
        at: task.startedAt,
      });
    if (task.endedAt && (task.status === 'completed' || task.status === 'failed'))
      messages.push({
        id: task.id + ':back',
        direction: 'to-master',
        agentId: task.agentId,
        title: task.title,
        text: (task.status === 'failed' ? task.error : task.output) || task.title,
        at: task.endedAt,
        failed: task.status === 'failed',
      });
  }
  return messages.sort((a, b) => a.at.localeCompare(b.at));
}
