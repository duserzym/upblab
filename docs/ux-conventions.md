# UX conventions in the shell

Rules 1–7 are written once, in grainatlas:
[`docs/ux-conventions.md`](../../grainatlas/docs/ux-conventions.md) (the
source; read it there). This page says where UPb Lab's shell follows
each one, and which do not apply to it. Rule 8 sets the shell's layering
contract. Module tabs follow the rules in their
own code; the shell's part is to pass them what they need (theme, files,
sign-in) and to give them the whole area under the tab bar.

| Rule | In the shell |
| --- | --- |
| 1. System by default, with light and dark | Settings → Appearance and layout offers System, Light, Dark; nothing explicitly chosen means System (`ui/src/lib/settings.svelte.ts`). System follows the operating system, including live changes. The resolved `light` or `dark` is always written on the shell's `<html data-theme>`. Choices stay in the viewer's settings (`settings.json` on desktop, `localStorage` on the web), never on a server. Older saved defaults migrate to System unless `themeChosen` is true. Every tab changes at once without reloading: modules receive the resolved theme through bridge v3.1, a host-written `data-theme` attribute where accessible, and `?theme=light\|dark` at load. See [bridge-theme.md](bridge-theme.md). |
| 2. One gesture module for image views | Does not apply: the shell draws no image. Review's SEM pane is grainatlas's own viewer, read-only. |
| 3. One click for a good result, Auto, Reset | Does not apply: the shell has no processing controls. |
| 4. Open anything, never ask what it is | A folder or files dropped anywhere on the window (tab bar, Home, a module tab), opened from the Finder or Explorer, or picked with Home's **Open folder…** / **Open files…** go to the tab that reads them, decided by content (`ui/src/lib/drop.ts`, rules at the top): packages, area folders, images, `.grainatlas` folders and `.gaproj` files to standalone grainatlas (`grainatlas_open_paths`; on the web the page asks you to drop them into grainatlas opened in a new browser tab); Qtegra export folders, zips and CSVs to Sessions (`upbdb://ingest?path=` on the desktop). Session files reach UPbDB through `@lab/bridge` `open-files` (protocol v2, `bridge/README.md`); the host lists and reads them (`src-tauri/src/files.rs`), the module never sees a host path it was not given. A `.zag` file stands for its package folder. Nothing the modules cannot read is refused with a line saying what can be opened. File associations: `docs/installing.md`. Home's five action tiles are **Open folder**, **Open files**, **Upload LA-ICP-MS session**, **Upload image set** and **Laser log**, with matching neutral backgrounds, borders and outline icons; an upload tile starts the upload in one click and its card shows handoff progress and Review links; each refuses files for the other module. |
| 5. The scale is known, or asked once | Does not apply to the shell: the scale is grainatlas's question, asked after the files arrive through `open-files`. |
| 6. Server features are additive and say where data comes from | One server setting (Settings → UPbDB: a lab server or "This computer"); the tab bar names the server in the sign-in button's tooltip and dialog; the sign-in is the shell's (`token()` for modules), kept in the OS keychain, never in a URL or file. Home says which part is missing (no server, unreachable, signed out) next to the list it affects. |
| 7. Fit a 14-inch laptop | Checked at 1440 × 900 and 1280 × 800 CSS pixels, and Home, Settings and TIMS at 1024 × 640, in Chromium and WebKit: first-run wizard, Home (also while files are dragged over it), Sessions, Review (including plots and details), Reduce, TIMS (batches, capsule drawers, recipes, capsule sets, spike review and pick-note import), Settings, sign-in dialog; module tabs get the full width and all the height under the 48 px tab bar (`ui/tests/sizes.spec.ts`, `ui/tests/review.spec.ts`, `make e2e`, part of `make test`). Long URLs, paths and ids wrap; pages scroll inside the window, never sideways. The window opens at 1280 × 800 centred, cannot go below 1024 × 640, and reopens where it was left, fitted to the monitor it is on (`src-tauri/src/geometry.rs`, `window.json` in the app config folder). Settings → Appearance and layout → **Reset layout** returns it to 1280 × 800 centred. Review remembers its scope and the Side by side choice; the split with the grainatlas viewer adapts down to the smallest supported window. Review tiles enforce minimum sizes and collapse metadata, then Spots, into header rails when needed (SEM yields next if a vertical stack still cannot fit); a rail temporarily maximises its tile. Balanced resets the current mode’s layout; Plots focus and Image focus offer alternate arrangements, with split and solo layouts stored separately. Tile maximise lasts only for the app session. Each Review column scrolls within the window. Home's card grids show 4 cards across at 1440 px, 3 at 1280 and 2 below 1100 (`ui/tests/home.spec.ts`); the Review geochemistry board shows 3 x 2 panels when its own width is 880 px or more, else 2 x 2, and scrolls vertically for more (`ui/tests/review.spec.ts`). Theme: every tab is checked in light and dark (`ui/tests/theme.spec.ts`). |
| 8. Layers stay within their owner | L0 tiles are dock panels in flow. L1 in-tile drawers are pickers kept open while looking at the result: depth channels, geochemistry axis quantities, session and run pickers. They open inside their own tile or toolbar and take layout space; content beside or below shrinks. They never float. L2 anchored menus are short, one-shot choices (move panel, presets, row actions). They may float, using the shared `containedPopover` / `containRect` helper to stay inside the owning tile, flip above or right-align to the anchor near an edge, and clamp every edge. They never extend over another tile or a module surface; a menu for a native surface takes layout space above it. L3 app dialogs and popups outside a tile use the shared overlay registry (`ui/src/lib/overlays.svelte.ts`): every visible module surface is hidden and replaced by a quiet placeholder of the same size before opening, then restored on close. Future toasts use a reserved strip of shell chrome that no module surface covers. Nothing relies on z-index to paint over a native module surface. |
| 9. Ages read the same everywhere | Shared with GrainAtlas and Studio (sync plan 2026-11-12, Part A). Any age colour scale is oriented so its lighter end is the younger end, whatever colormap is chosen (measure CIELAB L* of both ends; only monotonic-lightness colormaps are offered for ages; no reverse switch that can break this); legends run young to old, light to dark, left to right. Where spots on an image are labelled or coloured by date, the default is the 206Pb/238U date, with 207Pb/206Pb, 207Pb/235U and Preferred (207Pb/206Pb above 1000 Ma) offered and the legend naming the date shown. Review's preferred date and exports are unchanged. Today the shell has no age colour scale (Review colours by sample; the spot tree's date badge is coloured by pass or discordance) and shows image spots' dates only inside the GrainAtlas module, so this rule binds future shell work. |

The desktop quit guard is an L3 dialog. Quitting never depends on the UI: the
Rust shell waits at most 2 s for its answer, and a second Cmd+Q quits at once,
even while the prompt is open or sync is pending. Once the UI answers that
the prompt is open, there is no decision timeout. A forced quit loses at most a drag still
in progress: GrainAtlas persists every committed edit at once (each undo
checkpoint writes the project and its sync draft to the webview's storage; a
spot move, resize or brush stroke commits when the pointer is released), so
unsynced changes stay as drafts and appear again on Home and in GrainAtlas.

## What the modules still adopt

- **grainatlas**: register `onOpenFiles` when hosted and pass the set to its
  Open screen code; in the desktop shell every drop on the window arrives
  that way (`bridge/README.md`, grainatlas section).
- **UPbDB**: the `#/ingest` route (with `?path=`; today the ingest dialog
  lives on the timeline and UPbDB has no such route) and `onOpenFiles`
  there, feeding the ingest dialog (`bridge/README.md`, UPbDB section).
  It already reads `?theme=` (UPbDB 25c69fd).

## Motion and press feedback (2026-11-14)

Tabs, chips and table rows change state instantly: no colour fade on a tab or
chip switch, keyboard switching included, and no fade on table-row hover.
Ordinary buttons keep their short hover fade. Pressing a tab, chip, Home
action tile, card title or Review tree button darkens it while pressed
(`--press`, a background layer, no movement); `.btn` keeps its 1 px press.
All motion uses `--motion`, which is 0 ms under reduced motion.

## Control shapes (2026-11-25)

Use one shape per kind of control: view switch = segmented control, workflow =
stepper, facts = chips, rare actions = icon buttons, primary navigation =
text-link breadcrumb. Pills (`btn` rounded buttons) are no longer the default
for everything. The shared components live in `ui/src/components/ui/`.

| Component | Purpose and props |
| --- | --- |
| `SegmentedControl` | Switch views inside one bordered group with dividers. `options: {value, label, title?, ariaLabel?}[]`, bindable `value: string`, `label: string`, optional `onchange(value)` and `size: 'small' \| 'normal'` (normal by default), `wrap` (bounded, wrapping labels) and `disabled` (all options). The selected radio uses `--accent-soft` and `--accent`. |
| `Stepper` | Navigate a workflow. `steps: {label, fullName, detail, state: 'done' \| 'current' \| 'pending', hint?}[]`, `onselect(index)`, `label`, optional `trailing` snippet for actions. Short labels and counts appear below 20 px circles; full names and details form accessible names. Current hints are exposed in titles and accessible descriptions. Its row is 54 px high. |
| `MetaChip` | Display a quiet neutral fact. `text: string`, optional `icon` (an `IconName` or snippet), `info: string` and `infoLabel: string`. Long text truncates with its complete value in `title`. An info button describes provenance without adding it to the fact. |
| `IconButton` | A rare action with a named icon. `icon: IconName`, `label: string`, optional `title`, `disabled`, and standard button attributes and handlers, including `aria-expanded`, optional `size: 'small' \| 'normal'` (28 px or 34 px) and bindable `element` for popover anchors. The label is its accessible name; the title defaults to that label. |
| `StatusChip` | A short state fact. `text: string`, optional `tone: 'neutral' \| 'warning' \| 'success'` (neutral by default). Warning and success tints mix the existing `--warning` and `--ok` tokens; the text also names the state. |
| `ProgressBar` | A 5 px progress bar and an “n of m noun” caption. `value?: number \| null`, `total: number`, `noun: string`. Missing values show “— of m noun”, omit `aria-valuenow` and leave the bar empty. Zero totals have no fill. Values outside the range are clamped. `hideCaption` hides the visible count when existing status text already describes progress; accessible values stay present. |
| `Icon` | Decorative inline SVG. `kind: 'refresh' \| 'edit' \| 'history' \| 'person' \| 'flask' \| 'building' \| 'info' \| 'check' \| 'chevron-left' \| 'calendar' \| 'rows' \| 'lanes' \| 'chevron-right' \| 'close' \| 'more' \| 'maximize' \| 'restore' \| 'zoom-in' \| 'zoom-out' \| 'fit' \| 'hide' \| 'show' \| 'pin' \| 'settings'`. Uses a 24 × 24 viewBox, currentColor stroke, 1.6 px stroke width and round caps and joins; the default display is 18 × 18 px. |

### Where each shape is used

| Shape | Where |
| --- | --- |
| Segmented control | TIMS batch/list views and capsule chemistry/entry switches; Review plot, diagram, tool and layout choices; Home views and atlas filter; Settings theme and server mode. |
| Stepper | TIMS batch setup workflow. |
| Metadata chip | TIMS batch details and spike origin; Home session mineral, Local copy and access role. Session bylines and run status stay plain text. |
| Status chip | TIMS batch, capsule readiness and spike states; shell upload handoff states. |
| Icon button | Batch/capsule navigation, calendar/lane actions, Review plot/panel actions, Home refresh and pins, top-bar Settings. |
| Text/list navigation | TIMS sections and batch breadcrumb. Main module and mount tabs remain navigation. |
| Button | Primary actions; independent pressed options keep their existing names and states with compact rectangular outlines. |
| Thin progress bar | TIMS batch readiness and shell upload handoff, with existing live status text. |

Spatial capsule wells keep their measured geometry and pressed selection.
Independent sample/legend selections, axis options and preset replacement
commands keep their existing interaction models.

Wrapping segmented groups keep content-sized segments and a rounded border;
they wrap only when the panel runs out of width. Plot actions with counts
keep those counts visible. Ambiguous fit actions keep short text labels.

All colours come from the design tokens, so Light, Dark and System share the
same controls. No new theme tokens are required. View and workflow changes
are instant. Icon buttons use the `--motion` hover feedback and the `--press`
background while pressed, without movement; focus rings use `--accent`.

The segmented control is a labelled `radiogroup`: Tab reaches the selected
radio, Left/Right wrap and select, and Home/End select the first/last radio.
Native buttons in the stepper's ordered list work with Tab, Enter and Space;
only the current step has `aria-current="step"`. The metadata info tooltip
opens on hover or focus and on click/Enter, uses `aria-describedby`, and closes
on Escape. Icon buttons always have an accessible name, even with no text
visible, and disabled buttons retain their native disabled behaviour. Progress
bars expose min, max, current value when known, and the full caption as
`aria-valuetext`.

### Design suite (2026-11-25)

Home, Review and TIMS follow the approved [lab design suite](../../lab-builds/design-suite-2026-11-25/lab-design-suite.html)
(`~/Github/lab-builds/design-suite-2026-11-25/lab-design-suite.html`, `#upb-lab`
and `#language`): quiet bordered groups, compact record rows, fact and state
chips, sentence-case metadata headings and one filled action for the current
task. Home keeps all five action tiles equally styled; Review leads with
Edit in UPbRPy Studio, and the batch list with New batch. The batch editor
emphasises the active save;
Next incomplete leads when no form is active. Background capsule saves stay
outlined while a workspace or batch form is active. Existing tokens supply
both themes; the shared controls and all roles, accessible names, tooltips,
test IDs and keyboard interactions are retained.

Deviations keep real controls and states: Home retains all four scope filters,
inventory totals, pins, local sessions and links in its adaptive three-column
board. Session spot-mix bars are counts, not progress; run status stays plain
text. Atlas symbols keep their accessible descriptions and unknown states;
there is no invented sync progress, greeting or summary data. Review keeps its
resizable dock, collapse rails, layout presets, plot tools and full stored
metadata instead of the mock's proposed fixed inspector. Its secondary edit
links remain available when a panel is collapsed or maximised. TIMS retains
all filters, server-provided state words, unknown-summary fallbacks, views,
weighing fields, source controls and chemistry records. The bench's column
sizes, scroll areas, puck geometry and outside labels are retained. Save and
completion actions remain in their existing panels rather than moving to
shell chrome. No data, calculations, navigation or server reads change.

### Shared plot workspace (2026-11-30)

`components/workspace/PlotWorkspace.svelte` uses the Review dock split tree for
resizable, movable panels. Drag a header to a highlighted panel edge, or use
the header Move panel menu. TIMS starts with Fraction details below the plots
and Individual results at the lower right; LA keeps its existing default.
Reset layout restores sizes and positions. Layouts too large for the window
reflow without overwriting the saved arrangement. Each panel owns its
scrolling, controls, tooltips and paint. Selection and Concordia uncertainty/basis changes do not
change tracks; warnings and basis lines reserve space. Splitters accept pointer
and keyboard arrows (Shift for 40 px), Home/double-click reset and ARIA range
values. Maximize fills the workspace; Escape restores. Fresh compact layouts
collapse both rails. Layout persistence uses guarded shell settings keyed by
server, account and viewer. Reset layout retains source filters and zoom.

The mature LA Review dock also lives in this folder and retains its docking,
image tile, presets and rail behavior. Both docks reuse the existing Plot canvas,
viewport, bounds, hit grid and point targets. Plot ResizeObserver uses actual
panel dimensions; ticks use at least 11 px text, with numeric 1–2–5 steps and
precision sufficient to distinguish narrow TIMS ranges. The curve uncertainty
basis uses four wrapping caption lines, with real isotope and exponent markup.
Small panels show an info button; hover or keyboard/button activation opens the
full caption in a viewport-contained popover. Data picking has priority over
Concordia uncertainty hover.

Round C: Home groups its upload targets by Images, LA-ICP-MS and TIMS while
retaining the neutral sibling upload buttons. Compile opts into shared
workspace visibility controls and protects its final plot. Reduce reserves its
method-control track across Lanes and Grid + details, with internal scrolling
and compact inline expansion. Capsule-set heatmaps are visible by default and
page ten loaded sets. Browser fit checks for these changes are authored at
1440 × 900, 1280 × 800 and 1024 × 640 in both themes; execution is pending the
supervisor's Chromium/WebKit run.

Home's upload strip uses three equal 142 px groups at the pinned 1512 × 945,
1440 × 900 and 1280 × 800 sizes. Each has a distinct icon/title, accepted-format
line, full-size neutral action and reserved readable status slot. LA keeps
its matching primary action and small Laser log action. TIMS silently uses a
sole lab; multiple labs use a compact selector. Sign-in, no-lab and read errors
stay in the status slot, with inline Sign in or Retry actions. Detail belongs
in descriptions/tooltips; the header holds the shared drop hint.

The TIMS queue opens below the strip in a 100 px in-flow area; files scroll
inside it, and Hide/Show queue keeps progress available without growing the
cards. Inventory and Records fill the remaining space with `min-height:0`
and `minmax(0,1fr)` tracks, so list content cannot enlarge their frame. At the
smaller scrolling breakpoint, inventory uses its existing 420 px tracks.
Upload cards stack below 1001 px to avoid cramping their actions.
Closed spot legends have no layout box. Reduce discards records on every access
scope change, including while its tab is hidden. Studio guidance and the
reduction-list status have distinct accessible names.


### Shared type and control scale (2026-12-01)

The shell owns these tokens in `ui/src/tokens.css`. They are identical in
Light, Dark and System. Component styles reference tokens instead of choosing
smaller type for a crowded panel.

| Token | Value | Use |
| --- | --- | --- |
| `--font-body` | 15 px | Body text and ordinary form controls |
| `--font-label` | 13 px | Labels, facts, table cells, captions and plot ticks |
| `--font-heading` | 17 px | Panel headings |
| `--font-title` | 22 px | Page titles |
| `--control-height` | 34 px | Buttons, inputs, selects and segmented groups |
| `--control-compact` | 28 px | Compact icon actions and inline auxiliary actions |
| `--stepper-height` | 54 px | Workflow row, including labels and details |

Segment interiors are 32 px inside their 1 px group border. Steppers retain
22 px circles within a larger target; the whole step is clickable. Puck labels
use 13 px type in three reserved 17 px lines. Measured wells, calendar heatmap
cells, plot point targets and splitters keep their spatial geometry; their
labels, titles, focus states and alternate list navigation remain available.
Plot axes and reference labels read the label token too.

Use one page header row: title, method/view switch, current scope and common
actions belong together. Filters, sample selections and workflow steps are
content controls below that row. Review's LA-ICP-MS/TIMS switch is in the scope
header, with shrinking text fields and fixed chevrons. TIMS keeps its lab
context in the section navigation, rather than adding another row above the
workspace. A batch breadcrumb shares its title/view row. Secondary metadata
and edit forms may take their own content space.

Do not show the same current name or entry action twice in the header. Compile
combines inline name editing and an attached saved-list disclosure; Save applies
a rename. Save as, sharing, destination lab, Archive and Studio handoff live in
More. Its basis strip appears only when there are notes or differences. Home
keeps uploads visible and moves generic Open folder/Open files and Reset Home
layout into More. Overview/Records and refresh sit beside the page title.
Upload pairs use parallel wording; Images, LA-ICP-MS and TIMS have distinct
outline symbols. Status reflects existing handoff state, never invented history.

Home's inventory is bounded to 1800 px on a large display; plots and data tables
continue using available workspace space. Small screens keep internal vertical
scrolling. Do not solve a crowded header with tiny type, sideways scrolling or
clipped controls. Long current names truncate with their full title available.
View switches remain instant and motion respects `prefers-reduced-motion`.

`ui/tests/design-round.spec.ts` checks the scale, header centers and fit at
1512 × 945, 1440 × 900, 1280 × 800, 1024 × 640 and 2560 × 1440, in both themes
and both configured browser engines. Hosted Sessions is owned by UPbDB: the
shell provides its complete viewport, and its internal scale requires an UPbDB
change. `docs-design-round-shots.spec.ts` uses invented fixtures only, with
`SHOTS_DIR` opting in. Copy that spec into v0.1.22 for matching before shots;
unavailable version-specific states skip with a reason. Set `UPBDB_DIST` if the
UPbDB bundle is outside `~/Github/upbdb/ui/dist`. Run
`node scripts/design-round-page.mjs [stage-directory]` after captures to refresh
the offline comparison page. Browser execution remains the supervisor's check.


### Presentation audit discipline

Audit the current screen before changing it; record the issue and the resolution
per tab. Keep content, handlers, routes, IDs, registered values and saved layouts.
The design-round comparison builder places `AUDIT.md` above the before/after shots.
A source audit does not substitute for the Chromium/WebKit screenshot review.

Colours and font sizes belong in shared tokens. Components use `tokens.css`;
canvas resolves CSS colour tokens at draw time. Stable scientific series palettes
live in `lib/chart-colors.ts` and capsule palette definitions; saved dataset style
colours remain stored values. Fixed light/dark palette preview plates and printed
protocols have named tokens too.

Use sentence-case, untracked labels and table headings. Scientific abbreviations
and identifiers keep their case. Write metadata as labelled fields or plain
sentences, using semicolons between compact fields when appropriate. Do not join
UI metadata with middle dots or append decorative arrows to action text. Existing
saved compilation names and lab protocol attribution are records and stay verbatim.
Status marks must encode a state with visible text or an accessible description;
heatmap cells, spot targets and readiness marks carry data and keep their meaning.

Use one containing surface per area, then whitespace and dividing rules inside it.
Home records, Reduce lanes and capsule forms must not become nested cards. Chips,
form fields and scientific diagrams retain their functional boundaries.

Every focusable control, link, disclosure and scrolling surface gets an immediate
`:focus-visible` outline. `--focus` is `#245fc9` in light and `#a5c3ff` in dark;
filled primary actions also get a contrasting inner ring. Respect reduced motion
at the shared layer: animations and transitions stop and scrolling becomes instant.
Do not use `transition: all` or animate width, height, top or left.

`--content-max: 1800px` caps Home and Reduce; `--workspace-max: 2200px` caps
Review, Compile and TIMS. Centre these surfaces so wide screens grow gutters.
Settings and Account retain their narrower measures. Sessions retains the full
native/hosted module content box. These caps do not alter stored pane proportions.

## Method icons (2026-12-04)

`ui/src/components/ui/MethodIcon.svelte` identifies `la` (LA-ICP-MS), `tims`, `images`, `log`
(laser log), `compile` and `run` (reduction settings). Images, LA-ICP-MS and
TIMS use Yiming's selected set C, Scientific Diagram: a zoned zircon with
viewfinder and micron scale bar, an angled laser with ablation crater and
rising aerosol, and a loaded filament with an ion beam through an extraction
slit. These three methods share their selected geometry at 16, 18, 24 and
40 px. Laser log, compilation (COMP-b deck with merge badge) and run retain
their V2 drawings, including compact details. Use 16 px in rows, buttons and
scope fields, 24 px in headings and 40 px on Home upload cards.

Navigation uses monochrome `currentColor` line icons, with no tile, fill or
gradient. Method tabs use `MethodIcon variant="line"`: Compile uses the
compact COMP-b geometry and TIMS uses set C, at 18 px with the same 1.6
stroke width as neighbouring tab icons. Segmented controls, tab strips, section
navigation, menus and toolbars follow the same monochrome rule. Coloured tiles stay in content:
Home cards and upload actions, session rows, Review and Reduce headers and
scope fields, and the Compile rail. Data symbols and state marks retain
their existing meanings.

Each kind uses `--method-{kind}` with `-fill`, `-soft` and `-top` companions,
plus `--method-highlight` and `--method-shadow`, defined in `tokens.css`
for light and dark. Set C's strokes and translucent fills use the primary
method token without fallback colours or SVG definition IDs. The existing
content tile gradients remain. These identify methods, independently of
status and plot colours. Beside visible text, omit `label` so the icon is
decorative (`aria-hidden="true"`). Used alone, provide `label` for its accessible name.
Keep mineral artwork and `DatasetSymbol` for their existing meanings.
UPbDB mirrors the component and tokens in its own UI for hosted session cards.

Review's scope and reduction-run fields keep their text values visible when
space is tight. Their decorative leading method icons yield when the header
container is 1000 px wide or less; short Session/Mount/Run captions yield at
1100 px or less. In the standard viewport checks, the leading icons are
hidden at 1024 px and shown at 1280 px and above. This keeps the header on
one row without clipping its controls.
