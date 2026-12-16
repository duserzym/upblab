import assert from 'node:assert/strict';
import test from 'node:test';
import { releasePlan, signingWarnings } from './release-plan.mjs';
const input = { event: 'push', ref: 'refs/heads/main', dryRun: 'false', tagExists: false, release: null };
test('a new release publishes, existing tags or published releases skip all builds', () => {
  assert.deepEqual(releasePlan(input), { build: true, publish: true });
  for (const existing of [{ tagExists: true }, { release: { draft: false } }]) {
    assert.deepEqual(releasePlan({ ...input, ...existing }), { build: false, publish: false });
  }
});
test('a leftover draft permits recovery', () => {
  assert.deepEqual(releasePlan({ ...input, release: { draft: true } }), { build: true, publish: true });
});
test('dry runs build existing versions on any branch and never publish', () => {
  assert.deepEqual(releasePlan({ ...input, event: 'workflow_dispatch', ref: 'refs/heads/topic', dryRun: 'true', tagExists: true, release: { draft: false } }), { build: true, publish: false });
});
test('publishing dispatches must use main, including when the release exists', () => {
  assert.throws(() => releasePlan({ ...input, event: 'workflow_dispatch', ref: 'refs/heads/topic', tagExists: true }), /must run from main/);
  assert.deepEqual(releasePlan({ ...input, event: 'workflow_dispatch' }), { build: true, publish: true });
});

test('other events and push refs cannot build or publish', () => {
  for (const change of [{ event: 'pull_request' }, { ref: 'refs/tags/v1.2.3' }, { ref: 'refs/heads/topic' }]) {
    assert.throws(() => releasePlan({ ...input, ...change }), /Unsupported/);
  }
});

test('publishing fails during planning when any signing secret is absent; dry runs warn and continue', () => {
  const input = { publish: true, certificate: 'true', password: 'true', updater: 'true' };
  assert.deepEqual(signingWarnings(input), []);
  for (const key of ['certificate', 'password', 'updater']) {
    assert.throws(() => signingWarnings({ ...input, [key]: 'false' }), /Publishing requires/);
    assert.equal(signingWarnings({ ...input, publish: false, [key]: 'false' }).length, 1);
  }
  assert.equal(signingWarnings({ publish: false }).length, 2);
});
