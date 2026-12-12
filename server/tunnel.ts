import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

/**
 * Open a free Cloudflare "quick tunnel" to this server and report its public
 * https link. No Cloudflare account needed; the link changes every run.
 *
 * Uses `cloudflared` from PATH if installed, otherwise the npm package
 * downloads the official binary once (from Cloudflare's GitHub releases).
 */
export async function openTunnel(
  localUrl: string,
  onUrl: (url: string) => void,
  log: (msg: string) => void,
): Promise<() => void> {
  const cf = await import('cloudflared');

  const system = findOnPath('cloudflared');
  if (system) {
    cf.use(system);
  } else if (!fs.existsSync(cf.bin)) {
    log('downloading cloudflared (first run only)…');
    await cf.install(cf.bin);
  }

  let stopped = false;
  let tunnel: InstanceType<typeof cf.Tunnel>;
  let retries = 0;

  const start = () => {
    tunnel = cf.Tunnel.quick(localUrl);
    tunnel.on('url', (url) => {
      retries = 0;
      onUrl(url);
    });
    tunnel.on('error', (err) => log(`tunnel error: ${err.message}`));
    tunnel.on('exit', (code) => {
      if (stopped) return;
      // the quick tunnel dropped: start a new one (it gets a new link, the QR updates by itself)
      retries += 1;
      const wait = Math.min(30, 2 ** retries);
      log(`tunnel closed (code ${code}); reopening in ${wait}s`);
      setTimeout(() => !stopped && start(), wait * 1000);
    });
  };
  start();

  return () => {
    stopped = true;
    tunnel?.stop();
  };
}

function findOnPath(cmd: string): string | null {
  try {
    const out = execFileSync(process.platform === 'win32' ? 'where' : 'which', [cmd], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return out.split(/\r?\n/)[0]?.trim() || null;
  } catch {
    return null;
  }
}
