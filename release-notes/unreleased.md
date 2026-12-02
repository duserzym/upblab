# Unreleased

- Spike pickers and the Spikes catalogue prefer a unique current calibration
  from the lab's reduction sheet. For ET2535 this is `sheet-template`, preserving
  the lab's UPbR26XML values. Public and other lab versions remain available;
  recorded fraction spikes and existing batch or session pins are unchanged.
- Spikes reports the version resolved by the server for new batches, or explains
  an unresolved default. Automatic ET2535 lab defaults require the matching
  UPbDB resolver update described in CODEX_REPORT.md; Make default continues to
  save the solution choice.
