import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const workflow = readFileSync(new URL('../.github/workflows/release.yml', import.meta.url), 'utf8');
const job = name => {
  const body = workflow.match(new RegExp(`^  ${name}:\\n([\\s\\S]*?)(?=^  \\w+:|$(?![\\s\\S]))`, 'm'))?.[1];
  assert.ok(body, `Missing ${name} job`);
  return body;
};
const tests = job('test');
const lanes = [...tests.matchAll(/- \{suite: (\w+), shard: (\d+)\}/g)]
  .map(([, suite, shard]) => ({ suite, shard: Number(shard) }));
const steps = tests.split(/^      - /m).slice(1);
const commands = lane => steps.filter(step => {
  const condition = step.match(/^        if: (.+)$/m)?.[1];
  if (!condition) return true;
  assert.match(condition, /^matrix\.suite == '(checks|playwright)'$/);
  return condition === `matrix.suite == '${lane.suite}'`;
}).join('\n');

test('release tests cover one checks lane and all four browser shards within five macOS slots', () => {
  assert.deepEqual(lanes.filter(lane => lane.suite === 'checks'), [{ suite: 'checks', shard: 0 }]);
  assert.deepEqual(lanes.filter(lane => lane.suite === 'playwright').map(lane => lane.shard).sort(), [1, 2, 3, 4]);
  assert.equal(lanes.length, 5);
  assert.match(tests, /fail-fast: false/);
  const slots = Number(tests.match(/max-parallel: (\d+)/)?.[1]);
  assert.ok(slots > 0 && slots + 1 <= 5, 'test slots plus the native build stay within five');
  assert.match(tests, /runs-on: macos-latest/);
});

test('unit, Rust, bundled PostgreSQL and version checks run exactly once, outside browser shards', () => {
  const checks = commands(lanes.find(lane => lane.suite === 'checks'));
  for (const command of ['node scripts/check-version.mjs', 'pnpm test',
    'cargo test --manifest-path src-tauri/Cargo.toml\n',
    'cargo test --manifest-path src-tauri/Cargo.toml -- --ignored bundled_cluster']) {
    assert.equal(checks.split(command).length - 1, 1, command);
    for (const lane of lanes.filter(lane => lane.suite === 'playwright')) {
      assert.ok(!commands(lane).includes(command), `shard ${lane.shard} duplicates ${command}`);
    }
  }
  assert.ok(!checks.includes('playwright test'));
  assert.match(checks, /RELEASE_VERSION: \$\{\{ needs.plan.outputs.version \}\}/);
  assert.ok(!tests.includes('make check'), 'the full local recipe would repeat browser coverage');
});

test('each browser shard builds pinned modules and the UI and runs both engines with no test filters', () => {
  for (const lane of lanes.filter(lane => lane.suite === 'playwright')) {
    const body = commands(lane);
    for (const command of ['node scripts/release-modules.mjs', 'playwright install chromium webkit',
      'pnpm --filter upbstudio-ui build']) assert.ok(body.includes(command), command);
    const run = body.match(/^        run: (.*playwright test.*)$/m)?.[1];
    assert.equal(run, 'pnpm --filter upbstudio-ui exec playwright test --shard=${{ matrix.shard }}/4');
    assert.match(body, /ref: \$\{\{ needs.plan.outputs.sha \}\}/);
  }
});

test('publishing waits for the entire test matrix and native build at the planned SHA', () => {
  assert.match(job('publish'), /needs: \[plan, test, macos\]/);
  assert.ok(!/^    if:.*(?:always|failure|cancelled)/m.test(job('publish')));
  assert.match(job('macos'), /needs: plan/);
  assert.match(job('macos'), /ref: \$\{\{ needs.plan.outputs.sha \}\}/);
});
