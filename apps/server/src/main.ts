import { fileURLToPath } from 'node:url';
import { createGameServer } from './index';

const port = Number(process.env.PORT ?? 3001);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT doit être compris entre 1 et 65535.');
const server = createGameServer({
  staticDirectory: fileURLToPath(new URL('../../web/dist/', import.meta.url)),
  ...(process.env.WEB_ORIGIN ? { allowedOrigins: process.env.WEB_ORIGIN.split(',') } : {}),
});
const url = await server.listen(port, process.env.HOST ?? '127.0.0.1');
console.log(`Serveur Bomberman prêt : ${url}`);
let closing = false;
async function shutdown(): Promise<void> {
  if (closing) return;
  closing = true;
  await server.close();
}
process.on('SIGINT', () => { void shutdown(); });
process.on('SIGTERM', () => { void shutdown(); });
