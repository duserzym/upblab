import { after, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { moduleAssetExists, moduleAssets } from '../ui/module-assets.mjs';

const root = await mkdtemp(join(tmpdir(), 'upblab-modules-'));
await mkdir(join(root, 'modules/grainatlas'), { recursive: true });
await writeFile(join(root, 'modules/grainatlas/index.html'), '<!doctype html><title>Invented module</title>');
await writeFile(join(root, 'index.html'), '<!doctype html><title>Shell</title>');
after(() => rm(root, { recursive: true, force: true }));

it('serves installed entries and leaves shell deep links alone', async () => {
  assert.equal(await moduleAssetExists('/modules/grainatlas/index.html?theme=dark', root), true);
  assert.equal(await moduleAssetExists('/modules/grainatlas/', root), true);
  assert.equal(await moduleAssetExists('/?compile=synthetic', root), null);
});
it('rejects missing module documents instead of recursively serving the shell', async () => {
  assert.equal(await moduleAssetExists('/modules/upbdb/index.html', root), false);
  assert.equal(await moduleAssetExists('/modules/manifest.json', root), false);
  assert.equal(await moduleAssetExists('/modules/%2e%2e%2findex.html', root), false);
  assert.equal(await moduleAssetExists('/modules/%broken', root), false);
});
it('finishes missing iframe requests with 404 before Vite can use its SPA fallback', async () => {
  const plugin = moduleAssets();
  plugin.configResolved({ publicDir: root });
  let middleware;
  plugin.configureServer({ middlewares: { use: handler => { middleware = handler; } } });
  const response = { statusCode: 200, headers: {}, body: '',
    setHeader(name, value) { this.headers[name] = value; },
    end(body) { this.body = body; },
  };
  let next = 0;
  await middleware({ url: '/modules/not-installed/index.html' }, response, () => next++);
  assert.equal(next, 0);
  assert.equal(response.statusCode, 404);
  assert.match(response.headers['Content-Type'], /text\/plain/);
  assert.match(response.body, /Module build not found/);
  await middleware({ url: '/modules/grainatlas/index.html' }, {}, () => next++);
  assert.equal(next, 1);
});
