import { accessSync, constants, realpathSync, readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

/** Locate only installed executables; never install tools or inspect authentication files. */
export function resolveCodexBinary(
  options: {
    override?: string;
    searchPath?: string;
    extensionRoot?: string;
    platform?: NodeJS.Platform;
    arch?: string;
  } = {},
): string {
  if (options.override) return options.override;
  const platform = options.platform ?? process.platform;
  const arch = options.arch ?? process.arch;
  const executable = platform === 'win32' ? 'codex.exe' : 'codex';
  const usable = (file: string) => {
    try {
      accessSync(file, constants.X_OK);
      return statSync(file).isFile() ? realpathSync(file) : undefined;
    } catch {
      return undefined;
    }
  };
  for (const directory of (options.searchPath ?? '').split(path.delimiter).filter(Boolean)) {
    const found = usable(path.join(directory, executable));
    if (found) return found;
  }
  // VS Code bundles a standalone CLI on macOS even when it is absent from shell PATH.
  if (platform === 'darwin') {
    const root = options.extensionRoot ?? path.join(homedir(), '.vscode', 'extensions');
    try {
      const entries = readdirSync(root)
        .filter((name) => /^openai\.chatgpt-\d/.test(name))
        .sort((a, b) => b.localeCompare(a, 'en', { numeric: true }));
      for (const entry of entries) {
        const found = usable(
          path.join(
            root,
            entry,
            'bin',
            arch === 'arm64' ? 'macos-aarch64' : 'macos-x86_64',
            executable,
          ),
        );
        if (found) return found;
      }
    } catch {
      /* No installed extension: preserve the normal CLI failure. */
    }
  }
  return executable;
}
