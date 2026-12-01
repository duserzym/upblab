import { stat } from 'node:fs/promises';
import { resolve, sep } from 'node:path';

/** A missing module is not a shell route. Falling back to index.html would
 * mount another shell inside the module frame, recursively delaying load. */
export async function moduleAssetExists(url, publicDir) {
  const pathname = new URL(url, 'http://localhost').pathname;
  if (!pathname.startsWith('/modules/')) return null;
  let decoded;
  try { decoded = decodeURIComponent(pathname); } catch { return false; }
  const root = resolve(publicDir, 'modules');
  let file = resolve(publicDir, `.${decoded}`);
  if (!file.startsWith(root + sep)) return false;
  try {
    if ((await stat(file)).isDirectory()) file = resolve(file, 'index.html');
    return (await stat(file)).isFile();
  } catch { return false; }
}

export function moduleAssets() {
  let publicDir = '';
  return {
    name: 'module-assets',
    configResolved(config) { publicDir = config.publicDir; },
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (await moduleAssetExists(req.url ?? '/', publicDir) !== false) return next();
        res.statusCode = 404;
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.end('Module build not found. Prepare the pinned modules before opening this viewer.');
      });
    },
  };
}
