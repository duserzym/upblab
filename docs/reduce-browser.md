# Reduce browser

Reduce separates LA-ICP-MS reduction and TIMS reduction. Lanes shows both
methods in independent scrolling columns. Grid + details shows the selected
method beside an in-flow details pane. Cards shows metadata; Compact shows
summary rows that expand inline. The outer frame reserves a method-control row
in both layouts. These choices are remembered per server and account. Internal
content can scroll or expand without moving the outer frame. Reduced-motion
preferences remove optional card feedback.

Search, sample, project, instrument, state and inclusive UTC acquisition dates
filter loaded metadata. Sort supports acquisition date, name and analysis count;
groups support project, sample and month. Shared records repeat under matching
sample groups; the displayed total counts unique records. Clear filters retains
sort, group, view and density. A details pane always follows a visible record,
or shows an empty state when nothing matches.

Each method initially reads one page of at most 200 records. Load more is
explicit. The list requests `with_context=true`; older servers can ignore that
optional parameter and the browser shows missing context as not recorded.
Context previews contain at most eight samples and references for each LA
session, and the five already-previewed samples for a TIMS run. Location text
and coordinates are stored values, beside a schematic marker; no map service is
called. Projects and filters describe the loaded previews, not an exhaustive
server search. Unknown acceptance counts, tracers, TIMS analysts and reduction
timestamps stay unavailable. A session with attempts but no stored run status
says not recorded rather than inferring completion. The existing local Studio
handoff status appears separately from stored reduction state.

LA actions retain Studio launching and Review. A TIMS group with exactly one
recorded batch offers Open in filament on desktop. Other groups offer Review,
opening the actual run key in TIMS Review, including keys beyond its first page.
Desktop launch errors stay visible in Reduce. Browsing, filtering and changing
layouts issue no writes, handoffs or outbox entries. View as disables launch
operations and retains stored-result browsing.

Reads reuse the signed-in identity's account/server ETag cache and request
metrics. A failed refresh retains loaded cards. Desktop cached responses can be
read offline; web cards survive connection loss during the current visit, but
this browser does not add persistent offline storage for a web-page reload.

An access-scope change immediately clears lists, selection, filters and errors,
even while Reduce is hidden. Existing revision guards reject late replies from
the former account/server or View as scope. Data is loaded again on activation.
