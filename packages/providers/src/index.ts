import { resolveCodexBinary } from './codex-binary.js';
import { readCodexQuota } from './codex-quota.js';
import { mkdtemp, writeFile, rm, realpath, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawn, execFile } from 'node:child_process';
import { createInterface } from 'node:readline';
import type { ImageAttachment, EngineStatus } from '../../shared/src/types.js';
export interface Execution {
  images?: ImageAttachment[];
  workspace: string;
  prompt: string;
  permission: 'read-only' | 'workspace-write';
  model?: string;
  schema?: string;
  timeout: number;
  signal: AbortSignal;
  onEvent: (type: string, payload: Record<string, unknown>) => void;
}
export interface Provider {
  status(): Promise<EngineStatus>;
  execute(options: Execution): Promise<{ output: string; threadId?: string }>;
}
export const binary = () =>
  resolveCodexBinary({ override: process.env.CODEX_BIN, searchPath: process.env.PATH });
export const claudeBinary = () => process.env.CLAUDE_BIN || 'claude';
// Engines authenticate with the user's own subscription login, never with API keys from the environment.
const codexEnv = () => ({ ...process.env, OPENAI_API_KEY: undefined, CODEX_API_KEY: undefined });
const claudeEnv = () => ({
  ...process.env,
  ANTHROPIC_API_KEY: undefined,
  CLAUDECODE: undefined,
  CLAUDE_CODE_ENTRYPOINT: undefined,
});
// Engine processes run in their own process group so they can be stopped as a unit. That also
// means they would outlive a crashed server and keep editing the workspace unobserved, so every
// live engine group is terminated when this process exits for any reason.
const liveEngines = new Set<number>();
function trackEngine(pid: number | undefined) {
  if (!pid || process.platform === 'win32') return () => {};
  liveEngines.add(pid);
  return () => liveEngines.delete(pid);
}
process.on('exit', () => {
  for (const pid of liveEngines)
    try {
      process.kill(-pid, 'SIGTERM');
    } catch {}
});
export function engineSpawnError(err: { code?: unknown } & Error, command: string): Error {
  return err.code === 'ENOENT'
    ? new Error(
        `ไม่สามารถเริ่ม Engine (${command}): หาโปรแกรมไม่พบใน PATH ของเซิร์ฟเวอร์ หรือโฟลเดอร์ทำงานไม่มีอยู่แล้ว ตรวจโฟลเดอร์โปรเจกต์และกำหนด CODEX_BIN เป็นพาธเต็มของ Codex (ใช้ which codex ใน Terminal) แล้วเริ่มเซิร์ฟเวอร์ใหม่ จากนั้นลองงานอีกครั้ง`,
      )
    : err;
}
function capture(args: string[], command = binary(), env: NodeJS.ProcessEnv = codexEnv()) {
  return new Promise<string>((resolve, reject) => {
    execFile(
      command,
      args,
      {
        timeout: 10000,
        maxBuffer: 256 * 1024,
        env,
      },
      (err, stdout, stderr) =>
        err
          ? reject(
              err.code === 'ENOENT'
                ? engineSpawnError(err, command)
                : new Error(stderr || err.message),
            )
          : resolve(stdout + stderr),
    );
  });
}
export function translateEvent(event: any): { type: string; payload: Record<string, unknown> }[] {
  const item = event.item;
  if (event.type === 'turn.completed')
    return [{ type: 'usage.updated', payload: { usage: event.usage ?? null } }];
  if (event.type === 'error' || event.type === 'turn.failed')
    return [
      {
        type: 'runtime.error',
        payload: { message: event.message ?? event.error?.message ?? 'Engine turn failed' },
      },
    ];
  if (!item) return [{ type: 'runtime.event', payload: event }];
  // Private reasoning is never stored or shown.
  if (item.type === 'reasoning') return [];
  if (item.type === 'command_execution')
    return [
      {
        type:
          event.type === 'item.started'
            ? 'command.started'
            : event.type === 'item.completed'
              ? 'command.completed'
              : 'command.output',
        payload: {
          command: item.command,
          output: item.aggregated_output,
          exitCode: item.exit_code,
          status: item.status,
        },
      },
    ];
  if (item.type === 'file_change')
    return (item.changes ?? []).map((change: any) => ({
      type: `file.${change.kind === 'add' ? 'created' : change.kind === 'delete' ? 'deleted' : 'modified'}`,
      payload: { path: change.path, status: item.status },
    }));
  if (item.type === 'agent_message')
    return [{ type: 'agent.output', payload: { text: item.text, status: item.status } }];
  return [
    {
      type: item.type?.includes('tool')
        ? event.type === 'item.completed'
          ? 'tool.completed'
          : 'tool.started'
        : 'runtime.event',
      payload: { item },
    },
  ];
}
// Writes validated image attachments to a private temp directory for the engine and removes them afterwards.
async function withImageFiles<T>(
  attachments: ImageAttachment[] | undefined,
  run: (images: string[], directory: string) => Promise<T>,
): Promise<T> {
  const directory = await mkdtemp(path.join(tmpdir(), 'tjr-images-'));
  try {
    const root = await realpath(directory);
    const images: string[] = [];
    for (const [index, image] of (attachments ?? []).entries()) {
      const match = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(
        image.dataUrl,
      );
      if (!match) throw new Error('Invalid image attachment');
      const data = Buffer.from(match[2], 'base64');
      if (data.length > 5 * 1024 * 1024) throw new Error('Image exceeds 5 MB');
      const valid =
        match[1] === 'png'
          ? data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
          : match[1] === 'jpeg'
            ? data[0] === 255 && data[1] === 216 && data[2] === 255
            : data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP';
      if (!valid) throw new Error('Image content does not match its type');
      const file = path.join(root, `${index}.${match[1]}`);
      await writeFile(file, data, { mode: 0o600, flag: 'wx' });
      images.push(await realpath(file));
    }
    return await run(images, root);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
export class CodexProvider implements Provider {
  async status(): Promise<EngineStatus> {
    const capabilities = {
      streaming: true,
      toolExecution: true,
      usage: 'when emitted by engine',
      cancellation: true,
      resume: 'CLI supports it; adapter deferred',
      interactiveApprovals: false,
      pause: false,
      rateLimits: false,
      strictReadIsolation: false,
    };
    try {
      const version = await capture(['--version']);
      let login = '';
      try {
        login = await capture(['login', 'status']);
      } catch (e) {
        login = (e as Error).message;
      }
      const authenticated = /logged in using chatgpt/i.test(login);
      return {
        connected: true,
        authenticated,
        version: version.trim().split('\n').at(-1)!,
        message: authenticated
          ? 'ChatGPT authentication available'
          : `ChatGPT login required. Run codex login. ${login.trim()}`,
        capabilities,
      };
    } catch (e) {
      return {
        connected: false,
        authenticated: false,
        version: 'Not available',
        message: (e as Error).message,
        capabilities,
      };
    }
  }
  async execute(o: Execution): Promise<{ output: string; threadId?: string }> {
    return withImageFiles(o.images, (images) => this.executeWithImages(o, images));
  }
  private executeWithImages(
    o: Execution,
    images: string[],
  ): Promise<{ output: string; threadId?: string }> {
    return new Promise((resolve, reject) => {
      const args = [
        'exec',
        '--json',
        '--ignore-user-config',
        '--sandbox',
        o.permission,
        '--skip-git-repo-check',
        '--color',
        'never',
      ];
      if (o.model) args.push('--model', o.model);
      if (o.schema) args.push('--output-schema', o.schema);
      for (const file of images) args.push('--image', file);
      args.push('-');
      const child = spawn(binary(), args, {
        cwd: o.workspace,
        stdio: ['pipe', 'pipe', 'pipe'],
        detached: process.platform !== 'win32',
        env: codexEnv(),
      });
      const untrack = trackEngine(child.pid);
      let output = '',
        threadId: string | undefined,
        error = '',
        stopped = false,
        timedOut = false,
        engineFailed = false,
        turnCompleted = false;
      let escalation: ReturnType<typeof setTimeout> | undefined;
      const kill = () => {
        try {
          if (process.platform !== 'win32' && child.pid) process.kill(-child.pid, 'SIGTERM');
          else child.kill('SIGTERM');
        } catch {}
        escalation = setTimeout(() => {
          try {
            if (process.platform !== 'win32' && child.pid) process.kill(-child.pid, 'SIGKILL');
            else child.kill('SIGKILL');
          } catch {}
        }, 2000);
        escalation.unref();
      };
      const abort = () => {
        stopped = true;
        kill();
      };
      o.signal.addEventListener('abort', abort, { once: true });
      if (o.signal.aborted) abort();
      const timer = setTimeout(() => {
        timedOut = true;
        kill();
      }, o.timeout * 1000);
      const lines = createInterface({ input: child.stdout });
      lines.on('line', (line) => {
        try {
          const event = JSON.parse(line);
          if (event.type === 'thread.started') threadId = event.thread_id;
          if (event.type === 'turn.completed') turnCompleted = true;
          if (event.type === 'turn.failed' || event.type === 'error') {
            engineFailed = true;
            error = event.message ?? event.error?.message ?? 'Engine failed';
          }
          if (event.type === 'item.completed' && event.item?.type === 'agent_message')
            output = String(event.item.text).slice(0, 100000);
          for (const translated of translateEvent(event))
            o.onEvent(translated.type, translated.payload);
        } catch {
          o.onEvent('runtime.unparsed', { text: line.slice(0, 16000) });
        }
      });
      child.stderr.on('data', (chunk) => {
        error = (error + chunk).slice(-16000);
        o.onEvent('runtime.stderr', { text: String(chunk).slice(0, 16000) });
      });
      child.stdin.on('error', () => {});
      child.stdin.end(o.prompt);
      const cleanup = () => {
        untrack();
        clearTimeout(timer);
        if (escalation) clearTimeout(escalation);
        o.signal.removeEventListener('abort', abort);
        lines.close();
      };
      child.on('error', (err) => {
        cleanup();
        reject(engineSpawnError(err, binary()));
      });
      child.on('close', (code) => {
        cleanup();
        if (stopped) reject(new Error('Cancelled by user'));
        else if (timedOut) reject(new Error('Maximum runtime exceeded'));
        else if (code !== 0 || engineFailed)
          reject(new Error(error || `Codex exited with ${code}`));
        else if (!turnCompleted) reject(new Error('Codex exited without a completed turn event'));
        else
          // Account quota as Codex itself recorded it; absence is fine and never blocks the task.
          readCodexQuota(threadId)
            .then((quota) => quota && o.onEvent('usage.quota', { ...quota }))
            .catch(() => {})
            .finally(() => resolve({ output, threadId }));
      });
    });
  }
}

const claudeFileTools = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']);
const toolResultText = (content: unknown) =>
  typeof content === 'string'
    ? content
    : Array.isArray(content)
      ? content
          .map((part: any) => (typeof part?.text === 'string' ? part.text : ''))
          .filter(Boolean)
          .join('\n')
      : '';
/** Maps one Claude Code stream-json line to studio events. `tools` remembers tool names by id. */
export function translateClaudeEvent(
  event: any,
  tools: Map<string, string> = new Map(),
): { type: string; payload: Record<string, unknown> }[] {
  if (event.type === 'assistant')
    return (event.message?.content ?? []).flatMap((block: any) => {
      // Private reasoning is never stored or shown.
      if (block.type === 'text' && block.text)
        return [{ type: 'agent.output', payload: { text: block.text, status: 'completed' } }];
      if (block.type !== 'tool_use') return [];
      tools.set(block.id, block.name);
      if (block.name === 'StructuredOutput') return [];
      if (block.name === 'Bash')
        return [
          {
            type: 'command.started',
            payload: { command: block.input?.command, status: 'in_progress' },
          },
        ];
      if (claudeFileTools.has(block.name))
        return [
          {
            type: block.name === 'Write' ? 'file.created' : 'file.modified',
            payload: {
              path: block.input?.file_path ?? block.input?.notebook_path,
              status: 'in_progress',
            },
          },
        ];
      return [
        {
          type: 'tool.started',
          payload: { item: { type: 'tool_call', name: block.name, input: block.input } },
        },
      ];
    });
  if (event.type === 'user')
    return (event.message?.content ?? []).flatMap((block: any) => {
      if (block.type !== 'tool_result') return [];
      const name = tools.get(block.tool_use_id);
      if (!name || name === 'StructuredOutput') return [];
      const status = block.is_error ? 'failed' : 'completed';
      if (name === 'Bash')
        return [
          {
            type: 'command.completed',
            payload: { output: toolResultText(block.content).slice(0, 16000), status },
          },
        ];
      return [{ type: 'tool.completed', payload: { item: { type: 'tool_call', name, status } } }];
    });
  if (event.type === 'result') {
    const events = [{ type: 'usage.updated', payload: { usage: event.usage ?? null } }];
    if (event.is_error || event.subtype !== 'success')
      events.push({
        type: 'runtime.error',
        payload: {
          message:
            (typeof event.result === 'string' && event.result) ||
            (Array.isArray(event.errors) && event.errors.join('\n')) ||
            event.subtype ||
            'Engine turn failed',
        } as any,
      });
    return events;
  }
  if (event.type === 'rate_limit_event') {
    const out: { type: string; payload: Record<string, unknown> }[] = [];
    const quota = claudeQuota(event.rate_limit_info);
    if (quota) out.push({ type: 'usage.quota', payload: quota });
    if (event.rate_limit_info?.status === 'rejected')
      out.push({ type: 'runtime.error', payload: { message: 'Claude usage limit reached' } });
    return out;
  }
  return [];
}
/** Claude reports utilization as a 0–1 fraction per window; converted to percent used. */
export function claudeQuota(info: any): Record<string, unknown> | undefined {
  const win = (w: any, windowMinutes: number) =>
    w && typeof w.utilization === 'number'
      ? {
          usedPercent: Math.round(w.utilization * 1000) / 10,
          windowMinutes,
          resetsAt: typeof w.resetsAt === 'number' ? w.resetsAt : 0,
        }
      : undefined;
  const windows = info?.unifiedWindows ?? {};
  const fallback = (type: string) => (info?.rateLimitType === type ? info : undefined);
  const primary = win(windows.five_hour ?? fallback('five_hour'), 300);
  const secondary = win(windows.seven_day ?? fallback('seven_day'), 10080);
  return primary || secondary ? { engine: 'claude', primary, secondary } : undefined;
}
const claudeCapabilities = {
  streaming: true,
  toolExecution: true,
  usage: 'when emitted by engine',
  cancellation: true,
  resume: 'CLI supports it; adapter deferred',
  interactiveApprovals: false,
  pause: false,
  rateLimits: false,
  strictReadIsolation: false,
};
/**
 * Claude Code's --json-schema validator rejects schemas that declare the draft 2020-12
 * meta-schema (as zod's toJSONSchema output does), so the declaration is dropped.
 */
export function claudeSchema(raw: string) {
  const { $schema: _ignored, ...schema } = JSON.parse(raw);
  return JSON.stringify(schema);
}
export class ClaudeProvider implements Provider {
  async status(): Promise<EngineStatus> {
    try {
      const version = await capture(['--version'], claudeBinary(), claudeEnv());
      let authenticated = false;
      let detail = '';
      try {
        const auth = JSON.parse(await capture(['auth', 'status'], claudeBinary(), claudeEnv()));
        authenticated = auth.loggedIn === true;
      } catch (e) {
        detail = (e as Error).message;
      }
      return {
        connected: true,
        authenticated,
        version: version.trim().split('\n').at(-1)!,
        message: authenticated
          ? 'Claude authentication available'
          : `Claude login required. Run claude auth login. ${detail.trim()}`,
        capabilities: claudeCapabilities,
      };
    } catch (e) {
      return {
        connected: false,
        authenticated: false,
        version: 'Not available',
        message: (e as Error).message,
        capabilities: claudeCapabilities,
      };
    }
  }
  async execute(o: Execution): Promise<{ output: string; threadId?: string }> {
    const schema = o.schema ? claudeSchema(await readFile(o.schema, 'utf8')) : undefined;
    return withImageFiles(o.images, (images, directory) => this.run(o, schema, images, directory));
  }
  private run(
    o: Execution,
    schema: string | undefined,
    images: string[],
    directory: string,
  ): Promise<{ output: string; threadId?: string }> {
    return new Promise((resolve, reject) => {
      // Ignore user/project settings (untrusted hooks and permissions) and MCP servers.
      const args = [
        '-p',
        '--output-format',
        'stream-json',
        '--verbose',
        '--no-session-persistence',
        '--setting-sources',
        '',
        '--strict-mcp-config',
      ];
      if (o.permission === 'read-only')
        args.push('--tools', 'Read,Grep,Glob', '--permission-mode', 'dontAsk');
      else
        args.push(
          '--tools',
          'Read,Grep,Glob,Edit,Write,Bash',
          '--permission-mode',
          'acceptEdits',
          // Shell commands run only inside Claude Code's OS sandbox; escaping it is not allowed.
          '--settings',
          JSON.stringify({
            sandbox: {
              enabled: true,
              autoAllowBashIfSandboxed: true,
              allowUnsandboxedCommands: false,
            },
          }),
        );
      if (images.length) args.push('--add-dir', directory);
      if (o.model) args.push('--model', o.model);
      if (schema) args.push('--json-schema', schema);
      const prompt = images.length
        ? `${o.prompt}\n\nATTACHED REFERENCE IMAGES (open them with the Read tool):\n${images.map((file) => `- ${file}`).join('\n')}`
        : o.prompt;
      const child = spawn(claudeBinary(), args, {
        cwd: o.workspace,
        stdio: ['pipe', 'pipe', 'pipe'],
        detached: process.platform !== 'win32',
        env: claudeEnv(),
      });
      const untrack = trackEngine(child.pid);
      const tools = new Map<string, string>();
      let output = '',
        lastText = '',
        threadId: string | undefined,
        error = '',
        stopped = false,
        timedOut = false,
        engineFailed = false,
        resultSeen = false;
      let escalation: ReturnType<typeof setTimeout> | undefined;
      const kill = () => {
        try {
          if (process.platform !== 'win32' && child.pid) process.kill(-child.pid, 'SIGTERM');
          else child.kill('SIGTERM');
        } catch {}
        escalation = setTimeout(() => {
          try {
            if (process.platform !== 'win32' && child.pid) process.kill(-child.pid, 'SIGKILL');
            else child.kill('SIGKILL');
          } catch {}
        }, 2000);
        escalation.unref();
      };
      const abort = () => {
        stopped = true;
        kill();
      };
      o.signal.addEventListener('abort', abort, { once: true });
      if (o.signal.aborted) abort();
      const timer = setTimeout(() => {
        timedOut = true;
        kill();
      }, o.timeout * 1000);
      const lines = createInterface({ input: child.stdout });
      lines.on('line', (line) => {
        try {
          const event = JSON.parse(line);
          if (event.type === 'system' && event.subtype === 'init') threadId = event.session_id;
          if (event.type === 'assistant')
            for (const block of event.message?.content ?? [])
              if (block.type === 'text' && block.text) lastText = String(block.text);
          if (event.type === 'result') {
            resultSeen = true;
            threadId = event.session_id ?? threadId;
            if (event.is_error || event.subtype !== 'success') {
              engineFailed = true;
              error =
                (typeof event.result === 'string' && event.result) ||
                event.subtype ||
                'Engine failed';
            } else
              output = String(
                event.structured_output !== undefined
                  ? JSON.stringify(event.structured_output)
                  : (event.result ?? lastText),
              ).slice(0, 100000);
          }
          for (const translated of translateClaudeEvent(event, tools))
            o.onEvent(translated.type, translated.payload);
        } catch {
          o.onEvent('runtime.unparsed', { text: line.slice(0, 16000) });
        }
      });
      child.stderr.on('data', (chunk) => {
        error = (error + chunk).slice(-16000);
        o.onEvent('runtime.stderr', { text: String(chunk).slice(0, 16000) });
      });
      child.stdin.on('error', () => {});
      child.stdin.end(prompt);
      const cleanup = () => {
        untrack();
        clearTimeout(timer);
        if (escalation) clearTimeout(escalation);
        o.signal.removeEventListener('abort', abort);
        lines.close();
      };
      child.on('error', (err) => {
        cleanup();
        reject(err);
      });
      child.on('close', (code) => {
        cleanup();
        if (stopped) reject(new Error('Cancelled by user'));
        else if (timedOut) reject(new Error('Maximum runtime exceeded'));
        else if (code !== 0 || engineFailed)
          reject(new Error(error || `Claude exited with ${code}`));
        else if (!resultSeen) reject(new Error('Claude exited without a result event'));
        else resolve({ output, threadId });
      });
    });
  }
}
