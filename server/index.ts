import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';

// Project folder = the nearest folder above this file that has package.json
// (works for both `tsx server/index.ts` and the built dist/server/index.js).
let root = path.dirname(fileURLToPath(import.meta.url));
while (!fs.existsSync(path.join(root, 'package.json')) && path.dirname(root) !== root) root = path.dirname(root);

// Read .env if there is one (built into Node, no extra package needed).
const envFile = path.join(root, '.env');
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);

const env = process.env;
const num = (v: string | undefined, d: number) => (v === undefined || v.trim() === '' || Number.isNaN(Number(v)) ? d : Number(v));
const bool = (v: string | undefined) => ['1', 'true', 'yes', 'on'].includes((v ?? '').trim().toLowerCase());
const log = (msg: string) => console.log(`[${new Date().toLocaleTimeString()}] ${msg}`);

const useTunnel = process.argv.includes('--tunnel') || bool(env.TUNNEL);
const port = num(env.PORT, 3000);
const host = env.HOST || '0.0.0.0';

let adminPassword = env.ADMIN_PASSWORD?.trim() ?? '';
const generated = !adminPassword;
if (generated) adminPassword = randomBytes(6).toString('base64url');

const webDir = path.join(root, 'dist', 'web');
if (!fs.existsSync(path.join(webDir, 'index.html'))) {
  console.warn('\n⚠ The web pages are not built yet. Run "npm run build" first.\n');
}

const { httpServer, setJoinUrl } = createApp({
  adminPassword,
  dataDir: env.DATA_DIR || path.join(root, 'data'),
  webDir,
  maxQueue: num(env.MAX_QUEUE, 200),
  maxPerGuest: num(env.MAX_PER_GUEST, 0),
  allowDuplicates: bool(env.ALLOW_DUPLICATES),
  addCooldownSeconds: num(env.ADD_COOLDOWN_SECONDS, 0),
  maxDurationMinutes: num(env.MAX_SONG_MINUTES, 0),
  publicUrl: env.PUBLIC_URL?.trim() || env.RENDER_EXTERNAL_URL || null,
  trustProxy: bool(env.TRUST_PROXY) || useTunnel || Boolean(env.RENDER),
  log,
});

let closeTunnel: (() => void) | null = null;

httpServer.on('error', (err: NodeJS.ErrnoException) => {
  if (err.code === 'EADDRINUSE') console.error(`\n✖ Port ${port} is already in use. Close the other program or set PORT=3001 in .env\n`);
  else console.error(err);
  process.exit(1);
});

httpServer.listen(port, host, async () => {
  const lan = Object.values(os.networkInterfaces())
    .flat()
    .filter((i) => i && i.family === 'IPv4' && !i.internal)
    .map((i) => `http://${i!.address}:${port}`);
  console.log('\n🎵 YouTube Party Queue is running');
  console.log(`   Guests : http://localhost:${port}/ ${lan.length ? `  (same Wi-Fi: ${lan.join(', ')})` : ''}`);
  console.log(`   Player : http://localhost:${port}/player   ← open on the computer with the speakers`);
  console.log(`   Admin  : http://localhost:${port}/admin`);
  if (generated) {
    console.log(`\n   ⚠ ADMIN_PASSWORD is not set. Password for this run only: ${adminPassword}`);
    console.log('     Put ADMIN_PASSWORD=... in .env to choose your own.');
  }
  console.log('');

  if (useTunnel) {
    log('opening a public link with Cloudflare Tunnel…');
    try {
      closeTunnel = await openTunnel(`http://localhost:${port}`, (url) => {
        setJoinUrl(url);
        console.log(`\n   🌍 Public link for guests: ${url}\n      (also shown as a QR code on the player screen)\n`);
      }, log);
    } catch (err) {
      log(`could not open the tunnel: ${(err as Error).message}`);
      log('the app still works on this computer and the same Wi-Fi; see README "Troubleshooting"');
    }
  }
});

async function openTunnel(...args: Parameters<typeof import('./tunnel.js').openTunnel>) {
  const { openTunnel } = await import('./tunnel.js');
  return openTunnel(...args);
}

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => {
    log('shutting down');
    closeTunnel?.();
    httpServer.close();
    setTimeout(() => process.exit(0), 300).unref();
  });
}
