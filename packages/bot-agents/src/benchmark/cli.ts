import { writeFile } from 'node:fs/promises';
import { runBenchmark } from './index';

const args = new Map(process.argv.slice(2).map(argument => {
  const separator = argument.indexOf('=');
  return separator === -1 ? [argument, ''] : [argument.slice(0, separator), argument.slice(separator + 1)];
}));
const report = runBenchmark({
  ...(args.has('--seeds') ? { seeds: args.get('--seeds')!.split(',').map(Number) } : {}),
  ...(args.has('--rotations') ? { rotations: Number(args.get('--rotations')) } : {}),
});
if (args.get('--replay-output')) await writeFile(args.get('--replay-output')!, JSON.stringify(report.games.map(game => game.replay), null, 2), 'utf8');
console.log(JSON.stringify({ ...report, games: report.games.map(({ replay: _replay, ...game }) => game) }, null, 2));
