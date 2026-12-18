import { it, expect } from 'vitest';
import { mkdtemp, mkdir, writeFile, chmod, rm, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { resolveCodexBinary } from '../packages/providers/src/codex-binary';
it('honors an explicit override even when unavailable', () => {
  expect(resolveCodexBinary({ override: '/chosen/codex', searchPath: '' })).toBe('/chosen/codex');
});
it('prefers PATH and falls back to the newest executable extension', async () => {
  const root = await realpath(await mkdtemp(path.join(tmpdir(), 'codex-lookup-')));
  try {
    for (const version of ['9.0.0', '10.0.0']) {
      const dir = path.join(root, `openai.chatgpt-${version}-darwin-arm64/bin/macos-aarch64`);
      await mkdir(dir, { recursive: true });
      await writeFile(path.join(dir, 'codex'), 'fixture');
      await chmod(path.join(dir, 'codex'), 0o755);
    }
    const args = {
      extensionRoot: root,
      searchPath: '',
      platform: 'darwin' as const,
      arch: 'arm64',
    };
    expect(resolveCodexBinary(args)).toContain('10.0.0');
    await chmod(
      path.join(root, 'openai.chatgpt-10.0.0-darwin-arm64/bin/macos-aarch64/codex'),
      0o644,
    );
    expect(resolveCodexBinary(args)).toContain('9.0.0');
    const bin = path.join(root, 'bin');
    await mkdir(bin);
    await writeFile(path.join(bin, 'codex'), 'fixture');
    await chmod(path.join(bin, 'codex'), 0o755);
    expect(resolveCodexBinary({ ...args, searchPath: bin })).toBe(path.join(bin, 'codex'));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
it('preserves the normal missing-program error when no binary is installed', () => {
  expect(
    resolveCodexBinary({
      searchPath: '',
      extensionRoot: '/nonexistent-fixture-root',
      platform: 'darwin',
    }),
  ).toBe('codex');
});
