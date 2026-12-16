import { realpath, stat, readdir } from 'node:fs/promises';
import path from 'node:path';
export function within(root: string, target: string) {
  const rel = path.relative(root, target);
  return rel === '' || (!rel.startsWith('..' + path.sep) && rel !== '..' && !path.isAbsolute(rel));
}
export const sensitive = (p: string) =>
  p
    .split(/[\\/]/)
    .some(
      (s) =>
        s === '..' ||
        s.startsWith('.') ||
        ['node_modules', 'dist', 'vendor', 'coverage'].includes(s),
    ) || /(?:secret|credential|private[-_]?key)|\.(?:pem|key|p12|pfx)$/i.test(p);
export async function scopedPath(root: string, relative: string) {
  if (path.isAbsolute(relative) || sensitive(relative)) throw new Error('Path is restricted');
  const base = await realpath(root);
  if (base !== path.resolve(root)) throw new Error('Workspace root changed');
  const resolved = await realpath(path.resolve(base, relative));
  if (!within(base, resolved)) throw new Error('Path escapes workspace');
  return resolved;
}
export async function validateWorkspace(input: string) {
  const resolved = await realpath(input);
  if (!(await stat(resolved)).isDirectory()) throw new Error('Workspace must be a directory');
  if (resolved === path.parse(resolved).root || resolved === process.env.HOME)
    throw new Error('Choose a project directory, not the filesystem or home root');
  return resolved;
}
export async function listFiles(
  root: string,
  relative = '',
  budget = { count: 0 },
): Promise<string[]> {
  const dir = relative ? await scopedPath(root, relative) : await realpath(root);
  if ((await realpath(root)) !== path.resolve(root)) throw new Error('Workspace root changed');
  const result: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (budget.count >= 1500) break;
    const name = path.posix.join(relative, entry.name);
    if (sensitive(name) || entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) result.push(...(await listFiles(root, name, budget)));
    else if (entry.isFile()) {
      result.push(name);
      budget.count++;
    }
  }
  return result;
}
export function redact(input: string) {
  return input
    .replace(/\b(?:sk-[A-Za-z0-9_-]{12,}|gh[pousr]_[A-Za-z0-9_]{15,})\b/g, '[REDACTED]')
    .replace(
      /((?:password|api[_-]?key|access[_-]?token|authorization|secret)\s*[=:]\s*)(?:Bearer\s+)?[^\s,;"'}]+/gi,
      '$1[REDACTED]',
    );
}
