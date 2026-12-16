import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { releaseFeed } from './release-feed.mjs';

export function releaseFiles(version) {
  assert.match(version, /^\d+\.\d+\.\d+$/);
  const stem = `UPb-Lab_${version}_aarch64`;
  const mac = `${stem}.app.tar.gz`;
  return [`${stem}.dmg`, mac, `${mac}.sig`, 'latest.json'];
}

export async function assembleRelease(root, version, { publish = true, verifyOnly = false } = {}) {
  const files = releaseFiles(version);
  const mac = files.find((name) => name.endsWith('.app.tar.gz'));
  const stem = mac.slice(0, -'.app.tar.gz'.length);
  const path = (name) => resolve(root, 'dist', name);
  const signed = existsSync(path(`${mac}.sig`));
  if (!signed && publish) throw new Error('Publishing requires the updater signature');
  const expected = signed ? files : files.filter((name) => name !== 'latest.json' && !name.endsWith('.sig'));
  const inputs = verifyOnly ? [...expected, 'SHA256SUMS.txt'] : expected.filter((name) => name !== 'latest.json');
  assert.deepEqual(readdirSync(path('')).sort(), inputs.sort(), 'Unexpected or missing release assets');
  if (signed) {
    // The existing feed writer verifies against this repository's committed public key.
    // On a publication recheck, preserve the feed timestamp already included in checksums.
    const previous = verifyOnly ? readFileSync(path('latest.json'), 'utf8') : null;
    const feed = await releaseFeed({ root, version, platforms: { 'darwin-aarch64': path(mac) }, dmg: path(`${stem}.dmg`), assetsDir: path(''), out: path('latest.json') });
    assert.deepEqual(Object.keys(feed.platforms), ['darwin-aarch64']);
    assert.equal(feed.platforms['darwin-aarch64'].url, `https://github.com/duserzym/upblab/releases/download/v${version}/${mac}`);
    if (previous) {
      const saved = JSON.parse(previous);
      assert.deepEqual({ ...feed, pub_date: saved.pub_date }, saved, 'Feed differs from verified artifacts');
      writeFileSync(path('latest.json'), previous);
    }
  } else console.log('::warning::No updater key in this dry run; skipping signature verification and latest.json only.');
  const sums = expected.map((name) => `${createHash('sha256').update(readFileSync(path(name))).digest('hex')}  ${name}\n`).join('');
  if (verifyOnly) assert.equal(readFileSync(path('SHA256SUMS.txt'), 'utf8'), sums, 'Release checksums differ');
  else writeFileSync(path('SHA256SUMS.txt'), sums);
  return { signed, files: [...expected, 'SHA256SUMS.txt'] };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await assembleRelease(process.cwd(), process.env.RELEASE_VERSION, { publish: process.env.PUBLISH === 'true' });
}
