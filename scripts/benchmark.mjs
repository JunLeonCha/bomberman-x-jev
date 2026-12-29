import { build } from 'esbuild';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const outfile = resolve(root, 'packages/bot-agents/dist/benchmark.mjs');
await build({
  entryPoints: [resolve(root, 'packages/bot-agents/src/benchmark/cli.ts')],
  outfile, bundle: true, platform: 'node', format: 'esm', target: 'node22',
});
const child = spawn(process.execPath, [outfile, ...process.argv.slice(2)], { stdio: 'inherit', cwd: root });
child.on('error', (error) => { console.error(error); process.exitCode = 1; });
child.on('exit', (code) => { process.exitCode = code ?? 1; });
