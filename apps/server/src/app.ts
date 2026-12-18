import { registerMobileTests, type MobileExecutor } from './mobile-tests.js';
import { timingSafeEqual } from 'node:crypto';
import Fastify from 'fastify';
import fastifyStatic from '@fastify/static';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile, stat, realpath } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { Store } from './store.js';
import { chooseWorkspace } from './folder-picker.js';
import { EventBus } from '../../../packages/event-system/src/index.js';
import {
  ClaudeProvider,
  CodexProvider,
  type Provider,
} from '../../../packages/providers/src/index.js';
import { Orchestrator } from '../../../packages/orchestrator/src/index.js';
import {
  listFiles,
  scopedPath,
  validateWorkspace,
  within,
  redact,
} from '../../../packages/security/src/index.js';
import type { Agent, Project, StudioEvent } from '../../../packages/shared/src/types.js';
const text = z.string().trim().min(1).max(10000);
const agentSchema = z.object({
  id: z.string().regex(/^[a-z0-9_-]{1,60}$/),
  name: z.string().min(1).max(100),
  role: text,
  description: text,
  instructions: text,
  provider: z.literal('codex'),
  model: z.string().max(100),
  tools: z.array(z.string()).max(30),
  permission: z.enum(['read-only', 'workspace-write']),
  enabled: z.boolean(),
  maxRuntime: z.number().int().min(10).max(3600),
  maxRetry: z.number().int().min(0).max(5),
  dependencies: z.array(z.string()).max(20),
});
const settingsSchema = z.object({
  maxConcurrent: z.number().int().min(1).max(8),
  maxRetries: z.number().int().min(0).max(5),
  maxRuntime: z.number().int().min(10).max(3600),
  queuePaused: z.boolean(),
  inspection: z.enum(['eco', 'balanced', 'deep']),
  humanApproval: z.literal(true),
  productionDeploy: z.literal(false),
});
export async function createApp(
  options: {
    lanAccess?: { hosts: string[]; password: string };
    mobileExecutor?: MobileExecutor;
    dataDir?: string;
    provider?: Provider;
    claudeProvider?: Provider;
    projectsDir?: string;
    chooseWorkspace?: () => Promise<string | null>;
  } = {},
) {
  const app = Fastify({ logger: false, bodyLimit: 15 * 1024 * 1024 });
  const store = new Store(
    options.dataDir ?? process.env.STUDIO_DATA_DIR ?? path.resolve('.studio'),
  );
  const bus = new EventBus(store);
  const provider = options.provider ?? new CodexProvider();
  const claudeProvider = options.claudeProvider ?? new ClaudeProvider();
  const orchestrator = new Orchestrator(store, bus, provider, { claude: claudeProvider });
  const streams = new Set<() => void>();
  const project = (id: string) => {
    const p = store.get<Project>('projects', id);
    if (!p) throw new Error('Project not found');
    return p;
  };
  app.addHook('onRequest', async (req, reply) => {
    const host = req.headers.host ?? '';
    const localHost = /^(127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/.test(host);
    const lanHost = options.lanAccess?.hosts.some(
      (address) =>
        host === address ||
        host === `${address}:4317` ||
        host === `${address}:${process.env.PORT || 4317}`,
    );
    if (!localHost && !lanHost) return reply.code(403).send({ error: 'Local host required' });
    if (options.lanAccess) {
      const expected = Buffer.from(
        'Basic ' + Buffer.from('studio:' + options.lanAccess.password).toString('base64'),
      );
      const provided = Buffer.from(req.headers.authorization ?? '');
      if (provided.length !== expected.length || !timingSafeEqual(provided, expected))
        return reply
          .header('WWW-Authenticate', 'Basic realm="TJR Agent Studio", charset="UTF-8"')
          .code(401)
          .send({ error: 'Sign in required' });
    }
    const origin = req.headers.origin;
    if (origin) {
      let source: URL;
      try {
        source = new URL(origin);
      } catch {
        return reply.code(403).send({ error: 'Invalid origin' });
      }
      if (
        !['http://127.0.0.1:5173', 'http://localhost:5173', `http://${host}`].includes(
          source.origin,
        )
      )
        return reply.code(403).send({ error: 'Untrusted origin' });
    }
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.headers['x-studio-request'] !== '1')
      return reply.code(403).send({ error: 'Missing local request header' });
  });
  app.setErrorHandler((error, _req, reply) => {
    const status = error instanceof z.ZodError ? 400 : 400;
    reply
      .code(status)
      .send({ error: redact(error instanceof Error ? error.message : String(error)) });
  });
  app.post('/api/workspace/pick', async () => {
    const selected = await (options.chooseWorkspace ?? chooseWorkspace)();
    if (selected === null) return { cancelled: true };
    const directory = await validateWorkspace(selected);
    return { cancelled: false, path: directory, name: path.basename(directory) };
  });
  app.post('/api/projects/open', async () => {
    const selected = await (options.chooseWorkspace ?? chooseWorkspace)();
    if (selected === null) return { cancelled: true };
    const directory = await validateWorkspace(selected);
    const existing = store.projects.find((p) => p.path === directory);
    if (existing) {
      if (existing.archived) {
        existing.archived = false;
        store.put('projects', existing.id, existing);
      }
      return { cancelled: false, project: existing };
    }
    if (store.projects.some((p) => within(p.path, directory) || within(directory, p.path)))
      throw new Error('Project overlaps an existing workspace');
    if (within(directory, path.resolve(store.directory)))
      throw new Error('Workspace cannot contain Studio private data');
    const opened: Project = {
      id: randomUUID(),
      name: path.basename(directory),
      path: directory,
      archived: false,
      createdAt: new Date().toISOString(),
      memory: '',
    };
    store.put('projects', opened.id, opened);
    return { cancelled: false, project: opened };
  });
  app.get('/api/health', async () => ({ ok: true }));
  app.get('/api/state', async () => ({
    projects: store.projects,
    agents: store.agents,
    runs: store.runs,
    settings: store.settings,
  }));
  app.get('/api/engine', async (req) => {
    const { engine } = z
      .object({ engine: z.enum(['codex', 'claude']).default('codex') })
      .parse(req.query);
    return (engine === 'claude' ? claudeProvider : provider).status();
  });
  app.put('/api/settings', async (req) => {
    const settings = settingsSchema.parse(req.body);
    store.put('settings', 'global', settings);
    return settings;
  });
  app.put('/api/agents/:id', async (req) => {
    const id = (req.params as any).id;
    const agent = agentSchema.parse(req.body);
    if (id !== agent.id) throw new Error('Agent ID cannot change');
    store.put('agents', id, agent);
    return agent;
  });
  app.post('/api/projects', async (req) => {
    const body = z
      .object({
        name: z.string().trim().min(1).max(100),
        path: z.string().max(4096).optional(),
        create: z.boolean().default(false),
      })
      .parse(req.body);
    let workspace: string;
    if (body.create) {
      const root = path.resolve(
        options.projectsDir ??
          process.env.STUDIO_PROJECTS_DIR ??
          path.join(store.directory, 'projects'),
      );
      await mkdir(root, { recursive: true });
      workspace = path.join(
        root,
        `${body.name.replace(/[^\p{L}\p{N}_-]/gu, '-').slice(0, 50)}-${randomUUID().slice(0, 8)}`,
      );
      await mkdir(workspace, { recursive: false });
      await writeFile(
        path.join(workspace, 'AGENTS.md'),
        '# Project rules\nStay within this project. Ask before destructive actions, dependencies, migrations, external access or deployment.\n',
      );
    } else {
      if (!body.path) throw new Error('Provide an existing absolute project path');
      if (!path.isAbsolute(body.path)) throw new Error('Use an absolute path');
      workspace = await validateWorkspace(body.path);
    }
    const canonical = await realpath(workspace);
    if (store.projects.some((p) => within(p.path, canonical) || within(canonical, p.path)))
      throw new Error('Project overlaps an existing workspace');
    if (within(canonical, path.resolve(store.directory)))
      throw new Error('Workspace cannot contain Studio private data');
    const p: Project = {
      id: randomUUID(),
      name: body.name,
      path: canonical,
      archived: false,
      createdAt: new Date().toISOString(),
      memory: '',
    };
    store.put('projects', p.id, p);
    return p;
  });
  app.patch('/api/projects/:id', async (req) => {
    const p = project((req.params as any).id);
    const body = z
      .object({
        name: z.string().trim().min(1).max(100).optional(),
        archived: z.boolean().optional(),
        memory: z.string().max(24000).optional(),
        // Only clearing is allowed; focus is otherwise set by Master planning.
        focus: z.null().optional(),
      })
      .parse(req.body);
    Object.assign(p, body);
    store.put('projects', p.id, p);
    return p;
  });
  app.get('/api/projects/:id/files', async (req) => ({
    files: await listFiles(project((req.params as any).id).path),
  }));
  app.get('/api/projects/:id/file', async (req) => {
    const p = project((req.params as any).id);
    const relative = z.object({ path: z.string().min(1).max(4096) }).parse(req.query).path;
    const file = await scopedPath(p.path, relative);
    const info = await stat(file);
    if (!info.isFile() || info.size > 1024 * 1024)
      throw new Error('Only text files up to 1 MB can be opened');
    const content = await readFile(file, 'utf8');
    if (content.includes('\0')) throw new Error('Binary file');
    return { path: relative, content: redact(content) };
  });
  app.get('/api/projects/:id/git', async (req) => {
    const p = project((req.params as any).id);
    const run = (args: string[]) =>
      new Promise<string>((resolve, reject) =>
        execFile(
          'git',
          ['-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=/dev/null', '-C', p.path, ...args],
          {
            timeout: 10000,
            maxBuffer: 2 * 1024 * 1024,
            env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' },
          },
          (err, out, stderr) =>
            err ? reject(new Error(stderr || err.message)) : resolve(redact(out)),
        ),
      );
    try {
      const top = (await run(['rev-parse', '--show-toplevel'])).trim();
      if ((await realpath(top)) !== (await realpath(p.path)))
        throw new Error('Workspace is not a repository root');
      const [status, branch, diff, history] = await Promise.all([
        run(['status', '--short']),
        run(['branch', '--show-current']),
        run([
          'diff',
          '--no-ext-diff',
          '--no-textconv',
          'HEAD',
          '--',
          '.',
          ':!*.pem',
          ':!*.key',
          ':!.env*',
          ':!*secret*',
          ':!*credential*',
        ]),
        run(['log', '-8', '--oneline']),
      ]);
      return { available: true, status, branch: branch.trim(), diff, history };
    } catch (e) {
      return { available: false, error: (e as Error).message };
    }
  });
  app.post('/api/runs', async (req) => {
    const body = z
      .object({
        projectId: text,
        images: z
          .array(
            z.object({
              name: z.string().min(1).max(200),
              dataUrl: z
                .string()
                .max(7_000_000)
                .regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/),
            }),
          )
          .max(3)
          .default([]),
        prompt: text,
        permission: z.enum(['read-only', 'workspace-write']).default('read-only'),
        agentIds: z.array(z.string()).max(12).default([]),
        engine: z.enum(['codex', 'claude']).default('codex'),
        qaReview: z.boolean().default(false),
        lightModel: z.boolean().default(false),
      })
      .parse(req.body);
    const p = project(body.projectId);
    if (p.archived) throw new Error('Project archived');
    if (
      store.runs.filter((r) => !['completed', 'failed', 'cancelled'].includes(r.status)).length >=
      100
    )
      throw new Error('Queue is full');
    return orchestrator.create(
      p,
      body.prompt,
      body.permission,
      body.agentIds,
      body.images,
      body.engine,
      { qaReview: body.qaReview, lightModel: body.lightModel },
    );
  });
  app.post('/api/runs/:id/approval', async (req) => {
    const body = z
      .object({ approved: z.boolean(), grantWorkspaceWrite: z.boolean().default(false) })
      .parse(req.body);
    orchestrator.approve((req.params as any).id, body.approved, body.grantWorkspaceWrite);
    return { ok: true };
  });
  app.post('/api/runs/:id/cancel', async (req) => {
    orchestrator.cancel((req.params as any).id);
    return { ok: true };
  });
  app.post('/api/runs/:id/retry', async (req) => {
    orchestrator.retry((req.params as any).id, z.object({ taskId: text }).parse(req.body).taskId);
    return { ok: true };
  });
  app.get('/api/events', async (req) => {
    const q = z
      .object({ after: z.coerce.number().int().min(0).default(0), runId: z.string().optional() })
      .parse(req.query);
    return { events: store.events(q.after, q.runId) };
  });
  app.get('/api/events/stream', async (req, reply) => {
    const query = z.object({ after: z.coerce.number().int().min(0).default(0) }).parse(req.query);
    let cursor = Math.max(query.after, Number(req.headers['last-event-id']) || 0);
    reply.hijack();
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    const send = (event: StudioEvent) => {
      if (event.seq <= cursor) return;
      cursor = event.seq;
      reply.raw.write(`id: ${event.seq}\ndata: ${JSON.stringify(event)}\n\n`);
    };
    // Synchronous replay and listener registration have no asynchronous gap.
    let batch: StudioEvent[];
    do {
      batch = store.events(cursor);
      batch.forEach(send);
    } while (batch.length === 1000);
    bus.on('event', send);
    const heartbeat = setInterval(() => reply.raw.write(': heartbeat\n\n'), 15000);
    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      clearInterval(heartbeat);
      bus.off('event', send);
      streams.delete(close);
      reply.raw.end();
    };
    streams.add(close);
    req.raw.on('close', close);
  });
  const mobileTests = registerMobileTests(app, store, options.mobileExecutor);
  orchestrator.prepareMobileTest = mobileTests.prepare;
  if (existsSync(path.resolve('dist/web')))
    await app.register(fastifyStatic, { root: path.resolve('dist/web'), prefix: '/' });
  app.addHook('preClose', async () => {
    for (const close of streams) close();
  });
  app.addHook('onClose', async () => {
    await orchestrator.close();
    store.close();
  });
  return { app, store, bus, orchestrator };
}
