import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { defaultAgents } from '../../../packages/shared/src/agents.js';
import type {
  Agent,
  Project,
  Run,
  Settings,
  StudioEvent,
} from '../../../packages/shared/src/types.js';
import { redact } from '../../../packages/security/src/index.js';
export class Store {
  db: DatabaseSync;
  constructor(public directory: string) {
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    this.db = new DatabaseSync(path.join(directory, 'studio.db'));
    this.db.exec(
      `PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS documents(kind TEXT NOT NULL,id TEXT NOT NULL,body TEXT NOT NULL,PRIMARY KEY(kind,id));CREATE TABLE IF NOT EXISTS events(seq INTEGER PRIMARY KEY AUTOINCREMENT,id TEXT UNIQUE NOT NULL,timestamp TEXT NOT NULL,project_id TEXT NOT NULL,run_id TEXT NOT NULL,body TEXT NOT NULL);CREATE INDEX IF NOT EXISTS event_run ON events(run_id,seq);`,
    );
    if (!this.get('settings', 'global'))
      this.put('settings', 'global', {
        maxConcurrent: 3,
        maxRetries: 2,
        maxRuntime: 600,
        queuePaused: false,
        inspection: 'balanced',
        humanApproval: true,
        productionDeploy: false,
      });
    for (const agent of defaultAgents)
      if (!this.get('agents', agent.id)) this.put('agents', agent.id, agent);
  }
  get<T>(kind: string, id: string): T | undefined {
    const row = this.db
      .prepare('SELECT body FROM documents WHERE kind=? AND id=?')
      .get(kind, id) as { body: string } | undefined;
    return row ? JSON.parse(row.body) : undefined;
  }
  all<T>(kind: string): T[] {
    return (
      this.db.prepare('SELECT body FROM documents WHERE kind=? ORDER BY rowid DESC').all(kind) as {
        body: string;
      }[]
    ).map((r) => JSON.parse(r.body));
  }
  put(kind: string, id: string, value: unknown) {
    this.db
      .prepare(
        'INSERT INTO documents(kind,id,body) VALUES (?,?,?) ON CONFLICT(kind,id) DO UPDATE SET body=excluded.body',
      )
      .run(kind, id, redact(JSON.stringify(value)));
  }
  get settings() {
    return this.get<Settings>('settings', 'global')!;
  }
  get agents() {
    return this.all<Agent>('agents');
  }
  get projects() {
    return this.all<Project>('projects');
  }
  get runs() {
    return this.all<Run>('runs');
  }
  append(event: Omit<StudioEvent, 'seq' | 'id' | 'timestamp'>): StudioEvent {
    const full = { ...event, id: randomUUID(), timestamp: new Date().toISOString() };
    const clean = JSON.parse(redact(JSON.stringify(full)));
    const result = this.db
      .prepare('INSERT INTO events(id,timestamp,project_id,run_id,body) VALUES (?,?,?,?,?)')
      .run(clean.id, clean.timestamp, clean.projectId, clean.runId, JSON.stringify(clean));
    return { ...clean, seq: Number(result.lastInsertRowid) };
  }
  events(after = 0, runId?: string, limit = 1000): StudioEvent[] {
    const rows = (
      runId
        ? this.db
            .prepare('SELECT seq,body FROM events WHERE seq>? AND run_id=? ORDER BY seq LIMIT ?')
            .all(after, runId, limit)
        : this.db
            .prepare('SELECT seq,body FROM events WHERE seq>? ORDER BY seq LIMIT ?')
            .all(after, limit)
    ) as { seq: number; body: string }[];
    return rows.map((r) => ({ ...JSON.parse(r.body), seq: r.seq }));
  }
  close() {
    this.db.close();
  }
}
