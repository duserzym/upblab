import { appendFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { github } from './release-github.mjs';
import { readFileSync } from 'node:fs';

export function releasePlan({ event, ref, dryRun, tagExists, release }) {
  if (!['push', 'workflow_dispatch'].includes(event) || (event === 'push' && ref !== 'refs/heads/main')) throw new Error('Unsupported release event or ref');
  const dry = event === 'workflow_dispatch' && dryRun === 'true';
  if (event === 'workflow_dispatch' && !dry && ref !== 'refs/heads/main') throw new Error('Publishing dispatches must run from main');
  const exists = tagExists || (release && !release.draft);
  return { build: dry || !exists, publish: !dry && !exists };
}

export function signingWarnings({ publish, certificate, password, updater }) {
  const missing = [];
  if (certificate !== 'true' || password !== 'true') missing.push('APPLE_CERTIFICATE and APPLE_CERTIFICATE_PASSWORD');
  if (updater !== 'true') missing.push('TAURI_SIGNING_PRIVATE_KEY');
  if (publish && missing.length) throw new Error(`Publishing requires ${missing.join('; ')}`);
  return missing.map((name) => `::warning::${name} unavailable; dry run will omit only the corresponding signing-dependent steps.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const version = execFileSync(process.execPath, ['scripts/check-version.mjs'], { encoding: 'utf8' }).trim();
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error('A stable version X.Y.Z is required');
  const notes = readFileSync(`release-notes/${version}.md`, 'utf8');
  if (!notes.trim() || [...notes].length > 600 || notes.trim().split(/\r?\n/).length > 5 || notes.trim().split(/\r?\n/).some((line) => !line.startsWith('- '))) throw new Error('Release notes must have 1–5 bullets and at most 600 characters');
  const tag = `v${version}`;
  const [ref, release] = await Promise.all([
    github(`git/ref/tags/${encodeURIComponent(tag)}`, { missing: true }),
    github(`releases/tags/${encodeURIComponent(tag)}`, { missing: true }),
  ]);
  const plan = releasePlan({ event: process.env.GITHUB_EVENT_NAME, ref: process.env.GITHUB_REF, dryRun: process.env.DRY_RUN, tagExists: !!ref, release });
  if (plan.build) {
    for (const warning of signingWarnings({ publish: plan.publish, certificate: process.env.HAS_APPLE_CERTIFICATE, password: process.env.HAS_APPLE_CERTIFICATE_PASSWORD, updater: process.env.HAS_UPDATER_KEY })) console.log(warning);
  }
  if (!/^[0-9a-f]{40}$/.test(process.env.GITHUB_SHA)) throw new Error('Invalid release commit SHA');
  appendFileSync(process.env.GITHUB_OUTPUT, `version=${version}\nsha=${process.env.GITHUB_SHA}\nbuild=${plan.build}\npublish=${plan.publish}\n`);
  console.log(`Version ${version}, commit ${process.env.GITHUB_SHA}: build=${plan.build}, publish=${plan.publish}`);
}
