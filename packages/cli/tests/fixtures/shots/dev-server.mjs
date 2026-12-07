import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { servePages } from './pages.mjs';

// Stands in for a framework's `dev` command in the pictures command's tests: `dev --port <n>`
// serves the fixture pages on that port. Like a real dev server it runs a worker process of its
// own, whose id goes to the file SHOTS_WORKER_PID names, so a test can see that stopping the
// server ends the whole process group. Its own id goes to the file SHOTS_SERVER_PID names, and
// with SHOTS_DEV_SERVER_SLOW_END it does not end when asked to (SIGTERM), as a server that still
// writes its cache: only a kill ends it.

const port = Number(process.argv[process.argv.indexOf('--port') + 1]);
if (process.argv[2] !== 'dev' || !Number.isInteger(port)) {
  console.error('Expected: dev --port <number>');
  process.exit(1);
}
if (process.env.SHOTS_DEV_SERVER_FAILS) {
  console.error('Another dev server is already running in this folder.');
  process.exit(1);
}
if (process.env.SHOTS_DEV_SERVER_SLOW_END) process.on('SIGTERM', () => {});
const worker = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
if (process.env.SHOTS_WORKER_PID) writeFileSync(process.env.SHOTS_WORKER_PID, String(worker.pid));
if (process.env.SHOTS_SERVER_PID) writeFileSync(process.env.SHOTS_SERVER_PID, String(process.pid));
// All interfaces, as the frameworks' dev servers answer on localhost.
await servePages(port, undefined);
console.log(`Ready on http://localhost:${port}`);
