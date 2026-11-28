import { request } from 'node:http';

export function createSpriteHold(socketPath = '/.sprite/api.sock') {
  const path = '/v1/tasks/ghostme-worker';
  let held = false;
  let lastRefresh = 0;

  function call(method, expire) {
    const body = expire ? JSON.stringify({ expire }) : null;
    return new Promise((resolve, reject) => {
      const options = { socketPath, path, method, headers: { host: 'sprite' }, signal: AbortSignal.timeout(4000) };
      if (body) {
        options.headers['content-type'] = 'application/json';
        options.headers['content-length'] = Buffer.byteLength(body);
      }
      const req = request(options, response => {
        response.resume();
        if (response.statusCode === 200 || response.statusCode === 204 ||
            (method === 'DELETE' && response.statusCode === 404)) resolve();
        else reject(new Error(`Sprite task ${method} returned HTTP ${response.statusCode}`));
      });
      req.on('error', reject);
      req.end(body);
    });
  }

  return {
    async refresh(remainingMs) {
      if (Date.now() - lastRefresh < 30_000) return;
      const seconds = Math.min(120, Math.floor(remainingMs / 1000));
      if (seconds < 1) return;
      await call('PUT', seconds);
      held = true;
      lastRefresh = Date.now();
    },
    async release() {
      if (!held) return;
      await call('DELETE');
      held = false;
      lastRefresh = 0;
    }
  };
}
