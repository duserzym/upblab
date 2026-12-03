# Common Pb fix round 3

2026-12-03. Existing uncommitted work was preserved. No commits or changes to other repositories.

## Cause and fix

The compact basis already had no-wrap and ellipsis styling, but the surrounding grid and its children could retain content-based minimum widths. The Run row could therefore widen Spot metadata instead of shrinking the basis. The panel's existing `overflow-x:hidden` still allows programmatic horizontal scrolling, so Studio guidance's `scrollIntoView` could move the panel sideways and clip its left edge.

`ui/src/components/review/SpotDetails.svelte` now gives the base grid a `minmax(0,1fr)` column and every direct grid child `min-width:0`. The basis uses an explicit zero flex basis, retaining its shrinking, single-line ellipsis and full provenance tooltip. Text elsewhere in the grid can wrap at long labels. Existing container layouts, row count and vertical spacing remain unchanged.

## Regression coverage and validation

- `ui/tests/openers.spec.ts` checks that the older-Studio panel has no horizontal overflow or horizontal scroll offset before and after revealing the prompt. Existing prompt visibility and fullest-spot height assertions are retained.
- `ui/tests/common-pb.spec.ts` uses the invented measured-record label `Sample with a very long name apatite leachate L12 (DS74)`. At 1280 × 800 and 1440 × 900, in both themes, it checks full tooltip text, ellipsis styling and panel width/scroll offset after `scrollIntoView`, alongside the existing single-line geometry checks.
- `make quick QUICK_ARGS=--no-browser`: passed related Vitest, svelte-check and script tests in 4.1 s. It flags the pre-existing identity change as requiring full checks before a build or install.
- `git diff --check`: passed.

No standalone Vitest layout test was added: the configured environment is Node and does not perform browser layout. The regression assertions use the existing Playwright DOM tests. Playwright was not run; Chromium/WebKit confirmation of the older-Studio prompt, long-label bounds and fullest-spot height remains with the supervisor.

## Effortless and Trustworthy

Effortless: the basis stays on the existing Run line, truncates to available space and retains its full tooltip without adding a row or control.

Trustworthy: the fix constrains the content rather than relying on hidden overflow. It changes only layout, with no data or request changes. DOM assertions now explicitly guard against the programmatic sideways scroll; browser acceptance remains pending.

## Handoff

Mobile parity: no other repository was touched, as requested. The supervisor can note that compact Common Pb provenance must shrink within its panel and retain full text in the platform's detail affordance; desktop commit pending.

The Codex CLI could not initialize its in-process app-server client (`Operation not permitted`), so this narrow implementation and diff review were performed directly.
