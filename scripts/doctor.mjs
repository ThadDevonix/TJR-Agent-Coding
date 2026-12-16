import { execFileSync } from 'node:child_process';
console.log('Node:', process.version);
console.log('Studio requires Node >=22.13 and a ChatGPT-authenticated Codex CLI.');
for (const [label, executable, args] of [
  ['Codex version', process.env.CODEX_BIN || 'codex', ['--version']],
  ['Codex authentication', process.env.CODEX_BIN || 'codex', ['login', 'status']],
  ['Git', 'git', ['--version']],
]) {
  try {
    const output = execFileSync(executable, args, {
      encoding: 'utf8',
      timeout: 10000,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    console.log(label + ':', output.trim());
  } catch (error) {
    console.log(label + ': unavailable —', String(error.stderr || error.message).trim());
  }
}
