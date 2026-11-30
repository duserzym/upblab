- TIMS batches have a Reduction view for batch and sample overviews, stored dates,
  run evidence, immutable revision comparison and approval history. Review shows
  current TIMS dates beside the source spot’s LA-ICP-MS dates, including stale
  dates after a new ratio is approved.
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
  columns, friendly names and local times. Review compares TIMS directly beside
  the preferred LA date and opens full-width fraction detail. Old offline cache
  metadata asks for an online refresh instead of guessing revision states.
