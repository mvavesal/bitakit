import { fileURLToPath } from 'node:url';
import { startDevServer } from '../../../src/marketplace-shots.mjs';

// Stands in for the CLI while a dev server it started runs, so a test can end this process with
// a signal and see what becomes of the server: `holder.mjs <port>` starts the stand-in dev
// server on that port, prints `ready` and stays busy as the command does while it takes
// pictures; `holder.mjs <port> stop` prints `stopping` and stops the server as the command does
// at its end.

const [port, mode] = process.argv.slice(2);
const server = await startDevServer({
  directory: process.cwd(),
  command: process.execPath,
  args: [fileURLToPath(new URL('./dev-server.mjs', import.meta.url)), 'dev', '--port', port],
  probe: `http://localhost:${port}/follows`,
});
console.log('ready');
if (mode === 'stop') {
  console.log('stopping');
  await server.stop();
  console.log('stopped');
} else setInterval(() => {}, 1000);
