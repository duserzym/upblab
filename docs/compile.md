# Compile stored datasets

Compile opens beside Review. Search for a sample, select it and choose **Add
another sample**. Tick LA-ICP-MS sessions and TIMS analysis-day sets to include. TIMS fractions
from the same day and instrument share one card, legend entry and style; each
fraction remains individually selectable. A partially included saved set shows
a mixed checkbox. Group filters and visibility apply to its members.
Sources arrive a page at a time; **Load more datasets** reads the next page.
Counts describe loaded records, not a guessed server total. The source list
keeps explicit pinned TIMS date revisions because the reduction API has
acquisitions and fraction revisions, rather than a multi-fraction run entity.
**Stored revisions** expands the run’s fraction choices. **Other stored revisions**
pages the selected fraction’s history and adds pinned
revision choices; full details arrive through the same bulk read. This is an
explicit source action rather than one history request for every fraction.

The centre contains concordia, ranked 206Pb/238U dates and a descriptive KDE or
histogram. Each plot has one compact toolbar above the canvas: zoom in/out,
Fit all, Box zoom and More plot controls. Dragging pans by default; choose Pan
or Box select in More plot controls. Concordia adds Wetherill/Tera–Wasserburg
and the Concordia uncertainty checkbox. Distribution’s Histogram and bandwidth/bin-width
controls are in its overflow, with widths in Ma. No pooled mean, regression,
intercept, automatic rejection or reduction is calculated. **More… > Open in Studio** opens the saved server version in Studio through
`upbr://compilation/<id>?server=…&via=upblab`, using the existing native launcher
and one-time sign-in handoff. Unsaved and local-only views show the disabled
**Save the compilation to the lab server first** action. Web builds explain
that opening Studio is available in the desktop app. Launch errors appear in
Compile; the view stays open. Save changed references before opening if you
want those changes reflected in Studio. Studio resolves sources with its own
account and shows missing/changed-source notes; sharing a view grants no source
access. Review's existing single-session handoff is unchanged.

The panels resize with pointer or keyboard separators; Home/double-click resets
a separator. Collapse the rails, stack the plots or maximize a panel; Escape
restores. Layout and Concordia uncertainty preferences belong to the viewer and server
in shell settings. At 1024 px the rails initially collapse. Reset layout changes
arrangement, retaining dataset choices and zoom. Content scrolls within its owner.

Dataset colour uses the Okabe–Ito palette, with a marker and dash as redundant
identifiers, drawn as SVG symbols in the cards and legend. Styles are saved with
references. LA ellipses have a thin, light outline and faint fill; TIMS is drawn
above them with heavier strokes. Fit all includes every visible full 2σ ellipse.
**Fit cluster** and **TIMS cluster** in the concordia overflow include every
unflagged TIMS fraction and its full 2σ ellipse (all fractions without explicit
outlier flags). TIMS cluster also dims laser marks. With Concordia uncertainty on,
cluster framing widens to show both envelope edges as a diagonal stripe and
uses age-label intervals of at least 0.5 Ma.
**Fade LA around TIMS** in the concordia overflow can also toggle the dimming independently. Legend toggles affect plots, while exports and the results
list retain all included sources passing filters. Hover a legend row to dim
other sources. Select a plot mark or table row to link the selection.

Each source has independent accepted/rejected and absolute discordance filters.
The displayed definition is `100 × (1 − t206/238 ÷ t207/206)`; only a stored
percentage is filtered. Results without a stored percentage are excluded while
that filter is active, with a warning. Clear the threshold to include them.
Rejected results can be shown grey. Rejection flags are never changed here.

One result-uncertainty level applies to the view. Stored systematic values are
used only when the source explicitly supplies that level. Unavailable levels
are flagged and excluded, rather than substituting the other level. Where only
undifferentiated stored 2σ results exist, the warning names their unrecorded
components, and those datasets are excluded until the stored level is identified.
Every displayed date error, ratio error and covariance must supply the selected
level; the table and CSV use the same stored values as the plots. The basis inspector and comparison table show reference materials,
decay constants, common Pb, 207 correction, tracer and blank model when supplied;
missing fields say **not recorded**. A reserved one-line warning strip shows
difference/note counts and basis chips. **Inspect** opens Basis comparison,
which contains the full notes, including changed-since-saved messages.

**Concordia uncertainty (decay constants)** is a separate display preference,
default off in both diagrams. The clipped Concordia uncertainty envelope sits below the curve and analyses
and resamples the visible x interval at every zoom/pan/resize. Its reserved basis
line derives from the same constants as the geometry, with full text in the
title and Concordia uncertainty hover. It is first-order ±2σ at fixed x, with independent Jaffey
lambda errors and the Hiess U238/U235 ratio held fixed. UPbRPy's notebook envelope
uses Monte Carlo 95% percentiles instead. This option changes neither stored
analytical covariance nor fit/reduction settings. The swatch beside the checkbox
opens preset and custom colours, with Reset to default restoring the theme-aware
green. This colour is saved per account and server and shared by Review, Compile
and TIMS review; each viewer retains its own on/off preference. In narrow panels,
these controls are available in More plot controls.

## Saved references

Choose a lab, enter a name and Save. Save as creates a new record; Rename saves
the edited name. Private/lab controls visibility; Archive hides a record from
the default saved list without deleting it. A compilation contains reference
ids, sample ids, styles, filters and display choices, never analytical rows.
The version-1 specification rejects unknown fields and versions, matching the
server contract. Opening `upbdb://compilation/<id>` selects the saved view.

Reads use `/v1/compilations?limit=200&after=…` and the detail endpoint. Detail
resolution supplies changed-since-saved and inaccessible/unresolved source notes.
Edits and archive send `expected_revision`. A 409 retains the local draft and
shows complete Mine/Theirs records. Keep mine retries with the returned current
revision; Take theirs loads the server record. Only the owner can edit.

When the list endpoint returns 404/405, saving uses viewer/server-scoped shell
settings labelled **on this computer only**. These records are private; they
can be uploaded using Save as after reopening on a server supporting compilations.
Settings accesses are guarded; if storage is denied, the in-memory copy lasts
for this app/page session. Local saving never calls a server write endpoint.

CSV contains individual ages, absolute 2σ errors, sample, dataset, uncertainty
level and acceptance, with per-dataset basis/revision/filter footnotes. Hidden
legend sources remain in the CSV. It exports loaded rows only; load further
source pages before exporting a larger selection.

## Compatibility and checks

LA source reads use paged `/v1/samples/<id>/results`, grouped by session. TIMS
uses `/v1/tims/reduction/fractions?sample_id=…` and bounded read-only
`POST /v1/tims/reduction/date-revisions/details` (up to 200 ids). The dedicated
`api_read_post` native command is allowlisted and shares GET's account/epoch and
ETag cache; its cache key includes the selection-body digest. Web requests use
the same body-scoped ETag rule, connect timeout and stalled-transfer timeout.
Browsing has no mutation, outbox, idempotency or Studio-handoff operation.

Optional 404/405 responses leave other methods usable. Authentication, access
and server errors retain the status and server explanation. ReplyScope checks
reject replies after an identity, viewer or run change. The current reduction
contract supplies no capsule-use blank-history series; its empty state remains
explicit. Studio compilation loading supports both the GET and POST TIMS detail
endpoints and requires a Studio build supporting compilation links.

Unit tests cover reference geometry, layout parsing, zoom, ticks, stable styles,
filters, spec validation, basis warnings, export and batched reads. Browser specs
cover TIMS/Compile interactions and the three sizes in both themes; run them in
Chromium and WebKit outside the sandbox. No browser suite was executed here.

## Panel visibility

The Compile header's Panels menu shows or hides Datasets & filters, Concordia,
Ranked dates, Distribution, Legend & basis and Individual results. Each visible
panel also has a named Hide control. The last visible plot stays on; its disabled
control explains why. Hidden tracks give their space to the remaining panels.
Selection and plot controls remain inside fixed workspace tracks.

Visibility, rail collapse and sizes share the existing layout settings, scoped
by server and account. Reset layout shows all six panels and resets their sizes;
source selections and plot data are retained. Review uses the same workspace
component with visibility controls disabled, preserving its current defaults.
