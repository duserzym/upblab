# Common Pb fix round 2

2026-12-03, branch `common-pb-measured`. Existing uncommitted work was preserved. No commits, other repositories, real data, or browsers were used. This report supersedes the earlier report's description of explicit LA Review basis inspection.

## Cause and fix

The added Inspect button was inside the compact, clipped basis paragraph. The supervisor observed pointer interception, an unreachable control at 1024 × 640, and an older-Studio prompt pushed partly outside the viewport.

Removed Inspect, its retry/error row, and the explicit Review run-settings fetch machinery. Common Pb is now plain, automatically populated, one-line text alongside the existing Run label and ID. The existing flex sizing, minimum width, no-wrap and ellipsis rules keep it within that line. Its tooltip retains full provenance and explains the stored settings/cache source. Missing settings show `not recorded`.

Review's actual loading path in this tree has no existing `GET /v1/reductions/{run_id}` call. The fix therefore uses the brief's permitted fallback: prefer settings already in result rows, result tables, run metadata, or the loaded reduction list; otherwise consult only a completed entry in the existing shared 60 s cache. A cache miss, pending reply, expiry or identity change starts no request and never blocks Review. Explicit run reads used elsewhere retain their existing API and ETag behavior. Partial stored correction branches are retained even without a recorded composition source. Cached settings never replace recorded result provenance.

## Files changed this round

- `ui/src/components/review/SpotDetails.svelte`
- `ui/src/lib/review.svelte.ts`
- `ui/src/lib/review.test.ts`
- `ui/src/lib/common-pb-api.ts`
- `ui/src/lib/common-pb-api.test.ts`
- `ui/tests/common-pb.spec.ts`
- `docs/reports/common-pb-fix-round2.md`

The Playwright spec now supplies settings in the already-loaded result run, asserts automatic display without Inspect, checks zero run-detail reads and one-line geometry, and adds the missing-settings case at 1024 × 640. Existing opener and size assertions remain intact.

## Validation

- `pnpm exec vitest run src/lib/review.test.ts src/lib/common-pb-api.test.ts src/lib/common-pb.test.ts src/lib/review-data.test.ts --disableConsoleIntercept --reporter=verbose`: 99 tests passed in 4 files, 548 ms.
- `make quick QUICK_ARGS=--no-browser`: passed related Vitest, svelte-check and script tests. The command flags the pre-existing identity change as requiring full checks before building/installing.
- `git diff --check`: passed.

The 3,000-row synthetic cache test measures one setup request to prime the shared cache (0.172 ms), followed by zero additional run-detail requests during ordinary Review loading (18.946 ms including its other normal reads and row normalization). These are different operations, not a speedup comparison. The former Inspect action requested one run detail on a cold cache; automatic basis now adds zero. Unit tests also cover settings in each loaded response location, missing settings, pending cache reads, exact 60 s expiry, cache clearing, account changes and stored-value precedence.

No Playwright was run. Chromium/WebKit verification of the supervisor's 12 failures, the exact 17-request refresh-speed baseline, the 1280 × 800 older-Studio prompt and the 1024 × 640 control bounds remains with the supervisor. No new request was added to change that baseline.

## Effortless and Trustworthy

Effortless: the basis appears without a click, adds no control or row, and retains full text in a tooltip while the visible line truncates calmly.

Trustworthy: only stored provenance is displayed; missing data is explicit. Cache access is bounded, scoped and read-only, with no extra network requests, per-row fetches or waiting on pending reads. Large synthetic-list and identity/expiry cases pass; visual acceptance remains pending.

## Mobile parity handoff

Per the brief, no other repository was accessed or changed. For the supervisor's dated `SYNC_BACKLOG.md` entry (2026-12-03; desktop commit pending): Review shows compact Common Pb provenance automatically from loaded stored settings or a fresh shared-cache entry, with `not recorded` and a source tooltip when absent. Mirror this read-only behavior without an Inspect action or an additional request. Use the existing result/reduction-summary responses; `GET /v1/reductions/{run_id}` parameter documents may supply an already-cached fallback.

Codex CLI could not initialize its in-process app-server client (`Operation not permitted`), so implementation and diff review were performed directly.
