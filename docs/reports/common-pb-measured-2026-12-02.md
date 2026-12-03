# Measured common Pb in UPb Lab

Report written 2026-12-03. The task and contract are dated 2026-12-02. Working tree: `common-pb-measured`. No commit, tag, push, release, installation, live-data access, or write to another repository was performed.

Automatic basis loading for every LA Compile dataset remains partial: current UPbDB summaries omit settings and no bulk provenance API exists. One explicitly selected source can be enriched from its immutable run detail; a source with multiple run IDs explains how to inspect the individual runs in Review. The shell does not issue an N+1 request loop. Rust and browser verification also remain incomplete as described below.

## Implemented behavior

Home → Records → Samples now offers a local View action alongside the existing UPbDB opener. Selecting a sample shows its Common Pb card in the scrolling sample inventory. The card reads the paged general `GET /v1/tims/pb-compositions?sample_id=…&limit=100` route, rather than the sample route capped at 200 records. Only one page is requested initially. Load more requests the next opaque cursor. Loaded revisions are deduplicated and ordered by highest leach ordinal, then newest creation time. This ordering is explicitly labelled as ordering within the loaded pages: the API contract does not provide a globally ordered leach query, and the shell does not download all pages to establish one.

The card shows the composition label, method, leach step, 206Pb/204Pb, 207Pb/204Pb, 208Pb/204Pb and 207Pb/206Pb. The first three uncertainty displays use twice the square root of the stored covariance diagonal, with reported 2σ as a fallback when the diagonal is absent. 207Pb/206Pb and its 2σ come only from `reported`. Missing ratios or uncertainties say not recorded. No ratio, propagated ratio uncertainty, age, weighted mean or fit is calculated. Each disclosure fetches its immutable revision detail/history only when opened; there are no automatic per-composition detail reads.

The shared stored-settings reader and formatter expose correction branch, composition source, assigned values, measured record labels and revision IDs, single/weighted-mean combination, and stored MSWD. They are used in LA Review result detail, TIMS Review, inspected and compared TIMS revisions, Compile source rows, basis comparison and CSV basis text. Unknown or missing settings remain not recorded. Inspected historical TIMS settings never fall back to current parameters. Compile comparisons use a canonical stored-basis identity: changed revision IDs, hashes, resolved values or settings differ; changed display labels and record ordering alone do not.

Tera-Wasserburg plots draw a reference marker at x = 0 only for a stored measured or assigned 207Pb/206Pb value. The vertical bar is its stored 2σ, or twice its stored 1σ. No ratio is derived from 206/204 and 207/204. An accessible legend toggle controls the markers; labels include the record and pinned revision. Default/Fit all and cluster framing include the marker and full bar with padding. These are reference guides, with no fit or line through results.

The Spikes catalogue and solution picker group type `74` under Pb isotope composition, separately from U-Pb tracers. The selected calibration description also uses the composition grouping.

## Actual stored shapes and API decisions

Read-only sources inspected:

- Shared contract A/B/C: `/Users/yimingzhang/Github/lab-builds/common-pb-ds74-2026-12-02/contract-common-pb.md`.
- `UPbRPy/isochron.py`, `GUI/services.py`, `GUI/common_pb_picker.py`, `UPbRPy/export_table.py`, and the PipelineConfig serialization in the sibling `UPbRPy-commonpb` worktree.
- `src/IDTIMS_UPbRPy/settings.py` in the sibling `IDTIMS_UPbRPy-commonpb` worktree.
- `service/apps/results/{api,tables,importer}.py` in the sibling `upbdb-commonpb` worktree, to verify the currently available result/settings shapes.

LA PipelineConfig has sibling `decision.common_pb_method` and `common_pb_options` fields. Contract C's pin under `common_pb_options.measured` is supported, as is the current engine keyword `measured_common_pb`. Assigned LA values use `common_pb206_pb204`, `common_pb207_pb204`, `common_pb208_pb204`, `common_pb207_pb206`, and `common_pb206_pb208`; the stored TW uncertainty keyword is `common_pb207_pb206_1s`. TIMS Settings stores `common_pb` at its top level, with `model`, `source`, `records`, `combine`, `resolved` and `extra_rel_1s_pct`; its explicit ratios use `R64c`, `R74c`, `R84c`. TIMS does not record an LA correction branch, so the branch remains not recorded.

Current UPbDB LA result tables expose a RunBrief without settings. Immutable `GET /v1/reductions/{run_id}` returns `parameter_document`, which is the imported PipelineConfig. Review progressively enriches all loaded rows for the selected run with one such read, deduplicated across selections; it does not request settings for every row or automatically walk all runs. Compile reads one selected LA run when its Basis action is used. Its sources show not recorded until settings are present. The result summary APIs have no bulk provenance/settings field: automatically filling all Compile sources requires a server bulk/summary addition. That backend work is intentionally left unimplemented here, rather than introducing an N+1 request loop. Review's unselected runs likewise remain not recorded until selected or until the server includes settings in the summary.

Existing identity reads supply per-page/detail ETag revalidation, account/server scope and sign-out clearing. Browser GETs now reuse their scoped ETag snapshot after network errors or HTTP 5xx, preserving cursor and offline metadata. They do not use a snapshot for access errors. Web snapshots are in memory for the current tab; they do not survive a page reload. The desktop identity already has its persistent cache. Both transports retain the existing 4 s connect and 30 s stall timeouts with no short total-transfer cap. Browser gzip negotiation is automatic; no forbidden Accept-Encoding header is added. Errors retain HTTP status and a reply excerpt through the existing read-error machinery.

## Files changed

New implementation files:

- `ui/src/lib/common-pb.ts`: stored-settings reader, display formatter, canonical identity, marker reader and composition display.
- `ui/src/lib/common-pb-api.ts`: paged composition/detail and selected immutable run reads.
- `ui/src/components/CommonPbCard.svelte`: sample card, progressive list and lazy revision history.
- `ui/src/components/CommonPbBasis.svelte`: shared TIMS stored-basis presentation.
- `ui/src/components/review/common-pb-framing.ts`: reference marker/bar framing.

Updated implementation files:

- `ui/src/components/RecordLists.svelte`.
- `ui/src/components/review/{ConcordiaPlot,SpotDetails,TimsReview}.svelte`.
- `ui/src/components/tims/{ReductionDetail,SpikePicker,Spikes}.svelte`.
- `ui/src/lib/{compilation-api,compilation,identity.svelte,review-data,review.svelte,spike-format,tims-review}.ts`.
- `ui/src/routes/{Compile,Review}.svelte`.

Tests and supporting files:

- New `ui/src/lib/common-pb.test.ts`, `ui/src/lib/common-pb-api.test.ts`, and `ui/tests/common-pb.spec.ts`.
- Updated `ui/src/lib/{compilation-api,identity-web,review}.test.ts`.
- `Makefile`, `scripts/quick-check.mjs`, and `docs/testing.md`: explicit non-browser quick-check option and instructions. Default quick/full behavior still includes browser checks.
- This report.

## Validation

Commands and results:

| Command | Result |
| --- | --- |
| `pnpm --filter upbstudio-ui exec vitest run src/lib/common-pb.test.ts src/lib/common-pb-api.test.ts src/lib/compilation-api.test.ts src/lib/compilation.test.ts src/lib/identity-web.test.ts` | 52 tests passed in the initial focused run; additional selected-run/wrapper tests were subsequently included in the final full JS run. |
| `make quick QUICK_ARGS=--no-browser` | Passed, including related Vitest tests, svelte-check and 51 script tests. Delivery run took 4.6 s. It printed the browser specs still required. |
| `make check -o e2e` | Non-browser full check attempted. Bridge: 82 tests passed; UI: 1,368 tests passed at that point; svelte-check: 0 errors, 3 warnings; scripts: 51 passed. Rust compilation blocked in the `postgresql_embedded v0.22.0` build script while fetching PostgreSQL binaries from GitHub: `Error: Request failed after 3 retries`; make exited 101. Browser target intentionally omitted. |
| `pnpm test` after final implementation changes | Passed: 82 bridge tests, 1,372 UI tests in 130 files, 51 script tests, and svelte-check with 0 errors and 3 warnings. |
| `pnpm --filter upbstudio-ui exec vitest run src/lib/common-pb-api.test.ts --disableConsoleIntercept --reporter=verbose` | 6 API tests passed; printed the measured mock request benchmark below. |
| `pnpm --filter upbstudio-ui build` | Passed; final build 1.20 s. Warnings include existing unused CSS selectors, the large bundle warning and ineffective dynamic imports. |
| `git diff --check` | Passed. |

The test coverage includes actual LA/TIMS canonical wrappers, both measured pin keyword spellings, explicit/none/Stacey-Kramers/unknown sources, assigned values, missing uncertainties, no derived r76, covariance-diagonal display, marker extent, revision/hash versus label identity, current-page publication, opaque paging, useful HTTP failures, stale-account replies, list/detail ETags, 304 cursor preservation, offline reuse, account/server isolation, sign-out clearing, and 3,000 invented records. Review tests verify one immutable settings read updates 3,000 rows and stale replies are not published.

No Playwright or browser checks were run. `ui/tests/common-pb.spec.ts` adds 12 scenarios: sample card/lazy history, LA plus TIMS result basis/TW marker/toggle, and DS74 grouping, each at 1280 × 800 and 1440 × 900 in Light and Dark. Chromium and WebKit execution, visual screenshots and app smoke tests remain for the supervisor. Existing related specs printed by quick check also remain required: layout, openers, people-tab, review and sizes; Compile and TIMS workspace regressions are relevant because their layouts gained basis text.

### Request measurements

Immediate mocked responses, no network or real data. Timing is local JavaScript test time, not a server benchmark or a speedup claim.

| Design | Requests | Measured mock elapsed |
| --- | --- | --- |
| Actual prior implementation | 0 | Not applicable: the Common Pb feature did not exist. |
| New first page, 100 of 3,000 invented compositions | 1 | 0.086 ms |
| New all pages, only after 29 explicit further page requests | 30 | 0.315 ms |
| Hypothetical per-row detail design, separately modelled | 3,000 | 4.345 ms |

The new list does not issue detail/history requests until disclosure. The benchmark's modelled per-row design was never the previous implementation. Separately, a selected LA run's settings are read once for 3,000 loaded result rows, not once per result. The API does not yet offer bulk settings for every Compile source.

## First self-review

A separate pass reviewed the full diff and the new files. It fixed the following issues before delivery:

- Explicit `common_pb_model: null` must remain the assigned-values model, rather than disappearing through nullish-coalescing.
- Real LA result summaries do not contain settings; the reader now handles the real `RunDetail.parameter_document` wrapper and Review obtains that immutable detail once for the selected run.
- A historical TIMS revision without stored settings must not use another parameter document as an implicit fallback. Both inspected and compared revisions read only their own settings.
- Compile's canonical comparison must ignore record display labels without showing raw canonical identity JSON in the basis display.
- Cached list pages must retain their next cursor on 304 and network fallback, and caches must be isolated and cleared on sign-out.
- The marker must include its complete uncertainty bar at x = 0 in the plot extent, while missing r76 remains absent.

No calculation engine, fitting, ratio propagation or automatic revision switching was added. No repository data fixtures contain lab data.

## Mobile parity text for the supervisor

Read-only inspected `/Users/yimingzhang/Github/upbmobile/ROADMAP.md` and `SYNC_BACKLOG.md`. No mobile file was changed. Replace `<SUPERVISOR_FILLED_UPBLAB_COMMIT>` only after committing this work; there is no desktop commit yet.

Compatible ROADMAP parity rows (the existing columns are Desktop UPb Lab, UPb Mobile, Priority, API):

```markdown
| Samples: current measured Common Pb compositions with leach order, stored ratios ± 2σ and revision history | View the same current compositions; page on demand, label cached/offline values and lazily open immutable revision history. Order the loaded records by highest leach ordinal, then newest. No editing or reduction. | P1 | GET /v1/tims/pb-compositions?sample_id=&limit=&after=; GET /v1/tims/pb-compositions/{revision_id}; ETag/304 |
| Review and Compile: stored common Pb correction branch, source, pinned record labels/revisions, combination and MSWD | Show the same stored basis for LA and TIMS results, with not recorded for missing settings; distinguish measured revision IDs without treating label-only changes as a basis difference. Read one chosen run's immutable settings; bulk settings summaries remain an API need. | P1 | GET /v1/reductions/{run_id} (parameter_document); GET /v1/tims/reduction/date-revisions/{revision_id}; existing result/compilation summaries |
| Review: measured/assigned common Pb reference on Tera-Wasserburg | At x = 0, show only stored 207Pb/206Pb and its stored 2σ bar, record label and pinned revision, with an accessible show/hide control and enough plot extent for the full bar. Never derive the ratio or fit a line. | P1 | Stored LA parameter_document/common_pb_options and TIMS settings_canonical_json/common_pb/resolved from the result settings GET reads |
| Spikes/calibrations: DS74 type 74 under Pb isotope composition, separate from U-Pb tracers | Use the same grouping and show the pinned solution/calibration read-only. Picking or changing a calibration stays Desktop only. | P1 | GET /v1/tims/spikes; GET /v1/tims/spikes/versions/{id} |
```

Dated backlog entry (2026-12-03 is the current session date):

```markdown
| 2026-12-03 | <SUPERVISOR_FILLED_UPBLAB_COMMIT> (common-pb-measured; contract 2026-12-02) | Samples adds a paged Common Pb card and lazy immutable history; LA/TIMS Review and Compile show stored common Pb branch/source/pinned revisions/combine/MSWD; Tera-Wasserburg adds a stored measured/assigned r76 marker and 2σ bar at x = 0 with toggle; spike/calibration lists separate DS74 type 74 under Pb isotope composition. | P1, view only: mirror the card/history, missing/cached labels, stored basis and revision-aware differences, TW marker/bar/toggle/framing, and DS74 grouping through the GET routes in the four ROADMAP rows. Do no ratios, dates, uncertainty propagation, weighted means or fits. LA summaries lack bulk settings: use one selected immutable run detail and keep other missing basis not recorded until the server adds a bulk/summary field. All edits, selection of reduction settings and reduction remain Desktop only. | Open |
```

## Effortless and Trustworthy review

Effortless: a sample's essential stored composition values are visible together, without per-value dialogs. Revision history and additional pages are on demand. Existing panels, buttons and tokens are used, layouts wrap and remain inside their existing scroll containers, and plot markers have a text legend and keyboard-operable toggle. Browser/visual verification is still pending; the viewport/theme specs are prepared but unexecuted. Selecting Basis is an additional necessary step for LA sources whose server summaries omit settings.

Trustworthy: the shell presents immutable stored values and explicit missing states; it derives neither r76 nor a fit, and it never silently switches a pinned revision. Paging, ETags, offline snapshots, scope guards and sign-out clearing are tested. The open acceptance limits are the missing server bulk provenance for automatic all-source Compile basis, persistent offline web reloads (the web cache is in-memory), the globally ordered leach query absent from the API, the unexecuted browser/app checks, and Rust tests blocked by the dependency download. The desktop implementation is ready for supervisor review with those limits stated; full end-to-end verification is not claimed.
