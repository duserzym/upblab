# TIMS chemistry

The TIMS tab follows Reduce. CmdOrCtrl+5 opens it on desktop or the web.
Review's Open batch button and `upbdb://tims/batch/<id>` open a chemistry batch.
The route stays mounted across top-level tab switches.
Opening the same batch from Review returns to Batches even after visiting another
TIMS section. Opening a batch also selects its lab when that lab is loaded.

Batches has Rows, Calendar and Lanes views. The choice is remembered per viewer
and server with the guided-workflow preference mechanism, including an in-memory
fallback when browser storage is blocked. Capsule set, inclusive dates and
fraction status apply automatically after 300 ms and are remembered per account
and server, outside the URL. There is no Apply filters button.

Rows requests 200 batches at a time with `order=-started_on`; Load more batches
follows the opaque cursor. Each row opens the batch and shows its capsule set and
code, friendly start date (ISO date in the tooltip), samples, stored spike progress,
state, analyst and recipe. Samples truncate with all names in the tooltip. A row
keeps the accessible name “Krogh · 2026-11-06”; its accessible description includes
the state. Column header buttons sort by start date or capsule set and expose
`aria-sort`. Opposite date order, set sorting and older-server date sorting operate
on loaded rows, with a note while another page remains. States are Complete when
`completed_at` is stored, Ready to complete when all nonzero capsules are ready,
Empty for zero capsules, In progress otherwise, and Open without counts.

Calendar shows a Monday–Sunday month grid with Today and month navigation.
Calendar and Lanes use each batch's compact `schedule` from the paged batch list;
neither requests batch details per item. After and Before apply to step dates in
these views; Rows retains batch start-date filtering. Requests intersect the visible
window and date filters using `schedule_after` and `schedule_before`, preserving set
and fraction-status filters. Each cursor page appears immediately. Ten automatic
pages is the limit; a notice asks for narrower filters when more remain.

Each capsule set appears on every dated step. A capsule record's `performed_on`
overrides the batch step date; a null record date inherits it. Skipped capsules and
retired fractions do not contribute. Different dates or temperatures get separate
items with capsule counts. Undated steps have no calendar item. An empty set can
show a scheduled batch step with zero capsules. Pills say, for example,
**Krogh · CA 210 °C · 15** or **Krogh · Z1 · 9**. Dissolution uses mineral letters
Z, A, R, T, G, B, M, X and O for zircon, apatite, rutile, titanite, garnet,
baddeleyite, monazite, xenotime and other; mixed minerals show **Z1/A1**.
Conversion stays **Z2**, as Boise recipes define no mineral-specific conversion
codes. Loading is **Load**. Explicit P1–P4 method codes, or a numbered
`cleaning_step` parameter on a wash, show **P1 HCl**, **P2 HF**, **P3 HCl** and
**P4 HF**. Current defaults contain no numbered cleaning sequence; the nitric-acid
wash keeps its method name. Other method names are shortened on the pill.

Step kind sets the token-based colour, while labels and full titles identify the
work without depending on colour. Titles include full method name, ISO date,
capsule count and recorded temperature. Clicking opens the batch's guided Steps
view with that step selected. Two pills fit per day; “+n more” opens a small list
in a reserved strip below the grid. It takes no space from other cells and never
floats. Escape or Close closes the list and restores focus. Six fixed-height week
rows and the reserved strip keep the calendar size stable across months and
expansion. Calendar months are cached for the session (up to 24 queries),
partitioned by viewer and filters. Account, server, oversight, lab and batch-save
changes clear the cache.

Lanes shows the loaded active capsule-set catalog, including free sets. Load more
set choices extends that catalog. Each step is positioned at its date, with label
collisions packed into separate tracks. Weeks and Months change the drawing scale;
Earlier and Later extend the initial window (eight weeks before today through
four weeks after) by four weeks. The set column stays fixed while the time axis
scrolls inside its container. These positions are display logic only.

All views use `identity.get` through the current server target, with the normal
ETag cache, desktop cached replies and offline-copy banner. Older servers without
`schedule` show clearly identified batch start dates instead; an empty schedule
does not invent a start-date step. Missing summaries reuse catalog names and
show dashes for samples and spike progress. Missing counts mean Open unless
completion is stored. No list view requests details or account names per row.

New batch forms use active capsule sets and mineral-specific active recipes. On a five-position
puck, numbering starts at the front left and proceeds clockwise to the front
right. The top view shows the centre stem hole and the notch facing front
between the first and last positions on each puck. See the
[Boise State shop drawing](https://www.boisestate.edu/earth-isotope/labshare/design-instructions-shop-drawings/).

Select an empty capsule and choose **GrainAtlas**. Choose a mount and click
a grain image. All registered associated LA spots are selected by default.
Loading the capsule creates one fraction with the selected sources in one
request. In an occupied capsule, **Browse GrainAtlas** links an additional source.
UPbDB accepts one source per request on an existing fraction. The picker
pages searchable mount lists, reuses the selected mount's element snapshot
and shows grain thumbnails progressively. UPbDB supplies elements as a single
mount snapshot rather than a paged grain list.

Grain choices lead with their registered spot names, followed by the grain label.
Use **Spot, grain or sample** to filter the open mount in memory, and **Sample**
to narrow it further. Separators and case do not matter: `195`, `S 195`,
`S_195` and `ZZ01_S_195` find the same invented spot. Numbers match whole
number tokens, ignoring leading zeros; `195` does not match `1950`.

Press Enter or **Find spot** with a sample name or a full spot name to look
across mounts. UPbDB searches mount labels and sample names; the picker checks
up to five candidate mounts and reuses cached elements. A unique complete
match opens its mount and selects its sample. Several matches appear as mount
choices with their matching spot names. For more candidates, narrow the manual
mount filter with **Find mount**. Typing alone never requests mounts or elements.
Linked spot names lead capsule source lines and Review fraction cards, and full
names appear in capsule-position accessible labels and tooltips.

For an unmounted sample, register it in UPbDB with its project and metadata.
In an empty capsule, choose **TIMS only**, search by sample name or IGSN and
select the registered record. This list includes all registered samples except
those whose **Material** is **Lab blank** (ignoring case and surrounding spaces).
The sample's **Purpose** does not affect the list.
Choose the mineral and assign the fraction to the capsule. UPb Lab creates
the fraction with an empty source list and displays its TIMS-only preparation.

For process blanks, register a reusable sample for the lab or project with
**Lab blank** in **Material** and include “blank” in the sample name. Choose
**Lab blank** on an empty capsule and select that sample. Each assignment
creates a separate fraction and opens Spiking when the batch has a Spiking
step. Use the usual bottle readings and comments. The blank consumes spike
in the same bottle sequence as the other capsules in the session.

Sample registration uses UPbDB's staff admin form. The capsule assignment
uses the existing fraction API, with the preparation stored alongside fraction
notes. The API requires a registered sample for both kinds of source-free
fraction.

Select an occupied capsule and choose a step in the side panel to view or
edit its date, parameters, skipped state, outcome and notes. Batch defaults
can be overridden per capsule. The matrix opens the corresponding capsule
record. Chemistry writes leave the explicit fraction status alone.

Open **Batch steps** and edit **Spiking** to log the session date. Choose each
registered spike version and enter the beginning weight of its bottle. In a
capsule's **Spiking** pane, choose the bottle, check its composition and enter
the full bottle weight in grams after dispensing. Record entries in weighing
order. Each bottle carries its last ending weight forward as the next starting
weight within that batch session. The capsule records both readings and their
difference. Use **Spike comment** to record missed drops, uncertain retained
amounts or other observations alongside the balance readings.

Use **Add another spike entry** when you return to a capsule. The first repeat
may require an online connection to create a linked step. Each addition has
its own readings and comment. Once a later entry uses a reading as its starting
weight, the earlier entry remains available for comment edits. Create a new
Spiking step in **Batch steps** for a separate session.

UPbDB stores each addition's registered version, measured loss, balance
readings, comment and creation time. The session's bottle starts are saved in
its step notes. A future lab-wide usage view can group the additions by
registered bottle and apply supervisor access on the server.

Use **Column protocol** within **Column chemistry** to view the lab's saved
protocol for the selected U–Pb scheme. UPbDB holds one protocol per lab and
scheme (HCl anion or HBr-HCl), including its title, text, attribution, source URL,
revision and last updated time. No guidebook text is bundled in this public
repository. Without a lab protocol, including on older servers without this
endpoint, the panel links to the
[Boise State U-Th-Pb Lab Guidebook](https://www.boisestate.edu/earth-isotope/labshare/laboratory-handbooks/)
in the system browser.

**Recipes → Lab column protocols** lists both schemes. Lab owners and
superusers can create or edit a protocol; other members see it read-only.
**History** shows the protocol's versioned server history. Saves require a
reachable writable server and include the revision loaded by the editor; they
never enter the outbox. If someone saved a newer revision, reload it before
editing again. View as remains read-only.

The displayed text uses this order: capsule copy, batch-step copy, lab protocol,
then reference link only. A capsule using a different scheme skips the batch
copy and uses that scheme's lab protocol. **Add protocol copy** starts from the
inherited text, or empty text when no saved text exists. Save a copy in the
batch-step or capsule notes with the usual save action. **Use inherited
protocol** removes that layer's copy and returns to the next layer.

Lab protocols and saved copies can be printed. Lab text prints its stored
attribution; edited copies use that attribution with “edited copy” appended,
or the existing guidebook attribution when none was stored. Recipes also shows
the lab protocol read-only within each column step. Lab protocol lists share
one bounded read per lab, including across capsule panels, and reuse identity's
account-and-server-scoped ETag cache and desktop offline mirror. After saving,
the list is revalidated so the saved protocol can be viewed and printed offline.

Grain thumbnails in capsule positions (28–60 px wells), the capsule inspector (104 px) and
Review's TIMS fractions (120 px) show the published SEM image clipped to the
stored segmented polygon. They preserve the grain's aspect ratio in a square,
leave 10 % padding around its bounding box, and draw a thin outline above the
image. The source LA spot is a circle at its stored position and diameter, or
a dot when no diameter is recorded. No image pixels or analytical values are
calculated. Missing publication, polygon, area or failed loads retain the
outline or neutral placeholder; the SVG title explains the reason.

Cells render before images arrive. IntersectionObserver defers offscreen cells;
visible crops load progressively after batch detail and mount elements. A shared
queue permits at most six SVG tile loads at once. Crops use the coarsest pyramid
level whose grain bounding box supplies the display size times devicePixelRatio,
or full resolution when the source is smaller. Only tiles intersecting the
grain bounding box are requested. Tiles use GrainAtlas's `col_row.webp` naming,
the atlas tile size, area-local positive-right/positive-down coordinates and
`(coordinate_um - origin_um) / (um_per_px * level.scale)` mapping. Area selection
uses the element's `area_id`, matching the atlas area's `id`.

There is one shared mount-elements read per distinct source mount (ETag
revalidation on Refresh batch), one atlas listing per mount for its 12 h access
grant, and one immutable atlas.json per project version. The grant is renewed
just before expiry or after a 401/403 metadata response. SVG image error events
hide the HTTP status, so a tile failure also renews that shared grant once and
retries before falling back. URLs carry `version` and signed read-only `access`;
the browser's immutable cache serves repeats. Tiles are SVG image loads, with no
canvas or CORS fetch. Metadata uses a 4 s connect timeout and 30 s without bytes;
native image networking handles tile transfers. Metadata and geometry caches
clear on sign-out, account, server or view changes.

Offline, previously seen tiles can display from the browser cache while the
listing and manifest remain available. Unseen or unavailable tiles fall back to
outlines. The desktop read cache does not cover images; there is no persistent
desktop tile cache. Browser cache retention and renewed access URLs can limit
offline image availability.

Sources use stored
mount and grain labels first. Missing mount labels use one cached detail read
per distinct mount; grain and spot names use the same elements already read
for outlines. Missing names are described in words; ids remain in tooltips.
Operators use the stored name, the matching signed-in account, or one shared,
bounded account-directory page when visible. That name cache clears on sign-out
or an account, server or view change.

Recipes and capsule sets can be maintained without Django admin. New recipes
and Reset to guidebook defaults fill a draft for review before saving. Defaults
follow UPbDB `service/apps/tims/seed.py` and its typed method defaults. The BSU-IGL
action lists missing sets in a confirmation and creates them with separate keys.
Load the remaining capsule-set pages before checking defaults. Existing names,
codes and inactive sets are kept; an occupied code is not overwritten.

Capsule sets use compact rows with aligned daily usage heatmaps for 13, 26 or
52 weeks. One paged, ETag-revalidated date query supplies usage for every set;
partial history and older batch-start-only records are labelled. Select a day
with the pointer or arrow keys and Enter to open its stored batch details.
Members can choose Edit set to rename a set or change its code, positions and
notes. New capsule set requires a connection and uses an idempotency key for
retries. Metadata edits use the audited outbox.

The Set color picker offers ten named palettes, light and dark previews, and
Automatic / reset. Both the heatmap and set code use the chosen palette.
Automatic assignments and overrides follow immutable set IDs across renames,
dates and catalog pages. Colors are local to this device, account, server and
lab; they do not change UPbDB or another user's colors. A color-only save sends
no PATCH. If local storage is unavailable, colors last for the mounted screen.
View-as keeps the editor and color picker read-only.

Archive set asks for confirmation and queues only `active: false`. Archived
sets disappear from the default list and new batch choices; Show archived sets
reveals their names, colors, usage and History, with Restore set for members.
Restoring queues `active: true`. Historical batch links and batch filters keep
archived sets. Pending metadata edits overlay catalog reads so an offline rename
or archive is respected until sent or discarded. BSU defaults still inspect
the entire loaded catalog, including archived sets, before adding missing ones.

Spikes has a compact solution list and a detail view. A unique current version
from this lab's reduction sheet opens first; otherwise the published master
calibration opens when present. Current calibrations appear first;
earlier versions are disclosed on request. Composition tables show reference
precision, uncertainties and provenance, with Full precision for stored numbers.
Version details are reused within the current lab and identity scope. Status and
notes editing remains in a separate disclosure: members may edit private
versions, and public versions require a superuser. Composition review stays on
this Spikes page. Lab owners can Make default on an active solution; its Default chip identifies the lab setting. New batches quietly
pin that solution’s current registered calibration. The quiet Spike line offers
Change to open the picker; withdrawn versions cannot be applied. Non-current
versions carry a warning, including any warning returned with a spike addition.
Bottle differences come from the server. Creating spikes and versions is not included.

Except for lab column protocols and spike weighing, existing-record changes
are saved durably in the account-and-server-scoped outbox before transmission. Pending bodies overlay the last GET and say “Saved here,
not sent yet”. The indicator opens a list with the server reason, Retry and
Discard. Definitive refusals stop that object's queue. A 401 waits for the same
account to sign in again, including token renewal without a sign-out. Transient
failures retry with backoff. Retries keep the exact body and Idempotency-Key.
Signing out hides that account's queue; it never sends under another account.
View as uses the shell's read-only reason and disables writes.
Unrelated outbox deliveries do not revalidate chemistry panels. A batch save
revalidates its detail; a fraction save also revalidates Review's fraction list.
Replies are checked against their original account, server, lab and form before
changing a draft, showing an error or navigating. Closing a form invalidates its
pending replies. An earlier online action cannot replace a newer action's retry key.

New batches, new steps, step deletion, new recipes, new capsule sets, BSU defaults,
pick-note preview and import require a reachable writable server. Pick notes can
be pasted or opened from a Markdown or text file. Preview shows resolved lines,
refusals, normalisations and proposed batches. Import requires a second explicit
confirmation and retains its key across retries. Any refused selected line
disables import. A 409 refused plan replaces the preview with the server's plan.

New servers provide a stable descending start-date cursor and optional batch-list
summaries. Old servers keep their id cursor. Batch replies store snapshot steps;
a recipe name falls back to the current catalog when the server omits it. History currently returns attribution and action
without before/after payloads. The tab displays changed values if supplied and
otherwise says that the server did not supply them; it makes no per-row requests.

API reads use identity's existing per-account ETag cache; signed immutable atlas
metadata and tiles use the shared metadata cache and browser cache. Lists have limit and
cursor parameters and Load more controls. Lab permissions also load progressively
with the lab choices. The 5000-source mocked request test
compares three outline requests with six outline-and-label requests for three
mounts without labels, and checks progressive publication. Supplied source labels
require no additional detail reads. Image tests compare three former element
reads with nine metadata reads (three elements, three listings, three manifests)
for both 15 and 5000 grains on three mounts. The invented cell geometry uses
three distinct tile URLs across those mounts. Tests log request counts and mock
elapsed times, cover token renewal, and check the six-tile queue. Five thousand operator labels share one
bounded account request. Browser acceptance
coverage lives in `ui/tests/tims.spec.ts` and `ui/tests/tims-review.spec.ts` (Chromium
and WebKit). The client and Review details remain in [tims-client.md](tims-client.md).

An assigned source offers **Replace grain**. The picker names the source being
replaced, shows whether the sample will change, and accepts an optional reason.
The server keeps the old source as a replaced record. For a different sample,
it either moves the capsule, chemistry and spikes to a new fraction or explains
why replacement is blocked. Source history shows the viewer, date and reason;
a new fraction also names the fraction it replaces. Older servers report that
Replace grain is unavailable. Like source add and retire, replacement requires
an online connection and keeps one idempotency key across retries. Queued
chemistry edits continue to say “Saved here, not sent yet”.

Loose-grain sources show their sample-local label in the puck and capsule
record. They have no mount, linked LA spot or GrainAtlas image. **Replace
grain** and **Refine in GrainAtlas** are disabled for these sources because
the picker and editor support mounted GrainAtlas grains only. Older servers
that omit loose-grain fields keep the existing source display.

At 1440 × 900, 1280 × 800 and 1024 × 640 px the capsule bench keeps three
columns: capsule puck board, capsule record, and a shared workspace for the
GrainAtlas picker, Batch steps or Step × capsule matrix. Review & complete
uses the picker column. The board scales from 300 px to 400 px at widths of
at least 1280 px and stays 160 px below that, without moving above the inspector. Capsule forms and the picker scroll inside their own panels; their action bars stay
visible. The grain gallery also scrolls independently. **Previous** and
**Next capsule** follow capsule positions in puck order.

An empty capsule opens the picker directly. Mount, sample filter and search
carry forward to the next capsule. These preferences are held in memory and
viewer-local storage under server, account and batch keys. Mount and sample
stay after assignment; the grain search text is cleared after a successful
assignment. **Change mount** opens an in-flow searchable list. It filters loaded
labels, sample names and projects without making requests while typing.
The last five mounts appear under Recent, then mounts are grouped by project
or sample. Rows show magnification, sample and grain counts and sample names.
Arrow keys, Home, End, Enter and Escape navigate the list. **Load more mounts**
pages the server list; **Find mount** submits a server search. No mount detail
request is made for a list row.

**Refine in GrainAtlas** opens the standalone editor at the source's project
and spot, or grain when there is no spot. On the web it uses the configured
hosted editor. UPb Lab checks the mount's content revision on return and every
20 s while visible for 10 minutes. A changed revision refreshes that mount's
elements, image metadata, capsule labels and puck outlines, and says “Updated
from GrainAtlas”. Missing revisions on older servers cannot prove a change;
use Refresh batch there. UPb Lab never edits registered grains or spots or
adds capsule fields to their sync hashes.

The hosted GrainAtlas URL parser currently reads spot targets but not grain
targets. Grain-only centring on the web needs that parser and its selection
path to accept the grain parameter. The desktop launch parser already accepts
spot and grain arguments; the installed app still needs a smoke test.

## Guided capsule setup and required spike weighing

The in-flow setup rail follows Batch & capsule set, Grains, Spike, Chemistry,
then Review & complete. Select a step directly or use Back. Next incomplete
wraps through capsules missing the current item. Capsules and chemistry steps
remain directly selectable. The current guided step is saved per viewer, server
and batch, with guarded local storage and an in-memory fallback. Browsing never
writes chemistry records.

The batch header starts with the text-link breadcrumb **‹ Batches**, whose
accessible name remains **Back to batches**. The capsule-set title stands beside
an English calendar date such as **6 Nov 2026**, with the stored ISO date in its
title. Neutral metadata chips show the analyst, recipe name and, for a fixed
single lab, the lab name. When only the current recipe name is available, its
provenance appears in **About the recipe name**, an info tooltip reachable by
hover, focus, click or Enter; Escape closes it. **No recipe** has no info button.

The **Capsules | Steps | Matrix | Reduction** segmented control is a **Batch views**
radiogroup. Its radio names and titles are **Capsules**, **Batch steps**,
**Step × capsule matrix** and **Reduction**. Capsules is the default. Left/Right
wrap through the views, Home/End select the ends, and Tab reaches the selected radio. Icon buttons keep the names
**Refresh batch**, **Edit batch** (or **Cancel edit**) and **History**. History
opens over the bench without changing its size or its request behaviour.

The 54 px workflow stepper has short labels **Setup**, **Grains**, **Spike**,
**Chemistry** and **Review**. Each button names the full guided step and its
second line. Setup says **Done** with a capsule set, date and operator, otherwise
**Check**. Grains counts against all positions; Spike and Review use the
existing readiness totals. Chemistry counts each live mapped capsule with at
least one record on a non-spike step, once, against live capsules. It says
**Not started** without non-spike steps, **In progress** without fraction step
records, otherwise **n of m recorded**. Counts reflect records already returned
by the server; no analytical values or extra requests are introduced.
Completed counts get a check mark; the selected guided step takes precedence,
uses a filled accent circle and has `aria-current="step"`. Its hint is in the
full title and accessible description. **Back** and **Next incomplete** sit at
the right. The plain **Next** button is removed; select the next step instead.

A multi-lab selector and Load more labs remain above the header when needed.
The batch list and other TIMS sections retain their lab row. The status element
has no height while empty; errors and completion messages remain visible.
Notes, pending saves, read-only reasons and the edit form may add height.
For the single-lab fixture, the header has a 16 px breadcrumb, 32 px title row,
4 px internal gap and 12 px vertical padding. With the 54 px stepper and two
6 px gaps, the expected chrome above the bench is 130 px at 1440 × 900 and
1280 × 800 px, within the 138 px budget. Rows use integer heights to preserve
WebKit's puck sizing. Below 1100 px the title and controls wrap onto separate
rows. Browser measurements in both engines remain for the supervisor.
The bench fills the remaining module height. There is no bottom chemistry rail.
Shared control props and keyboard behaviour are documented in
[UX conventions](ux-conventions.md#control-shapes-2026-11-25).

All three bench columns stay mounted, including the empty inspector and closed
picker. The third column is labelled **Batch workspace** and shows **Grain
selection**, **Step timeline** or **Capsule record matrix**. The steps and matrix
scroll within that full-height column. Batch-step selection sits above the step
editor so all controls fit the picker width. Opening GrainAtlas or Replace grain
from the inspector selects Capsules; from Review it also returns to Grains.
Chemistry guidance points to Batch steps.
The inspector keeps exactly 48 % of (bench width − 196 px). With two 8 px gaps
and a minimum picker width of 345 px, the board gets the remaining width,
clamped between 300 px and 400 px: about 383 px at 1440 × 900 and 300 px at
1280 × 800 px. Below 1280 px the board track is 160 px and each other track gets
half the remaining width after 16 px of gaps. These tracks depend only on
available width; view switches do not move the board or inspector.

The board centres one puck, pairs two, places three in a triangle with Puck 3
centred below Pucks 1 and 2, and wraps larger sets in rows of two. Below
1280 px the pucks form one scrolling column. Wells use the existing clockwise
position order. Each label has its own fixed 44 × 37 px box (42 px wide for
the two six-hole centre labels): a bold 11 px
capsule name on a 13 px line, 10 px grain/spike marks on an 11 px line, and a
reserved third 13 px line for an 11 px loose-grain name. Captions use 12 px text
within a separate 18 px row. Longer capsule and loose-grain names use ellipsis
and full titles. The rendered system font is measured for loose-grain names:
short labels such as LG-7 stay inside the well without truncation; names wider
than its inner space appear on the reserved third line instead. This cannot
change the footprint. On macOS, K15 bold at 11 px measures 20.9 px, and
G ✓ S ✓ at 10 px measures 40.4 px; the browser checks the actual font too.

Five-hole pucks put the top three labels above their wells and the lower two
below. The upper side labels move outward enough to clear the top label and
well. Their horizontal extent stays within the disc width at both target
sizes, so external labels do not reduce the disc diameter. Ring radius remains
1.05 times well size and disc diameter remains 3.65 times well size. Four- and
six-hole rings widen as needed to clear the fixed labels; six-hole pucks keep
two labels side by side in the centre, with a minimum footprint that still fits
the narrow board track. More than six positions use grid cells with labels
beneath their wells.

The board measures its available area on resize and chooses the largest well
size from 28 px to 60 px that fits all puck footprints. The three five-hole
fixture pucks have approximately 182 px discs and 49.9 px wells at 1440 × 900,
and 140.5 px discs and 38.5 px wells at 1280 × 800. They fit without board
scrolling. Larger sets keep 28 px wells and scroll when necessary. The
selection hint and geometry-error message share a permanent status line;
selection, guidance, view switches and image arrival cannot resize or move the
pucks. The board keeps a 1 px sizing margin for fractional browser measurements.
The inspector, picker, review, steps and matrix scroll internally. Status slots
inside the inspector and action rows reserve their height. Disclosure and
capsule changes preserve panel scroll; long rows truncate inside fixed boxes,
with full labels in titles.

Readiness from batch detail is authoritative when supplied. On older servers,
the pure client fallback lists active fractions in the capsule map. A grain is
ready with a live source or an explicit TIMS-only or Lab blank preparation. A
spike is ready with a pinned version and positive mass at a batch spike step.
Only a missing spike prevents completion; lost capsules and those dissolved
during CA are exempt. Grains and chemistry are shown for checking. Totals count
capsules, grain, spike, ready and pending. Empty positions are incomplete for
Grains navigation, but are excluded from Spike and Review counts and navigation.
Capsule marks show grain and spike independently. Chemistry statuses from spiked
through measured require a spike addition; server `spike_required` rejections
are explained in the capsule status slot.

The required spike card accepts direct mass in g or the session bottle before
and after readings. Bottle starts continue from the most recent reading for
that bottle. Choose active solutions and current registered versions; Show
older versions exposes superseded calibrations with a warning. Withdrawn
versions are never offered as choices. An already pinned historical version
remains readable. Composition starts collapsed. Readability defaults to the
viewer's last successfully saved value (initially 0.00001 g). Analyst defaults
to the signed-in account, with a name override. The weighing timestamp is
entered in UTC and defaults to the current time.

The tracer card displays only the server's stored `tracer` rows while the
saved weighing is unchanged. An unsaved weighing or a response without tracer
rows says “Save the weighing to see the server's tracer calculation.” Stored
moles and their stored 1σ uncertainties are scaled to nmol or pmol for display;
missing uncertainty says “± not given”. The TIMS formatter controls significant
figures, with Full precision available and exact mol values in row titles.
The shell calculates no tracer amounts or uncertainties.

Spike saves require the reachable server so stale edits can be resolved in the
card. Every PUT carries `expected_updated_at` (null for a new addition), plus
the exact version, weighing metadata and bottle readings. A `spike_changed`
409 preserves the draft and shows both entries. Keep mine updates the expected
revision only after explicit comparison; a separate Save submits the draft.
Take server's loads the current server entry. Retry keys persist for unchanged
payloads. History is fetched only when opened, 50 rows per page, from
`/v1/fractions/{fraction_id}/spikes/history`; a 404 from an older server hides the list.

Review & complete lists each capsule's missing items. Complete batch is disabled
until every remaining capsule has a spike, with the exemptions above. The
server's `/complete` validation can still refuse with per-capsule missing items
after another analyst changes the batch. Refresh
after correcting them. Completed batches show who completed them and when;
Reopen batch explicitly re-enables editing. Older servers without completion
endpoints show a compatibility message. New detail fields are optional.

`ui/tests/tims-guided.spec.ts` covers guidance, next incomplete, weighing,
calculations, conflict comparison, required-spike errors, completion and reopen.
`ui/tests/ui-controls.spec.ts` covers header radio keyboard navigation, workflow
names and current state, recipe info and named action icons in both themes.
The shared `ui/tests/tims-layout.ts` helper measures the three permanent column
regions before and after clicks, accepting at most 2 px displacement in each
dimension and 1 px for wells, including Capsules → Batch steps → matrix →
Capsules switches. It checks the bench bottom within 4 px of the module bottom
at 1440 × 900, 1280 × 800 and 1024 × 640, in both themes. At the two larger
sizes it checks at most 138 px of single-lab chrome, minimum discs of 170 px and
140 px respectively, fixed font-size floors and real text widths. Rendered
well/label/caption collision checks accompany the pure layout proofs. A mocked 3000-row history list took 0.1 ms for two 50-row page requests;
browsing history made zero requests before and after this change. This measures
client overhead rather than network latency.

## Edit a capsule group

Click a capsule for its existing inspector. Cmd/Ctrl-click or Space toggles
selection; Shift-click selects a range in puck order. Shift+arrow extends the
selection from its anchor, and Esc clears it. The board header has Select puck,
Select all and Clear selection icon buttons. Puck/all selection includes assigned
capsules; empty capsules can still be opened individually. Selection rings and the
count have reserved space. Multiple selections replace the capsule inspector with
the Group editor inside the same column.

Open any of the sections in recipe order: Spike at its recipe position, each
chemistry step, then Fraction info. Each keeps its own draft when collapsed. Only
touched fields apply; Mixed stays untouched. One combined preview groups changes
by step and lists differing existing values and skipped lost or dissolved-in-CA
capsules. Confirm submits every edited section in one atomic online request;
Cancel keeps all drafts without writing. Apply keeps the editor, open sections and
capsule selection in place, ready for the next edit.
A stale capsule refuses the whole request; refresh and review the selection again.
Completed batches remain read only.

Chemistry parameters inherit the batch step unless overridden. Capsule dates now
have a structured `performed_on` field, with optional precise `performed_at` UTC
time and capsule operator. Existing dates embedded in notes are copied by the
server migration without removing the original notes. Group comments preserve
capsule preparation labels, saved column protocols and legacy date blocks.
When every remaining capsule is selected, chemistry steps with batch parameters
also offer Set as batch default: this changes batch parameters/date and removes
selected overrides for the touched default fields. Operator, precise time, outcome,
skip flag and comments remain capsule records.

Spike group edits change registered version, weighing date/time, analyst and balance
readability, with registered-version selection through the existing picker. Before
weighing, these values are pending metadata on the step record; they never count as
a spike addition or satisfy readiness. Enter weights opens compact per-capsule mass
entry: Tab or Enter saves and advances; Shift+Tab goes back without saving. Each
weight uses the existing spike PUT with the addition or pending-record revision.
A changed addition or pending assignment refuses the weighing without advancing.

Undo last group edit sends the returned previous values through the bulk endpoint,
for every edited section in one call, with the revisions from that edit. It adds
history rather than removing it. An intervening edit or weighing causes a conflict; undo never overwrites newer work.
Group history rows share an operation identifier and retain actor and before/after
values. Selection and drafts stay local; group edits and weights require a connection.


## Lab default spike (2026-11-27)

The default is a solution choice per lab in UPbDB, not a rewritten calibration or
a per-user preference. Lab owners and superusers set it on Spikes with Make
default; history records changes. The current version is resolved for each new
batch, then pinned to its exact registered version id in the copied recipe and
batch step. A nullable batch pin also keeps the setup choice when steps are
added later without a recipe. Existing batch and capsule pins always win over a
later default.

The current UPbDB resolver gives a single current lab-private calibration of the
default solution precedence over its public master. Multiple current lab
calibrations require Choose spike; no bottle is guessed. Without a configured
solution, exactly one active current
version visible to this lab is the fallback. Otherwise a plain sentence explains
Choose spike. Change opens the existing picker without composition review. An
older server without this setting also offers Choose spike. Weights, weighing
metadata, required per-capsule additions and validation are unchanged.

### Lab reduction-sheet preference (2026-12-02)

When choosing a solution in any spike picker, a unique current version belonging
to this lab with registry source `reduction_sheets` is suggested, including its
subfraction. It also appears first in that subfraction's version options. Choosing
the subfraction directly uses the same rule. This applies to single weighing,
session bottles, group edits, required capsule spikes, and new-batch overrides.
Use version accepts the suggestion into the draft; the usual save or group
confirmation still applies. Other current versions and the public master remain
available. Earlier versions remain under Show older versions. Multiple sheet
versions or bottles require a choice. A deliberate choice stays selected, and
opening the picker never replaces a recorded capsule, batch or session pin.

The rule uses the source key, not a solution name, version label or citation text.
For the present ET2535 registry it suggests the lab's `sheet-template` values from
UPbR26XML. The same rule serves ET535 and any future BSU-1 sheet transcription;
BSU-1 currently has no `reduction_sheets` version. No composition is calculated
or copied by the shell.

Make default still saves only the lab's solution choice. Automatic defaults are
resolved by UPbDB, without downloading the catalogue. The server must prefer a
unique current lab `reduction_sheets` version within that solution before its
generic lab calibration. Until the matching server resolver update is deployed,
ET2535's two current lab versions still return Choose spike. Spikes shows whether
the server resolved a version; its composition preview is not a saved version
preference. On an older server, choose ET2535 in the picker and accept the sheet
suggestion explicitly. CODEX_REPORT.md contains the exact server follow-up.

Group sections and previews scroll inside the existing inspector. The region
stability checks cover selection, opening and collapsing sections, preview and
Apply at 1440 × 900, 1280 × 800 and 1024 × 640, with at most 2 px movement
of the three bench regions (1 px for wells). These browser checks require the
supervisor’s Chromium and WebKit run.

## Reduction and review (unreleased, 2026-11-30)

Open a chemistry batch and choose **Reduction** in the batch view controls.
Batch shows that batch’s fractions. Sample shows all accessible fractions of a
sample in the batch, including fractions in other batches. The first page appears
without loading the entire collection; Load more fractions reads the next page.
Sample capsule labels come from the existing fraction catalog, independently of
the reduction results; Load more capsule labels pages that catalog when needed.

Each aligned row shows its capsule and fraction, sample, Pb and U run chips,
ratio status with the author's name and local date/time, three stored TIMS dates,
chemistry and one next action. Click the row or focus its fraction button and
press Enter to inspect it. The header stays visible while scrolling. Narrow
views hide chemistry columns (and the sample column in smaller inspectors);
fraction detail retains those values.

Absolute 2σ uncertainties use three significant figures, and dates use the same
decimal place: for example, 1095.482 ± 0.317 Ma. A rounding carry updates the
value's decimal place too. Ratio uncertainties stored as relative percent stay
percent, rounded to three significant figures; their ratio values use up to six
significant figures because percent and ratio have different units. No absolute
scientific uncertainty is derived. Zero uncertainty is displayed explicitly.
Th/U uses two decimals, Pb*/Pbc one decimal (zero decimals above 100), and common
Pb in pg two decimals. Missing or nonfinite values show a single en dash, without
a spurious uncertainty or unit. Tooltips retain the original stored precision;
comparison and original canonical documents retain exact engine text. No stored
value, export, canonical document or LA-ICP-MS rounding is changed.

None means no revision exists; Draft means a noncurrent revision has never been
approved; Current identifies the explicit current pointer; Earlier approved
identifies a previously approved revision. Overview metadata provides these
states and total revision counts without reading approval history. A current
revision stays visible beside a newer draft or an earlier-approved latest
revision. Each date revision has its own amber Stale marker when its pinned
ratio is no longer current. Review draft opens fraction detail.

Attach runs and Reduce in filament open `filament://fraction/<uuid>`; the batch
button opens `filament://batch/<uuid>`. Calculate dates opens
`idtims://fraction/<uuid>`; the scope button opens the corresponding sample or
batch link. These native apps must be installed with their protocol handlers.
Each app uses its own UPbDB connection and sign-in. Links contain no server URL,
sign-in token or handoff credential. Web delivery explains that desktop UPb Lab
is needed. UPb Lab does not claim either external app’s incoming URL scheme.

Open Fraction details to inspect files’ original names, byte sizes and SHA-256
hashes, run states, ratio/date revision histories and recorded approvals. Run
state and explicit link changes require an explanatory note and the state/link
that was read. Evidence already used by a revision cannot be relinked; UPbDB
explains the refusal. File contents and revisions cannot be edited here; upload
and publish evidence in filament or ID-TIMS Reduction.

Choose an inspection revision and optionally another revision to compare. The
comparison shows changed parameter, ratio, date and setting fields, preserving
the engine’s exact numeric spellings. The original canonical JSON remains
available. Histories and approvals load more pages on demand. Author and reviewer
names come from server summaries; no extra request is made per person or row.
Scientific revision, parent, fraction and evidence identifiers remain available
for exact provenance.

Make current records approval of that revision’s immutable hash. It includes the
current pointer that was read and the target’s parent. Promoting a new ratio
retains the previous current dates with a visible stale marker. Dates pinned to
a noncurrent ratio cannot be promoted; calculate a new date revision first.
An approval does not require a reviewer different from the author.

Round-2 metadata remains readable offline in the desktop mirror. Older cached
responses without the required live state flags and latest/count fields ask for
an online refresh; the app never guesses their state. Approval, run
state and link changes use the durable account/server outbox, labelled Saved
here, not sent yet; a queued approval is never shown as current. A conflict stops
the saved request. Refresh, inspect the latest state, discard the saved request,
then explicitly review and submit again. Expected values are never silently
replaced. Sign-out and account/server changes use the existing cache/outbox
isolation and remove the previous account’s visible reduction state.

Review uses the audited **LA-ICP-MS | TIMS** method controls and the TIMS plot
workspace: concordia, ranked stored dates, the shallow results table, capsule and
chemistry rail, and tabbed fraction inspector. Its current and distinct latest
date revisions show exact Current, Draft or Earlier approved states and independent
Stale chips; ratio states remain visible too. **Review fraction** opens immutable
history and approval controls inside that inspector. The LA inspector and plot
layout remain unchanged, with no second TIMS summary added to Spot metadata.
Review and Compile use the same reduction client as the batch Reduction view,
including bounded 200-ID detail reads, partial replies and size-limit recovery.
The same TIMS formatter applies to their stored TIMS table cells; LA formatting
and all plotting geometry are retained.

### Fraction sample weight

The capsule's Sources/Capsule record shows **Sample weight (mg)** and **Estimated**.
A missing weight stays empty and says Not recorded; no nominal mass is invented.
Estimated defaults to true. Enter plain positive decimal text up to 1000 mg with
at most six fractional digits, including 0.000001 mg. The API stores the exact
decimal string; input is never rounded or passed through a JavaScript Number.
For example, 0.010000 is sent and displayed as 0.01: fractional padding is removed
without changing the exact value. Padded historical and canonical values compare
equally, so an unchanged weight neither appears mixed nor queues a write. Zero,
negative, nonfinite, exponent notation, signs, whitespace, leading integer zeros,
excessive precision and out-of-range values are rejected.

Changing Estimated only records whether the weight is estimated or measured; it
does not scale or change the weight. Clearing an edited weight sends null. Select
several capsules to edit sample weight in Group editor; only edited fields apply,
and Clear selected sample weights explicitly clears mixed values. Lost fractions
are skipped. Group changes queue one bulk request with the selected fractions'
expected revisions; single changes queue a fraction PATCH. Both use the existing
account/server outbox offline, with pending/conflict status and the existing
Saved edits reconciliation controls. Pending weights overlay the local capsule
record without replacing the cached server record. Delivered edits refresh the
batch. Reduction detail uses the same editor, loads it progressively from the
fraction record and refreshes that record after delivery. Revalidation updates
pristine fields while keeping unsaved input. Review's fraction inspector shows
the weight and its estimated/measured provenance. filament pins Sample Weight (mg)
when publishing;
UPb Lab neither revises published evidence nor recalculates an output.

Completed batches keep chemistry, notes, status and all other fields locked.
With the usual lab editing permission, sample weight and Estimated remain editable
on a single capsule, selected capsules, or Reduction detail. These requests contain
only changed weight fields; group requests retain the fractions' expected revisions.
UPbDB refuses any completed-batch request mixing these fields with chemistry or
other edits in full (409 batch_completed): no server changes are saved. A stopped
outbox entry explains the refusal and offers explicit discard. Reopen the batch
for other edits. An empty mass remains explicit; Estimated is metadata only.

The server now supplies latest/count summaries, exact live approval flags,
friendly author/reviewer names, bounded bulk revision details and sample-weight
fields. Unsupported older cached revision metadata asks for an online refresh.
The remaining Review server limits are the ascending acquisition catalog (loaded
runs cannot promise the globally newest analysis date), and absent dedicated
basis/operator metadata when no canonical field is
stored. These remain explicit in the UI. Shared sign-in decisions for external
apps are informational for this integration; no new authentication is added here.

## Split spike weighing controls (2026-11-27)

Spike weights and bottle readings have separate Whole grams and Decimal digits
fields, with a dot between them. Readability remains a separate balance setting.
A new bottle after reading starts with that bottle’s current whole grams; enter
its decimal digits, and change the whole grams yourself when a weighing crosses
a gram boundary. For example, an invented reading of 27.0041 g followed by
26.9984 g requires changing the whole grams to 26. The next capsule uses the
saved after reading as its before reading. Switching bottles resets the draft
to the selected bottle.

A whole part alone is not a new reading. Enter decimal digits, including zeros
for an intentional whole mass, or paste a complete reading such as 27.0041 into
either field. A paste without a dot edits only that field. Existing whole-only
readings remain unchanged until edited. Up to 8 whole and 12 decimal digits are
accepted; all entered zeros are preserved.

Group weight entry starts at Whole grams 0 and selects Decimal digits. In that
field, Tab or Enter saves and advances, and Shift+Tab returns to the previous
capsule without saving. Left arrow at the start moves to Whole grams; Tab from
Whole grams returns to Decimal digits. Weighing controls are Desktop only;
UPb Mobile continues to read the stored mass.

Capsule sets opens with usage heatmaps visible; there is no usage-calendar
activation button. Period controls and set editing stay in place. At most ten
sets render their calendars at once; Previous sets and Next sets browse loaded
sets without a server request. Load more capsule sets and Load more usage remain
separate bounded reads, with partial-history indicators preserved.


## Capsule blank history

Capsule sets shows its usage heatmaps in a bounded area with internal scrolling
for additional sets. **Blank history** fills the remaining height, keeping its
plot visible alongside the first heatmap at 1440 × 900 and 1280 × 800. The
controls use compact rows; the source/statistics legend sits inside the plot
frame. Tables, exclusions and entry forms scroll within the section. At
1024 × 640 the plot also scrolls internally when needed. Capsule points use
10 px source markers, capped stored-sigma uncertainty bars and rings around
the current or selected use. Date ticks use day and short month names, with the
year at the first tick and each year change; their spacing follows the visible
range and measured label width. Fit all leaves room for the stored uncertainty
bars, aggregate SD bands and selection rings even in a narrow Review pane.
Heatmap weeks fill the timeline beside the set name; day rows remain at most
11 px tall, and weekday labels have a fixed 32 px column without wrapping.
**By capsule** chooses a registered set and
position. **Set average** uses batch or month bins. **All sets** shows the
combined series across all labs visible to the account, with an optional
per-set overlay and local legend toggles. Known sets use the device's existing
capsule-set colours; other visible sets receive distinct palette colours.
The all-set endpoint does not accept a lab filter, so this scope is stated in
the panel rather than presented as only the currently selected lab.

**Both** is the default run filter; **Blank runs** and **Zircon** request the
server's registered run classes. Eligibility and reasons always come from the
server. Lab blanks and zircon sample uses can contribute. Other minerals and
unknown uses are not plotted. **Show excluded** lists excluded, unknown and
unrecorded uses below the capsule plot. In aggregate views the server supplies
counts and reasons per bin, rather than individual excluded fractions; choose
By capsule for those details. No per-capsule fan-out is used to assemble a set.

Each capsule assertion retains its date and date basis, batch, fraction,
mineral, registered run kind, decimal value, source, stored sigma and revision
state. Source symbols distinguish reduction Pbc, measured lab blank and entered
assumption. Stale revisions use crosses; superseded assertions remain visible
and faded. Bars draw the reported absolute uncertainty at its reported 1σ or
2σ level. Missing uncertainty is labelled, never inferred. Every plotted
assertion appears in the sortable table, with keyboard row selection linked to
the shared workspace Plot canvas. Zoom, pan, Fit all and contained hover details
use the same primitives as Review and Compile.

Set and all-set central values, sample SD and inverse-variance weighted mean
and uncertainty come directly from the server. The mean line has a ±SD band;
the weighted series uses diamonds and stored 1σ uncertainty. No mean, standard
deviation or weight is calculated in the shell. Bin counts distinguish
assertions from uses and disclose reduced, measured and assumed sources, missing
or zero uncertainty, stale observations and eligibility changes. Sources can
coexist: an assumption does not silently replace a measured or reduced value.
Each loaded bin is complete, while the overall history can still be partial.

Reads use identity's account/server-scoped ETag cache and offline saved-copy
path, one bounded 200-row page at a time. **Load more blank history** and
**Load more set overlays** follow opaque cursors only on request. Capsule and
set views make one GET per page; All sets makes one combined GET and, when
enabled, one grouped GET. A 404/405 on any optional read says **This server does
not have capsule blank history yet**. Network and permission failures retain
HTTP status and the server's explanation. Browsing makes no writes.

Lab members with existing TIMS write access can open **Add measured blank**.
Its in-flow form offers only the selected capsule's loaded registered uses and
shows the server's eligibility before saving. A measured lab blank requires a
registered blank run; an assumption is a separate source. Values and
uncertainties are sent as decimal text; uncertainty carries a selected sigma.
An optional measurement date overrides the chemistry-date fallback. A correction
adds a new assertion with the same source and use, a supersedes ID and a required
explanation. There is no edit or delete. Save blank here uses the durable
account-scoped outbox and retains one idempotency key across delivery retries;
server refusals stay visible in Saved edits. Read-only and view-as viewers have
no entry action. Membership and the server's write scope remain authoritative.

Review → TIMS → fraction details → **Blanks** uses the same capsule plot,
highlights the selected use and explains an ineligible or unknown use. If that
use is on an older page, the panel asks for more history instead of guessing
its eligibility. **Open in Capsule sets** opens the exact set and position. In a narrow pane,
blank records show labelled fields with a Sort selector for the same columns
and directions as the full table.

Synthetic unit coverage checks parsing, optional routes, paging, stale and
missing values, server statistics, decimal preservation and write permissions.
The mocked Playwright suite covers all three levels, filtering, exclusions,
source/count displays, overlay toggles, Review and navigation, manual correction
POSTs and idempotency, read-only viewers, older servers, stable frames and
1440 × 900, 1280 × 800 and 1024 × 640 px in both themes. Chromium/WebKit execution
is left to the supervisor; no browser validation is claimed here.
