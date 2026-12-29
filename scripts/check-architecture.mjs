import { readdir, readFile } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import { builtinModules } from 'node:module';

const root = resolve(import.meta.dirname, '..');
const rules = {
  'packages/game-core/src': ['phaser', 'react', 'socket.io', 'zod', '@bomberman/protocol', '@bomberman/bot-agents', 'node:'],
  'packages/protocol/src': ['phaser', 'react', 'socket.io-client', '@bomberman/bot-agents'],
  'packages/bot-agents/src': ['phaser', 'react', 'socket.io'],
  'apps/server/src': ['phaser', 'react', '@bomberman/web'],
  'apps/web/src': ['@bomberman/bot-agents', '@bomberman/server'],
};
const failures = [];
async function files(directory) {
  const result = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) result.push(...await files(path));
    else if (/\.tsx?$/.test(entry.name) && !entry.name.endsWith('.test.ts')) result.push(path);
  }
  return result;
}
for (const [folder, forbidden] of Object.entries(rules)) {
  for (const file of await files(join(root, folder))) {
    const code = await readFile(file, 'utf8');
    for (const match of code.matchAll(/(?:from\s*|import\s*(?:\(\s*)?|require\s*\(\s*)(['"])([^'"]+)\1/g)) {
      if (forbidden.some((name) => match[2] === name || match[2].startsWith(`${name}/`) || name === 'node:' && match[2].startsWith(name))) failures.push(`${relative(root, file)} importe ${match[2]}`);
      if (folder === 'packages/game-core/src' && builtinModules.includes(match[2])) failures.push(`${relative(root, file)} importe une API Node : ${match[2]}`);
      if (match[2].startsWith('.')) {
        const target = resolve(file, '..', match[2]);
        const withinSource = relative(join(root, folder), target);
        if (withinSource.startsWith('..')) failures.push(`${relative(root, file)} sort de sa couche via ${match[2]}`);
      }
    }
    if (folder === 'packages/game-core/src' && /\b(?:Math\.random|Date\.now|setTimeout|setInterval)\s*\(/.test(code)) failures.push(`${relative(root, file)} contient une source non déterministe`);
  }
}
if (failures.length) { console.error(failures.join('\n')); process.exitCode = 1; }
else console.log('Architecture vérifiée : dépendances orientées vers le domaine et moteur sans I/O/horloge.');
