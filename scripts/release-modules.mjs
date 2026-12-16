// CI must bundle the pinned release modules, never a sibling development build.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { currentPlatform, fetchModules } from './fetch-modules.mjs';

export function modulePolicy(lock, platform) {
  assert.equal(lock.lockVersion, 1);
  assert.ok(lock.modules.some((module) => module.name === 'grainatlas'), 'GrainAtlas pin is required');
  const omitted = [];
  for (const module of lock.modules) {
    const pin = module.kind === 'service' ? module.platforms?.[platform] : module;
    if (module.kind === 'service' && !pin?.url) {
      // This is the same explicit omission as the released Lab server only build.
      assert.equal(module.name, 'upbdb-service', 'Unknown unavailable service');
      omitted.push(module.name);
      continue;
    }
    assert.match(pin?.url ?? '', /^https:\/\/github\.com\/[^/]+\/[^/]+\/releases\/download\//, `${module.name}: a published archive is required; no local fallback`);
    assert.match(pin.sha256 ?? '', /^[0-9a-f]{64}$/, `${module.name}: archive SHA-256 is required`);
  }
  return omitted;
}

export function verifyModules(lock, result, platform) {
  assert.deepEqual([...result.skipped].sort(), modulePolicy(lock, platform).sort(), 'Unexpected missing modules');
  for (const module of lock.modules) {
    if (result.skipped.includes(module.name)) continue;
    const service = module.kind === 'service';
    const pin = service ? module.platforms[platform] : module;
    const installed = (service ? result.services : result.modules).find((item) => item.name === module.name);
    assert.ok(installed, `${module.name}: pinned module must be bundled`);
    assert.equal(installed.source, 'release');
    assert.equal(installed.version, module.version);
    assert.equal(installed.sha256, pin.sha256);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const lock = JSON.parse(readFileSync('modules.lock.json', 'utf8'));
  const platform = currentPlatform();
  for (const name of modulePolicy(lock, platform)) console.log(`::warning::${name} has no published bundle; matching the released Lab server only build (no local checkout copied).`);
  const result = await fetchModules({ prefer: 'release', platform });
  verifyModules(lock, result, platform);
}
