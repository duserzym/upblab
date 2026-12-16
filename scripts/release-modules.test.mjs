import assert from 'node:assert/strict';
import test from 'node:test';
import { modulePolicy, verifyModules } from './release-modules.mjs';

const pin = { name: 'grainatlas', version: '1.2.3', url: 'https://github.com/example/atlas/releases/download/v1.2.3/web.tar.gz', sha256: 'a'.repeat(64), local: '../atlas' };
const service = { name: 'upbdb-service', kind: 'service', platforms: { 'macos-arm64': { url: null } } };
const lock = { lockVersion: 1, modules: [pin, service] };
const result = { modules: [{ ...pin, source: 'release' }], services: [], skipped: ['upbdb-service'] };

test('requires a verified published GrainAtlas pin and explicitly allows only the unreleased service omission', () => {
  assert.deepEqual(modulePolicy(lock, 'macos-arm64'), ['upbdb-service']);
  verifyModules(lock, result, 'macos-arm64');
  for (const url of [null, 'file:///tmp/local.tar.gz', 'https://example.invalid/build.tar.gz']) {
    assert.throws(() => modulePolicy({ ...lock, modules: [{ ...pin, url }] }, 'macos-arm64'), /published archive/);
  }
  assert.throws(() => modulePolicy({ ...lock, modules: [] }, 'macos-arm64'), /GrainAtlas pin/);
  assert.throws(() => modulePolicy({ ...lock, modules: [{ ...pin, sha256: null }] }, 'macos-arm64'), /SHA-256/);
  assert.throws(() => modulePolicy({ ...lock, modules: [pin, { ...service, name: 'other' }] }, 'macos-arm64'), /Unknown unavailable service/);
});

test('missing, local, wrong-version or wrong-hash modules cannot produce a lesser release', () => {
  for (const modules of [[], [{ ...pin, source: 'local' }], [{ ...pin, source: 'release', version: '0.0.0' }], [{ ...pin, source: 'release', sha256: 'b'.repeat(64) }]]) {
    assert.throws(() => verifyModules(lock, { ...result, modules }, 'macos-arm64'));
  }
  assert.throws(() => verifyModules(lock, { ...result, skipped: ['grainatlas', 'upbdb-service'] }, 'macos-arm64'), /Unexpected missing/);
});
