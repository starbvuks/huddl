// Starts Huddl: `node server.mjs`, then open http://127.0.0.1:4749. What it is made of is put together in src/app/create.mjs.
import './src/lean.mjs';
import path from 'node:path';
import { createApp } from './src/app/create.mjs';
import { startHousekeeping } from './src/app/housekeeping.mjs';
import { createServer } from './src/http/serve.mjs';
import { BASE } from './src/platform.mjs';

const { env } = process;
const HOST = '127.0.0.1', // never the network: whoever reaches this can run commands here
  PORT = +(env.IDEA_ROOM_PORT || 4749),
  DATA = env.IDEA_ROOM_DATA || path.join(BASE, 'workspace');
if (/^com\.idea-room/.test(env.XPC_SERVICE_NAME ?? '')) process.title = 'Huddl'; // the name macOS shows for it

const app = await createApp({
  data: DATA,
  host: HOST,
  port: PORT,
  firstRoom: env.IDEA_ROOM_FIRST ?? BASE,
  guestPort: +(env.HUDDL_GUEST_PORT || PORT + 11),
  guestHost: env.HUDDL_GUEST_HOST,
});
const server = createServer(app, PORT);
server.on('error', e => {
  console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is already in use. Is Huddl already open?` : e.message);
  process.exit(1);
});
server.listen(PORT, HOST, () => console.log(`Huddl: http://${HOST}:${PORT}`));
startHousekeeping(app, path.join(DATA, 'going.json'));
