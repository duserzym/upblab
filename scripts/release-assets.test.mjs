import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { assembleRelease, releaseFiles } from './release-assets.mjs';

const version = '1.2.3';
const expected = [`UPb-Lab_${version}_aarch64.dmg`, `UPb-Lab_${version}_aarch64.app.tar.gz`, `UPb-Lab_${version}_aarch64.app.tar.gz.sig`, 'latest.json'];
function fixture(signed = true) {
  const root = mkdtempSync(join(tmpdir(), 'release-assets-'));
  for (const dir of ['dist', 'src-tauri', 'release-notes']) mkdirSync(join(root, dir));
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const id = Buffer.alloc(8, 7);
  const packet = Buffer.concat([Buffer.from('Ed'), id, publicKey.export({ format: 'der', type: 'spki' }).subarray(-32)]);
  const pubkey = Buffer.from(`untrusted comment: test key\n${packet.toString('base64')}\n`).toString('base64');
  writeFileSync(join(root, 'src-tauri/tauri.conf.json'), JSON.stringify({ productName: 'UPb Lab', version, plugins: { updater: { pubkey } } }));
  writeFileSync(join(root, `release-notes/${version}.md`), '- Invented change.\n');
  for (const name of expected.filter((name) => name !== 'latest.json' && !name.endsWith('.sig'))) writeFileSync(join(root, 'dist', name), 'invented build');
  if (signed) {
    const bytes = Buffer.from('invented build');
    const sig = sign(null, createHash('blake2b512').update(bytes).digest(), privateKey);
    const comment = 'timestamp:123';
    const packet = Buffer.concat([Buffer.from('ED'), id, sig]);
    const global = sign(null, Buffer.concat([sig, Buffer.from(comment)]), privateKey);
    const signature = Buffer.from(`untrusted comment: test signature\n${packet.toString('base64')}\ntrusted comment: ${comment}\n${global.toString('base64')}\n`).toString('base64');
    writeFileSync(join(root, 'dist', 'UPb-Lab_1.2.3_aarch64.app.tar.gz.sig'), signature);
  }
  return root;
}

test('signed release exactly preserves local asset names, checksum order, platform and URL', async () => {
  const root = fixture();
  try {
    assert.deepEqual(releaseFiles(version), expected);
    await assembleRelease(root, version);
    assert.deepEqual(readdirSync(join(root, 'dist')).sort(), [...expected, 'SHA256SUMS.txt'].sort());
    const sums = readFileSync(join(root, 'dist/SHA256SUMS.txt'), 'utf8');
    assert.equal(sums, expected.map((name) => `${createHash('sha256').update(readFileSync(join(root, 'dist', name))).digest('hex')}  ${name}\n`).join(''));
    const feed = JSON.parse(readFileSync(join(root, 'dist/latest.json')));
    assert.deepEqual(Object.keys(feed.platforms), ['darwin-aarch64']);
    assert.equal(feed.platforms['darwin-aarch64'].url, `https://github.com/duserzym/upblab/releases/download/v${version}/UPb-Lab_${version}_aarch64.app.tar.gz`);
    assert.equal(feed.notes, '- Invented change.');
    await assembleRelease(root, version, { verifyOnly: true });
    assert.equal(readFileSync(join(root, 'dist/SHA256SUMS.txt'), 'utf8'), sums);
    writeFileSync(join(root, 'dist/SHA256SUMS.txt'), 'tampered');
    await assert.rejects(assembleRelease(root, version, { verifyOnly: true }), /checksums differ/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('keyless dry run keeps every unsigned asset, omits feed, and cannot publish', async () => {
  const root = fixture(false);
  try {
    await assert.rejects(assembleRelease(root, version), /requires the updater signature/);
    const result = await assembleRelease(root, version, { publish: false });
    assert.equal(result.signed, false);
    assert.deepEqual(readdirSync(join(root, 'dist')).sort(), [...expected.filter((name) => name !== 'latest.json' && !name.endsWith('.sig')), 'SHA256SUMS.txt'].sort());
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('missing, extra and tampered build assets stop publication', async () => {
  for (const change of ['missing', 'extra', 'tampered']) {
    const root = fixture();
    try {
      const mac = join(root, 'dist/UPb-Lab_1.2.3_aarch64.app.tar.gz');
      if (change === 'missing') rmSync(mac);
      if (change === 'extra') writeFileSync(join(root, 'dist/unexpected.exe'), 'extra');
      if (change === 'tampered') writeFileSync(mac, 'tampered');
      await assert.rejects(assembleRelease(root, version));
    } finally { rmSync(root, { recursive: true, force: true }); }
  }
});
