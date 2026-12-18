export type Status =
  'queued' | 'working' | 'completed' | 'failed' | 'blocked' | 'cancelled' | 'waiting_approval';
export interface Agent {
  id: string;
  name: string;
  role: string;
  description: string;
  instructions: string;
  provider: string;
  model: string;
  tools: string[];
  permission: 'read-only' | 'workspace-write';
  enabled: boolean;
  maxRuntime: number;
  maxRetry: number;
  dependencies: string[];
}
export interface Project {
  id: string;
  name: string;
  path: string;
  archived: boolean;
  createdAt: string;
  memory: string;
  /** Feature the conversation is currently about, set by Master planning; null when cleared. */
  focus?: Focus | null;
}
export interface Focus {
  feature: string;
  areas: string[];
  updatedAt: string;
  runId?: string;
}
export interface Task {
  id: string;
  runId: string;
  agentId: string;
  title: string;
  instructions: string;
  dependencies: string[];
  status: Status;
  attempt: number;
  output: string;
  threadId?: string;
  startedAt?: string;
  endedAt?: string;
  error?: string;
}
export interface ImageAttachment {
  name: string;
  dataUrl: string;
}
export type EngineId = 'codex' | 'claude';
export interface Run {
  images?: ImageAttachment[];
  /** AI engine chosen for the run; runs created before engine selection used Codex. */
  engine?: EngineId;
  /** Add an independent QA verification task after code-changing work. */
  qaReview?: boolean;
  /** Answer read-only questions with the engine's small model. */
  lightModel?: boolean;
  id: string;
  projectId: string;
  prompt: string;
  status: Status;
  createdAt: string;
  permission: 'read-only' | 'workspace-write';
  mode: 'automatic' | 'manual';
  writeGrant?: { agentIds: string[]; approvedAt: string };
  /** Feature this run works on, as identified by Master planning. */
  focus?: { feature: string; areas: string[] };
  /** What Master understood and the boundaries of the plan. */
  scope?: RunScope;
  tasks: Task[];
}
export interface StudioEvent {
  id: string;
  seq: number;
  timestamp: string;
  projectId: string;
  runId: string;
  taskId?: string;
  agentId?: string;
  type: string;
  source: string;
  payload: Record<string, unknown>;
}
export interface Settings {
  maxConcurrent: number;
  maxRetries: number;
  maxRuntime: number;
  queuePaused: boolean;
  inspection: 'eco' | 'balanced' | 'deep';
  humanApproval: boolean;
  productionDeploy: false;
}
export interface EngineStatus {
  connected: boolean;
  authenticated: boolean;
  version: string;
  message: string;
  capabilities: Record<string, boolean | string>;
}
export interface RunScope {
  understanding: string;
  include: string[];
  exclude: string[];
  outsideImpacts: string[];
}
