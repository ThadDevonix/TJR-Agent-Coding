import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { mkdir, readFile, realpath, writeFile, rm, lstat } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Store } from './store.js';
import type { Project } from '../../../packages/shared/src/types.js';
import { scopedPath, redact, within } from '../../../packages/security/src/index.js';

const input = z.object({
  projectId: z.string().min(1),
  platform: z.enum(['ios', 'android']),
  action: z.enum(['devices', 'boot', 'screenshot', 'launch', 'build']),
  device: z.string().max(80).default(''),
  appId: z
    .string()
    .regex(/^[A-Za-z][A-Za-z0-9_-]*(\.[A-Za-z0-9_-]+)+$/)
    .optional(),
  expoPort: z.number().int().min(1024).max(65535).optional(),
  workspace: z.string().max(300).optional(),
  scheme: z
    .string()
    .regex(/^[A-Za-z0-9][A-Za-z0-9 _-]{0,99}$/)
    .optional(),
});
export type MobileInput = z.infer<typeof input>;
export interface MobileJob {
  id: string;
  request: MobileInput;
  status: 'waiting_approval' | 'working' | 'completed' | 'failed' | 'cancelled';
  command: string;
  args: string[];
  cwd: string;
  output: string;
  createdAt: string;
  endedAt?: string;
  screenshot?: boolean;
}
export type MobileExecutor = (
  command: string,
  args: string[],
  cwd: string,
  signal: AbortSignal,
  onOutput: (chunk: string) => void,
  binary: boolean,
) => Promise<Buffer>;
const nativeChildren = new Set<number>();
process.on('exit', () => {
  for (const pid of nativeChildren) {
    try {
      if (process.platform !== 'win32') process.kill(-pid, 'SIGTERM');
      else process.kill(pid);
    } catch {}
  }
});
export const nativeMobileExecute: MobileExecutor = (command, args, cwd, signal, onOutput, binary) =>
  new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd,
      detached: process.platform !== 'win32',
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        PATH: process.env.PATH,
        HOME: os.homedir(),
        TMPDIR: os.tmpdir(),
        LANG: 'en_US.UTF-8',
        EXPO_NO_DOTENV: '1',
        ANDROID_HOME: path.join(os.homedir(), 'Library/Android/sdk'),
      },
    });
    if (child.pid) nativeChildren.add(child.pid);
    const chunks: Buffer[] = [];
    let size = 0;
    let failure: Error | undefined;
    const stop = () => {
      try {
        if (child.pid && process.platform !== 'win32') process.kill(-child.pid, 'SIGTERM');
        else child.kill();
      } catch {}
    };
    const abort = () => {
      failure = new Error('Cancelled');
      stop();
    };
    signal.addEventListener('abort', abort, { once: true });
    if (signal.aborted) abort();
    const timer = setTimeout(() => {
      failure = new Error('Mobile tool timeout');
      stop();
    }, 15 * 60_000);
    const force = setInterval(() => {
      if (failure) {
        try {
          if (child.pid && process.platform !== 'win32') process.kill(-child.pid, 'SIGKILL');
          else child.kill('SIGKILL');
        } catch {}
      }
    }, 2000);
    child.stdout.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (binary) {
        if (size > 20 * 1024 * 1024) {
          failure = new Error('Screenshot too large');
          stop();
        } else chunks.push(chunk);
      } else onOutput(String(chunk));
    });
    child.stderr.on('data', (chunk: Buffer) => onOutput(String(chunk)));
    const clean = () => {
      if (child.pid) nativeChildren.delete(child.pid);
      clearTimeout(timer);
      clearInterval(force);
      signal.removeEventListener('abort', abort);
    };
    child.on('error', (error) => {
      clean();
      reject(error);
    });
    child.on('close', (code) => {
      clean();
      if (failure || code !== 0) reject(failure ?? new Error(`Tool exited with ${code}`));
      else resolve(Buffer.concat(chunks));
    });
  });

export function registerMobileTests(
  app: FastifyInstance,
  store: Store,
  execute: MobileExecutor = nativeMobileExecute,
) {
  const jobs = new Map<string, MobileJob>(
    store.all<MobileJob>('mobile-tests').map((job) => {
      if (job.status === 'working') {
        job.status = 'failed';
        job.output += '\nServer restarted; native result unverified';
        store.put('mobile-tests', job.id, job);
      }
      return [job.id, job];
    }),
  );
  const save = (job: MobileJob) => store.put('mobile-tests', job.id, job);
  let active: { id: string; controller: AbortController; done: Promise<void> } | undefined;
  const clearActive = (id: string) => {
    if (active?.id === id) active = undefined;
  };
  const required = (id: string) => {
    const job = jobs.get(id);
    if (!job) throw new Error('Mobile request not found');
    return job;
  };
  const projectRoot = async (id: string) => {
    const project = store.get<Project>('projects', id);
    if (!project || project.archived) throw new Error('Project unavailable');
    if ((await realpath(project.path)) !== project.path) throw new Error('Workspace root changed');
    return project.path;
  };
  const artifactRoot = async () => {
    const base = await realpath(store.directory);
    await mkdir(path.join(base, 'mobile-artifacts'), { recursive: true, mode: 0o700 });
    const root = await realpath(path.join(base, 'mobile-artifacts'));
    if (!within(base, root)) throw new Error('Artifact directory escapes private storage');
    return root;
  };
  const plan = async (request: MobileInput, id: string) => {
    const cwd = await projectRoot(request.projectId);
    const sdk = path.join(os.homedir(), 'Library/Android/sdk');
    if (request.action === 'devices')
      return {
        cwd,
        command:
          request.platform === 'ios' ? '/usr/bin/xcrun' : path.join(sdk, 'platform-tools/adb'),
        args:
          request.platform === 'ios'
            ? ['simctl', 'list', 'devices', 'available', '--json']
            : ['devices', '-l'],
      };
    if (request.platform === 'ios') {
      if (
        request.action !== 'build' &&
        !/^[A-Fa-f0-9]{8}(-[A-Fa-f0-9]{4}){3}-[A-Fa-f0-9]{12}$/.test(request.device)
      )
        throw new Error('Choose an explicit iOS Simulator UUID');
      if (request.action === 'boot')
        return { cwd, command: '/usr/bin/xcrun', args: ['simctl', 'boot', request.device] };
      if (request.action === 'launch') {
        if (!request.appId) throw new Error('Bundle ID required');
        return {
          cwd,
          command: '/usr/bin/xcrun',
          args: [
            'simctl',
            'launch',
            ...(request.expoPort ? ['--terminate-running-process'] : []),
            request.device,
            request.appId,
            ...(request.expoPort
              ? [
                  '--initialUrl',
                  `http://127.0.0.1:${request.expoPort}/?__expo_disable_auto_launch=1`,
                ]
              : []),
          ],
        };
      }
      if (request.action === 'screenshot') {
        const file = path.join(await artifactRoot(), id + '.pending.png');
        try {
          await lstat(file);
          throw new Error('Screenshot staging file already exists');
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
        }
        return {
          cwd,
          command: '/usr/bin/xcrun',
          args: ['simctl', 'io', request.device, 'screenshot', '--type=png', file],
        };
      }
      if (!request.workspace?.endsWith('.xcworkspace') || !request.scheme)
        throw new Error(
          'Existing .xcworkspace path and scheme required. Expo projects need native preparation first.',
        );
      const workspace = await scopedPath(cwd, request.workspace);
      const output = path.join(os.tmpdir(), 'tjr-mobile-build-' + id);
      return {
        cwd,
        command: '/usr/bin/xcodebuild',
        args: [
          '-workspace',
          workspace,
          '-scheme',
          request.scheme,
          '-configuration',
          'Debug',
          '-sdk',
          'iphonesimulator',
          '-destination',
          'generic/platform=iOS Simulator',
          '-derivedDataPath',
          output,
          'CODE_SIGNING_ALLOWED=NO',
          'build',
        ],
      };
    }
    if (request.action === 'build') {
      const wrapper = await scopedPath(cwd, 'android/gradlew');
      return {
        cwd: path.dirname(wrapper),
        command: '/bin/sh',
        args: [wrapper, '--offline', '--no-daemon', ':app:assembleDebug', ':app:testDebugUnitTest'],
      };
    }
    if (!/^emulator-\d{4,5}$/.test(request.device))
      throw new Error(
        'Only an explicit running Android Emulator is allowed; physical devices are excluded',
      );
    if (request.action === 'boot')
      throw new Error(
        'Start the Android AVD in Android Studio first, then use its emulator serial',
      );
    const adb = path.join(sdk, 'platform-tools/adb');
    if (request.action === 'launch') {
      if (!request.appId) throw new Error('Application ID required');
      return {
        cwd,
        command: adb,
        args: [
          '-s',
          request.device,
          'shell',
          'monkey',
          '-p',
          request.appId,
          '-c',
          'android.intent.category.LAUNCHER',
          '1',
        ],
      };
    }
    return { cwd, command: adb, args: ['-s', request.device, 'exec-out', 'screencap', '-p'] };
  };
  const prepare = async (raw: unknown) => {
    if ([...jobs.values()].filter((job) => job.status === 'waiting_approval').length >= 20)
      throw new Error('Review or cancel pending mobile requests before preparing more');
    const request = input.parse(raw);
    const id = randomUUID();
    const prepared = await plan(request, id);
    const job: MobileJob = {
      id,
      request,
      ...prepared,
      status: 'waiting_approval',
      output: '',
      createdAt: new Date().toISOString(),
    };
    jobs.set(id, job);
    save(job);
    return job;
  };
  app.post('/api/mobile-tests', async (req) => prepare(req.body));
  app.get('/api/mobile-tests', async (req) => {
    const query = z.object({ projectId: z.string() }).parse(req.query);
    return [...jobs.values()]
      .filter((job) => job.request.projectId === query.projectId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  });
  app.post('/api/mobile-tests/:id/approval', async (req) => {
    const job = required(z.object({ id: z.string() }).parse(req.params).id);
    const { approved } = z.object({ approved: z.boolean() }).parse(req.body);
    if (job.status !== 'waiting_approval')
      throw new Error('Mobile request is not awaiting approval');
    if (!approved) {
      job.status = 'cancelled';
      save(job);
      return job;
    }
    if (active)
      throw new Error(
        `กำลังรันคำสั่ง native ${required(active.id).request.action} อยู่ กรุณารอให้เสร็จหรือยกเลิกงานนั้นก่อน`,
      );
    const prepared = await plan(job.request, job.id);
    if (
      prepared.cwd !== job.cwd ||
      prepared.command !== job.command ||
      JSON.stringify(prepared.args) !== JSON.stringify(job.args)
    )
      throw new Error('Mobile command changed; request approval again');
    const controller = new AbortController();
    job.status = 'working';
    save(job);
    const done = (async () => {
      try {
        let image = await execute(
          job.command,
          job.args,
          job.cwd,
          controller.signal,
          (chunk) => {
            job.output = redact(job.output + chunk).slice(-60000);
          },
          job.request.action === 'screenshot' && job.request.platform === 'android',
        );
        if (controller.signal.aborted) throw new Error('Cancelled');
        if (job.request.action === 'screenshot') {
          if (job.request.platform === 'ios') {
            const pending = await scopedPath(await artifactRoot(), job.id + '.pending.png');
            if ((await lstat(pending)).size > 20 * 1024 * 1024)
              throw new Error('Screenshot too large');
            image = await readFile(pending);
          }

          if (!image.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])))
            throw new Error('Tool did not return a PNG screenshot');
          if (
            image.length < 24 ||
            image.toString('ascii', 12, 16) !== 'IHDR' ||
            !image.readUInt32BE(16) ||
            !image.readUInt32BE(20)
          )
            throw new Error('Invalid PNG dimensions');
          job.output += `\nScreenshot captured: ${image.readUInt32BE(16)} × ${image.readUInt32BE(20)} pixels. No UI assertion was performed.`;
          await mkdir(path.join(store.directory, 'mobile-artifacts'), {
            recursive: true,
            mode: 0o700,
          });
          const root = await realpath(path.join(store.directory, 'mobile-artifacts'));
          if (!within(await realpath(store.directory), root))
            throw new Error('Artifact directory escapes private storage');
          await writeFile(path.join(root, job.id + '.png'), image, { flag: 'wx', mode: 0o600 });
          job.screenshot = true;
        }
        job.status = 'completed';
      } catch (error) {
        job.status = controller.signal.aborted ? 'cancelled' : 'failed';
        job.output = redact(job.output + '\n' + (error as Error).message).slice(-60000);
      } finally {
        if (job.request.action === 'screenshot' && job.request.platform === 'ios') {
          try {
            await rm(path.join(await artifactRoot(), job.id + '.pending.png'), { force: true });
          } catch (error) {
            job.output += `\nStaging cleanup failed: ${(error as Error).message}`;
          }
        }
        job.endedAt = new Date().toISOString();
        save(job);
        clearActive(job.id);
      }
    })();
    active = { id: job.id, controller, done };
    return job;
  });
  app.post('/api/mobile-tests/:id/cancel', async (req) => {
    const job = required(z.object({ id: z.string() }).parse(req.params).id);
    if (active?.id === job.id) active.controller.abort();
    else if (job.status === 'waiting_approval') job.status = 'cancelled';
    save(job);
    return job;
  });
  app.get('/api/mobile-tests/:id/screenshot', async (req, reply) => {
    const job = required(z.object({ id: z.string() }).parse(req.params).id);
    if (!job.screenshot) return reply.code(404).send({ error: 'No screenshot' });
    const file = await scopedPath(
      await realpath(store.directory),
      `mobile-artifacts/${job.id}.png`,
    );
    return reply
      .header('Cache-Control', 'no-store')
      .type('image/png')
      .send(await readFile(file));
  });
  app.addHook('preClose', async () => {
    if (active) {
      const running = active;
      running.controller.abort();
      await running.done;
    }
  });
  return { prepare };
}
