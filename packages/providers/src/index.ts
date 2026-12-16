import { mkdtemp, writeFile, rm, realpath } from 'node:fs/promises';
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
export const binary = () => process.env.CODEX_BIN || 'codex';
function capture(args: string[]) {
  return new Promise<string>((resolve, reject) => {
    execFile(
      binary(),
      args,
      {
        timeout: 10000,
        maxBuffer: 256 * 1024,
        env: { ...process.env, OPENAI_API_KEY: undefined, CODEX_API_KEY: undefined },
      },
      (err, stdout, stderr) =>
        err ? reject(new Error(stderr || err.message)) : resolve(stdout + stderr),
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
    const directory = await mkdtemp(path.join(tmpdir(), 'tjr-images-'));
    try {
      const root = await realpath(directory);
      const images: string[] = [];
      for (const [index, image] of (o.images ?? []).entries()) {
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
      return await this.executeWithImages(o, images);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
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
        env: { ...process.env, OPENAI_API_KEY: undefined, CODEX_API_KEY: undefined },
      });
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
          reject(new Error(error || `Codex exited with ${code}`));
        else if (!turnCompleted) reject(new Error('Codex exited without a completed turn event'));
        else resolve({ output, threadId });
      });
    });
  }
}
