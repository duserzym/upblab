- TIMS batches have a Reduction view for batch and sample overviews, stored dates,
  run evidence, immutable revision comparison and approval history. Review’s
  existing TIMS workspace shows
  current and latest dates, including stale dates after a new ratio is approved.
- Open fractions or batches in filament, and fractions, samples or batches in
  ID-TIMS Reduction, using their installed application links. Each app keeps its
  own UPbDB connection and sign-in.
- TIMS approvals and explicit run state/link changes are saved in the existing
  outbox with expected-current checks. Conflicts stop for explicit reconciliation.
- Reduction now uses the round-2 latest/current summaries, revision counts and
  live approval flags. A current result remains visible beside newer drafts or
  earlier-approved latest results, without loading approval-history pages.
- TIMS dates show three significant figures in absolute 2σ and matching decimal
  places; chemistry uses compact fixed decimals. Relative ratio uncertainty stays
  percent. Raw precision remains available in tooltips and immutable documents.
- Reduction uses an aligned table with a sticky header, responsive chemistry
  columns, friendly names and local times. Review retains its audited method
  workspace and opens fraction history from its inspector. Old offline cache
  metadata asks for an online refresh instead of guessing revision states.
- Reconciled the current main Review/Compile workspace with the reduction feature;
  preserved its LA placement, plotting and layout and consolidated TIMS clients,
  models and table formatting. The TIMS inspector retains current and latest
  draft/earlier-approved states with independent stale chips and fraction details.
- Added exact specimen sample weight in mg with estimated/measured provenance,
  single-capsule and group editing through the offline outbox, expected-revision
  bulk checks, and read-only display in reduction/Review detail. Missing weights
  have no default; changing Estimated never changes a value.

- Batch views now follow Capsules, Steps, Matrix, Reduction, with Capsules as
  the default and keyboard navigation wrapping through all four views.
