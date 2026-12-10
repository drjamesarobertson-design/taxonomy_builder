# Taxonomy Builder — Progress Log

A running record of what's been built, round by round, so "where are we?" has a
single answer without scrolling through PR history. `CLAUDE.md` is still the
source of truth for what the tool is *supposed* to do; this file tracks what
actually exists in `main` right now and how it got there. `MASTER_BRIEFING.md`
is the higher-level, business-and-product-facing companion to this file —
read that one first for orientation; come here for the engineering detail
behind any specific decision.

**Live app:** https://drjamesarobertson-design.github.io/taxonomy_builder/
(auto-deployed by GitHub Actions on every push to `main`)

**Workflow:** each round of feedback is implemented on branch
`claude/review-claude-md-5ktqcm`, tested (build, lint, Playwright), opened as
a PR against `main`, squash-merged, and verified live before moving on.

**Milestone:** James considers Phase 1 complete as of PR #52 (2026-09-01) —
not a hard stop, but a marker in what he sees as one continuous progressive
learning-and-refinement process. Work keeps going the same way; "Phase 2"
just means whatever comes next, not a different process or a rewrite.

---

## Current status (as of PR #151, 2026-09-23, plus later rounds below)

*Note (2026-09-28): PRs #180–#190 (cloud Library, starter samples, the Help
system, the three CSV import shapes, Folders/HDD/Outlook, the draft Pricing
page, and the `?mode=register` deep link) shipped after this section was
last written and aren't yet folded into the detailed list below — see
`MASTER_BRIEFING.md` for a current summary of all of them, and the PR
history itself (or a future round of this file) for the full engineering
detail on each. `MASTER_BRIEFING.md` §0 also records exactly where the
commercial-setup conversation (Stripe, WordPress pricing page, Outlook 365)
was paused, since James is away from the project until early October.*


Stages 1–5 of the original build sequence are complete, plus roughly 40
further rounds of testing feedback. The tool currently supports, in full:

- **CSV Import — "Separate Out Code Elements"** (James's ask): a second CSV
  import entry point, alongside the existing "Import CSV", for files from
  another system that carry one composite/concatenated code per row (e.g.
  "2111") instead of this app's own one-character-per-column layout.
  Recognised by a "Code"/"Description" header pair (csvImport.ts's
  `parseCompositeCodeCsv`, widened past those two literal spellings the same
  way the existing import paths already widen their own header matching).
  Splits each row's code into one character per detected level and works out
  its own deepest level from wherever it stops before trailing "."
  padding — the same "." convention every other import path already treats
  as the universal blank marker. A new setup dialog
  (`SeparateCodeElementsSetup.tsx`, reusing SettingsModal's own delimiter-
  position editing pattern) then collects where — if anywhere — a delimiter
  should sit between the new code columns, before handing off into the
  existing title/table-name/purpose confirm step
  (`CsvImportConfirm`/`handleCsvImportConfirm`) unchanged.
- **Library moved to per-account cloud storage** (James's ask): the Library sidebar
  (`library.ts`) now stores its entries in Supabase (table `library_entries`,
  `supabase/0002_create_library_entries.sql`), scoped per signed-in user via Row Level
  Security, replacing the previous browser-local IndexedDB storage — each subscriber's
  Library now follows them to any device and is genuinely private to their own account.
  **Requires a one-time manual step**: `supabase/0002_create_library_entries.sql` must be
  run once in Supabase's SQL Editor before this works — same precedent as
  `0001_create_profiles.sql`. Until that's run, every Library read/write fails with a
  clear, caught error (no crash — verified in this sandbox, which has no network route to
  Supabase at all) and the app falls back to being fully usable minus the Library sidebar.
  A one-time migration (`migrateLegacyLocalLibrary`, called on every app startup) copies
  a browser's old local IndexedDB Library across to the signed-in user's cloud account the
  first time it finds the cloud Library empty — never deletes the local copy, so it's a
  safe no-op to re-run. Seeding new subscribers with a starter set of sample taxonomies on
  signup is a deliberately separate, not-yet-built follow-on piece.
- **Auto Code Gap Increment** (James's ask): a new per-taxonomy setting
  (`settings.autoCodeGapIncrement`, 1 or 2, default 2) controlling Auto
  Code's and Fill Missing Codes' gap-coding step for Alpha and Alpha Numeric
  Code Restrictions — a fixed step ("1, 3, 5, 7, 9, B, D..." for a gap of 2,
  his own example, continuing past "9" straight into letters exactly as
  `CODE_SLOTS` already orders them) rather than the previous adaptive
  `floor(8 / count)` spread, which produced a different gap for almost every
  group size. Numeric Only keeps the previous adaptive rule (only nine
  digits are available there, no room for a fixed step to still cover a
  typical group). Editable on the Settings screen; older project files
  default to 2 via `storage.ts`'s migration.

- The core grid — code columns, delimiter columns, description columns,
  colour coding, ALL CAPS/Proper Case, per Section 4.
- Full editing: case toggle, promote/demote (single entry or with children),
  alpha sort, drag/manual reorder, insert/delete row, Move, Copy Rows.
  Insert Row Above/Below and Delete Row both work on a multi-row selection
  (Insert relative to the top of the range either way; Delete removes every
  selected row, with its own subtree, after one "Delete N rows?" confirm —
  PR #80 fix, it previously only ever acted on the single row right-clicked
  or inserted below the bottom of the range). A right-click "Add Row on
  Down Arrow" toggle (PR #80) makes Down Arrow insert-and-focus a new row
  beneath the current one anywhere, not just at the very last row. Both
  the Code and Description cell right-click menus are ordered to match
  James's own sorted spreadsheet (PR #113 — "Taxonomy Builder Right Click
  Menus v1.2"), with group dividers in the same positions he specified;
  items added since he compiled that list (Alpha Sort on the code menu)
  are kept, grouped with the other order-related actions rather than
  dropped. Their group dividers are actually visible now (PR #116) — the
  border was `#eee` against the menu's own white background, essentially
  invisible on most screens; darkened to `#999`.
- Code validation: charset, left-to-right population, ASCII ascending order
  (with Override), the "0" soft warning, and a hard cross-block duplicate
  check on the deepest column. The deepest (rightmost) column never
  cascades a real code down to blank rows below it (PR #80) — each row
  holds its own distinct leaf identifier — and its uniqueness check scans
  the whole sibling range (ahead of the softer, overridable ascending-order
  check, so an exact duplicate there is a hard block); entering a code
  there auto-advances the cursor down. Both that duplicate check and the
  ascending-order bounds check scope "the sibling range" by row structure
  (nearest shallower row = actual parent), not by comparing ancestor code
  values (PR #88) — the latter collapsed every not-yet-Fill-Codes'd
  segment in the whole taxonomy into one false group, since every child
  row's blank ancestor column reads the same "" regardless of which
  heading it's actually under, hard-blocking a code that only happened to
  match an unrelated segment's own (entirely legitimate) reuse of the same
  mnemonic letter. A code typed in the wrong case for
  the active Code Restriction is auto-corrected instead of rejected (PR #80),
  with a one-time notice explaining the correction — an earlier version of
  this and the heading-capitalization notice guessed at whether to add
  "please turn Caps Lock on" via `getModifierState('CapsLock')`, but James
  found it firing even with Caps Lock genuinely on; removed that guess
  entirely (PR #84) since both cells force/convert case regardless of the
  physical key anyway, so the suggestion was never functionally necessary.
- **Live item-count warnings as codes — and descriptions (PR #127) — are
  entered (PR #125)** — Section 3's "5 to 9 items", applied at entry time
  itself rather than only at a Simple-Taxonomy-wizard stage transition
  (below): a block reaching 7 distinct entries warns "N entries, ideal
  number of entries is seven plus or minus two, consider splitting this
  section in two"; reaching 9 warns more urgently ("...seriously
  consider..."); both are Override-able soft warnings, on any taxonomy.
  On codes, restricted to Numeric Only, reaching 9 instead cautions
  "Numeric only, no available codes, change to Alpha numeric?" — No
  blocks the entry, Yes switches Code Restriction to Alpha Numeric with
  All Alpha and lets the entry through, so the block can keep gap-coding
  with letters. Counts DISTINCT code values in the segment, not just
  non-blank cells, and only fires when that distinct count actually
  grows — needed because typing a code into a blank cell sweeps that
  same value down through every other still-blank sibling as a
  placeholder (the existing left-to-right cascade), which would
  otherwise read as far more entries than have genuinely been decided
  yet. Descriptions (PR #127) don't cascade that way, so counting there
  is simpler (plain non-blank count, fires on a genuine blank-to-filled
  transition) — added because a Simple Taxonomy spends its entire
  headings/sub-items stage typing descriptions only, with no code column
  even rendered yet to have ever triggered the code-only version of this
  warning.
- Undo/redo across all structural and content operations.
- Section 6.9 notes: an optional free-text note per entry, added/edited via
  right-click "Add Note"/"Edit Note" on the description cell (PR #94) — a
  small on-row indicator appears only once a row actually has one, showing
  the note's content on hover and opening the editor on click. Right above
  it on that same menu (PR #125), "Find…" runs a plain case-insensitive
  in-string search across every description cell in the taxonomy, jumping
  to (and focusing) the first match with a "Match N of M" banner and a
  Next button to step through the rest. Not part of
  CSV/XLSX export (Section 7's "raw-grid export" scope), just the
  working-grid feature and Save/Load round-trip.
- Export: CSV and Excel, in both Discrete Columns and Concatenated modes,
  plus a CSV-only "No Delimiter" variant; export-time "." → "0" padding
  substitution; column collapse/filter carets (level-based on description
  columns, literal "." filter on code columns).
- Save/load as a local JSON project file, with the File System Access API's
  native Save As dialog on Chromium, and a plain download fallback
  elsewhere. The dialog remembers the last folder actually used across
  every Save/Export call, via a fixed picker `id` (PR #86) — the existing
  "Choose Export Folder" `startIn` hint only ever covered the one folder
  explicitly chosen through that menu action, not the common case of
  picking a folder ad hoc in the dialog itself. That explicit pick is now
  one-shot (PR #88) — consumed by the very next successful save, then
  cleared — since passing it as `startIn` on *every* future save (the
  PR #86 fix's own oversight) permanently overrode the `id`'s own
  continuously-updating memory of wherever the user actually last saved,
  which is exactly what kept reopening the dialog on a stale, days-old
  default.
- Settings screen to revisit title/purpose/description-length/padding/
  delimiter/code-column-count after creation; right-click Add/Delete Column.
- Column 1 Code Length (PR #102, James's ask; relocated PR #105): column 1
  may hold 1 to 5 characters instead of the usual single one, defaulting to
  1 so every other column, and every older project file, is unaffected.
  Every charset, ascending-order, left-to-right, padding, and duplicate
  check that assumed one character now operates on the full value; Lock
  Taxonomy's insert-gap detection is single-character-only and is skipped
  (never a false hard block) once column 1 holds more than one character.
  Offered on the Simple Taxonomy setup screen (PR #105, capped there at
  5) — James tried it on the general Settings dialog and the full New
  Taxonomy form first, then decided "in general multiple characters is a
  mess" everywhere else, so it still isn't offered on the ongoing Settings
  dialog or the full form. It can now also be changed after the fact, on
  any taxonomy, via "Width of Col 1…" on column 1's own right-click menu
  (PR #123, grouped with Add Column/Delete Column, column 1 only) — a 1-10
  picker rather than 1-5, since there's no setup-screen real estate
  constraint here. Widening always applies immediately (existing codes
  just have room to spare); narrowing only prompts — "Confirm truncate
  codes: N code(s) in Column 1 are longer than N characters... Truncate
  codes?" — when it would actually cut something off, truncating from the
  end on confirmation; if every code already fits, it applies with no
  prompt at all. The underlying Grid.tsx logic is identical regardless of
  where the width is set. Once
  it's raised above 1, that same setup screen offers a Proper Case
  Throughout checkbox (PR #107, `settings.properCaseOnly`) — checked, every
  description stays in Proper Case for that taxonomy and the automatic
  ALL CAPS-for-structural-entries convention (forced typing, the
  auto-capitalize hint, the "gained a child" auto-uppercase, and the
  one-time "All headings should be capitalized" tip) is skipped entirely;
  Toggle Case stays available manually either way. Defaults false/hidden
  everywhere else, so no other taxonomy is affected. A one-time reminder
  (PR #111) fires the first time a column-1 description is entered once
  Column 1 Code Length is above 1 — descriptions should be entered in the
  alphabetical order their codes are meant to sort in, since that's much
  harder to fix up after the fact. The ascending-order Override check
  itself (Section 4.4/6.7) no longer re-fires on every keystroke of a
  multi-character value that starts low — every prefix of "ABC" is "less
  than" a taller sibling regardless of what follows it, so checking on
  each keystroke meant clicking Override over and over with no way to
  actually finish typing (James's report) — deferred until the value
  reaches its full configured length, or blurs while deliberately left
  shorter (checked exactly once each way, not re-asked on every later
  reblur of the same unchanged value). Clicking Override also refocuses
  the cell, cursor at the end, instead of leaving it unfocused (the
  dialog's own focus-steal was blurring it with nothing to bring focus
  back) — the remaining characters can be typed straight through instead
  of clicking back in and starting over. "Alpha Sort" is now available on
  the code column's own right-click menu too (PR #111), not just the
  description column's — sorts a selected block of siblings by their own
  code value ascending, each carrying its descendants along, for
  reordering rows to match codes once an Override has let one through
  temporarily out of order.
- Create Block / Import Block for moving content between separate taxonomy
  files.
- Field-level help icons (New Taxonomy + Settings) and right-click menu help,
  both driven by `public/help-text.csv` (editable without a rebuild), plus a
  collapsible "Worksheet Guidance" panel.
- A Library sidebar (left-hand, collapsible) for saving multiple taxonomies
  under eight fixed headings, independent of file-based Save/Load: "Add to
  Library" (prompts for a heading; if the open taxonomy is already linked
  to an entry, asks Overwrite-or-New-Version instead of updating it
  silently — PR #98 — with "New Version" adding a separate entry under the
  same heading, titled with an incrementing " v1.NN" suffix), right-click
  Move to Work Area / Edit Title / Move Up / Move Down / Move to Category…
  / Remove from Library, and drag-and-drop reordering within or across
  headings (both the right-click and drag mechanisms work side by side).
  Division, Location, Function, and Chart of Accounts sit directly in that
  same eleven-heading list (PR #107) rather than behind a single "Cubic
  Business Model Related" category with its own nested sub-category
  dropdown — James's report that the nested picker hid the real choices
  ("Add to library only offers Cubic Business Model, need to replace that
  with Divisions, Locations, etc"); the sidebar still groups those four
  under a shared, non-clickable "Cubic Business Model" heading (mirroring
  WorkflowMenu's own grouping), and entries saved under either older
  category shape (the original "General Ledger Related", PR #100's "Cubic
  Business Model Related" + sub-heading) are migrated automatically on
  first read. Every heading, grouped or not, is a single flat list now.
  Persisted in this browser's own IndexedDB — per-browser, not a file, and
  not synced anywhere (which is exactly why it doesn't survive a move to a
  new machine or browser profile — see PR #119 below). Its right-click
  context menu now clamps upward when it would otherwise run off the
  bottom of the screen (PR #113) — the same fix already applied to the
  grid's own right-click menu (below), ported over. Export…/Import…
  buttons in its header (PR #119) turn any chosen subset of entries into a
  single portable JSON file and back — covers backing up/transferring the
  Library to a new machine, handing a curated demo set to interested
  parties, and bundling sample files with a sale, all with the one
  mechanism. Import always adds new entries alongside whatever's already
  there rather than overwriting anything, and now shows the same
  Select-All-by-default checklist Export does (PR #121) so specific
  entries can be left out. Export goes through the same native "Save As"
  flow (remembering wherever the last save actually went) every other
  Save/Export action already uses, rather than dropping straight into
  Downloads (PR #121). A "Load from Library" button on "Work on an
  Existing Taxonomy" (PR #121) opens a grouped picker of every entry —
  previously the only way in was right-click "Move to Work Area" on the
  sidebar itself, which wasn't obvious. The sidebar's context menu and
  every one of its dialogs are portaled straight to `document.body` (PR
  #121) rather than nested inside `.library-sidebar` — that sidebar is
  `position: sticky`, which (like `position: fixed`) always starts its own
  CSS stacking context, so no z-index set on anything nested inside it
  could ever out-rank `.app-header`'s z-index:50, a sibling context
  entirely outside the sidebar; on a short window this let the header
  swallow clicks on a dialog's own top content, which is what actually
  caused James's "truncated at the top" report on the Export/Import
  checklist with his real 21-entry Library, not the checklist itself
  failing to scroll. A "View locked Taxonomies" checkbox in the sidebar's
  header (PR #125) narrows every heading's list down to locked entries
  only — a display-only filter, local to the sidebar, that never touches
  drag-and-drop reordering (which still reads and writes the real,
  unfiltered list by each entry's true position, not its filtered one).
- A "Code Restrictions" dropdown at the top of the work area, narrowing
  real codes to Numeric Only / Alpha Numeric with All Alpha / Alpha Numeric
  with Upper Case Alpha Only / Alpha Upper Case Only / Alpha Both Cases
  Only, on top of the fixed global charset; the padding character is
  always exempt.
- **Auto Code** (PR #96, revised PR #102, PR #113): a general-purpose
  toolbar action for coding a taxonomy that has none yet — independent of
  the Simple Taxonomy wizard's own mnemonic Suggest Codes (guidance.ts),
  so it works on any taxonomy, not just ones built through that wizard.
  Within any sibling group, spreads ordinary codes across 1-8 — not 1-9 —
  reserving "9" for a possible Other/Miscellaneous sibling even when none
  is present yet (PR #102; only a genuine 9th+ ordinary member forces "9"
  into use). The spread itself is a genuine, constant step (`floor(8 /
  count)` from "1" — real gap coding, CLAUDE.md Section 4.4's own "1, 3,
  5..." example) rather than a stretch that always touches both ends of
  the range regardless of how few siblings there are (PR #113 — 2 entries
  were coming out "1" and "8" instead of leaving even, insertable room on
  both sides, e.g. "1" and "5"; the step only collapses to consecutive
  once a group genuinely has no room left for one). Past 8 ordinary
  siblings, the spread continues into capital letters, still reaching for
  a step (starting at 2, "juggled" down by one only as far as actually
  needed) rather than immediately falling back to bare consecutive digits
  and letters; applied uniformly at every level. An actual Other/
  Miscellaneous sibling always lands on "9" (or the next slot past
  wherever its ordinary siblings actually reached, found from the
  spread's own last slot rather than assumed from the sibling count, so
  an overflow group's larger step doesn't collide with it), regardless of
  where it sits among them — mirroring the wizard's own Suggest Codes
  precedent. Ancestor codes are then carried down through descendants and
  every deeper column is padded, reusing `fillCodesDown`/`padCodes`
  rather than reimplementing them. A dropdown names all five
  Code-Restriction-style types up front, though only "Alpha Numeric with
  Upper Case Alpha Only" is actually implemented so far — the rest say
  plainly they're coming soon rather than doing nothing or the wrong
  thing. Only fills genuinely blank codes; blocked outright while locked.
- "Import CSV": brings in a taxonomy already in the same shape this app's
  own Discrete Columns CSV export produces — level count, delimiter
  positions, and suffix columns inferred from the file's own structure,
  with a short confirm step for title/table name/purpose/max description
  length (the only things a CSV can't carry). Also recognises a codeless
  file with no code columns at all — a header reading "Level 1", "Level
  2", ... optionally followed by "Notes" (PR #94) — bringing in every
  Level column as a real description level with codes left genuinely
  blank, and each row's Notes text landing in that row's note. Elaborated
  (PR #108) for a real "GL Analyser" export James supplied on top of that
  plain shape: (1) a file's deepest items can overflow one column past the
  last named "Level N" header into an arbitrarily-named column (his own
  file reused "Account (from client CoA)" for a genuine 7th level) —
  detected structurally, by never being populated on the same row as the
  column before it, since there's no way to know that column's name in
  advance; (2) optional trailing columns for an old/existing GL code
  ("6 char but allow for 10" — the general suffix width cap raised from 8
  to 10) and a certainty/confidence rating, recognised by header name
  (several common spellings each) and imported as ordinary suffix columns;
  (3) explanatory comment rows sitting alone in a description column
  (long, prose-like text with no code or certainty of its own) are folded
  into a note on the row directly above them and removed, instead of
  landing as bogus taxonomy entries — verified against his file's 12 such
  rows. All three are independently optional; the plain "Level N + Notes"
  shape and the other two import paths (headered discrete columns,
  headerless) are unaffected. Once imported, the existing general-purpose
  Auto Code toolbar action (below) runs on the result as-is — no separate
  import-time autocoding was needed. A follow-up fix (PR #111): a "Level
  N..." file with a single blank, unnamed spacer column before old-code/
  certainty/Notes ("Level 1,Level 2,Level 3,,Notes" — another real GL
  Analyser export shape, this time for Divisions/Locations) was falling
  through to the headerless parser and failing with a "Could not find any
  code columns" error unrelated to the actual problem; that spacer is now
  skipped, matching the convention the other two import paths already
  followed. James asked whether GL Analyser import should be its own
  distinct function from ordinary Import CSV, given it never has codes and
  its description-column count varies by client/table (Chart of Accounts,
  Divisions, Locations, Functions, etc.) — kept as one "Import CSV" button
  with the existing three-shape auto-detection instead of adding a second
  entry point: the codeless "Level N..." shape this section already
  describes is precisely that distinct case, detected automatically
  rather than requiring the user to pick an importer up front, and it
  independently accepts or omits old code/certainty per file (blank is
  fine either way) already. A second follow-up fix (PR #117): a "Level
  N..." file whose header abbreviates the first few columns "L1"/"L2"/
  "L3" then switches to the full "Level 4" spelling for the next one
  (mixed within the very same header row) wasn't recognised at all —
  detection only ever matched the spelled-out "Level N" form. Both forms
  are now accepted independently at each column position.
- Grid's own right-click "Export Block" on a selected row range (alongside
  the toolbar's whole-table Create Block), with an "Include Suffix? Y/N"
  choice.
- A suffix export-mode choice on CSV/Excel export — Concatenate (folds
  suffix values onto the description, dropping their separate columns) or
  Right Align (today's default, suffixes stay in their own column(s)) —
  only asked when the taxonomy actually has suffix columns.
- **Lock Taxonomy**: once a taxonomy has gone live in an ERP with real
  transactions against its codes, "Lock Taxonomy" marks every row then in
  the table `protected` and saves the file; "Unlock Taxonomy" lifts
  enforcement (with a strong warning) without ever clearing which rows were
  protected, so a later re-lock still knows what's historical. Protected
  rows are greyed out in the grid (persists across an unlock) and show a
  padlock icon in the Library sidebar. While locked: editing or deleting a
  protected row's own code/description is blocked with an explicit
  warning (also covers Delete Codes, Clear Codes and Start Again, Paste
  Codes, and Promote/Demote — anything else that can overwrite or blank a
  protected row's code); Toggle Case, Alpha Sort, and Move (the manual-
  reorder mechanism) are also blocked on a protected row, since reordering
  or recasing one risks the same kind of integrity loss; new rows can only
  be inserted where a real code gap exists between two neighbours (hard
  block, no override) — Import Block's own insertion point goes through
  the same check; "Mark as Delete" (right-click a description) prefixes
  it with "XXX " as the sanctioned way to retire a protected entry instead
  of deleting it; and CSV Import (which replaces the whole table outside
  any per-cell guard) is blocked outright. The toolbar button is now a
  dropdown menu (PR #125): unlocked, it still offers only "Lock Taxonomy"
  (same action/wording as always); once locked, it instead offers
  **Export Locked Taxonomy to Excel** (the discrete "Per Column" export,
  with every row changed since the last Lock — new, or marked deleted —
  set apart in a larger, bold, differently-coloured font over a shaded
  background), **Export increment to CSV** (only the rows added since the
  last Lock, for uploading just the new entries into the ERP),
  **Export entire locked Taxonomy as CSV** (identical to the existing
  "Export to CSV"), **Update locked Taxonomy in Library** (the existing
  Add-to-Library/overwrite flow, reused as-is), and **Lock updates**
  (re-runs the same protect-everything sweep as the original Lock,
  covering whatever's been added or marked deleted since). The increment
  CSV has no header row (PR #127) — every other discrete export's is a
  literal column-number row ("1","2","3"...), meaningless for what this
  one is for, a direct ERP upload of just the new rows. Both "Lock
  Taxonomy" and "Lock updates" now refuse — with a plain-English list of
  every problem found, not just the first — a taxonomy that isn't
  actually ready to lock (PR #127, `codeValidation.ts`'s
  `findLockIntegrityIssues`): any row with no description at all, any row
  with a description but no code, or any code genuinely out of ascending
  order (a fresh whole-taxonomy re-audit, segment-scoped the same way
  every other order check in this app is — catches a violation only ever
  forced through via the existing per-edit Override escape hatch). A hard
  gate, not a dismissible warning — locking an incomplete taxonomy would
  defeat the entire point of Lock. Both also now confirm through the
  app's own React-rendered dialog rather than a native `window.confirm()`
  (PR #127) — the native dialog could consume the click's own user
  activation before the save afterward got to call the native Save-As
  picker, which silently falls back to a plain, no-prompt download the
  moment it's called without one; every other working Save/Export button
  already avoided this by never having a native dialog in between.
- A post-sign-on landing menu (`WorkflowMenu.tsx`): "Create a New Taxonomy"
  listing, in order, Simple Taxonomy, Advanced Complexity Taxonomy, Highly
  Experienced User — No Guidance, Item Master, then a non-clickable
  "Cubic Business Model" heading (PR #100 — CLAUDE.md Section 9's Cubic
  Business Model©) grouping Division / Location / Function / Chart of
  Accounts (Intermediate Complexity Taxonomy removed, PR #100; exact order
  corrected twice more, PR #102 then PR #105, as James refined exactly
  where the group should sit — settling on last, after Item Master); and
  "Work on an Existing Taxonomy" (Load from File / Import CSV / Library).
  The Cubic Business Model heading itself is large, bold, and blue (PR
  #105) so it doesn't blend into the menu's small grey labels. Every level
  but Simple Taxonomy still opens today's same taxonomy setup screen with
  a "Creating a `<level>`" label and no further guidance — their guided
  workflows remain not-yet-built follow-up work
  (see "Not yet built"). Also: a larger header logo and a "Taxonomy
  Builder by the ERP Doctor James A Robertson and Associates Limited"
  tagline on the sign-on screens.
- **Simple Taxonomy guided wizard** (`SimpleTaxonomySetup.tsx`,
  `GuidanceBanner.tsx`, `guidance.ts`): choosing "Simple Taxonomy" opens a
  trimmed setup screen (title, table name, purpose, max description length
  only — every structural setting defaults silently until the coding stage
  needs it) and starts a three-stage wizard. **Headings**: one description
  column, all code columns hidden; a live heading count; "Next Step" warns
  (with a positive "Continue Anyway" click required, not a dismissible
  notice) if outside 5–9. **Sub-Items**: a second description column is
  revealed (code columns stay hidden); any heading may stay flat — only a
  *non-zero* out-of-range child count triggers the same override-required
  warning; a heading's first child is auto-capped to ALL CAPS as it's
  typed (skipped under Proper Case Throughout, see Column 1 Code Length
  above). "Next Step" no longer jumps straight from headings to exactly
  one further column and then straight to coding (PR #107) — every
  column's "Next Step", headings included, now asks "Another Description
  Column?" first; "Yes" reveals one more column and stays on the same
  repeatable stage, "No" moves on to coding with however many columns
  exist so far, so the wizard supports as many description columns as a
  taxonomy actually needs, not just two. **Coding**: code columns are
  revealed to exactly the depth actually used, then a Code Restriction
  choice is asked, defaulting to "Alpha Numeric with Upper Case Alpha
  Only" (PR #107 — was silently the app-wide default "Alpha Numeric with
  All Alpha", not a sensible starting point for auto-suggested mnemonic
  codes drawn from ALL CAPS/Proper Case text), then — a deliberate,
  scoped exception to Section 9's "no automatic code generation" that
  James explicitly asked for ("please ignore previous constraints, we are
  now pushing the boundaries to create an increasingly intelligent
  application"), confined to this wizard's coding stage — an optional
  mnemonic-code suggestion is pre-filled directly into the grid, per
  sibling group; suggested codes are ordinary, fully-editable cells from
  that point on, normal overtype and validation, nothing special once
  written. Before suggesting anything, any leading words every sibling in
  a group shares verbatim (typically the heading's own wording, repeated
  at the start of each child's description) are stripped from all of them
  first (PR #84) — not just the ones that happen to collide — since using
  such a word's letter for even the first child wastes it for zero
  distinguishing benefit and pushes every later sibling toward the end of
  the alphabet chasing a fallback. What's left follows James's own stated
  manual practice (PR #84, restating PR #82's version against his precise
  worked example): first letter of word 1, then word 2, then word 3 (each
  only if it exists); failing that, word 1's first and second consonant,
  then word 2's, then word 3's; a short connector-word list (by/and/etc.)
  is removed from the word list entirely first, not merely skipped, so a
  connector never supplies a real-but-meaningless, potentially
  order-breaking letter; and if none of that yields a usable,
  not-already-taken letter, the row is left blank and flagged — "Some
  entries couldn't get an automatic code — please enter them manually",
  with the cursor dropped on the first one — rather than falling back to
  an arbitrary charset letter with no connection to the description.
  Applies at every level, not just the rightmost column. An "Other"/
  "Miscellaneous" entry (Section 5, step 6) skips this word/consonant rule
  entirely — it always gets the last character its Code Restriction allows
  ("Z", "z", or "9") instead, since mining a mnemonic letter out of the
  word "Other" itself was exactly why these rows (including in the
  rightmost column) sometimes came out blank (PR #86). Separately, a
  soft warning ("Other or Miscellaneous Should be the Last Entry in a
  Segment") fires if a later sibling is typed after one — checked across
  the whole sibling group on every description blur, so it also catches
  an *earlier* "Other" row retroactively once a later sibling makes it a
  violation, not just the row just edited (PR #86). A second, independent
  soft nudge (PR #102) fires the moment ANY description reads as "Other"
  or "Miscellaneous" at all, regardless of position — "It is recommended
  that 'Other' and 'Miscellaneous' should be at end of the segment and
  coded 9 / Z / z — please confirm" — catching the intent right when it's
  typed rather than waiting for a later sibling to turn it into a genuine
  structural violation; the two dialogs never stack on the same blur (the
  softer one steps aside whenever the stronger not-last check, or the
  unrelated first-heading tip, is already firing that same blur). And each level-0
  heading's default code is checked against how early it sits among the
  taxonomy's other headings — "the first mnemonic code should be in the
  first third of the alphabet depending on number of column 1 categories"
  — offering a Y/N prompt to swap in an earlier, still-unused alternative
  when the default reaches too far into the alphabet (PR #86; James's own
  worked example: "ORDER CANCELLED", heading 1 of 3, defaults to "O" and
  is offered "C" instead). The coding stage then stays
  open (round-2 fix, PR #78) for two further deliberate steps: **Fill
  Codes** carries each heading's own code down through its child rows'
  otherwise-blank ancestor columns (mirroring the existing "Replicate
  Codes Below", but automatic across the whole column and keyed off each
  row's own level rather than a manual selection), and **Pad Codes** fills
  every column deeper than a row's own level with the padding character —
  both leave a row's own code column and any already-filled cell alone,
  and both stay correct at any depth, not just Simple Taxonomy's two
  levels. **Finish** ends the wizard once these look right. "Exit
  Guidance" drops out to full unrestricted editing at any stage. The
  coding stage's Numeric/Alpha choice is now the full Code Restriction
  dropdown (round-2 fix, PR #80) — the same five options as the main
  screen's own dropdown, which is hidden for the wizard's whole duration
  so the two never show at once. A genuine bug in the mnemonic suggestion
  itself is also fixed (PR #80): it was clearing its duplicate-avoidance
  tracking on every same-level sibling instead of only when moving to a
  shallower level, so it forgot what it had just assigned to the previous
  sibling — this is what produced repeated first-letter codes. A
  "Duplicate First Letters" notice (focusing the offending cell) and a
  "Sort or Accept" prompt for codes that land out of order (e.g. children
  typed out of alpha order — Sort reorders by code, ascending, carrying
  each entry's own children with it) now back that fix up. The other four
  guided levels (Intermediate/Advanced/Chart of Accounts/Item Master)
  still open today's ungated setup screen — not yet built.
- A simple email/password sign-on gate (`Login.tsx`/`auth.ts`), shown
  before anything else: checks a salted SHA-256 hash (via the browser's
  built-in `crypto.subtle`), remembers a successful login in this
  browser's `localStorage` (Log Out button clears it), and points a
  forgotten password at emailing James rather than an automated reset
  (there's no backend to send email or manage tokens). Explicitly a speed
  bump against casual access, not real security — see "Known open
  questions" for why that's an inherent limit of a backend-less static
  app, not a shortcut taken here. The login field accepts any plain-text
  identifier, not just a real email address (PR #92) — `AUTH_USERS` now
  also seeds nine simple `Friend_1`.."Friend_9" logins (username =
  password) alongside James's own, so he can hand the app URL to friends
  without sharing his own credential; each still just gates entry, it
  doesn't partition Library/autosave storage per login (see that PR's own
  note, and the "sharing the URL" answer in the History below, for what
  that does and doesn't mean for data isolation). The password is
  compared case-insensitively too, same as the username (PR #110) — every
  seeded password is just the identifier itself, and typing the same,
  naturally mixed-case email into both fields used to fail the password
  check (only the username side was lower-cased before), rejecting a
  genuinely correct login with "Incorrect username or password."
- Session autosave (`storage.ts`): the open taxonomy is written to a
  single `localStorage` slot on every change, independent of sign-in
  state. A "Back to Menu" toolbar button returns to the landing menu
  without discarding it, and "Resume Work in Progress" there brings it
  straight back — covering both a same-tab log-out/log-in (where it's
  actually unnecessary, since `project` state survives that untouched
  anyway) and a real reload/browser-restart (where it's the only way
  back).

### Not yet built
- **Guided, step-by-step taxonomy-building workflows for the remaining
  four levels** (Intermediate / Advanced Complexity Taxonomy, Chart of
  Accounts, Item Master — "Highly Experienced User" is intentionally just
  today's ungated grid). Simple Taxonomy's wizard shipped in PR #76 (see
  "Current status" and the History entry below) and was built as a
  reusable stage-machine shape (`settings.guidance = { level, stage }`
  driving column visibility and a "Next Step" banner) that the other
  levels can plug their own stage definitions into — CoA and Item Master
  would mostly differ in their stage *prompts* (e.g. CoA's first stage
  plausibly being an account-type choice) rather than needing new
  mechanics. James will give more detailed per-level guidance before this
  gets built.
- **Scheduled autosave-to-a-real-file** (distinct from the always-on,
  invisible `localStorage` autosave already built): James asked whether a
  literal "save to file every N minutes" is needed. Flagged back to him
  that `showSaveFilePicker()` can only run from a user gesture, so a
  timer-triggered version would either interrupt with a native save dialog
  every interval or silently pile up a new downloaded file in Downloads
  every interval — there's no way to keep one file silently up to date on
  disk. Awaiting his answer on whether to build the "repeated download"
  version anyway, given the continuous `localStorage` autosave already
  covers data loss.
- **Voice-to-text input for descriptions**: James asked purely for
  information (not a build request). Answered: the Web Speech API only
  works in Chrome/Edge (no Firefox/Safari), and Chrome's implementation
  sends audio to Google's servers for transcription — it would be the
  first feature in the app to transmit any data externally. No action
  taken pending a decision from James.
- **A larger, crisper logo with a genuinely transparent background.**
  James pasted a bigger version of the logo inline in chat, but it didn't
  come through as an attachable file — there's no real pixel data to
  process yet. (The existing small logo asset already has a transparent
  background — it was just scaled up in PR #68 as a stopgap. Note for
  next time: an earlier round of this project already tried recreating
  this logo as hand-drawn SVG shapes and James replaced it with his real
  logo file afterward, so don't repeat that — wait for the real file.)
- Section 9's explicitly-deferred items (concatenated/padded ERP-ready export
  with indent substitution applied, GL account type tagging, multi-taxonomy
  library management, multi-user collaboration, intelligent code suggestion,
  live-posting reporting) — all correctly still out of scope for this
  version.

### Known open questions / flagged interpretations
- The collapse/filter caret's two different behaviours (description
  columns collapse by level; code columns filter literally on the padding
  character) were flagged and confirmed correct by James in PR #49.
- CSV import's "Expected 1 description columns... found 0" bug is
  **resolved** (PR #60) — root-caused directly against James's actual
  uploaded file rather than a pasted-table guess: the real file has no
  header row at all (data starts on line 1) and uses two blank spacer
  columns, not one. Verified end-to-end against the real 1840-row file.
- Import Block "2 columns to the right" bug is **resolved** (PR #62) —
  root-caused directly against James's actual block file
  (`Test 16 Milling Asset Range Selection Block v1.01.json`), which the
  three earlier synthetic reproduction attempts had missed: a block cut
  from partway down a table (its shallowest entry at level 2, not level 0)
  carries each entry's FULL ancestor path from the *source* table's own
  root (`buildBlock`: `row.codes.slice(0, level + 1)`), not a path
  relative to the block's own top entry. `finalizeImport` placed
  `entry.codes[0]` straight onto the anchor column, so a block whose
  shallowest entry was itself two levels deep landed two columns to the
  right of the anchor — and the required-levels calculation, using that
  same absolute depth, could also demand columns the import didn't
  actually need. Fixed by computing `baseLevel` — the shallowest entry's
  own depth — and stripping every entry's ancestor prefix above it before
  placing codes/descriptions relative to the anchor. Verified with a
  Playwright test importing the real block file at the exact anchor James
  described (right-click on a level-3 code cell showing "1"), into a
  taxonomy with a configured suffix column so the previously-untested
  suffix1Source dialog branch is exercised too.
- CSV import "columns 6 and 7 filled with '.'" report turned out **not to
  be a bug** — checked directly against James's actual Milling CSV: the
  file genuinely has 7 code-column levels (3 columns, a delimiter, then 4
  more), and columns 6 and 7 hold real, non-padding codes in 530 and 172
  of the 1840 rows respectively, with matching real description text —
  not artifacts of parsing. The `.` seen elsewhere is padding already
  present in the source file itself for the (majority of) rows that don't
  go that deep, exactly per Section 4.4's padding convention. Confirmed
  with James; no code change needed.
- **Lock Taxonomy scope decisions**, confirmed with James before building
  (PR #64): protection is per-row, snapshotted at each Lock (not
  whole-file-forever) — a row added after unlocking is only protected once
  a *later* Lock sweeps it in; Delete Row is fully blocked on a protected
  row rather than degraded to some partial behaviour (Mark as Delete is
  the only way to retire one); the gap-only insert rule applies only while
  locked, not to unlocked taxonomies generally; Mark as Delete prefixes
  ("XXX " + description) rather than replacing or suffixing.
- **Lock Taxonomy follow-up (PR #66)**: James confirmed the gaps flagged
  after the initial round did matter — Toggle Case, Alpha Sort, and Move
  are now all blocked on a protected row too (a new "Reordering an
  existing entry protected by Lock Taxonomy..." message covers Alpha Sort
  and Move, since they don't touch the code/description text itself but
  can still break the ascending-code-order invariant by repositioning a
  protected row relative to its siblings), and Import Block's insertion
  point now shares Insert Row's gap-only check. Fixed a UX bug found while
  testing this: the new guards were leaving the right-click context menu
  open behind the warning dialog — now closed immediately, matching the
  rest of the app. Still intentionally unguarded: Replicate Codes
  Above/Below (can't actually overwrite a protected row's real code
  anyway — they only ever fill genuinely blank cells) and suffix column
  values on a protected row (only code/description were named as
  protected) — worth a follow-up if either turns out to matter in
  practice.
- **Guided-workflow design commentary (PR #68 round) — superseded by the
  actual Simple Taxonomy build in PR #76.** The original commentary's
  suggested shape (an explicit stored `settings.guidance = { level,
  stage }`, column visibility driven by the stage rather than mutating
  `numLevels` structurally, an explicit "Next Step" action in a guidance
  banner, per-level "stage definition" data feeding one shared wizard
  engine) was refined during the actual build: James's answers confirmed
  per-heading optional depth (not a whole-taxonomy yes/no) let `numLevels`
  itself just track how many description levels are needed so far, which
  turned out simpler than keeping visibility fully decoupled from it. The
  remaining four levels (Intermediate/Advanced/CoA/Item Master) still need
  their own stage prompts — see "Not yet built".
- **Sign-on gate is a speed bump, not real security (PR #70)** — worth
  restating plainly since it's easy to mistake a login *screen* for actual
  access control: this app is a fully static, client-side site with no
  backend (Section 2/9), deployed straight to GitHub Pages. Everything
  shipped to the browser, including `auth.ts`'s salted password hash, is
  downloadable and inspectable by anyone who opens dev tools or clones the
  repo. Salting and hashing (rather than storing the password in plain
  text) is worth doing since it's nearly free, but neither changes that
  fact. James confirmed he wants the simple version anyway, with this
  limitation understood.
- **Multi-user / multi-instance access model — decided, not yet built.**
  James asked about tracking individual users across "instances" of the
  software (giving each a username/password when he hands it out) and
  floated a separate "taxonomy_builder_access" app for it. Given three
  options — (1) more rows in the one shared `AUTH_USERS` list this app
  already has, (2) a small separate admin app just to self-serve editing
  that same list, (3) genuinely separate per-client deployments each with
  their own credentials, matching "instance" literally — James chose (1)
  for now, with (3) explicitly anticipated "in due course" if things go
  well. So: adding a user today is still "tell me the email/password, I
  add a row to `auth.ts`" — no new work needed until (3) actually becomes
  the ask, at which point it's a real distribution-model conversation
  (separate deployments, a way to push updates to all of them, a way to
  track who has which), not a small addition.
- **Phonetically-intuitive mnemonic codes — flagged by James as possibly
  under-specified, not yet built.** His round-2 feedback (item 7)
  described how he actually picks a manual code in practice: not always
  the first letter, but a consonant elsewhere in the description that's
  phonetically memorable AND keeps ascending order against the row above
  — his worked example was "Order Cancelled by Consumer" needing to sort
  after "Order Cancelled by Credit Control" (coded "C"), so he'd pick the
  "S" in "ConSumer" (emphasizing the sound) rather than reuse "C". He
  said himself he wasn't sure he'd given enough to replicate this — it's
  a judgement call blending phonetics, sort-order constraints, and
  memorability, not a mechanical rule like "first usable letter." Current
  `suggestUnusedCode` (guidance.ts) already falls back through a
  description's OTHER letters when the first one collides, and the
  wizard's Sort/Accept + duplicate-notice (PR #80) now cover the
  uniqueness and ordering half of what he's asking for — the missing
  piece is specifically the *phonetic* judgement of which letter to pick
  when there's a choice. Left for a follow-up conversation rather than
  guessed at.

### Guided-wizard banner made more prominent (PR #135)
James's next-morning feedback round, one item marked for immediate action
(the rest — his own detailed responses on Advanced Complexity's scaling
plans, the mnemonic-code correction, and status updates on the Function/
Chart of Accounts templates being refined externally — was discussion,
replied to in chat, no code change): the Simple Taxonomy guided wizard's
own step-by-step instructions at the top of the window (Step 1/2/3,
heading counts, Next Step/Fill Codes/etc.) were a barely-tinted
translucent wash on the dark page background, easy to miss entirely.

`.guidance-banner` switched to a solid, bright gold block (`#ffdf6b`)
with a visible amber border and drop shadow, dark navy text for
contrast, and every piece of text in it sized up — not just the main
sentence — main instruction text 14.4px → 18.4px (well over the "+2pt
minimum" asked for), heading-count sub-text and the action buttons
bumped proportionally too, so the whole block reads as genuinely more
prominent rather than partially enlarged.

Playwright-verified: background luminance and font-size increase checked
programmatically, plus a visual screenshot. Three older wizard-flow
tests timed out during the regression sweep — reproduced identically
against a clean `main` stash, confirming they're pre-existing stale
tests (missing a dialog-handling step from an earlier round's wizard
redesign — the same root cause already diagnosed for a couple of other
stale tests earlier this session), not caused by this change; a test
that does handle that flow correctly passed in full. `npx tsc --noEmit`,
`npm run lint`, `npm run build` all clean.

### Guidance banner and header stay pinned to the top while scrolling (PR #137)
James's report: the Simple Taxonomy wizard's guidance banner (just made
more prominent in PR #135) disappeared once a taxonomy grew past ~21
rows, and separately, loading a taxonomy directly from the Library still
showed what he took to be "the old banner." He asked that this be fully
fixed — "no matter how long the work area" — before anything else in his
message was addressed.

Root cause was two related gaps rather than one: `.app-header` was
already `position: sticky` from an earlier round, but the guidance banner
itself sat in normal document flow below it, so it scrolled out of view
underneath an already-fixed header as the grid grew. Separately, every
non-wizard taxonomy type shows its own equivalent help block — a
`.worksheet-guidance` section — which had never been given PR #135's
bright-gold treatment; that unstyled block, not a caching issue, is what
James saw and took for "the old banner" when loading from the Library.

Fixed both at once: the header, the load-error message, and whichever
guidance block is currently active (the wizard's own banner, or
`.worksheet-guidance` for everything else) now live together inside one
shared sticky wrapper (`.app-sticky-top`), so the browser handles the
combined height automatically and the whole group scrolls as one pinned
unit regardless of header height at different viewport widths.
`.worksheet-guidance` was also restyled to match `.guidance-banner`'s
bright-gold treatment, so every taxonomy type's own top-of-window
guidance now reads the same way.

Playwright-verified: built a taxonomy past 25 rows, scrolled to the
bottom, and confirmed the guidance banner stayed within the top ~200px
of the viewport (screenshot-checked); repeated the same scroll check
after exiting guidance to confirm `.worksheet-guidance` behaves
identically. Existing regression suite (item-count warnings, lock
integrity, library import/export) re-run clean; two known pre-existing
stale-test failures (unrelated to this change — one from an earlier
wizard redesign, one from PR #133's "Highly Experienced User" →
"Experienced User" rename) reproduced identically, confirming no new
regression. `npx tsc --noEmit`, `npm run lint`, `npm run build` all clean.

### CSV import silently failed on headers with punctuation, e.g. "G/L Code" (PR #139)
James's own follow-up in the same message as the banner report: importing
his real Chart of Accounts CSV appeared to do nothing at all — selecting
the file just reverted the display to whatever was already open, with no
visible error message. He wanted it fixed and the import re-tried so he
could see how the software actually performs at the row counts ("1,500
on a regular basis") he expects to use day to day.

Root cause: his file's trailing metadata column is headed "G/L Code"
(with a slash). `tryParseDescriptionOnlyCsv`'s fixed candidate-header
lists only had a literal `"gl code"` entry, no slash variant, so that one
column failed to match anything recognised, the whole parse attempt was
rejected, and it fell through to the headerless parser — which then
failed outright too, since the file's actual content doesn't fit that
shape either. The resulting generic "no code columns found" error was
real (not swallowed), just easy to miss before this round's sticky-banner
fix put `.load-error` inside the always-visible sticky region.

Rather than hardcode "g/l code" as one more literal spelling, `matchesHeader`
now strips punctuation from both sides before comparing — "G/L Code",
"G.L. Code" and "gl code" all normalise to the same string — so future
header variants don't need a one-by-one fix each time.

Verified against James's actual 1209-row file end to end through the real
Import CSV button (not just the parser directly): parses cleanly, the
import summary dialog reports "5 code/description levels, 2 suffix
columns, 1209 rows" instead of silently reverting, and the old G/L
code/confidence/notes columns land correctly as suffix values on every
leaf row (screenshot-checked). All 9 existing CSV-import regression test
files re-run clean — no regression from the normalisation change.

Performance note flagged back to James rather than acted on in this PR:
the 1209-row import took roughly 32 seconds end to end, and the grid felt
heavy to interact with immediately afterward — consistent with the
virtualization concern already raised in an earlier round. Left as a
separate, explicit follow-up rather than folded into this bug fix.

### Enter-to-confirm dialogs, bigger row numbers, insert-row/case fixes, single-code-column mode (PR #141)
James's next testing round on the two previous fixes — six items, one of
them ("Audit Taxonomy", an interactive one-error-at-a-time diagnostic
walkthrough) explicitly asked for as a written specification to review
before any code, not built this round.

- **Enter now activates a dialog's own default response, everywhere.**
  Rather than wiring an `onKeyDown` into each of the dozens of individual
  popups scattered across App.tsx, Grid.tsx, GuidanceBanner.tsx,
  SettingsModal.tsx, NewTaxonomyForm.tsx, CsvImportConfirm.tsx and
  LibrarySidebar.tsx, a single document-level `keydown` listener
  (App.tsx) covers all of them at once — every such dialog shares the
  `.validation-dialog` class and lists its primary/forward action last
  (Cancel-then-Confirm, No-then-Yes, Keep-then-Fix, or a single
  OK/Continue), so Enter clicks whichever button is last. Led by "is a
  dialog open" rather than "what currently has focus" — several of the
  simpler one-off notices never explicitly move focus into themselves
  when they appear, so checking the event target's own ancestry would
  have missed them entirely; once a dialog is open, Enter is only left
  alone for a text INPUT/TEXTAREA genuinely inside that dialog (the Find
  box, the note editor), which already do the right thing with Enter on
  their own (a newline, or their own form submission) — verified this
  doesn't double-fire against the Find dialog's native behaviour, and
  correctly activates a dialog nested inside a `<form>`
  (NewTaxonomyForm's confirm-settings popup).
- **Row numbers bigger.** `.row-number-col` 0.8rem → 1.05rem — James's
  report: too small to read even on a 32in monitor.
- **Insert Row's own code-inheritance bug fixed.** `createRowInheritingFrom`
  was copying the row-above's code all the way through its own leaf level
  (`i <= prevLevel`) rather than stopping short of it (`i < prevLevel`) —
  the new row's rightmost code column came through pre-filled with an
  exact duplicate of the row above's code instead of blank, reading as an
  unnoticed duplicate rather than a code still needing assignment.
  Ancestor levels (which genuinely share the same parent) still inherit
  correctly; only the new row's own level now starts blank, matching
  what James expected to see and manually recode.
- **New soft warning: a leaf typed in ALL CAPS next to a Proper Case
  sibling.** James's report: it was possible to type a currently-childless
  (leaf, per Section 4.3 — meant to be Proper Case) entry in ALL CAPS even
  when the nearest established sibling at the same level already read
  Proper Case, usually an accidental Caps Lock rather than "this one will
  have children." `findLeafCaseMismatch` (guidance.ts) walks back to the
  nearest sibling at the same level+parent and flags the mismatch — a
  dismissible notice offering "Keep as ALL CAPS" or "Fix to Proper Case",
  same pattern (and priority-chain position) as the app's other soft
  description-side warnings; skipped entirely under Proper Case
  throughout, same exemption as the existing column-1 caps notice.
- **New "Limit to Single Code Column" setting**, Simple Taxonomy setup
  screen. James's realisation, after using Column 1 Code Length for a
  while: a multi-character column 1 code only ever makes sense for a
  genuinely flat, single-column list (e.g. Reason Codes) — never for an
  ordinary multi-level taxonomy, where every level still needs its own
  single-character column. Previously Column 1 Code Length (and the
  Proper-Case-throughout option that goes with it once raised above 1)
  was offered unconditionally on every Simple Taxonomy; now both are
  hidden until this new checkbox is ticked, and Proper Case is then
  forced automatically rather than a separate opt-in (a flat list has no
  headings, so every entry is a leaf by definition). Threaded through
  `TaxonomySettings.singleCodeColumn` (new field, default false, with a
  `storage.ts` migration for older project files) into
  `handleCreateSimpleTaxonomy` and `GuidanceBanner`'s own headings-stage
  "Next Step": under this setting it calls `beginCoding()` directly
  rather than the usual `setAnotherColumnPrompt(true)`, since there's no
  second level ever offered — `beginCoding()`'s own `maxLevelUsed(rows) +
  1` already lands on exactly one code column with no further change
  needed.

James's report that the message-bar/font-size fix from the previous
round had regressed (item 5 of this round's feedback) turned out, on
re-verification against his exact scenario (a real taxonomy scrolled to
the bottom, screenshot-checked), to already be working correctly and
already deployed — likely a stale/cached page on his end rather than a
real regression; no code change made, reported back to him directly
rather than duplicating already-shipped work.

Playwright-verified: Enter-key behaviour across three dialog shapes (one
nested in a `<form>`, one single-OK-button notice, and confirmed no
interference with the Find dialog's own native submission); the full
single-code-column flow end to end (checkbox reveals Column 1 Code
Length, typed case is preserved with no capitalization notice, "Another
Description Column?" never appears, lands on a genuine one-column grid
with no second code column). Full existing regression suite re-run
clean; five pre-existing stale-test failures (an older wizard-flow shape
predating an earlier round's "Another Description Column?" redesign)
reproduced identically against a clean `main` via `git stash`, confirming
no new regression. `npx tsc --noEmit`, `npm run lint`, `npm run build`
all clean.

### Auto Code ascending-order/blank-code bugs, default-button colour, CSV accept fix (PR #143)
James ran Auto Code on a real, large Chart of Accounts import (the same
GBG file from the CSV-import round) and sent back the resulting project
file with two genuine Auto Code bugs found in it, plus two smaller polish
asks from the same testing pass.

- **Ascending-order bug.** `assignLevelCodes` (autoCode.ts) reserves a
  high slot ("9", or the next free one past it) for an Other/
  Miscellaneous row, on the assumption — true for a wizard-built
  taxonomy, where Section 5's own workflow adds "Other" last — that it's
  always the physically last row in its sibling group. James's real file
  broke that assumption: two "Other Byproduct..." rows sat in the middle
  of an 8-row group, with ordinary siblings still below them. They got
  "9"/"A"; those later ordinary rows got lower ordinary values like "6"
  — codes reading 2,3,4,5,9,A,6,7 top to bottom, a direct breach of
  Section 4.4's hard ascending-order rule (his rows 28/29 in the attached
  file). Fixed by checking whether every Other/Miscellaneous row in a
  group actually IS last before applying the reserved-slot treatment; if
  not, the whole group (ordinary and Other together) falls back to one
  combined, strictly row-order spread instead, so ascending order can
  never break — the hard rule wins over the "Other near 9" convention,
  which was only ever cosmetic.
- **Blank-code bug.** `padCodes` (guidance.ts) left a column genuinely
  blank, instead of padded, whenever a branch skipped a level entirely —
  a heading at level 2 with its only child directly at level 4, no
  level-3 sub-heading in between (his row 32). `fillCodesDown` owns
  ancestor columns generally, but has no row's own code to carry down
  for a level nothing was ever entered at in that branch, so neither
  step ever touched it. Broadened `padCodes` from `i > level` to
  `i !== level` — safe, since by the time `padCodes` runs, any column
  `fillCodesDown` could genuinely fill is already non-blank, so the
  broader condition only ever reaches columns that truly had nothing to
  inherit, treating a skipped ancestor level the same as a trailing one:
  "doesn't apply to this row."
- **Default button now visually obvious.** The same button Enter
  activates (last round's fix) is now solid blue with white text —
  James's ask, explicitly scoped small: two CSS rules covering the app's
  two button-layout shapes (grouped in `.confirm-dialog-actions`, or a
  lone button directly in `.validation-dialog`), no JS changes, since
  it's the identical "last button" rule the Enter-key handler already
  uses.
- **CSV import file-picker filter.** `accept` narrowed from
  `.csv,text/csv` to `.csv` — James's report: Windows' native file
  picker defaulted to an unlabelled "Custom Files" filter with no
  distinct "CSV" option, forcing a manual switch to "All Files" to see
  his files at all. Mixing an extension with a MIME type is a known
  cause of that fallback in Chromium/Edge when the MIME type isn't
  OS-registered with a friendly label; extension-only is the standard
  fix — though, like any native OS dialog behaviour, the exact rendering
  can't be verified from this environment and needs James's confirmation
  after deploy.

**Reported back to James, not fixed:** the native file picker not
refreshing to show a file he'd just saved to the folder, even across a
full close/reopen of Explorer. This is Windows Explorer's own
directory-listing behaviour — a web page's `<input type="file">` has no
API to influence what a native OS dialog shows or when it refreshes, so
there's no code-side lever here at all. Likely an Explorer caching quirk
(common with synced/cloud-backed folders); flagged back rather than
guessed at.

Verified: both Auto Code fixes re-run directly against James's actual
attached file — every row's codes reset to blank (reproducing the
state right after CSV import, before Auto Code ever ran) and re-coded
from scratch with the fixed logic — checked programmatically across
all 1209 rows for both failure modes: zero ascending-order violations,
zero blank-mid-row codes. Existing autoCode/guidance unit tests updated
where they asserted the OLD (buggy) "Other always gets 9 regardless of
position" behaviour as correct, now asserting the corrected,
row-order-safe behaviour instead. Full existing regression suite
re-run clean, including both large real-file CSV imports (~2400 and
~1200 rows) end to end through Auto Code. `npx tsc --noEmit`,
`npm run lint`, `npm run build` all clean.

### Fill Missing Codes, code column Go To navigation, Format Descriptions (PR #145)
James's next round, three separate asks:

- **Right-click "Fill Missing Codes"**, code column menu. Auto Code
  (above) re-codes an entire taxonomy from scratch; James's everyday
  case is smaller — a manual entry, Insert Row, Promote or Demote has
  left a handful of rows blank at their own level, mid-taxonomy, with
  the rest of the column already coded, and re-running Auto Code over
  everything felt like overkill for patching a gap. `fillMissingCodesAtLevel`
  (autoCode.ts) reuses the exact same three-step pipeline as Auto Code
  (`assignLevelCodes` → `fillCodesDown` → `padCodes`), scoped to the
  single column actually right-clicked rather than sweeping every
  level — `assignLevelCodes` already fills gap-coded values around
  whatever codes exist elsewhere in a sibling group, not just at the
  group's own end, so it needed no new gap-generation logic. Blocked
  while locked, same precedent as Auto Code; reports "No missing codes
  to fill in this column" rather than silently doing nothing when
  there's nothing to patch.
- **Code column navigation**: "Go to Top" and "Go to End" jump straight
  to the first/last row's code cell in the right-clicked column; "Go to
  Line…" and "Go to Code…" open a small prompt (same
  `.validation-overlay`/`.validation-dialog` pattern as the existing
  Find dialog). "Go to Code" searches forward from the row the menu was
  opened on and wraps around the whole column, so repeating it steps
  through every row sharing that code — deliberately mirroring Find's
  own "Next" behaviour for consistency. Built for taxonomies running to
  hundreds or thousands of rows, where scrolling to a specific line or
  hunting for a specific code by eye stops being practical.
- **"Format Descriptions" toolbar button.** James's ask: allow scrappy,
  inconsistently-capitalised input during entry, then clean it up in
  one pass rather than requiring correct capitalization as you type.
  Offers three scopes via a small dropdown dialog — "Capitalise only
  headings", "Proper case posting level descriptions", or "Capitalise
  and Proper Case All" — so a user midway through data entry can fix
  just one half at a time. New `formatDescriptions.ts`: a row "has
  children" exactly when the next row in sequence is deeper (mirrors
  Grid.tsx's own `getDescendantEndIndex` check); headings are plain
  `.toUpperCase()`'d (ALL CAPS never needs to preserve an abbreviation's
  own casing — uppercasing is uppercasing either way); leaves go through
  `toProperCasePreservingAbbreviations` (new `abbreviations.ts`), which
  case-insensitively matches each word against a seed list of ~40 common
  ERP/business/accounting abbreviations (ERP, CoA, GL, KPI, EBITDA, and
  so on) plus this taxonomy's own growing custom list, and writes back
  the registered entry's own exact casing — not just "keep it upper-
  case", since James's own example "CoA" is mixed-case — regardless of
  how the word was actually typed (so "erp", "Erp" and "ERP" in the
  input all resolve to the registered "ERP"). Answering his question
  directly: there's no single authoritative online library of
  "abbreviations that survive Proper Case" built for exactly this
  purpose, so the seed list draws on general business-abbreviation
  usage and is deliberately small — the real library is meant to grow
  from James's own usage. Any ALL-CAPS word Format Descriptions doesn't
  already recognise triggers a one-at-a-time "Keep 'XYZ' in capitals?"
  prompt (queue pattern mirrors GuidanceBanner's existing
  `bandSuggestions` flow) before the rewrite runs; an accepted word is
  persisted into `TaxonomySettings.customAbbreviations` (new field,
  default `[]`, with a `storage.ts` migration for older project files)
  so it's never asked again for this taxonomy. Blocked while locked,
  same precedent as Auto Code and CSV Import.

Playwright-verified: Fill Missing Codes (gap-coded values inserted
correctly around pre-existing codes, ascending order and distinctness
confirmed, "No missing codes" reported on a clean re-run) and all four
Go To actions (19 assertions total, one script). Format Descriptions
verified via a scrappy 3-level CSV import (a lowercase heading, a
lowercase sub-heading, and a leaf containing both a seeded abbreviation
typed lowercase and an unregistered ALL-CAPS word) through all three
scopes: headings uppercase correctly, leaves Proper-Case correctly with
"erp" normalising to the registered "ERP", the unrecognised word
prompts once and is remembered (no re-prompt) on a second run, and
"Capitalise only headings" mode never touches leaves and never prompts.
Pure-logic unit tests for `formatDescriptions.ts`/`abbreviations.ts`
also passing. Full existing regression suite (Fill Missing
Codes/Go To's own smoke test, Auto Code, Lock integrity, item-count
warnings, Library follow-ups) re-run clean. `npx tsc --noEmit`,
`npm run lint`, `npm run build` all clean.

### Fix ERP/abbreviation mangling in Toggle Case and leaf-case-mismatch fix (PR #147)
James's immediate follow-up testing Format Descriptions: two OLDER,
pre-existing case-conversion paths turned out not to have been updated
alongside it, so "ERP" still came back as "Erp" depending which UI
action triggered the conversion.

- Right-click **Toggle Case** (Section 6.2) on an ALL-CAPS entry
  containing "ERP" produced "Erp".
- The leaf-case-mismatch warning's own **"Fix to Proper Case"** button
  (an existing notice — Section 4.3's ALL CAPS/Proper Case rule, flagged
  when a currently-childless entry is typed in ALL CAPS next to an
  already-Proper-Case sibling) did the same.

Both went through the plain `caseUtils.toProperCase` — which predates
Format Descriptions and has no notion of abbreviations at all — rather
than the abbreviation-aware `toProperCasePreservingAbbreviations`
(abbreviations.ts) Format Descriptions itself already uses correctly.
`caseUtils.toggleCase` now takes an optional `customAbbreviations` list
and routes its ALL-CAPS-to-Proper-Case direction through the
abbreviation-aware conversion; both Grid.tsx call sites (the Toggle
Case handler, and the leaf-case-mismatch dialog's Fix button) now pass
`settings.customAbbreviations` through. Deliberately does NOT add the
interactive "keep this in caps?" prompt to either of these — that stays
Format Descriptions' own batch-run behaviour; a single quick action
just respects whatever's already known (the seed list plus this
taxonomy's saved custom list) and leaves anything genuinely unrecognised
to ordinary Proper Case, same as before.

Playwright-verified: Toggle Case on an ALL-CAPS "MANAGE ERP EXPORTS"
leaf now preserves "ERP" (was "Erp"); the leaf-case-mismatch dialog's
"Fix to Proper Case" on an ALL-CAPS "HANDLE ERP REQUESTS AGAIN" leaf
does the same. Full existing regression suite re-run clean. `npx tsc
--noEmit`, `npm run lint`, `npm run build` all clean.

### Padding default, legacy-load migration bug, Format Descriptions range/entire scope (PR #149)
James's next round of testing, from a real attached Function Master
file — three separate reports:

- **Padding-substitution export dialog defaulted to the wrong option.**
  The dialog's own text argues strongly against using "0" instead of
  "." — but "Replace with '0'" was the last (Enter-activated, blue
  default) button. Swapped the order so "Keep '.'" — the actual
  recommendation — is last and default instead.
- **Root cause of "Format Descriptions does not change it" and "the
  button does not register, the pop-up remains."** A taxonomy reopened
  via "Resume Work in Progress" (autosave) or "Load from Library" was
  carrying `settings.customAbbreviations` as `undefined` whenever it had
  been saved before that field existed — `loadAutosave` (storage.ts) and
  `listLibraryEntries` (library.ts) were direct reads that never ran the
  same `migrateProjectData` backfill "Load from File" already applies.
  Any code that spreads that field — Toggle Case, the leaf-case-mismatch
  "Fix to Proper Case", Format Descriptions itself — threw an uncaught
  exception the instant it ran, which from the user's side looked
  exactly like "the button doesn't do anything and the dialog won't
  close." Fixed at the source: both load paths now run
  `migrateProjectData` before the project reaches the live app, matching
  Load from File's own precedent.
- **"Format Descriptions needs to prompt 'Format Selected Range' as
  default and 'Format Entire Worksheet' with a confirmation for
  entire."** Previously the button only ever formatted the whole
  taxonomy. Grid.tsx now reports its own internal selection up to
  App.tsx via a new `onSelectionChange` prop (App.tsx has no other
  visibility into it); `formatDescriptions.ts`'s `applyFormatDescriptions`
  and `collectUnknownAbbreviationWords` both take an optional
  `scopeRowIds` filter. The mode-picker dialog now offers "Format Entire
  Worksheet" and "Format Selected Range" (last/default, disabled with
  nothing selected) instead of one "Format Descriptions" button; entire-
  worksheet always shows its own separate confirmation dialog first. A
  disabled default button no longer reads as the blue "ready to go"
  answer (App.css) — it already couldn't be Enter-activated
  (`button:not(:disabled)`), now it looks the part too.

Playwright-verified: padding dialog button order and blue-default
styling; a legacy-shape (pre-`customAbbreviations`) project injected
directly into the autosave slot loads via "Resume Work in Progress"
with zero uncaught page errors, and both Toggle Case and Format
Descriptions (Entire Worksheet, with its confirmation) run cleanly
against it; "Format Selected Range" leaves unselected rows untouched
while "Format Entire Worksheet" reaches everything, confirmation dialog
included. Full existing regression suite re-run clean, including the
previous two rounds' own Format Descriptions and ERP-case-fix scripts,
updated for this round's new button labels. `npx tsc --noEmit`,
`npm run lint`, `npm run build` all clean.

### Recommendation-override dialogs default to Cancel, not the override (PR #151)
James's ask: a dialog overriding a practice already prescribed as
recommended should lead people toward that recommendation, not toward
ignoring it — the override action itself should never be the default
(Enter-activated, blue) button, no matter how many rounds' worth of
these dialogs have accumulated with the opposite convention.

Audited every confirm-style dialog in the app for this pattern. Six
qualified — the ascending-order violation, the "0" code warning, the
code and description item-count (5-9 items) warnings, "no gap in the
codes to insert this row", the Simple Taxonomy wizard's own 5-9
heading/sub-item count override, and the blank-code export warning —
and all six now default to **Cancel/decline** instead of Override/
Insert Anyway/Continue Anyway/Accept. `Grid.tsx`'s shared
`confirmDialog` state gains an optional `defaultToCancel` flag; its
JSX reorders the two buttons based on it rather than always rendering
Cancel first, reusing the same "last button = default" convention the
Enter-key handler and blue-highlight CSS already apply app-wide.
`GuidanceBanner.tsx`'s `confirmOverride` dialog and `App.tsx`'s
`blankCodeWarning` dialog reorder unconditionally, since both only
ever have one qualifying use each.

Deliberately left unchanged: plain user-initiated confirmations for a
destructive action the user chose themselves (Clear All Codes, Add/
Delete Column, Width of Col 1 truncation) — these aren't overriding a
stated recommendation, just confirming intent someone already
expressed by clicking that action, so the ordinary "confirm is
default" convention stays. The Unlock Taxonomy warning uses a native
`window.confirm()` with no stylable/reorderable buttons, so it's
unaffected either way.

Playwright-verified: all five interactive scenarios (ascending order,
"0" warning, code item-count, no-gap insert, Simple Taxonomy
heading-count override) show the correct button order and the blue
default styling landing on Cancel, across five independent
taxonomies/browser tabs built specifically to isolate each trigger
from the others (an earlier draft of this test reused rows across
scenarios and tripped over its own cross-contamination — codes typed
in decreasing order down a column trip the ascending-order check
regardless of which warning the test actually meant to isolate). Full
existing regression suite re-run clean. `npx tsc --noEmit`,
`npm run lint`, `npm run build` all clean.

### GL Analyser/Builder menu polish and two workflow-level renames (PR #133)
James's same-evening follow-up on PR #131's GL Analyser/GL Builder entries,
small detail items called out for immediate action (a separate, larger set
of wizard/template design ideas from the same message was comment-only —
not implemented, replied to in chat instead):

- Load GL Analyser and GL Builder now read as two discrete elements — a
  black-text `<h3>` heading (matching "Work on an Existing Taxonomy"'s own
  heading), then its description paragraph, then the button, in that
  order. Previously the button itself sat where the heading should have
  been, with nothing after the description.
- GL Builder dialog text trimmed and re-split into paragraphs: dropped
  "ready to hand off once GL Builder is available" and "a name to tell
  this set apart from any other"; "Pick which Library entry each file
  comes from" is now its own sentence; added a new paragraph next to the
  suffix field explaining what it's actually for ("Unique filename
  suffix to identify the corporate entity to be analysed in GL
  Builder").
- Renamed two `WORKFLOW_LEVELS` entries on the landing menu: "Highly
  Experienced User — No Guidance" → "Experienced User", "Item Master" →
  "Item / Product Master".

Playwright-verified: heading→description→button DOM order and black
text colour for both GL entries; the GL Builder dialog's exact new
paragraph text and structure; both renamed labels present (old ones
gone) and still opening the standard setup form. Existing GL Builder
export-flow and workflow-menu regression tests re-run clean (the latter
updated for the two renamed labels). `npx tsc --noEmit`, `npm run lint`,
`npm run build` all clean.

### GL Analyser and GL Builder landing-menu entries (PR #131)
James's next task, two new entries under "Work on an Existing Taxonomy" on
the landing menu, both pointing at future, separate pieces of software —
his own GL Analyser (planned as a Claude Chat-guided process analysing a
client's Trial Balance and other existing tables to draft first-cut
Division/Location/Function/Chart of Accounts tables, not yet built here)
and GL Builder (a 15-year-old client product being converted for
Taxonomy Builder, not yet started):

- **Load GL Analyser** — a pure placeholder for now. Button + note text
  ("Analyse existing Trial Balance and other files to create first draft
  precision Divisions, Locations, Functions and Chart of Accounts Tables
  from existing data tables"); clicking it shows "Under development –
  ERP Doctor Managed Version Available" and does nothing else.
- **GL Builder** — same "facility pending -- contact us if interested"
  placeholder note, but James asked for one real piece of it now: export
  the four Cubic Business Model tables as a matched, correctly-named set
  of standard CSVs, ready to hand to GL Builder once it exists. Opens a
  dialog with a filename-suffix field and one Library picker per
  category (Division/Location/Function/Chart of Accounts); Export saves
  each selection as `1_Division {suffix}.csv`, `2_Location {suffix}.csv`,
  `3_Function {suffix}.csv`, `4_Accounts {suffix}.csv` through the
  browser's normal Save As picker, one at a time (so each file's
  location is its own choice, same as every other export in the app). A
  category with nothing in the Library yet shows as a disabled "(none in
  Library yet — skipped)" option rather than blocking the other three;
  Export itself stays disabled until a suffix is typed and at least one
  category has a selection. New `exportDiscreteCsvAs(project, filename)`
  in `gridExport.ts` — the same Discrete-CSV content `exportDiscreteCsv`
  already produces, just under an explicit filename instead of the
  project's own auto-versioned one, since these are one-off snapshots
  for another piece of software, not part of a taxonomy's own save
  lineage.

Playwright-verified: both buttons and their note text present on the
landing menu; GL Analyser's placeholder dialog; GL Builder's Export
button disabled/enabled states, all 4 files exported with the right
names and content (including the no-header-row CSV convention from PR
#129) from 4 seeded Library entries; empty-category degrade-gracefully
behaviour with a fresh, empty Library; Cancel closing cleanly. Existing
regression suite (workflow menu, Library export/import/followups,
resume-work) re-run clean. `npx tsc --noEmit`, `npm run lint`, `npm run
build` all clean.

### PR #127 testing follow-ups: mid-type interrupts, orphan hierarchy warning, Lock integrity dialog + childless-heading check, Library name field, Caps Lock, focus restoration, export headers, increment deletions (PR #129)
James's second testing pass, ten issues:

1. "In the Simple wizard changing column width on code column 1 does not
   increase the display width of the column and only permits input of
   characters equal to the visible display." Root cause: the code cell's
   `onFocus` unconditionally called `.select()`, right for the ordinary
   single-character case (typing is meant to fully replace it) but wrong
   for a widened, multi-character column-1 cell — clicking back into one
   that already held content silently selected and then discarded it the
   instant the first new keystroke landed, capping how much could
   actually be added. Skipped for `column1CodeLength > 1` cells, which
   now behave like any other text field.
2. "On insert row and type in a new description that hits the 7
   occurrences caution, the correct pop up comes up but the entry of the
   description is aborted so only the first character is input." The
   item-count check ran on every keystroke (`wasEmpty && value.trim() !==
   ''` is true from the very first character of a brand-new row), so the
   dialog stole focus after one letter. Moved to the description cell's
   own `onBlur`, same as every other description-side soft warning —
   `updateDescription` now just marks the row/level as "became non-blank
   this edit" (`descItemCountPendingRef`), and the actual count (needing
   the finished text, not the first character) is checked once the user
   leaves the cell.
3. "After insert a row, it is possible to type in a description that is
   an orphan — the row beneath has a description that is not exactly one
   column right." New check, `guidance.ts`'s `findOrphanChildRowId` — the
   same "cascade no more than one column right" invariant already
   enforced when typing relative to what's *above* a row, checked the
   other direction: inserting a shallower row directly above pre-existing
   deeper content skips a level nothing bridges. New one-time-per-row
   warning, "Remember to add child descriptions that respect the
   hierarchy," in the same blur-driven priority chain as the other
   description warnings.
4. "Lock Taxonomy displays the sub-menu item but nothing happens" +
   "the message about cannot lock taxonomy... remains after that has
   been acted on" — two symptoms of the same root cause. The integrity
   failure from PR #127 went through the plain-paragraph `loadError`
   banner at the top of the page, easy enough to miss that Lock read as
   silently doing nothing, and nothing ever cleared it once the user
   fixed the taxonomy and re-clicked Lock. Replaced with a proper modal
   dialog (`lockIntegrityIssues` state), listing every problem as a
   bulleted `<li>`, cleared on every fresh Lock attempt. Also added the
   check James specifically asked for — "every description has a child
   sequence all the way to the posting level" — `findChildlessHeadings`
   in `codeValidation.ts`: Section 4.3's own case convention doubles as a
   structural marker, so an ALL CAPS row with nothing deeper underneath
   it is a heading that was never actually broken down. Skipped for a
   Proper-Case-throughout taxonomy, where there's no ALL CAPS/Proper Case
   distinction to check against.
5. "Add to Library, present the file name in an editable field before
   saving." Added a `library-name-input` text field to the category-
   choice dialog, pre-filled with the taxonomy's current title; saving
   applies the (possibly edited) name to both the new Library entry and
   the open taxonomy itself, so the two stay in sync.
6. "Enter a description in cell 1 of simple taxonomy with caps lock on
   and still displays warning regarding capitalization, should only
   display if caps lock is off." The one-time "All headings should be
   capitalized" tip fired unconditionally on the first description
   typed, regardless of whether Caps Lock made that redundant. Tracked
   genuinely from the physical key event (`KeyboardEvent.getModifierState
   ('CapsLock')`, read on every keydown in `handleCellKeyDown` — the only
   place this is actually observable) and checked at blur time. Distinct
   from an earlier, unrelated "turn Caps Lock on" suggestion James had
   already asked to be dropped (comment still in Grid.tsx) — that one
   tried to infer a corrective action from the same state and got it
   backwards; this one only uses it to skip a notice that's already true.
7. "When this error message displays and click OK, does not return to
   editing that field so have to use the mouse to add row 2." Every
   description-side warning dialog left nothing focused once dismissed.
   Since Enter's own navigation (`focusCell`) already moves focus to the
   next row *before* the deferred dialog-opening code runs, capturing
   `document.activeElement` at that same deferred point (not synchronously
   at blur — the browser's native focus transition hasn't settled yet
   then) and refocusing it on dismiss (`restoreFocusAfterDescDialog`)
   picks up exactly where the user was headed. Code cells already had
   their own equivalent from an earlier round (`focusCodeInputAtEnd`).
8. "Lock, export to Excel still shows row with column numbers" + "Export
   entire locked to csv also has column numbers." Same fix already
   applied to Increment CSV, extended to `exportLockedXlsx` and the
   shared `exportDiscreteCsv` (also used by the general "Export to CSV"
   button, and by "Export entire locked Taxonomy as CSV" under a
   Lock-menu label) — a CSV or a highlighted-changes XLSX headed straight
   back into an ERP doesn't need a header row of bare column numbers.
   `exportDiscreteXlsx` (the general "Export to Excel" button, read by a
   person rather than re-imported) keeps its header.
9. "Export increment second time round does NOT show a row marked for
   deletion and still shows the first increment." `exportIncrementCsv`
   filtered on `!row.protected` alone, which only ever caught genuinely
   new rows — a row already protected by an earlier Lock and later
   marked for deletion (`XXX ` prefix; deliberately leaves `protected`
   untouched, per Grid.tsx's `handleMarkAsDelete`) was silently excluded
   entirely. Switched to the same `isChangedSinceLock` predicate
   `exportLockedXlsx` already uses for "what changed since Lock" (now
   exported), in both the export itself and the "nothing to export yet"
   gate in `App.tsx`.

Ten targeted Playwright tests written and verified for each fix above;
full existing regression suite (Lock menu, Lock integrity, Lock order
violation, locked-only filter, Library export/import/followups, item-
count/Find, Width of Col 1, description item-count on a Simple Taxonomy)
re-run clean — one of those (`smoke_desc_item_count_and_simple.mjs`) had
gone stale from item 2's own fix (its own `.fill()` calls no longer
triggered the now-blur-based warning without an explicit Tab) and was
updated to match. Several older, unrelated test failures turned up during
the sweep (a stale Library-category-count assertion, a removed "turn
Caps Lock on" suggestion, native-`window.confirm()`-based Lock tests
predating PR #127's React dialog) — reproduced identically against a
clean `main` stash, confirming each is a pre-existing leftover from
earlier rounds rather than a regression from this one. `npx tsc
--noEmit`, `npm run lint`, `npm run build` all clean.

### PR #125 testing follow-ups: description item-count warnings, Lock integrity check, increment CSV headers, Lock save picker (PR #127)
James's first testing pass on PR #125 turned up four real issues, plus one
report that traced back to expected (if non-obvious) behaviour rather than
a bug:

1. "Testing on simple taxonomy on the descriptions in column 1 the item
   count warning is not working... the warning should also be displayed
   when there are seven and nine descriptions at the same level without
   an intermediate heading one column or more left." Root cause: PR
   #125's item-count check only ran on CODE entry (`updateCode`), but
   Section 5's own workflow — and the Simple Taxonomy wizard's headings/
   sub-items stages specifically — writes every description before any
   code exists at all, so the whole description-only phase had no
   coverage. Added the identical check to `updateDescription`, scoped
   to the same same-level/same-immediate-parent segment. Descriptions
   don't cascade the way codes do (each row's is typed independently, no
   sweep-down), so counting is simpler here — a plain non-blank count,
   firing on a genuine blank-to-filled transition — but the segment
   boundary itself needed a small refactor: `immediateParentIndex`
   derives its row's level from `rows[idx]`'s own current state, which
   reads `-1` for a still-blank row about to receive its very first
   description — exactly the row this check needs to scope correctly.
   Split out `immediateParentIndexAtLevel(idx, level)`, taking the level
   explicitly rather than deriving it, with `immediateParentIndex` now a
   thin wrapper over it for every existing caller.
2. "I am not seeing the item on the right click menu on code column 1 to
   change column width... I have refreshed the software several times."
   Investigated and reproduced deliberately: Simple Taxonomy hides every
   code column until its own coding stage (`hideAllCodes` in Grid.tsx) —
   the same reason item 1's warning was invisible in that same testing
   session. Built a full Playwright run through the wizard's headings →
   sub-items → coding stages confirming "Width of Col 1…" appears
   correctly the moment code column 1 actually renders. No code change
   needed; not a regression.
3. "Lock taxonomy allows lock when there are no codes, need to do an
   integrity check and ensure that the taxonomy has a valid description
   hierarchy, that every description row has a valid code, whatever else
   you can think of." Added `codeValidation.ts`'s `findLockIntegrityIssues`
   — a hard, non-dismissible gate (not a "Continue anyway?" warning,
   since locking an incomplete taxonomy would defeat what Lock is for)
   checking, in one pass so every problem surfaces at once rather than
   one click at a time: any row with no description at all; any row
   with a description but a blank code anywhere from column 1 through
   its own level (the existing `hasBlankCodeGaps`, previously only ever
   a soft Save/Export warning); and — the "whatever else" — a fresh
   whole-taxonomy ascending-order re-audit (`findAscendingOrderViolation`),
   since the hard ascending-order rule's own Override escape hatch means
   a genuine violation can still be sitting in an otherwise-complete
   taxonomy. Wired into both "Lock Taxonomy" and "Lock updates".
4. "Export Increment includes the column numbers in the export csv,
   should be NO column numbers." That header row (literal "1","2","3"...)
   is every other discrete export's own header, but meaningless for a
   file whose whole purpose is a direct ERP upload of just the new rows
   — dropped for `exportIncrementCsv` specifically, the other exports
   left unchanged.
5. "When lock the Download pane opens without prompting for location to
   save file." Root cause, found by testing rather than guessing:
   `handleLockTaxonomy`/`handleLockUpdates` confirmed through a native
   `window.confirm()` before calling `performSave`, unlike every other
   working Save/Export button in the app, which call straight through
   from their own React `onClick` with nothing native in between. A
   native `confirm()` dialog can consume the click's transient user
   activation, so by the time `performSave` reached
   `showSaveFilePicker()`, the browser had nothing left to grant it —
   `saveExportFile`'s own catch-all silently falls back to a plain
   download whenever the picker call itself fails for any reason,
   exactly matching "opens without prompting." Fixed by replacing both
   confirms with the app's own React-rendered dialog (`lockConfirm`
   state) — its own "Continue" button click is a fresh, valid gesture in
   its own right. Verified directly: mocked `showSaveFilePicker` to
   record whether it was actually invoked, confirmed it now is (and
   wasn't, on the old code path).

Playwright-verified end to end for all of the above; three pre-existing
smoke tests needed small updates to match the new, intentional behaviour
(the React dialog replacing native `confirm()`, and Lock's new integrity
requirement meaning a test taxonomy needs real content before it can
lock). `npx tsc --noEmit`, `npm run lint`, `npm run build` all clean.

### Code-block item-count warnings, description Find, Lock Taxonomy menu, locked-only Library filter (PR #125)
Four asks in one message:

1. **Item-count warnings during code entry.** James's spec: warn at "more
   than 7" with "7 entries, ideal number of entries is seven plus or
   minus two, consider splitting this section in two"; warn again at 9
   with "...seriously consider..."; allow override; but if the taxonomy
   is Numeric Only, caution "Numeric only, no available codes, change to
   Alpha numeric?" instead — No blocks the entry, Yes switches the
   restriction and lets it through, "in this case the default number can
   be gap coded – 1, 3, 5, 7, 9, B, etcetera." Implemented as a new check
   in `updateCode` (Grid.tsx), scoped to the same same-level/
   same-immediate-parent segment `findOrderBounds` already walks.
   The first implementation counted non-blank code cells and gated on
   "was this cell blank before typing" — both wrong, caught by testing
   against a real 9-row segment: typing the very first code into a blank
   segment sweeps that value down through every other still-blank
   sibling as a placeholder (the existing left-to-right cascade,
   `updateCode`'s own "sweeps through blank cells" behaviour), so all 9
   cells read non-blank — and non-numeric — after just ONE keystroke,
   firing the Numeric Only exhaustion caution immediately. Fixed by
   counting DISTINCT code values in the segment instead of non-blank
   cells, and gating on that distinct count actually growing (compared
   before vs. after the edit) rather than the edited cell's own prior
   value — the cascade's placeholder duplicates don't count as new
   distinct entries, so the warnings now escalate exactly as real,
   separately-chosen codes accumulate: nothing through the first 6,
   "7 entries..." at 7, "8 entries..." at 8, the Numeric Only caution at
   9, and — once switched to Alpha Numeric with All Alpha — a further
   letter-coded 10th entry warns again with the live count rather than
   re-triggering the numeric caution.
2. **"Find…"** — description right-click menu, directly above Add/Edit
   Note as specified. A case-insensitive in-string search across every
   description cell, jumping to and focusing the first match with a
   "Match N of M" banner (same visual pattern as the existing Move/Copy
   Rows mode banners) and a Next button to cycle through the rest;
   Escape or "Done" dismisses it. A query with no matches shows a plain
   "No matches found" message rather than doing nothing silently.
3. **Lock Taxonomy menu.** James's six-item spec, (a) through (f). The
   existing toolbar button becomes a small dropdown (click-to-open,
   closes on an outside click) rather than a right-click context menu,
   since it's a left-click action on a fixed button, not a grid cell.
   Unlocked, the dropdown offers only (a) "Lock Taxonomy" — the exact
   existing action and confirm wording, unchanged. Locked, it swaps to
   (b)-(f): **Export Locked Taxonomy to Excel** (new `exportLockedXlsx`
   in gridExport.ts — the same "Per Column" discrete export, with every
   row changed since the last Lock — `!row.protected`, or a description
   already marked "XXX " regardless of protected state — set apart in a
   larger, bold, red-ish font over a shaded yellow background, overriding
   that row's own column colour-coding); **Export increment to CSV**
   (new `exportIncrementCsv` — the same discrete CSV, filtered to
   `!row.protected` rows only, with a plain message rather than an empty
   file when there's nothing new yet); **Export entire locked Taxonomy as
   CSV** (identical to the existing "Export to CSV" — no new export
   logic needed, just a differently-labelled entry point); **Update
   locked Taxonomy in Library** (calls the exact same
   `handleAddToLibraryClick` the standalone "Add to Library" button
   already uses — no new persistence logic); **Lock updates** (re-runs
   the identical protect-everything sweep `handleLockTaxonomy` already
   does, just with wording that matches what's actually being locked —
   the taxonomy's history plus everything added since). "Unlock
   Taxonomy" stays exactly where it was, untouched, alongside the new
   dropdown.
4. **"View locked Taxonomies"** — a checkbox in the Library sidebar's own
   header. Filters what's rendered per heading down to locked entries
   only; deliberately does NOT filter the underlying list `entriesFor`
   returns (used by drag-and-drop reordering, "Move Up"/"Move Down", and
   "Move to Category…") — each rendered row's drag/drop index is looked
   up from the real, unfiltered list by matching entry id, so reordering
   stays correct even while some entries are hidden from view.

Playwright-verified end to end for all four, including the exact
distinct-count-vs-non-blank-count bug described above (caught by testing
against a real multi-row segment before it shipped, not left for James to
find). Full prior regression suite (Export/Import Library, Width of
Col 1) re-run clean throughout. `npx tsc --noEmit`, `npm run lint`,
`npm run build` all clean.

### "Width of Col 1…" right-click control (PR #123)
James's ask: "in right click menu on code column 1, in the group of 'Add
Column' 'Delete Column' add 'Width of Col 1' and allow Increase code to
more than one character maximum 10 char, only allow this on column 1... if
the width is greater than 1 allow selection of reduced width and if there
is content greater than the proposed new width ask 'Truncate codes Y/N?'
... give a warning 'Confirm truncate codes'." Column 1 Code Length
(PR #102/#105, above) had only ever been settable once, at creation, via
the Simple Taxonomy wizard's own 1-5 dropdown — no way to change it
afterward on an existing taxonomy.

Added "Width of Col 1…" to column 1's own code-column right-click menu,
grouped with Add Column/Delete Column as asked, gated on
`contextMenu.level === 0` so it never appears on column 2+ or on any
description-column menu. Opens a 1-10 picker (`column1CodeLength`'s new
ceiling, up from 5 — no setup-screen space constraint applies here).
Widening is always safe (existing codes just have room to spare) and
applies immediately with no prompt; narrowing checks every row's Column 1
code against the proposed width first — if none exceed it, applies
immediately the same way; if any would be cut off, shows one dialog
combining James's two requested pieces ("Confirm truncate codes: N
code(s)... are longer than N characters and will be cut down to fit.
Truncate codes?") with Cancel/Truncate — Cancel leaves the width and
every code exactly as they were, Truncate cuts every over-length code
down to the new width from the end.

Also bumped `storage.ts`'s own `column1CodeLength` migration bound from 5
to 10 to match the new ceiling — otherwise a taxonomy widened past 5
through this control would have been silently reset back to a
1-character column 1 the next time it was loaded from a saved file, a bug
this feature would have introduced without that fix.

Playwright-verified end to end: the menu item appears only on column 1's
code menu (confirmed absent from both column 2's code menu and the
description menu); widening 1→4 applies immediately with existing codes
untouched; narrowing back to 1 with an over-length code present triggers
the confirm dialog; Cancel leaves width and content alone; confirming
truncates the long code from the end while an unaffected row's shorter
code stays as-is. `npx tsc --noEmit`, `npm run lint`, `npm run build` all
clean throughout.

### Export/Import Library follow-ups (PR #121)
James tested PR #119 against his real Library (21 entries) and reported
four issues in one message:

1. "The Pop Up selection is truncated at the top... truncates about a
   third of the way down pop up screen." Root cause wasn't the checklist
   failing to scroll — it was a stacking-context trap: `LibrarySidebar`'s
   dialogs and context menu were nested inside `.library-sidebar`, which is
   `position: sticky`, and `position: sticky` (like `position: fixed`)
   always starts a brand-new CSS stacking context. That meant no `z-index`
   set on anything nested inside the sidebar could ever out-rank
   `.app-header`'s `z-index: 50` — a sibling stacking context entirely
   outside the sidebar — regardless of how high the dialog's own z-index
   was set. On a tall window this never showed up (the header's on-screen
   footprint is small relative to the page), but on a shorter one the
   header could paint over — and swallow clicks on — the dialog's own top
   content. Fixed by portaling the context menu and all three
   `LibrarySidebar` dialogs straight to `document.body` (bypassing the
   trap entirely) via `createPortal`, and giving `.validation-dialog` a
   `max-height: 90vh; overflow-y: auto` so any dialog that genuinely does
   grow past the viewport scrolls internally rather than getting clipped.
   Reproduced directly in Playwright with a deliberately short 900×500
   viewport before fixing, confirmed fixed after.
2. "Export drops the file into Downloads – needs to drop into File
   Explorer defaulting to the previously used folder." Export was using
   `downloadBlob` directly instead of `exportFolder.ts`'s `saveExportFile`
   — every other Save/Export action in the app (project file, CSV, XLSX,
   block transfer) already goes through that shared function, which shows
   the browser's native "Save As" dialog and remembers wherever the last
   save actually went. Export now shares it too.
3. "Import imports the full contents of the export file, be useful to
   present the same sort of selection as the export." Added the identical
   Select-All-by-default checklist Export already has to the import
   confirmation dialog — grouped by heading, with Select All/Select None
   — so specific entries can be left out before anything is added.
4. "The import works on the main menu screen but when one selects 'Work
   on an Existing Taxonomy' it is not intuitive to select a taxonomy off
   the library... need a further button 'Load from Library'." Added
   exactly that: a button on the Existing-Taxonomy screen that opens a
   grouped picker of every Library entry; clicking one opens it directly
   in the work area (reusing the existing `handleMoveToWorkArea`).

Playwright-verified end to end in the same short 900×500 viewport that
reproduced item 1: dialog scrolls internally rather than clipping, Select
All/Select None both work, a deselected export entry is excluded from the
downloaded file, an unchecked import entry is correctly skipped, and the
new Load from Library button opens the picked entry in the work area.
Full prior Export/Import Library regression suite re-run clean against
these changes. `npx tsc --noEmit`, `npm run lint`, `npm run build` all
clean throughout.

### Export/Import Library (PR #119)
After moving to a new computer, James reported that every taxonomy in his
Library was gone — "the same Edge set-up" didn't carry it over. Root cause
was already on record (see the Library bullet above): it's IndexedDB,
scoped to one browser profile on one machine, never a file. He asked for a
way to "wrap files for transfer to a new machine," plus a way to build a
demo/marketing selection for interested parties, and to bundle sample
files with a sale — three asks that are really one need: a portable file
holding a chosen set of Library entries.

Added Export…/Import… buttons to the Library sidebar's own header — already
visible on the front landing menu, so no second/duplicate control was
needed to satisfy "maybe on the front menu."

- **Export…** opens a Select-All-by-default checklist of every Library
  entry, grouped by heading the same way the sidebar itself is, with
  Select All/Select None. Downloads the chosen subset as one JSON file
  (`buildLibraryExportBundle`/`downloadBlob`) — export everything for a
  full backup, or hand-pick a subset for a demo environment or a sample
  bundle to ship with a sale.
- **Import…** reads that file back, validates its shape
  (`parseLibraryExportBundle`), and runs every project inside it through
  the same backward-compatibility migration chain "Load from File" already
  applies — pulled out of `loadProjectFromFile` into a shared, exported
  `migrateProjectData` in `storage.ts` so both paths can't drift apart.
  Imported entries are always **added** as new Library entries (fresh ids)
  alongside whatever's already there — never overwritten — matching the
  existing Add-to-Library overwrite-vs-new-version posture. A plain alert
  explains anything that isn't a genuine Library export file.

Playwright-verified end to end: seeded two Library entries, exported a
selected subset (checked the downloaded JSON's shape and that only the
selected entry was included), re-imported the same file and confirmed it
landed as a second, separate entry rather than overwriting the first,
confirmed the untouched entry was unaffected, and confirmed a bad file
produces a clear rejection rather than silently failing. `npx tsc
--noEmit`, `npm run lint`, `npm run build` all clean.

### Menu divider visibility, abbreviated "L1"/"L2" CSV headers (PR #116–#117)
Two quick follow-ups right after the previous round:

1. "The delimiters are not visible in the right click menus." The group
   dividers added in PR #113's reorder used `border-top: 1px solid #eee`
   against the menu's own white background — nearly invisible on a normal
   screen. Darkened to `#999`, matching the visible contrast of the
   menu's own outer border. Screenshot-verified both menus before
   shipping.
2. "Getting an import error with attached csv file, it is the same as a
   number of related csv's that have all imported fine." The attached
   `Function_Master_v1_6.csv` is the same codeless "Level N..." shape as
   the files that already work, but its header reads
   `L1,L2,L3,Level 4,Notes` — abbreviated for the first three columns,
   spelled out in full for the fourth, mixed within one header row.
   `tryParseDescriptionOnlyCsv` only ever matched the full "Level N"
   spelling, so it failed at column 0 and fell through to the headerless
   parser, whose "Could not find any code columns" error had nothing to
   do with the real problem (this file has no codes at all — same root
   pattern as PR #111 and #117's predecessor fix, a shape-detection gap
   surfacing as a misleading downstream error). Both `L{n}` and
   `Level {n}` are now accepted independently at each column position.

New tests: `unit_csv_function_master.mjs` and
`smoke_csv_function_master.mjs` (the actual attached file, as a unit test
and end to end through Import CSV). Full existing CSV-import regression
suite re-run clean; `npx tsc --noEmit`, `npm run lint`, `npm run build`
all clean throughout.

### Library menu overflow fix, gap-coded Auto Code, right-click menu reorder, full project backup (PR #113–#114)
James's message opened "Excellent, this is getting better and better" —
four items, plus a request for a complete backup of the application:

1. "Right Click Menu on Library when library overflows off bottom of the
   screen displays on bottom of the screen – needs to position so bottom
   of the pop up is at the bottom of the screen." `LibrarySidebar.tsx` had
   never gotten the same fix `Grid.tsx`'s own right-click menu already had
   (PR #80-era) — a `useLayoutEffect` measuring the rendered menu's
   `getBoundingClientRect()` and, if it overflows `window.innerHeight`,
   shifting `top` up by exactly that overflow (plus a small margin) before
   paint. Ported the identical logic across, `contextMenuRef` and all.
   Verified with a Playwright test that dispatches a `contextmenu` event
   with `clientY` near the bottom of the viewport directly (the sidebar's
   own single test entry was too short a list to force a genuine scroll)
   and confirms the rendered menu repositions upward rather than running
   off-screen.
2. "Auto code is working well – tending to 1 and 8 where only two entries,
   rather increment alternate numbers so 1, 5 if only 2 and juggle gap
   down if more than 8 or where code is alphanumeric carry on 1, 3, 4, 5,
   7, 9, B, D." `autoCode.ts`'s `spreadSlots` previously stretched
   proportionally to always touch both ends of the 1-8 range regardless of
   sibling count (`Math.round((i * 7) / (count - 1))`) — exactly right for
   a group that fills most of the range, but for 2 siblings that means "1"
   and "8", the two extremes, with nothing left of the CLAUDE.md Section
   4.4 gap-coding idea James was after. Replaced with a genuine constant
   step, `floor(8 / count)` starting at "1": 2 siblings now get "1" and
   "5" (his exact example), 3 get "1", "3", "5" (CLAUDE.md's own literal
   gap-coding illustration), collapsing to consecutive only once a group's
   count leaves no room for a step at all (5 siblings: floor(8/5) = 1, so
   "1".."5" — the "juggle the gap down... if more than [fits]" part of his
   ask). Past 8 ordinary siblings the same principle continues into the
   full alphanumeric pool: a step of 2 first, "juggled" down one at a time
   only as far as the pool genuinely requires — 9 ordinary siblings (no
   Other) come out "1,3,5,7,9,B,D,F,H", not his exact "1, 3, 4, 5, 7, 9, B,
   D" (that example wasn't obviously systematic enough to reverse-engineer
   letter-for-letter — flagged this explicitly rather than guessing at a
   fragile match), but the same style: a real step, extending into letters
   rather than collapsing to bare consecutive characters. The Other/
   Miscellaneous reservation logic (`otherSlotIndex`) had to be reworked
   too — it previously assumed ordinary siblings never reached past index
   `count - 1`, which a step greater than 1 can now exceed; it's computed
   from the spread's own highest slot instead, so Other never collides
   with an ordinary code in the overflow case. Full existing regression
   suite updated to the new, intentional values (with comments explaining
   why each one changed) rather than left pointing at the old behaviour,
   plus new unit tests for the 2/3/5/8/9/11-sibling cases and the real GL
   Analyser file re-run clean.
3. Attached "Taxonomy_Builder_Right_Click_Menus_v_1.2.xlsx", two tabs with
   his own sorted sequence for the Code and Description cell right-click
   menus, including where he wants the group dividers. Reordered both
   menus in `Grid.tsx` to match exactly — the various shared items (Add
   Column, Delete Column, Export Block, Add Row on Down Arrow, Insert Row
   Above/Below, Delete Row) previously rendered identically positioned
   after both menus regardless of kind; they're now interleaved into each
   kind's own block at the position his sheet calls for, since the two
   menus no longer share an identical tail order. Alpha Sort isn't in
   either of his tabs (added to the code menu the round before he sent the
   spreadsheet) — kept rather than silently dropped, grouped with the
   other order-related actions at the top of each menu. The suffix-cell
   menu (not covered by his sheet) kept its pre-existing item set and
   order, just reassembled so it isn't accidentally missing the Add Row on
   Down Arrow / Insert Row / Delete Row items that used to render for it
   unconditionally.
4. "Is the Jason file the source code or is there other source code...
   please provide a zip file... included an extremely detailed prompt for
   an instance of Claude Code that does not know me and knows nothing
   about this project." Answered directly: the JSON file Save/Load
   produces is a **saved taxonomy** (one project's data — title, rows,
   settings), not the application itself; the actual source code is this
   git repository (React/TypeScript source, config, this file). Added
   `ONBOARDING_FOR_NEW_CLAUDE_INSTANCE.md` at the repo root — deliberately
   written to orchestrate rather than duplicate `CLAUDE.md` (the spec) and
   this file (the history): it explains what those two documents are and
   why a fresh session must read them first, then covers what neither
   does — dev environment setup, login test credentials, a repo/file
   structure orientation, and the established round-by-round branch/PR/
   deploy/PROGRESS.md workflow itself, spelled out as an explicit
   checklist rather than left to be inferred from reading old PRs. Then
   built a full backup zip of the working tree (excluding only
   `node_modules` and `dist`, both trivially regenerable via `npm install`
   / `npm run build`) plus the complete `.git` history — every PR number
   this file references corresponds to a real, inspectable commit in that
   history — and sent it directly to James as a file, alongside the
   direct answer to his question.

New tests: `smoke_round18.mjs` (items 1 and 3, end to end — reordered menu
contents verified item-by-item, Library context-menu repositioning) and
`unit_autocode_gapfix.mjs` (item 2's new gap-spread behaviour in
isolation, plus the existing `unit_autocode.mjs` updated to the new
intentional values). Full existing regression suite (round 15, round 17)
re-run clean; `npx tsc --noEmit`, `npm run lint`, `npm run build` all
clean throughout.

### Multi-character code ordering fixes, code-column Alpha Sort, GL Analyser Divisions/Locations import fix (PR #111)
James's follow-up on multi-character Column 1 codes and two more GL Analyser
files he attached (Divisions, Locations):

1. "Where the code is more than 1 letter display a warning, descriptions
   should be entered in alphabetical order of codes." A one-time reminder
   (same pattern as the existing ALL CAPS notice, mutually exclusive with
   it on the same blur) fires the first time a column-1 description is
   entered once Column 1 Code Length is above 1.
2. "With multiple letter codes if first letter is out of alphabetical
   order the warning comes up but override does not release the field to
   enter remaining letters, have to go back and try again." Two compounding
   bugs, found via a Playwright repro before fixing either:
   - The ascending-order Override check ran on every keystroke of the
     native multi-character input. Since a value's every *prefix* is
     lexicographically "less than" a taller sibling regardless of what's
     typed after it (typing "A", then "AB", then "ABC" toward a sibling
     coded "MMM" — every one of those is "less than 'MMM'"), the dialog
     kept reappearing on each character, with no way to ever finish typing
     — matches his report exactly. Fixed by deferring the check in
     `updateCode` (Grid.tsx) until the value reaches its full configured
     length while typing, or on blur for a value deliberately left shorter
     than the max (a new onBlur handler, `forceOrderCheck`).
   - Separately, clicking "Override" left the cell unfocused — the confirm
     dialog's own `useEffect` steals focus the instant it renders (to make
     Escape/Enter work on it), which blurs whatever code cell was mid-typing,
     and nothing was refocusing it afterwards. Fixed with a
     `focusCodeInputAtEnd` helper, called after Override commits.
   - Fixing bug 1 exposed a third, more subtle one: the dialog's own
     focus-steal blur was itself triggering the new onBlur handler from
     the first fix, re-checking the stale (not-yet-committed) value and
     opening a *second* confirm dialog that silently replaced the first —
     so clicking "Override" was actually confirming the wrong dialog, with
     the wrong (shorter, stale) value. Fixed by skipping the onBlur check
     whenever a `confirmDialog` is already open (that's always the dialog's
     own focus-steal, never a genuine "user left the cell" blur — the
     overlay blocks clicking anywhere else in the grid regardless). A
     second fix was needed on top of that for the *repeat*-blur case
     (leaving and re-entering an already-Override'd short value kept
     re-asking forever): a `multiCharOrderCheckedRef` cache, keyed by
     rowId+level+value, scoped to only affect multi-character cells so a
     single-character cell's behaviour is completely unchanged.
3. "On multiple letter codes need alpha sort on code as well as
   description." Added `handleAlphaSortByCode`, the code-column
   counterpart to the existing description-column "Alpha Sort" — same
   right-click item, now also on the code context menu, sorting a selected
   block of siblings by their own code value ascending (whichever single
   column was right-clicked), each carrying its descendants along.
4. "The AP import works perfectly and also auto code, excellent, well
   done, saves hours of work." No action — PR #108's CSV import
   elaboration and the existing Auto Code action, confirmed working well
   on his real file.
5. The Code/Description right-click menu reordering (deferred since an
   earlier round) — still awaiting his own ordering; no change made.
6. "Having difficulty with import of GL Analyser Divisions file... get
   error 'Could not find any code columns'... do we need "Import GL
   Analyser" as a special function[?]" His Divisions and Locations files
   are the same codeless "Level N..." shape PR #94/#108 already handle,
   but with a single blank, unnamed spacer column before Notes
   ("Level 1,Level 2,Level 3,,Notes") that `tryParseDescriptionOnlyCsv`
   didn't know to skip — it fell through to the headerless parser, whose
   error message ("no code columns found") had nothing to do with the
   actual problem. Fixed by skipping any such blank header column before
   checking for old-code/certainty/Notes, matching the spacer-skipping
   convention the other two import paths already had. On his broader
   question — a separate "Import GL Analyser" function — kept the single
   "Import CSV" button with its existing three-shape auto-detection
   instead: the codeless "Level N..." path is already exactly the
   distinct, no-codes, variable-column-count shape he described, detected
   automatically rather than needing a second entry point, and old
   code/certainty are already independently optional per file (his
   Divisions/Locations files have neither, and imported cleanly with zero
   suffix columns).

New tests: `smoke_round17.mjs` (items 1-3, full Playwright repro-then-fix
for the Override bugs, plus the code-column Alpha Sort);
`unit_csv_gl_divisions_locations.mjs` and
`smoke_csv_gl_divisions_locations.mjs` (item 6, both files as a pure
parser unit test and end to end through the actual Import CSV button).
Full existing regression suite (`smoke_round15.mjs`, the PR #108 CSV
import tests) re-run clean; `npx tsc --noEmit`, `npm run lint`,
`npm run build` all clean throughout.

### Login password case-sensitivity fix (PR #110)
James reported "Incorrect username or password" logging in with
`JamesAR@JAR-and-A.com` in both fields. Root cause: every seeded
password is just the login identifier itself (Section on the sign-on
gate, above), and `verifyLogin` (auth.ts) already compared the
username/email case-insensitively but hashed the password exact-case —
so typing the same, naturally mixed-case email into both fields matched
the username but not the password hash, which was only ever stored
lower-case. Fixed by lower-casing the password before hashing too, same
as the identifier; all ten seeded accounts' salts/hashes were
regenerated to match (verified a genuinely wrong password is still
rejected). New test: `smoke_login_case.mjs` (his exact repro) plus
`smoke_login_regression.mjs` (original lowercase login, a Friend login in
matching and mismatched case, a wrong password).

### Repeatable wizard columns, Proper Case option, restriction default fix, flattened Library, elaborated CSV import (PR #107–#108)
A five-item round, plus a real client CSV ("GL Analyser" output) James
attached for the Import CSV elaboration:

1. "On the simple taxonomy, next automatically goes to second description
   column, at end of first column, next need to prompt 'Another
   Description Column' and need to do this each next since we now want to
   be able to go to more than two columns." `GuidanceBanner.tsx`'s
   `handleHeadingsNext`/`handleSubItemsNext` now route into a shared
   "Another Description Column?" Y/N prompt instead of calling
   `advanceToSubItems`/`beginCoding` directly; "Yes" reveals one more
   column (`advanceToSubItems` fixed to grow `numLevels` by exactly 1 each
   time — it previously clamped to `Math.max(numLevels, 2)`, which only
   ever worked for the original single headings→subItems transition and
   would have silently stopped growing past 2 columns), "No" begins
   coding. The 'headings'/'subItems' stage names and their own 5-to-9
   range warnings are unchanged; only what happens after "Next Step"
   moved.
2. "Where the code length is chosen as more than 1 char ask if
   descriptions should be proper case and if yes suppress upper case
   prompts and actions." A checkbox appears on the Simple Taxonomy setup
   screen once Column 1 Code Length is raised above 1; checking it sets a
   new `settings.properCaseOnly`, which `Grid.tsx` checks in the four
   places ALL CAPS was previously automatic or unconditional for column 1:
   forced-uppercase-while-typing, the `autoCapitalize` virtual-keyboard
   hint, the wizard's "gained a first child → auto ALL CAPS" convenience,
   and the one-time "All headings should be capitalized" tip. Toggle Case
   stays manually available regardless — only the automatic nudges/actions
   are suppressed. Defaults false; every other taxonomy is unaffected.
3. "After second column and delete that column on then selecting Next get
   pop up 'Alpha Numeric with All Alpha' – not correct, should be 'Alpha
   Numeric with Uppercase Alpha' I think." The wizard's Code Restriction
   prompt (`GuidanceBanner.tsx`) preselects whatever `project.settings.
   codeRestriction` already is, which for a freshly-created Simple
   Taxonomy was silently `DEFAULT_SETTINGS.codeRestriction` ("Alpha
   Numeric with All Alpha") — not a sensible starting point for
   auto-suggested mnemonic codes drawn from ALL CAPS/Proper Case text.
   `handleCreateSimpleTaxonomy` now sets the new project's
   `codeRestriction` to "Alpha Numeric with Upper Case Alpha Only" up
   front — still fully changeable in that same prompt.
4. "Add to library only offers Cubic Business Model, need to replace that
   with Divisions, Locations, etc." The nested "Cubic Business Model
   Related" category + DIVISIONS/LOCATIONS/FUNCTIONS/GL ACCOUNTS
   sub-category picker (PR #100) hid the real choices behind a step James
   didn't expect. `library.ts`'s `LIBRARY_CATEGORIES` now lists Division,
   Location, Function, and Chart of Accounts directly (11 flat headings
   total, `LibraryEntry.subcategory` removed entirely); `LibrarySidebar.tsx`
   still groups those four under a shared, non-clickable "Cubic Business
   Model" heading — the same `isFirstCubicLevel`-style logic
   `WorkflowMenu.tsx` already used for its own grouping, so the heading
   sits correctly wherever the four fall in the list without the sidebar
   needing to know their position. Entries saved under either older
   category shape (the original "General Ledger Related", and PR #100's
   "Cubic Business Model Related" + sub-heading) are migrated to the new
   flat categories automatically on first read.
5. Deferred from an earlier round, still awaiting James's own reordering:
   the Code/Description right-click context menus' item order — no change
   made here either.

Separately, James attached "AP_Trial_Chart_of_Accounts_Mapped_v8_00_Final.csv"
— real output from a "GL Analyser" tool, the same description-only "Level
N" shape as PR #94's import but with real-world elaborations: 6 named
Level columns plus a 7th, differently-named overflow column
("Account (from client CoA)") used only once items go one level deeper
than Level 6; an existing/old GL code column ("Account Code", 5-6 digits —
his own ask allows up to 10); a "Confidence" (High/Medium/Low) rating; a
"Reason / Notes" column; and 12 rows that are really explanatory comments
sitting alone in a description column (long, prose-like text, no code or
confidence of their own) rather than genuine taxonomy entries. Extended
`csvImport.ts`'s `tryParseDescriptionOnlyCsv`:
- After the named "Level N" run, keeps consuming further, arbitrarily-
  named columns as additional description levels for as long as each one
  is never populated on the same row as the column immediately before it
  (a real extra level; a same-row value would mean it's metadata about
  the same entry, not a deeper one) — stopping the moment a column's own
  header matches one of the recognised trailing-metadata names below, so
  a metadata column immediately after the last genuine level never gets
  mistaken for one more level even in the one-row edge case the
  structural check alone might miss.
- Recognises, in order, an optional old-code column (header matching
  "old acc"/"account code"/"gl code"/etc.), an optional certainty column
  ("certainty"/"confidence"), and the existing optional notes column
  (now also matching "reason / notes"/"reason"/"comments" alongside
  "notes") — each imported as an ordinary suffix column (old code,
  certainty) or into `row.note` (notes), exactly as if the taxonomy had
  been built with suffix columns from the start.
- Raised the general suffix-width cap from 8 to 10 characters (only
  `csvImport.ts`'s `buildResult` — `NewTaxonomyForm.tsx`'s manual suffix
  editor still caps at 8, since nothing prompted changing that one) so an
  imported old-code column isn't truncated.
- A new `mergeCommentRowsIntoNotesAbove` pass (long, mostly-lowercase text
  sitting alone in a description column, with no old code or certainty of
  its own — a real posting-level leaf always has picked up at least one
  by this point) folds each comment into a note on the row directly above
  it and drops the row — "move those into the notes column and move up
  one row against the heading." Verified against all 12 of the real
  file's comment rows landing on the correct heading, in both cases where
  two differently-worded comments attach to two different headings.
The original plain "Level N + Notes" shape (regression-tested against the
PR #94 file) and the other two import paths are untouched — every new
column here is independently optional, detected before the existing
"anything left over means this isn't this shape" check. James's own
stated end goal — "End result will be autocoding" — needed no new
feature: the existing general-purpose Auto Code toolbar action (PR #96)
already runs on any correctly-leveled taxonomy, imported or not, and was
verified end to end against the imported file (2382 rows: 2394 data rows
minus the 12 merged comment rows).

Shipped as two PRs (#107 for items 1-4, #108 for the CSV import
elaboration) rather than one, matching how independently each piece
could be verified. New Playwright/unit tests: `smoke_round15.mjs` (items
1-4, end to end through the actual wizard/Library UI) and
`unit_csv_gl_analyser.mjs` + `smoke_csv_import.mjs` (the CSV elaboration,
both as a pure parser unit test and end to end through Import CSV plus a
live Auto Code run). Full existing regression suite re-run clean
(`npx tsc --noEmit`, `npm run lint`, `npm run build` all clean throughout).

### Cubic Business Model styling, menu order refinement, Column 1 Code Length relocated (PR #105)
James's follow-up right after trying PR #102-#104 live — three tweaks, the
last a genuine change of mind after seeing the setting in place:

1. **Heading visibility.** "CUBIC BUSINESS MODEL needs to be much larger
   and bold so it stands out, at present it is lost – maybe blue font."
   `.workflow-level-group-heading` went from a small, muted grey label
   (matching every other on-page caption) to 1.15rem, bold, and the app's
   own blue accent (`#1660d1`, the same blue as its buttons) — genuinely
   distinct from the rest of the menu now rather than blending in.
2. **Menu order, refined again.** "Move Highly Experienced up after
   Advanced. Then Item Master. Then CUBIC BUSINESS MODEL and its
   children." `WORKFLOW_LEVELS` reordered a second time — Simple Taxonomy,
   Advanced Complexity Taxonomy, Highly Experienced User, Item Master,
   then Division / Location / Function / Chart of Accounts last.
   `WorkflowMenu.tsx`'s own rendering logic needed no change at all for
   this — it already places the heading above whichever item happens to
   be first among `CUBIC_BUSINESS_MODEL_WORKFLOW_LEVELS`, wherever that
   falls in the list.
3. **Column 1 Code Length relocated, not just left in Settings.** James
   went looking for it on the general Settings dialog (where PR #102 had
   put it) after creating an "Advanced Complexity Taxonomy" — the only way
   he could find to reach "the full setting menu" (the plain New Taxonomy
   form, correctly so per CLAUDE.md's split between that and Simple
   Taxonomy's own trimmed one) — and found it on neither that form nor
   Settings. Having looked, his actual verdict: "it is most important on
   simple – in fact, probably only there – in general multiple characters
   is a mess, so yes ONLY on simple and limit to column one only." Removed
   the field and its validation entirely from `SettingsModal.tsx` (and the
   `column1CodeLength` pass-through in App.tsx's settings-save handler);
   added it instead to `SimpleTaxonomySetup.tsx` (1-5, default 1, same
   `<select>`, same `column1CodeLength` help-text key) with a new
   `column1CodeLength` parameter threaded through
   `handleCreateSimpleTaxonomy`. The full New Taxonomy form (Advanced,
   Highly Experienced, Item Master, and all four Cubic Business Model
   items) never offered this field and still doesn't — column 1 stays a
   single character there, unchanged. None of Grid.tsx's multi-character
   logic itself changed; only where the setting is exposed and set moved.

Also noted for the morning: James is still going to look over the Code
and Description right-click menu lists posted in chat last round and
send back his preferred order — no menu-reordering code change yet.

`smoke_round13.mjs` updated for the revised order, the heading's new
computed style (font-size/weight/colour asserted directly), and Column 1
Code Length's new home — confirmed absent from both the Settings dialog
and the full New Taxonomy form, present on the Simple Taxonomy setup
screen, and threading through to a real multi-character code end to end
via the wizard's own coding stage. Full existing Playwright suite re-run
clean.

### Menu order fix, Auto Code's 9-reservation, Other/Misc nudge, multi-char column 1 (PR #102)
James's next round, right after the Cubic Business Model restructure. Five
items — a follow-up correction, three behaviour changes, and one new
setting:

1. **Menu order correction.** "I should have been more explicit – on the
   menu keep 'Simple Taxonomy' first, then Advanced, then Division,
   Location, Function, Chart of Accounts, then Item Master, then Highly
   experienced." PR #100 had put the whole Cubic Business Model group
   first; reordered `WORKFLOW_LEVELS` and `WorkflowMenu.tsx`'s rendering
   (which now walks the list once, inserting the non-clickable heading
   directly above whichever item happens to be first in
   `CUBIC_BUSINESS_MODEL_WORKFLOW_LEVELS`, rather than assuming that group
   sits at the top) to match exactly.
2. **Auto Code should not force "9".** "preferably keep 9 clear for other,
   and, as far as possible spread 1 to 8, unless there is a ninth item
   that cannot be avoided -- where there IS Other it should be at the end
   of the particular range and coded 9 / Z / z." `spreadSlots` now spreads
   ordinary siblings across indices 0-7 ("1"-"8") by proportional
   rounding, only reaching "9" (and, past that, letters with no gaps) once
   a group has 9+ ordinary members. `assignLevelCodes` now separates each
   sibling group into ordinary rows and Other/Miscellaneous rows (via
   guidance.ts's existing `isOtherOrMiscellaneousLabel`) — ordinary rows
   draw from that reserved 1-8 pool, and any Other/Miscellaneous row is
   coded afterwards, always at the group's actual top slot ("9" whenever
   the ordinary rows fit in 1-8), regardless of which physical row in the
   group it happens to be.
3. **New "Other/Miscellaneous encountered" nudge.** "If Other or
   Miscellaneous is encountered at the start of a Description pop up a
   note, 'It is recommended that "Other" and "Miscellaneous" should be at
   end of the segment and coded 9 / Z / z please confirm.'" This is
   deliberately a second, independent check from PR #86's existing
   "Other or Miscellaneous Should be the Last Entry in a Segment" warning
   (which only fires once a *later* sibling retroactively turns an
   earlier Other/Miscellaneous row into a genuine violation) — the new one
   fires immediately, the moment any row's own text reads as Other or
   Miscellaneous at all, even as the very first (and so far only) entry in
   its segment. Warned once per row while the text still qualifies
   (cleared and free to fire again if edited away and back), and
   deliberately skipped for a blur where the stronger not-last dialog, or
   the unrelated one-time "first heading" tip, is already firing — so no
   two of this app's notice overlays ever stack on the same blur.
4. **Right-click menu ordering — extraction only, not yet implemented.**
   "Sort the code and description right click drop downs into logical
   order ... if you extract the content of the two lists and give them to
   me in the chat I will sort them the way I want them." Per that explicit
   request, the current Code and Description context-menu item lists (in
   their current order) were posted back to James in chat rather than
   reordered here — waiting on his own ordering before touching
   `Grid.tsx`'s menu JSX.
5. **Column 1 multi-character codes.** "Option to code column 1 with more
   than one character – in settings 1 to 5 char default to 1." Added
   `TaxonomySettings.column1CodeLength` (1-5, default 1, migrated in for
   older project files in `storage.ts`) and a "Column 1 Code Length"
   `<select>` in `SettingsModal.tsx`, guarded the same way `numLevels`
   already is — can't shrink below the longest code already sitting in
   column 1. In `Grid.tsx`: the code `<input>`'s `maxLength`/width are
   level-0-aware; the existing keystroke-by-keystroke interception (needed
   for genuine single-character cells — see the code's own long-standing
   comment on why) is bypassed for a multi-character column 1, falling
   through to native input handling (via the cell's own `onChange`) so
   typing, backspace, and select-on-focus all behave like an ordinary text
   field. Every check that assumed a single character now operates on the
   whole value: the charset/Code-Restriction/case-flip checks run
   per-character; "is this cell padding" is "every character is the pad
   character" rather than exact equality to one; the ascending-order
   check (and the cascade-sweep, and the manual "Check Ascending Order"
   tool) switched from `charCodeAt(0)` comparisons to plain string
   comparisons, which give the same answer for a single character and the
   correct lexicographic answer for a longer one; and column 1's own
   padding value is `paddingChar` repeated to its configured width
   (`padValueForColumn`), used everywhere a bare `paddingChar` comparison
   could otherwise apply to column 1 specifically (left-to-right
   enforcement, the rightmost-column duplicate check, the collapse/filter
   feature, and clearing stale padding when a row gains its first child).
   Lock Taxonomy's insert-gap detection (`hasCodeGap` and its own
   "no gap" soft warning) is explicitly single-character-only — there's no
   general way to compute whether a real value fits between two arbitrary
   multi-character strings — so both are skipped entirely (never a false
   hard block, never a false soft nag) once either neighbouring column-1
   value is more than one character.

Separately answered: spell-checking needs no browser add-in — native
browser spellcheck already applies to description cells since they're
plain `<input type="text">` with no override; made explicit anyway via
`spellCheck` (PR #103) so it's guaranteed rather than left to a given
browser's own default.

New `unit_autocode.mjs` cases for the reserved-9 spread and an
Other/Miscellaneous sibling landing on "9" regardless of its own position;
new `smoke_round13.mjs` for the corrected menu order, the new
Other/Miscellaneous nudge (including that it doesn't stack with the other
two dialogs it could otherwise collide with), and multi-character column 1
end to end (typing, `maxLength`, the ascending-order Override dialog on a
multi-character value, and column 2 staying single-character regardless).
`smoke_other_code.mjs` and `smoke_other_not_last.mjs` updated to dismiss
the new nudge where it now appears in their existing flows. Full existing
Playwright suite re-run clean.

### Cubic Business Model heading/sub-headings in the Library and New Taxonomy menu (PR #100)
James's next round, right after confirming the Library fixes: two structural
asks, applied in parallel to the two places a taxonomy's "kind" gets picked.

1. **Library:** "replace GENERAL LEDGER RELATED with CUBIC BUSINESS MODEL
   RELATED and under that sub-headings DIVISIONS / LOCATIONS / FUNCTIONS /
   GL ACCOUNTS." Renamed `LIBRARY_CATEGORIES[0]` and gave `LibraryEntry` an
   optional `subcategory` field, meaningful only for this one category
   (CLAUDE.md Section 9's Cubic Business Model© — Divisions, Locations,
   Functions and [GL] Asset Class "all interacting", the multi-taxonomy
   library management explicitly deferred there; this is the Library
   groundwork for that, not the full deferred feature). Every grouping
   operation that used to key on `category` alone now keys on
   `(category, subcategory)` — `entriesFor`, `nextOrder`,
   `setLibraryCategoryOrder` — so an ordinary heading (subcategory always
   undefined for every one of its entries) behaves exactly as before, and
   Cubic Business Model Related additionally partitions by sub-heading.
   `LibrarySidebar` renders that one heading's four sub-headings as nested
   drop targets/lists instead of one flat `<ul>`, each with its own
   drag/drop, Move Up/Down, and Move to Category sub-heading picker (a
   second `<select>` that only appears once Cubic Business Model Related is
   chosen, in both the "Add to Library" and "Move to Category…" dialogs).
   Renaming a live category string risks orphaning any real data already
   saved under the old name — added a one-time migration in
   `listLibraryEntries()` that re-saves any entry still carrying the literal
   old "General Ledger Related" string as Cubic Business Model
   Related/GL ACCOUNTS, so nothing already in James's own Library vanishes
   from every heading the next time it loads.
2. **New Taxonomy menu:** "Do the same on the Wizard menu – need Wizards for
   each of these." Clarified with James (menu structure and wizard depth)
   before building, since a literal "same as Library" read as sub-headings
   nested arbitrarily deep, and "need Wizards" was ambiguous between a
   genuine guided multi-stage wizard per item versus routing to today's
   plain setup screen. His answer: a plain, non-clickable "Cubic Business
   Model" label above four items — Division, Location, Function, and the
   existing Chart of Accounts moved under it (not a new fifth "GL Accounts"
   wizard, reusing Chart of Accounts instead) — with every other level kept
   except Intermediate Complexity Taxonomy, removed; and the three new
   items should route to today's standard setup screen, same as every other
   still-unguided level, not a new guided wizard. `WORKFLOW_LEVELS`
   reordered with Division/Location/Function/Chart of Accounts first, and a
   new `CUBIC_BUSINESS_MODEL_WORKFLOW_LEVELS` constant tells
   `WorkflowMenu.tsx` which of them sit under the plain heading label versus
   rendering as ordinary top-level buttons (everything else, unchanged).

Separately answered (no code change): whether spell-checking needs a
browser add-in like Grammarly — no, description cells are plain
`<input type="text">` with no `spellCheck={false}` override, so the
browser's own native spellcheck (red squiggly underline) already applies;
confirmed no `spellcheck`/`spellCheck` attribute anywhere in the codebase
overrides that default.

New `smoke_cubic_business_model.mjs` covers the sub-heading picker on both
Add to Library and Move to Category, the DIVISIONS/GL-etc. sub-heading
assignment, the removed Intermediate Complexity Taxonomy button, and the
non-clickable Cubic Business Model heading. `smoke_library.mjs`,
`smoke_library_bugs.mjs`, and `smoke_workflow_menu.mjs` updated for the
renamed category and restructured menu. Full existing Playwright suite
re-run clean.

### Library silent-overwrite and Edit Title layout fixes (PR #98)
Two bugs from James, right after confirming Auto Code worked well:

1. **"When one takes a taxonomy out of the library and save it back to the
   library it over rides without checking if want to keep previous version
   – prompt 'Overwrite or New Version' – if new version give an incremental
   version number."** `handleAddToLibraryClick` had no confirmation branch
   at all once a taxonomy was linked to a Library entry (via "Move to Work
   Area" or a first "Add to Library") — it called `updateLibraryEntryProject`
   straight away. Added a confirm dialog with three choices: Cancel,
   Overwrite (the prior direct-update behaviour), and New Version, which
   creates a genuinely separate entry under the same heading via
   `addLibraryEntry`, carrying the incrementing " v1.NN" title suffix
   already used for Save-to-File filenames — reused the existing
   `bumpFileVersion`/`fileVersions` mechanism from `fileVersion.ts` with a
   new `'library'` counter key, rather than inventing a second scheme. A
   prior version suffix is stripped before appending the next one, so
   repeated versioning reads "Title v1.03", never "Title v1.02 v1.03". The
   work area re-links to the newly created entry afterwards, matching what
   "Move to Work Area" already does.
2. **"When Edit Title in the Library get a blank field and the entry moves
   one column left in the Library display."** Root-caused as a pure CSS
   layout bug, not a data bug — the entry's category/order were never
   touched. `.library-entry`'s lock-icon span and the rename `<input>`
   were laid out as plain inline siblings, and the input's `width: 100%`
   resolved against the whole row rather than the space left after the
   icon; the two together overflowed the row's own box, and the browser's
   inline layout pushed the icon left, outside its own container — reading
   as a blank, shifted field even though the input's actual value (checked
   directly) was always correctly pre-filled. Fixed by making
   `.library-entry` a flex container (`display: flex; align-items:
   center`) with `flex-shrink: 0` on the icon and `flex: 1; min-width: 0`
   on both the rename input and the read-only title span, so the two
   states lay out identically.

New `smoke_library_bugs.mjs` covers both: the Cancel/Overwrite/New Version
dialog and its distinct-entry/title-suffix behaviour, and the rename
input's pre-filled value plus its bounding-box position relative to the
lock icon. `smoke_library.mjs` and `smoke_lock_taxonomy.mjs` (both
pre-dating this fix) updated for the new confirmation step on a second
"Add to Library" click, and — while touching `smoke_library.mjs` — also
updated its `createTaxonomy` helper for the sign-on/workflow-menu flow it
predated, since it's the most thorough drag/drop/category regression test
the Library has. Full existing Playwright suite re-run clean.

### "Other"/"Miscellaneous" handling, early-alphabet heading guidance, save-folder memory (PR #86)
James's fifth round, still building out his real ASCO Credit Note Reasons
taxonomy. Four items:

1. **"Other"/"Miscellaneous" should sit last, and be coded last.** Section
   5, step 6 already says a catch-all is "conventionally coded last (e.g.
   9 or z)" — a new soft warning ("Other or Miscellaneous Should be the
   Last Entry in a Segment") now fires when a later sibling is typed after
   one. Checked across the whole sibling group on every description blur
   (`findOtherNotLastInGroup`), not just the row just edited — a later
   sibling being typed is exactly what turns an *earlier*, already-typed
   "Other" row into a violation without that earlier cell ever being
   touched again. Warned once per row while the condition holds, cleared
   again if it stops (renamed, or the later sibling removed), so the same
   row can re-warn if it becomes a problem again.
2. **"OTHER does not guess mnemonic codes in right most column."** Root
   cause: the word/consonant rule was still being run against the literal
   word "Other" or "Miscellaneous", which exhausts its two-consonant
   fallback quickly and collides often (the same word recurs as a catch-
   all across many segments of one taxonomy) — exactly the single-word-
   collision case that leaves a row blank. Fixed by skipping the rule
   entirely for an Other/Miscellaneous entry (`isOtherOrMiscellaneousLabel`)
   and always assigning the *last* character its Code Restriction allows
   ("Z", "z", or "9" — `suggestOtherOrMiscellaneousCode`, descending
   through the full charset on the rare collision) — matching James's ask
   directly and fixing the rightmost-column report as a side effect, since
   the same code path runs at every level.
3. **Early-alphabet heading guidance.** James's exact report: "ORDER
   CANCELLED still codes 'O' in column 1 which is too far down the
   alphabet for a first character" — his rule of thumb, "the first
   mnemonic code should be in the first third of the alphabet depending on
   number of column 1 categories", generalises to dividing the alphabet
   into as many equal bands as there are headings, one per heading
   position (`idealMaxAlphaIndexForHeading`) — heading 1 of 3 keeps to
   roughly the first third, heading 2 to two-thirds, and so on, so an
   early heading's default pick never eats into the range later headings
   will need. `findAlphabetBandSuggestions` runs this check after Suggest
   Codes, over the very same word/consonant candidate order just under an
   extra ceiling, and `GuidanceBanner.tsx` offers a Y/N prompt per flagged
   heading rather than silently overriding what was already suggested.
   Reproduces his own worked example precisely: 3 headings, "ORDER
   CANCELLED" defaults to "O", offered "C" instead — matching the specific
   wording he asked for. Skipped entirely for an Other/Miscellaneous
   heading, which is *supposed* to sit at the far end.
4. **Save/Export folder memory.** "Save to file is still offering the
   previous session's default disk folder... same with export." The
   existing `startIn` hint (PR #25's export-folder memory) only ever
   pointed at the one folder explicitly chosen via "Choose Export Folder"
   — most saves pick a folder ad hoc in the native dialog itself, which
   that mechanism never captured. Added a fixed `id: 'taxonomy-builder-
   save'` to the `showSaveFilePicker` call in `saveExportFile` — the
   actual spec mechanism Chromium uses to remember the last folder used
   across picker calls for a given id, automatically, with or without
   `startIn`. Since Save/CSV export/XLSX export/block transfer all funnel
   through this one shared function, all of them now pick up the fix at
   once ("same with export, etcetera").

Also re-investigated (once more, unprompted) the still-unreproduced Fill
Codes/blank-codes report — James: "I have raised this before, I am sure I
refreshed the browser twice... the multiple Order Cancelled items are
still blank." Re-ran the full existing unit and Playwright coverage for
the "ORDER CANCELLED" example against the current word/consonant algorithm
with zero regressions (still resolves to distinct, non-blank C/N/S), and
found no code path that would leave those specific rows blank. Left open
pending a fresh check now that this round is live (GitHub Pages' CDN can
briefly serve a stale bundle for a minute or two right after a deploy,
which a browser hard-refresh alone doesn't bypass) or, failing that, exact
repro steps or the actual project file.

New/updated tests: `unit_guidance.mjs`/new `unit_guidance2.mjs` cover the
Other/Miscellaneous label match and code assignment (per restriction),
`isOtherEntryNotLast`/`findOtherNotLastInGroup`, and
`findAlphabetBandSuggestions` (including James's exact 3-heading example);
new `smoke_other_not_last.mjs`, `smoke_other_code.mjs`, and
`smoke_alphabet_band.mjs` drive each feature end to end through the real
wizard; full existing regression suite (9 prior smoke scripts plus the
round-4 word-rule tests) re-run clean.

### Cross-segment code collisions before Fill Codes, one-shot export folder (PR #88)
James finally supplied the missing piece for the "Fill Codes"/blank-code
reports that had gone unreproduced across three prior rounds: a saved
project file captured mid-error (`Test 27 Credit Note Reason Codes ...
ERROR_ON_CODE_FOR_FIRST_IN_SEGMENT.json`), with his exact narration —
"SUPPLY ISSUES / Order Duplication at the top of the segment auto codes
'O', overtype or delete to enter 'D' get [an error] ... No matter what I
do I get this error and cannot code that cell – the message give OK but
needs to give 'Override' as well. The error also refers to 'delimited by
"."' but there are no '.' at this point in the wizard."

Root cause, found directly against the file: Grid.tsx's rightmost-column
duplicate check and its ascending-order bounds check (`findOrderBounds`)
both determined "which rows are this row's siblings" by comparing each
row's own ancestor code value (`codes[level-1]`) to the edited row's. In
the wizard's coding stage, before Fill Codes has run, every not-yet-filled
child row's ancestor column genuinely reads `""` — the *same* blank value
for every segment in the entire taxonomy, not just the one being edited
— so both checks treated all of them as one giant false sibling group. His
"Order Duplication" (first child of "SUPPLY ISSUES") collided on "D" with
"Defective Product" and "Discontinued", both children of entirely
different headings several segments away — a completely legitimate reuse
of the same mnemonic letter, wrongly caught by a hard, no-override
duplicate check that was never supposed to compare across segments at all.

Fixed by scoping both checks the way `guidance.ts`'s mnemonic suggestion
already does (PR #84's own fix for the identical class of bug there): by
row *structure* — the nearest shallower row is a row's actual parent,
regardless of what code value that parent currently holds — via a new
`immediateParentIndex` helper. Once the false hard block was gone, the
softer, already-overridable ascending-order check (re-scoped the same
way) correctly took over for the genuine, if pre-existing, ordering
question underneath (SUPPLY ISSUES' own children were already out of
strict order as a block) — which is exactly what resolves James's
"needs to give Override as well" ask, without adding an override to the
hard duplicate check itself, which should stay a hard block once it's
actually comparing the right rows. Left the "delimited by '.'" message
wording alone, since it was never really about literal padding characters
being present yet — it was purely a symptom of the false trigger, which
no longer fires for this case.

Separately fixed a real regression in last round's own save-folder fix:
PR #86 added a fixed `id` to the native Save As picker (the mechanism
Chromium actually uses to remember the last folder used across calls),
but left the OLD `startIn` hint — sourced from whatever folder was ever
explicitly set via "Choose Export Folder" — being passed on *every*
subsequent save, which permanently pins the dialog to that one folder
forever, overriding the `id`'s own steadily-more-current memory. Exactly
James's "still points to the default of yesterday" report. Made the
explicit pick one-shot (`pendingExplicitFolder` in `exportFolder.ts`):
consumed by the very next successful save, then cleared, so a folder
picked once doesn't keep winning over wherever the user has actually been
saving since. Updated the toolbar button's tooltip to describe this
honestly ("Sets where your next Save/Export starts — after that, it
reopens wherever you last saved").

New `smoke_first_in_segment.mjs` loads James's actual uploaded file and
drives the exact repro end to end: confirms the false "must be unique"
hard block is gone, the code is successfully entered (via the legitimate
Override prompt underneath), unrelated segments' own "D"s are untouched,
and a genuine same-segment duplicate is still hard-blocked. Full existing
regression suite (14 prior smoke scripts) re-run clean.

### Tagline wraps onto two lines (PR #90)
Small cosmetic ask: on both the login screen and the post-sign-on home
screen, "James A Robertson and Associates Limited" now sits on its own
line beneath "Taxonomy Builder by the ERP Doctor", rather than running on
in one long line. No text changed, just a `<br />`.

### Sharing the app, and nine friend logins (PR #92)
James asked what happens if he shares the app's URL with others — would
they see his Library/data, or get to try it independently? Answered
directly: this is a fully static site with no backend, so everything it
stores (Library entries, autosaved work, remembered sign-in) lives only
in the visitor's own browser, never uploaded anywhere — sharing the URL
alone exposes nothing of his, and a visitor lands on a genuinely blank
workspace. The one caveat: there's a single shared login, and since the
whole app (including `auth.ts`'s user list) ships as public JavaScript,
that credential is technically visible to anyone who opens dev tools —
a real, if unlikely-to-be-exploited-in-practice, gap for something
meant to be handed out.

James's follow-up: give up to nine friends their own login instead of
sharing his. Added `Friend_1`/`Friend_1` through `Friend_9`/`Friend_9`
(username = password, as he asked) to `AUTH_USERS`. Since these aren't
real email addresses, the login field's native `type="email"` would have
rejected them outright via browser validation (requires an "@") —
switched it to a plain text field, relabelled "Email or Username";
`verifyLogin` already only ever compared it as a case-insensitive string,
so James's own real email keeps working unchanged. Restated plainly (in
code and back to James) that a login is still only a gate, not a data
partition: Library/autosave storage isn't scoped per account, so this
only matters if two different logins are ever used on the very same
physical browser — the ordinary case of each friend on their own device
already gets a fully separate, empty workspace regardless. New
`smoke_friend_logins.mjs` logs in as all nine (separate browser contexts,
standing in for separate devices), confirms each sees its own identity
and a genuinely empty Library, and that James's own login and a rejected
wrong password both still work correctly. Every scratch test script's
login-field selector was updated from `input[type="email"]` to a new
stable `.login-email-input` class to match the field's new type — full
existing regression suite (15 prior smoke scripts) re-run clean.

### Section 6.9 Notes, and a codeless "Level N" + Notes CSV import (PR #94)
James is building a GL Analyzer Concept Chart of Accounts template with
Claude Chat and wanted to bring it into Taxonomy Builder: a plain CSV with
`Level 1, Level 2, Level 3, Level 4, Notes` columns and no codes at all
(Levels 1-3 populated for a general template; Level 4 deliberately blank,
reserved for when a real client's accounts get mapped in beneath it later).
Asked directly whether this would work as-is or needed a special "Import
without Codes" button — traced it and found it needed real work on two
separate fronts, not a workaround:

1. **Import CSV always required at least one code column.** Every existing
   detection path (`tryParseHeaderedCsv`, `parseHeaderlessCsv`) anchors on
   finding a run of single-character code cells first, and hard-errors —
   "Could not find any code columns... this doesn't look like a taxonomy
   in code-columns/description-columns format" — when there are none.
2. **Section 6.9 (notes) had never actually been built** — no data field,
   no UI — so column E's content had nowhere to go even once the CSV
   itself could be read.

Built both. `TaxonomyRow` gains an optional `note` field; `Grid.tsx` gets
a right-click "Add Note"/"Edit Note" on the description cell (opens a
small dialog — textarea, Save/Delete Note/Cancel), and a small on-row
indicator that only appears once a row actually has a note, revealing its
content on hover and opening the editor on click — deliberately not
gated behind Lock Taxonomy's protected-row checks, matching the existing
precedent for suffix values (only code/description were ever named as
protected). `csvImport.ts` gained a third, independent detection path
(`tryParseDescriptionOnlyCsv`, tried after the two existing code-column
paths so it can't regress anything already working): a header reading
"Level 1", "Level 2", ... in sequence, optionally followed by "Notes".
Brings in every Level column found — including one that's blank for
every row right now, per James's explicit "bring in all columns" — with
every code cell genuinely blank (ready for manual coding later, same as
any other not-yet-coded taxonomy) and each row's Notes-column text
landing directly in its new note field.

James originally supplied the source as an .xlsx; asked whether to also
build direct .xlsx reading (`exceljs` is already a dependency, used for
export) or build against a CSV he exports himself — he confirmed CSV,
supplying `GL_Analyzer_Concept_Chart_of_Accounts_v_2_10_02.csv` directly,
so direct .xlsx import remains unbuilt for now. Verified end-to-end
against that real 144-row file (`unit_csv_description_only.mjs` against
the parser directly, `smoke_description_only_import.mjs` through the full
UI) and with a dedicated Save-to-file/reload round trip for notes
(`smoke_notes_persist.mjs`); `smoke_csv_import_regression.mjs` confirms
the existing coded-CSV import path is unaffected. Full existing regression
suite (16 prior smoke scripts) re-run clean.

### General-purpose Auto Code (PR #96)
James's next request against the freshly-imported GL Analyzer CoA (144
rows, no codes at all): auto-code the whole structure. He explicitly
invited clarification before starting, and it took two rounds to land on
a precise rule:

- **Round 1** (his original message): numeric-first codes, 1-9, gap-coded
  so the last item in a sibling group reaches "9" where there's room,
  overflowing into capital letters only if a group exceeds 9 members —
  but a *different*, tighter "sequential number, no gaps" rule specifically
  for the deepest column actually used per branch, versus gap-spread
  everywhere shallower. Also floated whether this needed a dedicated
  "Auto Code" button distinct from the wizard's own mnemonic Suggest Codes.
- **Round 2** (his corrections): (1) same gap-coding rule throughout —
  no special tighter rule for the deepest column after all; (2) yes to a
  genuinely general-purpose "Auto Code" button, with a dropdown asking
  which code type to generate and acting accordingly — built now for
  "Alpha Numeric" (digits + capital letters), with the dropdown naming
  every other type up front and a plain note that their functionality is
  still to follow, so the UI doesn't need rebuilding later.

Built as new `src/autoCode.ts`, deliberately separate from guidance.ts
(which is scoped to the Simple Taxonomy wizard's own letter-derived
mnemonic scheme) since this needed to work on any taxonomy, wizard-built
or not. The rule: within any sibling group — rows sharing the same
immediate parent by row structure, the same grouping approach used
elsewhere in this app for exactly the reason that ancestor codes are
often still blank at this point — spread codes evenly across "1" to "9"
(proportional rounding, not a fixed step, so the first sibling always
lands on "1" and the last always lands on "9" regardless of count) with
"0" excluded entirely, extending into "A", "B", "C"... with no further
gapping once a group genuinely exceeds 9 members (already past the
taxonomy's own 5-9 guidance by then, so nothing left to reserve room
for). Own-level codes assigned this way at every level, then
`fillCodesDown`/`padCodes` (both already built, both reused rather than
reimplemented) carry each ancestor's code down through its descendants
and pad every column deeper than a row's own level.

The "Auto Code" toolbar button opens a dropdown listing all five
Code-Restriction-style type names, defaulting to "Alpha Numeric with
Upper Case Alpha Only" — the only one actually wired up
(`IMPLEMENTED_AUTO_CODE_TYPES`) — with the other four visibly marked
"(coming soon)" and a note line saying the same. Picking one of the
unimplemented four and clicking "Generate Codes" shows a plain "isn't
built yet" message and leaves the dropdown open rather than closing or
silently doing nothing. Generating codes for real also updates the
taxonomy's own Code Restriction to match, so a code typed manually
afterwards validates against the same rule Auto Code just used. Only
ever fills genuinely blank codes — a taxonomy with some codes already
entered keeps them exactly as they are — and is blocked outright while
locked, the same precedent CSV Import already set for a bulk,
whole-table structural operation.

New `unit_autocode.mjs` (tsc-compiled, Node-run) covers the spread
maths directly — 2/3/5-way groups landing exactly on 1 and 9, the
>9-member overflow into letters staying distinct, a pre-existing manual
code never being touched or collided with, "0" never appearing — plus a
full run against James's real 144-row file confirming every row gets a
valid code and the always-blank Level 4 column ends up padded
throughout. New `smoke_auto_code.mjs` drives the dropdown, the
unimplemented-type message, and the generated result through the actual
UI end to end. Full existing regression suite (19 prior smoke scripts)
re-run clean.

---

## History

### Stage 1 — Foundation and data model (PR #1)
Core grid (code/delimiter/description columns, 8 levels default), single-
character code cells, free-text description cells, create-taxonomy flow
(title/table name/purpose/max description length), save/load as local JSON.

### Stage 2 — Visual conventions (PR #2–#4)
Colour coding fixed to column position (Section 4.2), case toggle
(single row or selection, never cascading), monospace font, description
overflow into a dedicated column, code fill-down on entry, GitHub Pages
auto-deploy workflow.

### Code validation & entry rules (PR #5–#8)
Charset restriction (`.`, 0–9, a–z, A–Z), ASCII ascending-order enforcement
scoped to sibling groups, clear-codes-to-the-right on change, overtype
support, "." as the padding character (exempt from ordering, fills
rightward), the code/description correspondence gate corrected to a global
rightmost-column rule (not a same-row/same-column rule), and custom on-screen
validation dialogs (replacing native `alert()`, which buffered keystrokes
could dismiss unread).

### Grid editing fixes (PR #9)
Cascade correctness for overtyping, left-to-right code population, paste
rejection on code cells, dirty-flag-gated discard prompt.

### Stage 3 — Promote/Demote (PR #10–#11)
Promote/Demote with descendants, colour following the column not the
content, code blanking on move, shift-select and delete for code ranges.

### Delimiter wizard, row insert/delete, branding (PR #12–#23)
Configurable/multiple code delimiters; free-text max-description-length
field; new taxonomy starts with one row; "." padding cascade fixed to
cascade per-column; promote/demote blanks only the moved-to column; Insert
Row Above/Below and Delete Row (with children warning); sign-on screen
rebrand and dark theme; "Replicate Codes Above"; promote/demote's
entry-only-vs-with-children choice; drag-select bulk row insert; click-based
Move; the ERP Doctor logo (SVG, then the real uploaded asset).

### Undo/redo, multi-column replicate, code override (PR #22, #24)
Full undo/redo (Section 6.8) with keystroke coalescing; multi-column
Replicate Codes Above via rectangular drag-select; an Override option on the
ascending-order hard rule; Insert Row duplicating the row-above's codes;
reliability fix for fast mouse drags skipping narrow code cells.

### Export (PR #25–#31)
CSV and Excel export, Discrete Columns mode (Section 7) then Concatenated
mode (Section 9); export-folder memory via the File System Access API;
configurable Concatenated-export indent character; versioned filenames
(" v1.NN"); fixes for trailing padding survival, XLSX blank-cell overflow,
narrow per-column XLSX widths, and one-description-per-row enforcement.

### Suffix columns, dark theme, sorting (PR #32–#34)
Alpha Sort actually wired up; configurable suffix columns (constant or
editable, up to 6); dark theme applied to the working screen's chrome (grid
itself stays white); duplicate-suffix-value warning; fix for invisible
popup/dialog text caused by the dark-theme rollout.

### Round-10 through round-15 feedback (PR #35–#37)
Padding-preservation fix (real codes no longer clear "." to their right);
Excel-export hang fix (folder-permission rejection now falls back to plain
download); Concatenated export delimiter fix; F2/Delete/arrow-key Excel-style
editing on description cells; suffix duplicate dialog becomes
Accept/Edit/Cancel; row-number column; sticky header; a Settings screen for
revisiting setup after creation.

### Round-16 through round-18 feedback (PR #38–#40)
Home-page dropdown legibility fix; reverted an over-eager padding-boundary
change back to the description-range bound; "." blocked as a left-neighbour
for a real code; Save confirmation flash; Load-from-File moved to the top of
the home screen; one-time capitalization notice (with a Caps-Lock-off
suggestion); blank-code-range warning before Save/Export.

### Create Block / Import Block (PR #41–#43)
Cross-taxonomy content transfer: Create Block exports the working table as a
self-describing JSON block; Import Block anchors on a code cell and inserts,
inheriting left-hand codes and handling suffix concatenation/right-justify
choices, including a later refinement letting Suffix 1 either be typed fresh
or carried over from the source block.

### Settings expansion, Add/Delete Column, help system (PR #44–#47)
Settings gains Number of Code Columns and delimiter-position editing;
right-click Add Column and its mirror, Delete Column; context menus that
keep themselves on-screen; field-level help icons driven by
`public/help-text.csv` (editable with no rebuild); right-click menu Help
items; a collapsible "Worksheet Guidance" panel; the padding character fixed
to "." in storage, with a one-off "." → "0" export-time substitution choice
replacing the old taxonomy-wide setting; an Insert-Row no-gap warning.

### Round-19 feedback: CSV Save-As fix, duplicate-code check, column filters (PR #48–#49)
- Export to CSV now shows the native Save As dialog again (a malformed MIME
  type string was making it silently fall back to a plain download).
- The deepest code column hard-blocks two array-adjacent rows sharing the
  same leaf code with nothing real between them, regardless of parent —
  narrower than, and independent of, the existing sibling-scoped
  ascending-order check.
- "Clear Codes and Start Again" on the code-cell right-click menu, gated
  behind a Confirm dialog.
- CSV-only "No Delimiter" export variant (Discrete and Concatenated).
- A collapse/filter caret under every code and description column header —
  description columns collapse by hierarchy level; code columns filter
  literally on rows padded with "." in that exact column (confirmed as the
  correct behaviour after an initial round where both used the level-based
  rule).

### Library sidebar (PR #51)
A left-hand Library for saving and retrieving taxonomies, kept under eight
fixed headings (General Ledger / Item and Product / Customer / Personnel /
Asset / Projects / Plant / General-Other Related). "Add to Library" prompts
for a heading the first time, then updates that same entry in place on
later clicks; entries are listed by title with right-click Move to Work
Area, Edit Title, and Remove from Library, plus drag-and-drop reordering
within or across headings. This is genuinely outside CLAUDE.md's original
v1 scope (Section 9 lists multi-taxonomy library management as a later
phase) — built now at James's explicit request. Stored client-side in
IndexedDB, separate from the file-based save/export the spec describes.

### Code Restrictions, CSV import, scoped Export Block, suffix export mode (PR #54)
- A "Code Restrictions" dropdown at the top of the work area narrows real
  codes beyond the fixed global charset, enforced the same way as that
  charset rule (a hard block with a clear message, no override); the
  padding character is always exempt.
- "Import CSV" reads a taxonomy already in this app's own Discrete Columns
  CSV shape — level count, delimiter positions, and suffix columns are
  inferred from the file's header/structure — then asks only for what a
  CSV can't carry (title/table name/purpose/max description length).
  Note: this originally required the exact column layout this app's own
  CSV export produces (including a blank spacer column between the code
  and description blocks) — loosened in PR #56 to make that spacer column
  optional, since James's real files don't have one. Padding character
  always defaults to "." on import (not inferred), and suffix mode always
  defaults to "editable" since that can't be reliably inferred from
  static data.
- Grid's own right-click "Export Block" exports just a selected row range
  as a block, alongside the toolbar's existing whole-table "Create Block".
- CSV/Excel export now asks whether to concatenate suffix values onto the
  description or keep them right-aligned in their own column(s), only when
  the taxonomy has suffix columns configured.

### Export Block range fix, Library move/reorder, looser CSV import (PR #56)
- Export Block's row-range selection was actually broken: dragging or
  shift-clicking from a code cell across to a description cell (PR #54's
  own described gesture) silently failed to extend the selection, since
  the drag/shift-click logic required the cell kind to match throughout,
  and right-clicking a different-kind cell afterward reset the selection
  to a single cell. Fixed so the row range extends across a kind change;
  same-kind selections are unaffected.
- Library: right-click "Move Up" / "Move Down" / "Move to Category…",
  alongside the existing drag-and-drop, for reordering/recategorising
  without needing to drag.
- CSV import: the blank spacer column between the code and description
  blocks is now optional (see the corrected PR #54 note above) — James's
  real files are just code columns immediately followed by description
  columns, adjacent, nothing in between.
- Fixed a dialog-stacking bug found while building the suffix-mode choice:
  the CSV/Excel format-choice dialog stayed mounted underneath later-step
  dialogs (its state was still needed for the eventual export call),
  risking a mis-click once a later dialog's button label happened to
  substring-match one of its own.

### Library drop fix, cross-kind highlight fix, CSV overwrite warning, error colour (PR #58)
- Library drag-and-drop worked in automated testing but not in a real
  browser: `dragstart` never called `dataTransfer.setData`, which some
  browsers (Firefox in particular) require before firing a `drop` event on
  any target — James could drag but nothing ever dropped. Fixed.
- Export Block's cross-kind selection (PR #56) extended the row range
  correctly but never highlighted it properly — only the anchor's own
  column lit up, and right-clicking a different, unhighlighted-but-
  actually-selected column collapsed the range back to one cell. A
  cross-kind selection now highlights every code and description column
  for the affected rows, and stays that way regardless of which column is
  right-clicked next.
- Import CSV now warns "This will clear the existing table content —
  proceed?" before opening the file picker, whenever the current taxonomy
  has any real content (it always fully replaces the working project).
- The CSV-import/Load-from-File error banner was dark red text directly on
  the app's dark blue background — barely legible. Now a solid bright
  yellow box with dark text.

### CSV import fixed for real, headerless files (PR #60)
Root-caused directly against the actual file James uploaded (1840 rows,
his Milling Master Chart) rather than guessing further from a pasted
table. The real cause: his file has no header row at all — data starts on
line 1 — and uses two blank spacer columns between the code and
description blocks (this app's own export uses one). The parser rewrite
tries the original header-based read first (unchanged, still handles this
app's own export), then falls back to a data-driven detection that
identifies code/delimiter columns from their own content, skips any
number of blank filler columns rather than exactly one, and tolerates a
small minority of malformed rows (90% threshold per column) rather than
requiring unanimous agreement — the real file has 9 rows out of 1840
missing a trailing padding character. Verified end-to-end against the
real file: all 1840 rows import with the correct 7 levels and delimiter
position.

### Lock Taxonomy (PR #64)
New feature, not a bug fix: once a taxonomy goes live in an ERP with real
transactions posted against its codes, further free-form editing risks
corrupting that history. "Lock Taxonomy" (toolbar button) marks every row
then in the table `protected` and saves the file; "Unlock Taxonomy" lifts
enforcement, with the exact warning text James specified, but never clears
which rows were protected — a later re-lock still knows what's historical.
Protected rows grey out in the grid and show a padlock icon in the Library
sidebar. While locked: editing/deleting a protected row's own code or
description is blocked (exact warning text specified, reused across Delete
Codes / Clear Codes and Start Again / Paste Codes / Promote-Demote, since
all of them can overwrite or blank a protected row's code just as directly
as typing into it); new rows can only be inserted where a real code gap
exists between two neighbours while locked (a hard block, unlike the
existing soft "no gap" warning used when unlocked); "Mark as Delete"
(right-click a description) prefixes it with "XXX " as the sanctioned way
to retire a protected entry; CSV Import is blocked outright while locked
(it replaces the whole table and doesn't go through any per-cell guard).
`locked`/`protected` round-trip through the saved JSON file. See "Known
open questions" for the scope decisions confirmed with James up front and
the handful of related operations (Toggle Case, Alpha Sort, drag reorder,
Import Block's insertion point, suffix values) intentionally left
unguarded this round.

### Lock Taxonomy follow-up: reorder/recase guards, Import Block gap check (PR #66)
James's answer to the "known gaps" flagged in PR #64: yes, Toggle Case,
Alpha Sort, and Move should all be blocked on a protected row too, and
Import Block's insertion needs the same gap check Insert Row got. Alpha
Sort and Move reuse a new "Reordering an existing entry protected by Lock
Taxonomy..." message (repositioning a protected row can silently break
ascending-code-order relative to its siblings even though its own code
never changes); Toggle Case reuses the existing description-corruption
message. Import Block inserts right at its anchor, pushing the anchor row
down — structurally identical to Insert Row's own "wedge between two
neighbours" — so it now runs the same `hasCodeGap` check before proceeding.
Along the way, found and fixed a UX bug the new guards introduced: blocking
Toggle Case/Alpha Sort/Move left the right-click context menu open behind
the warning dialog; all three now close it immediately, matching every
other menu action in the app.

### Post-sign-on workflow menu, larger logo, tagline (PR #68)
First slice of a larger request (login screen, bigger transparent-background
logo, aesthetic pass, post-login menu with guided-workflow starting points).
Shipped: a new landing menu (`WorkflowMenu.tsx`) between signing on and the
taxonomy setup screen — "Create a New Taxonomy" with six starting points
(Simple/Intermediate/Advanced Complexity Taxonomy, Chart of Accounts, Item
Master, Highly Experienced User — No Guidance) and "Work on an Existing
Taxonomy" (Load from File/Import CSV/Library); all six new-taxonomy options
currently open today's same setup screen with a "Creating a `<level>`"
label, since the guided per-level workflow itself is separate follow-up
work James wants to design further first. "New Taxonomy" from the toolbar
now returns to this menu rather than straight to the form. Also a larger
header logo (existing asset — already transparent, just scaled up) and a
"Taxonomy Builder by the ERP Doctor James A Robertson and Associates
Limited" tagline on the sign-on screens.

Held back, pending information only James can supply: the actual login
screen (needs a real email/password to seed — flagged that this can only
ever be a client-side speed bump, not real security, since the app has no
backend) and a crisper, genuinely-transparent large logo (the version he
pasted came through inline in chat, not as an attachable file, so there
was no real image data to process — and an earlier round of this project
already tried substituting a hand-drawn SVG recreation for this same logo,
which he specifically undid in favour of his real logo file, so that
approach wasn't repeated).

Also gave requested design commentary (not implementation) on the guided
per-level workflow concept — see "Known open questions" above.

### Sign-on gate (PR #70)
James supplied the login credentials to seed (`jamesar@jar-and-a.com`,
same value for both email and password "for now"), unblocking the login
screen held back from PR #68. Built `Login.tsx` (email/password form,
same colour scheme/font/logo treatment as the rest of the sign-on flow)
and `auth.ts` (a salted SHA-256 hash checked via the browser's built-in
`crypto.subtle`, no new dependency; a successful login is remembered in
`localStorage`; a new Log Out button in the header clears it). Restated
the security limitation directly in `auth.ts` and in "Known open
questions" above: this can only ever be a speed bump against casual
access, never real security, since the app is fully static with no
backend. Also asked James how to actually attach the larger logo file
(his first attempt came through as an inline chat image, not a file
Claude Code can open) — still pending for a future round.

### Session autosave, Resume Work in Progress, Back to Menu (PR #72)
James found the sign-on flow had two related gaps: logging out and back
in while a taxonomy was open dropped him onto the workflow picker instead
of back into his work, and there was no way to get back to that picker at
all once a taxonomy was open — no "Close Session" or similar. Fixed both
with one mechanism (session autosave, `storage.ts`): the open taxonomy is
written to a `localStorage` slot on every change, independent of sign-in
state. "Back to Menu" (new toolbar button) returns to the landing menu
without discarding anything; "Resume Work in Progress" there brings it
back by name. Also: James decided the multi-user/access-model question
(see "Known open questions") — one shared login list for now, real
separate-instance deployments later if the tool's adoption justifies it.

**Correction shipped in PR #74**: this round shipped Log Out without
resetting `project`/`signOnStage` — reasoning (wrongly) that since
`project` is plain React state untouched by signing out, dropping
straight back into the open taxonomy on a same-tab log-out/log-in was a
*better* outcome than detouring through the menu. James confirmed that
was actually the same bug restated, not a fix: the landing menu should
always be where sign-in lands, full stop, with Resume Work in Progress as
the one deliberate way back in. See PR #74 below.

### Fix: log-out/log-in must land on the workflow menu (PR #74)
James's exact repro: "if I log out on the worksheet ... login ... go
directly to the worksheet, should be going to the workflow menu screen —
same issue as before." `handleLogOut` now also runs the same reset
`handleBackToMenu` does (clearing `project`/`signOnStage`) before clearing
auth, so every sign-in — same-tab or otherwise — lands on the landing
menu, with Resume Work in Progress as the way back into whatever was open.

### Simple Taxonomy guided wizard (PR #76)
Built the first of the five guided workflows, per James's approval of the
proposed stage sequence and his answers to six open design questions:
(1) Simple Taxonomy gets its own trimmed setup screen
(`SimpleTaxonomySetup.tsx` — title/table name/purpose/max description
length only); (2) sub-items are optional per heading, not an
all-or-nothing choice — this let `numLevels` itself just track how many
description levels are needed so far (1 during Headings, grown to 2 for
Sub-Items, trimmed to the actually-used depth entering Coding), simpler
than keeping column visibility fully decoupled from it; (3) mnemonic code
suggestions are pre-filled directly into the grid, not just shown as a
hint, and remain ordinary overtype-able cells afterwards — James
explicitly waived Section 9's "no automatic code generation" for this
one scoped case ("we are now pushing the boundaries to create an
increasingly intelligent application"); (4) a heading's first child is
auto-capped to ALL CAPS as it's typed; (5) "going back" is an "Exit
Guidance" escape hatch to full unrestricted editing, not per-stage
backward navigation; (6) the 5-to-9 item-count guidance requires a
positive "Continue Anyway" click to override, not a passive dismissible
notice. `Grid.tsx`'s code-column JSX (both header rows and every body
row) is wrapped in `{!hideAllCodes && (...)}` rather than CSS-hidden per
cell, avoiding any risk to the existing `colSpan` header math. New:
`guidance.ts` (heading/child counting, mnemonic suggestion — never
overwrites a row that already has a real code, best-effort on ascending
order relying on the wizard's own alpha-sort encouragement, with "Check
Ascending Order" as the existing fallback), `GuidanceBanner.tsx` (the
stage-machine driver and its confirm-override / coding-choice dialogs).
Also fixed a `TaxonomySettings.guidance` narrowing issue where TypeScript
didn't retain the outer `if (!guidance) return null` narrowing inside
nested function declarations that captured it — worked around by pulling
`guidance.level` into its own `const` up front rather than spreading
`guidance` itself when building the next stage's value. Verified with a
new Playwright test (`smoke_simple_wizard.mjs`) driving the full flow
end to end, plus updates to `smoke_workflow_menu.mjs` for the new trimmed
setup screen; existing Lock Taxonomy, sign-on, and resume-work regression
scripts all still pass unchanged. The remaining four guided levels
(Intermediate/Advanced/Chart of Accounts/Item Master) are still not yet
built — see "Not yet built".

### Fill Codes / Pad Codes for the Simple Taxonomy wizard (PR #78)
James's round-2 testing of the wizard against his own reference example:
the mnemonic suggestion was "spot on" on every code, but only ever set a
row's own column — a heading's code never carried down through its
children's shallower columns (the ancestor-path convention the rest of
the app already relies on and Section 4.1's own worked example shows),
and columns deeper than a row's own level were left blank instead of
padded with "." (also, once padded, that "." itself needs to keep
replicating down like any other code — not stop after one row). He
proposed two separate steps rather than one automatic pass — "work out
the codes from the description hierarchy and then afterwards as a
separate step fill in the blanks once the direct corresponding codes
have been approved" — and pointed at the existing right-click "Replicate
Codes Below" as already getting this right, just needing to be automated
down each column instead of run manually. Added exactly that shape:
`guidance.ts` gained `fillCodesDown` (carries each row's own code into
every blank ancestor column beneath it, one pass top to bottom, keyed off
each row's own level so it works at any depth rather than blindly
cascading by scan order) and `padCodes` (fills every column deeper than
a row's own level with the padding character); `GuidanceBanner.tsx`'s
coding stage no longer ends itself the instant the Numeric/Alpha +
mnemonic choice is made — it now stays open with "Fill Codes", "Pad
Codes", and a new "Finish" button, so James can review the base codes
first and run each step deliberately once they look right (both are safe
to re-run, since they only ever touch genuinely blank cells). Caught and
fixed a self-inflicted test bug while verifying this: overtyping a code
mid-scenario in the Playwright test triggered the app's own *existing*,
separate interactive cascade-on-type behavior (Grid.tsx's `updateCode`
already sweeps a freshly typed code down through blank/lesser cells
below it in the same column, and auto-pads a completed leaf's remaining
columns) — moved the overtype-still-works check to the very last row
(nothing beneath it to sweep into) so it can't interfere with the
Fill/Pad assertions above it. Verified with an extended
`smoke_simple_wizard.mjs` plus a re-run of `smoke_workflow_menu.mjs`,
`smoke_lock_taxonomy.mjs`, and `smoke_resume_work.mjs` — no regressions.

### Round-2 wizard/grid refinements (PR #80)
A second batch from James actually building out a real example against
the wizard end to end. Eleven points; all but one were clear enough to
build straight away (see "Known open questions" for the one that wasn't).
The standout was a genuine bug: `suggestMnemonicCodes` cleared its
duplicate-avoidance tracking on `level <= prevLevel`, starting the clear
AT that level — meaning two siblings at the very same level (a run of
children, or two headings in a row) wiped each other's tracking on every
single transition, which is exactly what let four descriptions all
starting with "D" suggest the same letter four times over. Fixed to
`level < prevLevel`, clearing only levels strictly deeper than the
current one — verified against James's exact repro plus a suite of
multi-level cases in a new `unit_guidance.mjs` (compiled straight from
`guidance.ts` via `tsc`, run under plain Node — faster and more reliable
than trying to force a duplicate through the browser once the root cause
was actually fixed). Backed up with `findDuplicateCode` (a defensive
safety net — a genuine pre-existing duplicate, e.g. typed manually or
pushed through the ascending-order Override, still gets caught and the
cursor dropped on it) and `hasOutOfOrderCodes`/`sortAllCodesAscending`
(a "Sort or Accept" prompt when a sibling group's codes land out of
order — e.g. children typed out of alpha order — Sort reorders by code
per sibling group, shallowest level first, each entry carrying its own
children along, same rule as Alpha Sort).

Also: a right-click "Add Row on Down Arrow" toggle (Down Arrow inserts
and focuses a new row beneath the current one anywhere, not just at the
last row); "Insert Rows Below" on a multi-row selection is now relative
to the *first* row in the range rather than the last (previously "select
row 1 downward, Insert Below" landed the new rows after the whole range,
never immediately under row 1 itself); multi-row "Delete Row" confirms
once ("Delete N rows?") and removes every selected row instead of just
the one right-clicked; the rightmost code column no longer cascades a
real code down to rows below it and checks uniqueness across the whole
sibling range rather than just the adjacent row — moved ahead of the
softer, overridable ascending-order check so an exact duplicate there is
a hard block (an "Override" on the order check would otherwise have let
two identical rightmost codes through, since equal counts as "not
greater" there too) — and auto-advances the cursor down after a
successful entry; a code typed in the wrong case for the active Code
Restriction is auto-corrected instead of rejected, with a one-time Caps
Lock notice (reusing the same caps-lock-tracking approach as the existing
heading-capitalization notice); the wizard's own "Codes must advance from
left to right" check is suppressed while guidance is active (entering a
row's own code before Fill Codes has carried the ancestor columns down is
the wizard's normal flow, not a mistake — the check still fires as before
everywhere else); and the coding stage's Numeric/Alpha prompt is now the
full Code Restriction dropdown, with the main-screen dropdown hidden for
guidance's whole duration so the two can't show, and conflict, at once.

New `src/domIds.ts` holds the code/desc cell DOM-id helpers, shared
between `Grid.tsx` (which renders them) and `GuidanceBanner.tsx` (which
needs to focus a specific cell directly for the duplicate notice) —
pulled out of `Grid.tsx` specifically to keep that file component-only
after oxlint's `only-export-components` flagged exporting a plain
function from it. Verified with `smoke_grid_refinements.mjs` (the
toggle, insert-anchor fix, multi-delete, wizard-only left-to-right
suppression with an outside-the-wizard regression check, case
auto-correction, and the rightmost column's no-cascade/full-range-
duplicate/auto-advance behavior) and `smoke_wizard_sort_and_duplicate.mjs`
(the Sort action end to end), plus a full re-run of the existing
regression suite — no regressions.

### Word/consonant mnemonic-suggestion rule (PR #82)
James's round-3 message walked back his own earlier "phonetic" framing
from PR #80's open question — what he actually does manually, working
through his real ASCO Credit Note Reasons example (attached in chat:
6 headings, e.g. "ORDER CANCELLED" with children "Order Cancelled Credit
Control" / "...by Consumer" / "...by Customer"), is pick a consonant from
a later, distinguishing word in the description, not a phonetic
judgement — no special library needed, just a clear priority order,
which he then stated directly. Replaced `suggestUnusedCode`'s old
"scan every character of the whole description in order" fallback with
exactly that order: first letter of the first word; then the first
letter of the next significant word (second word, or third if the second
is insignificant — a short stoplist: by/and/or/of/the/a/an/to/in/on/for/
with/from/as/at); then that word's first and second consonant; then the
first and second consonant of the word after that; and, if nothing there
is both usable and not already taken by an earlier sibling, leave the
row blank rather than grabbing an arbitrary next-available charset
letter with no connection to the description at all (his explicit "step
5" — prompt the user instead). New `findRowsNeedingManualCode` flags
exactly those left-blank rows; `GuidanceBanner.tsx` shows "Some entries
couldn't get an automatic code — please enter them manually" (checked
after the duplicate and out-of-order checks, in that priority) and drops
the cursor on the first one, same "drop the cursor there" treatment as
the duplicate notice. Applies at every level per his explicit ask to
generalize it, not just the rightmost column — no change needed to the
calling code, since `suggestMnemonicCodes` already looped over every
level. Removed `codeValidation.ts`'s `restrictionCharset`, which only
existed to serve the fallback this replaces. Verified against James's
own real dataset (both a single-heading case and the full 25-row Credit
Note Reasons structure, loaded as a project file to skip re-typing it
through the wizard) while investigating a separate Fill Codes bug report
from the same message that could **not** be reproduced despite
significant effort — tried the small case, the full real dataset, an
overtype-before-Fill-Codes sequence, an overtype-after-Fill-Codes-already-
ran sequence, and a fresh row added after an earlier Fill Codes pass;
Fill Codes worked correctly in every one. Left unfixed pending exact
repro steps from James (or the actual project file) rather than guessing
at a change that might not touch the real cause. New/updated tests:
extended `unit_guidance.mjs` for the word rule's priority steps
(including the stopword-skip case) and `findRowsNeedingManualCode`, new
`smoke_wizard_word_rule.mjs` for the manual-entry notice end to end; full
existing regression suite re-run clean.

### Caps Lock false-positive fix; shared sibling-group prefix stripping (PR #84)
James's fourth round, continuing to build out his real ASCO Credit Note
Reasons taxonomy. Two things:

1. Typing into the very first description cell with Caps Lock genuinely
   on still triggered "please turn Caps Lock on". Both that notice and
   the PR #80 code-case auto-correction notice relied on
   `KeyboardEvent.getModifierState('CapsLock')`, tracked passively from
   whatever typing happens anywhere in the grid, to guess whether to
   append the suggestion. Rather than chase why that guess misfired (not
   independently verifiable from here, and the physical key was never
   actually load-bearing — both cells force or convert case regardless),
   removed the guess entirely from both notices, keeping the plain
   explanatory text.
2. His own worked example: three children under "ORDER CANCELLED" — all
   starting "Order Cancelled..." — kept getting suggested "O" or "C" for
   every one of them, even the first, because nothing yet told the
   algorithm those two words were shared, meaningless boilerplate rather
   than genuine first-choice content. His exact words: "First Column code
   picks Order even though O pushes the available codes lower down to the
   end of the alphabet which does not work I used C for Cancelled — first
   letter of second word." Added `computeSharedPrefixLengths`: for each
   sibling group — determined from row structure (nearest shallower row
   above each row, i.e. its actual parent), not from parent *codes*, which
   are normally still blank at this point since Fill Codes hasn't run yet
   — finds how many leading words every member's description starts with
   in common (case-insensitively) and strips that many for every sibling
   before suggesting, not just the ones a collision happens to force
   further down the fallback chain. Also restated `suggestUnusedCode`'s
   priority order to match James's more precise round-4 rule: word 1's
   first letter, then word 2's, then word 3's; then word 1's first and
   second consonant, then word 2's, then word 3's; then leave blank. Kept
   PR #82's connector-word filter (by/and/etc.) — without it, "Order
   Cancelled BY Consumer" would offer "B" as a real candidate, which
   isn't just meaningless but can land earlier in the alphabet than an
   already-used sibling code and break ascending order for no reason —
   filtering removes it from the word list entirely now, rather than
   skipping-with-fallback-to-the-next-word as PR #82 did. Verified against
   his exact repro: produces C / N / S for the three children — distinct,
   ascending, each traceable to a real letter in its own description, but
   not byte-identical to his hand-picked C / S / T. Documented that gap
   plainly (in the PR and back to James) rather than quietly forcing a
   match: the consonant-counting mechanics land on the *first* available
   consonant each time, where his own picks seem to have skipped one
   further for reasons not fully recoverable from the example alone — he
   was clear this "particularly tricky example" was as much an invitation
   to see what the stated rule actually produces as a request to match it
   exactly.

Also re-attempted (unprompted, before writing up the response) the
still-unreproduced Fill Codes-after-overtype bug from PR #82/#83 against
this new algorithm's actual output plus an overtype-and-Override
sequence on the real dataset — still could not make Fill Codes fail.
Continues to await exact repro steps or the project file from James.
New/updated tests: `unit_guidance.mjs` gained James's exact 4-row repro,
a same-group-different-heading prefix case, a connector-word-only
isolation case, and an updated single-word-collision case (many now
resolve via word-1's own consonants rather than needing manual entry,
per the restated rule); `smoke_wizard_word_rule.mjs` rewritten around the
real repro; new `smoke_wizard_manual_entry.mjs` for the genuine
"nothing works" fallback. Full existing regression suite re-run clean.

---

### Documentation gap: PR #85 through #229 not individually logged here (noted 2026-10-14)
This History section's entries stop at PR #84 (2026-09-xx) above, while the
app's actual PR history on GitHub continues well past that — `MASTER_BRIEFING.md`
references PR #219 as already shipped before tonight's round, and the
"Current status" section near the top of this file carries its own, later
"as of PR #151" note plus a follow-up note about PRs #180–#190. In short:
this file's detailed, round-by-round History narrative was not kept current
for roughly 145 PRs' worth of work — a real documentation gap, not a sign
that nothing happened in that period. For what shipped in that window,
`MASTER_BRIEFING.md` (the current business/product-facing summary) and the
PR history on GitHub (`drjamesarobertson-design/taxonomy_builder`) are the
reliable record; this file's own entries resume below, starting from
tonight's round, and should be kept current from here on rather than left to
drift again.

### Promote/Demote simplified, Unlock cursor, per-account autosave, Library seeding progress, and an in-app new-sign-ups panel (PRs #230–#235, 2026-10-14 evening)
A single evening's round, after the item-by-item rounds already recorded in
`MASTER_BRIEFING.md` through PR #229. Six items from James's testing, plus a
feature built out in conversation with him over several follow-up messages:

**Promote/Demote simplified (PR #231, correcting PR #230).** PR #230 (the
previous round, summarized in `MASTER_BRIEFING.md` but not individually
logged here per the gap above) had built an auto-insert-heading mechanism
for Promote/Demote — offering to insert and auto-code a new heading row
whenever the move would otherwise silently re-parent an unmoved sibling.
James's direct feedback: "sorry, promote cannot automate heading rather
change to warning" — he wanted both directions simplified to a plain
post-move warning, even though Demote's version of the auto-insert was
confirmed working correctly; consistency and simplicity won over the more
sophisticated (but real-bug-prone, per PR #230's own fix-during-build
history) approach. The entire auto-insert mechanism (heading candidates,
stale-ancestor-code clearing, the `'NEW HEADING'` placeholder, focus/select
logic, the 3-button confirm dialog) was removed; `handlePromoteDemoteMove`
now just performs the move, then shows a single dismissible message
("Promote/Demote requires changes to headings, please make changes as you
require after Promote/Demote.") if an unmoved sibling's position means a
heading relationship needs manual attention afterward.

**Unlock cursor fix (PR #231).** James's report: after Unlocking a
taxonomy, a protected row's cells still showed the "not-allowed" cursor even
though typing in them worked correctly. Root cause: `.row-protected
.code-cell/.desc-cell { cursor: not-allowed; }` in `App.css` keyed only off
the row's own `protected` flag (which deliberately persists after Unlock as
a permanent historical marker — see `TaxonomyRow.protected`'s own comment),
with no awareness of whether the taxonomy was *currently* locked — while the
actual JS edit-block condition is `locked && row.protected` together.
Fixed by adding a conditional `taxonomy-grid-locked` class to the grid's
`<table>` element and rescoping the CSS cursor rule to require both; the
row's grey/desaturated look (deliberately unscoped, since it's meant to
persist after Unlock) was left untouched.

**Session autosave scoped per account (PR #231).** James's report: signing
into a brand-new account (`drjamesa@jar-and-a.com`) that had never been used
on that browser before showed a "Resume Work in Progress" banner for a
*different* account's in-progress taxonomy. Root cause: `storage.ts`'s
autosave used one single, global `localStorage` key with no notion of which
account it belonged to. Fixed by keying `saveAutosave`/`loadAutosave`/
`clearAutosave` off the signed-in email (`taxonomy-builder-autosave:<email>`,
lowercased to match Supabase's own normalization), with matching updates to
all four call sites in `App.tsx`.

**Library starter-sample star shown on a subscriber's own copy (PR #231).**
James's report: the Library correctly showed the seeded starter-sample
entries in a new account, but with no star icon on them, even though he
expected one. By design, a subscriber's own *copy* of a starter sample has
`isStarterSample` reset to `false` (not `true`) — this is deliberate and
load-bearing: flipping it back to `true` would make that personal copy
itself get picked up by `listAllStarterSamples()` and re-seeded into every
*other* new subscriber's Library, a real data-leak bug, not a cosmetic one.
Fixed by keying the star icon's display condition on `entry.isStarterSample
|| entry.sourceSampleId !== null` instead — `sourceSampleId` already
tracked "this came from a starter sample" separately and correctly, without
affecting the seeding semantics at all.

**First-sign-in Library seeding progress (PR #232).** James's report: a
brand-new account's Library sat empty with no indication anything was
happening while starter samples seeded in the background sequentially (each
one its own network round trip) — he assumed it had stalled and refreshed
the browser partway through, which only "worked" because the original
attempt had progressed far enough in the background by the time the reload
re-checked. `seedStarterSamplesForNewAccount` gained an `onProgress(done,
total)` callback (same shape as the existing `importSelectedStarterSamples`,
built for the identical problem on the manual "Add Samples" flow), surfaced
as a small "Setting up your Library — adding sample N of M… please wait."
notice directly in the Library pane.

**New sign-ups panel — the evening's main piece (PRs #233–#235).** James
asked twice for detailed instructions on the Supabase Vault step from PR
#229's migration (`0008_notify_supervisor_of_new_signup.sql`) — given in
full, James ran it. A follow-up test signup (`drjamesa@jar-and-a.com`)
produced no notification email, which read as the Resend/pg_net mechanism
being broken. Two read-only diagnostic queries (chosen to rule out a
duplicate Vault secret, and to read pg_net's own request/response log)
showed the opposite: `vault.secrets` had exactly one `resend_api_key` row,
and `net._http_response` showed `status_code: 200` with a
`{"id": "01a13baf-..."}` body — Resend's own success-response shape,
confirming the email had actually been accepted and queued. The real
question was deliverability (spam folder, Resend's own dashboard), not a
sending bug — and a later signup did in fact arrive by email, confirming
this directly.

Independent of that diagnosis, James asked for an in-app alternative: "a
message like you are posting about updates... so I see it when I next log
in." Considered and rejected a Supabase Edge Function (would have needed
its own secret and dashboard deploy — more moving parts than the ask
warranted) in favour of reading directly from the existing `profiles`
table, which the already-working `on_auth_user_created` trigger (PR #1 era,
`0001_create_profiles.sql`) populates reliably on every sign-up regardless
of the email question. `profiles` had deliberately zero RLS policies since
it was first built (admin-dashboard-only, by design) — `supabase/
0009_allow_supervisor_read_profiles.sql` adds exactly one read-only policy,
scoped to James's own account via `auth.email() = 'jamesar@jar-and-a.com'`,
the same gating pattern already used for restricting starter-sample
flagging (`0005`). New `signups.ts` (`listRecentSignups`) and
`NewSignupsBanner.tsx` (supervisor-only, same placement/shape as "Resume
Work in Progress" on the landing menu) ship the panel itself; a
`localStorage` "last seen" timestamp tracks what's already been shown.

James then asked for a "Download CSV" button on the panel, to use for
sending welcome emails (PR #234) — a pure client-side addition
(`exportSignupsToCsv`, reusing the same `csvEscape`/`saveExportFile`
convention as every other CSV/XLSX export in the app), no database
involvement needed since the data's already loaded into the panel.

Finally, James reported the panel kept reappearing after a plain refresh or
a log-out/log-in, even without a genuinely new sign-up — only an explicit
click on the dismiss (✕) button actually stopped it (PR #235). Root cause:
the "last seen" marker only advanced inside the dismiss handler; viewing
the panel (or downloading its CSV) without clicking ✕ left everything shown
marked as still-unseen, so it reappeared identically on every subsequent
load. Fixed by advancing the marker the moment the panel is fetched/shown,
not only on dismiss — a plain refresh or a fresh login now clears it on its
own, and only a sign-up that happened *after* the last time the panel was
actually shown will reappear.

Several points in this round (recorded here since a future session
reading this file should see the actual back-and-forth, not just the end
state) involved James pushing back hard on process, not just outcome — most
notably asking for one script at a time with waits for his reply after
repeated requests that got run ahead of, and a sharp, correct challenge
("why can the app not do what the email does?") that surfaced the real
reason cross-account reads need an explicit RLS policy in Postgres
regardless of which direction the data flows. Both are worth remembering:
go slower and more literally step-by-step than feels natural when he asks
for it, and when a security/permissions question seems to not make sense to
him, it usually means the actual mechanism hasn't been explained in plain
terms yet, not that the ask itself is wrong.

No Playwright regression suite exists for this round — verified via
`npx tsc --noEmit`, `npm run lint`, `npm run build` on every change, plus
targeted live-dev-server checks (a hand-built Playwright script per fix,
using `?test-bypass-auth=1` and direct `localStorage` seeding to simulate
multiple accounts/locked-taxonomy states without needing real Supabase
sign-ins) for the autosave account-scoping (three separate accounts/
timings), the lock-state class toggle, and the new-sign-ups panel's full
render/dismiss/persist cycle.

### Doc housekeeping and a display-only wizard rename (PRs #237–#238)
Two small items right after the previous evening's round (PR #236 itself was
the documentation catch-up that produced the two entries directly above —
no separate History entry needed for it here):

- **Supabase's Data API grant change recorded (PR #237).** James forwarded a
  Supabase email (2026-10-21): from 30 October 2026, a newly created table
  in the public schema no longer automatically gets Data API access without
  an explicit grant statement, alongside RLS. Checked against every
  migration so far (`0001`–`0009`) — all predate the change and all create
  tables that already exist in the live project, so nothing is affected
  today; recorded as a required step for any future migration that creates
  a new table, so it isn't lost before the next one is written.
- **"Simple Taxonomy" wizard relabelled "Create Taxonomy Wizard" (PR #238).**
  James's ask, display-only — the underlying `WorkflowLevel`/
  `settings.guidance.level` value stays the literal `'Simple Taxonomy'`
  string everywhere it's used for branching (App.tsx, Grid.tsx,
  guidance.ts), so none of that logic needed touching. Updated in the three
  places it's actually shown: the landing menu button (via a display-only
  label function), the wizard's own setup-screen heading
  (SimpleTaxonomySetup.tsx), and the matching Help entry's label
  (help-text.csv).

### F1 quick-edit polish: default button, post-save reminder, and the Worksheet Guidance panel wired in (PRs #239–#241)
Three quick follow-ups to the F1 in-context help editor built the previous
round (PR #225):

- **Cancel was the blue default instead of Save (PR #239).** James's
  report: the F1 Edit Help Text popup highlighted Cancel — the app's own
  convention for "the" default action, and what Enter activates — instead
  of Save. Root cause: button order was reversed from every other dialog in
  the app; the shared CSS/Enter-key convention keys off the *last* button
  in `.confirm-dialog-actions`, and Save was listed first. Swapped the
  order (Cancel, then Save) to match.
- **Post-save reminder to download/send the Help CSV (PR #240).** James's
  ask: a save here only updates this browser's own live session (per the
  file's own long-standing comment) — easy to forget, since nothing on
  screen said so at the moment it mattered. Save now swaps the dialog to a
  one-line reminder ("remember to download the Help CSV and send it to
  Claude...") with a single OK, rather than closing immediately.
  `HelpEditor` (the other Help-editing entry point) already carried an
  equivalent, always-visible reminder next to its own download button, so
  it was left unchanged.
- **Worksheet Guidance panel wired into F1 (PR #241).** James's report: no
  F1 edit on the Worksheet Guidance panel (the yellow banner shown above
  the grid for every non-wizard taxonomy). Unlike every toolbar
  button/menu item, this panel displays its `help-text.csv` text directly
  rather than through a `Tooltip`/`menuTooltip`/`HelpIcon`, so nothing ever
  reported it as the "active" field F1 reads. It now reports itself
  (`worksheetGuidance`) on hover, the same mechanism `Tooltip.tsx` already
  uses — `TooltipQuickEdit` itself needed no changes, since it already
  edits any field by key.

### Export Format Choice dialog gets a help icon, then a popover-overflow fix (PRs #242–#243)
- **Help icon added (PR #242).** James's report: no "?" on the Export to
  CSV/Excel "Discrete Columns or Concatenated?" popup — confirmed via git
  history that this dialog never actually had one, unlike form-style
  dialogs (Settings, New Taxonomy, CSV Import) which show a clickable "?"
  next to each field. Button-choice dialogs like this one only ever had
  invisible hover tooltips per button, with no visible sign that help
  exists at all — a real, if separate, inconsistency. Per James's choice
  (one icon by the title, not one per button): a single `HelpIcon` next to
  "Export to CSV/Excel — Discrete Columns or Concatenated?", explaining the
  overall choice; the existing per-button hover tooltips still cover each
  option's own detail.
- **Popover overflow fix (PR #243).** James's report: the new help popover
  ran off the dialog's own right edge and got truncated. Root cause:
  `.help-popover` was plain CSS (`position: absolute`, `left: 0` relative
  to the icon), which only ever worked by coincidence in every other
  dialog it appears in (wide forms, icon near the left edge) — nothing
  clamped it to the viewport. Portalled to `document.body` and positioned
  via a measured, viewport-clamped inline style instead, same fix already
  applied to `Tooltip.tsx`'s own popup for the identical reason.

### Two bugs for a row with codes typed but no description yet (PR #244)
James's report, both on a just-inserted row that had codes entered at
shallower levels but no description typed anywhere (`levelOf` — deliberately
description-driven everywhere in this codebase — returns `-1` for it):

1. "Fill Missing Codes" on its own blank code cell said "No missing codes to
   fill in this column", even though the cell was visibly blank.
   `groupSiblingIndices` can't place a `levelOf = -1` row in any group, so
   it was invisible to the fill regardless. Now diagnosed specifically
   ("this row doesn't have a description yet...") rather than claiming
   there was nothing to do.
2. "Insert Row Above/Below" on that same row said "There is no gap in the
   codes to insert this row" — a false result. `refLevel` used to fall
   back to a hardcoded column 1 for any row whose own level was
   undetectable, so the gap check compared the row's own code to *itself*
   (both neighbours resolved to the same row) instead of looking at the
   column actually right-clicked. Falls back to `contextMenu.level`
   instead, which is always the real column in question regardless of
   whether the row has a description yet.

Live-tested both against the exact repro (a row with ancestor codes set but
no description, inserted below a described sibling) and confirmed no
regression on Fill Missing Codes' ordinary case.

### Fill Missing Codes: a gap-choice prompt, then three rounds of follow-up fixes (PRs #245–#248)
- **Gap-choice prompt, plus adaptive gap limiting for Auto Code (PR #245).**
  James's ask: right-clicking "Fill Missing Codes" on a column that still
  has a genuine spread-from-scratch group to code now asks how to space
  the codes (Sequential, Skip 1, Skip 2, ...), offering only the gaps that
  will actually fit that group. A column with nothing to fill, or where
  every blank is just a gap between two already-coded siblings, fills
  exactly as before with no prompt. Auto Code keeps its one configured
  default gap, but now automatically limits it per group when the full gap
  wouldn't fit — previously it could silently run off the end of the code
  pool and leave later siblings with no code at all.
- **Character-set and "no room" message fixes (PR #246).** James's report,
  item 1 of a 5-item follow-up list: under "Alpha Upper Case Only" (and
  the other alpha-exclusive restrictions), Fill Missing Codes still handed
  out digits — "1, 3, 5, 7, 9, B, D, F, G" — even though those
  restrictions have never allowed a digit. Root cause: every gap-coded
  fill always drew from one fixed digits-then-uppercase pool regardless of
  the taxonomy's own Code Restriction setting. Now builds the actual pool
  of allowed characters from the restriction itself, so an alpha-only
  taxonomy only ever gets letters; the gap-choice dialog's examples
  (previously always "1, 3, 5...") now show real characters from that pool
  too (e.g. "A, C, E..."). Separately, a screenshot showed "No missing
  codes to fill in this column" on a column that visibly had three blank
  rows between two already-coded siblings ("B" and "D") — there wasn't
  room to fit all three, which the fill correctly left alone, but the
  message read as if there was nothing to do at all. Now distinguishes
  that case explicitly ("there's a gap here, but not enough room...") from
  genuinely having nothing left to fill. Found and fixed along the way:
  the "did anything change" check compared every row's own code at the
  column, not just rows that are real members of that level — so padding
  an unrelated heading row's trailing cell for the first time (always run
  as part of the same pipeline) could register as "something changed"
  even when no sibling's own code actually moved; scoped to real siblings
  only. Also answered (no code change): within a column, codes sort in
  strict ASCII order (A-Z entirely before a-z), not an Excel-style
  interleaved collation — confirmed directly from the existing
  ascending-order checks in codeValidation.ts and Grid.tsx.
- **Gap choice extended to patch gaps (PR #247).** James's follow-up test
  on item 1: filling blanks between two already-coded siblings with real
  spare room (e.g. "B" and "Z", eight blanks between them) always filled
  plain-consecutive with no gap choice offered at all — a fair reading of
  what shipped first as "fills sequential, does not offer to gap code,"
  since the prompt was scoped to greenfield groups only.
  `practicalGapOptions` now also walks each "patch" group's own blank runs
  (the same scan `fillOrderedGaps` already does) to find any run with
  enough room for more than a plain step, and folds its fit into the same
  level-wide minimum a greenfield group's count already did.
  `fillOrderedGaps` itself now takes the chosen gap and self-clamps it per
  run, the same safety-net pattern already used for the greenfield spread
  and Auto Code's adaptive limiting — one run with less room than another
  in the same group never breaks, it just gets whatever of the chosen gap
  actually fits. Numeric Only is explicitly pinned back to sequential here
  (it never gets the prompt, so a stray settings-default gap couldn't
  silently reach it).
- **Gap-choice dialog shows both notations (PR #248).** James's report: the
  dialog's example for each option (e.g. "Skip 1 — 1, 3, 5, …") always
  came from one fixed pool read from its own start — right for a
  greenfield fill, which really does start there, but wrong for a patch
  fill continuing on from an existing letter anchor (his own test: filling
  after "D" actually produced "F, H, J, …", not digits). Rather than guess
  which of the two a given fill will turn out to be, each option now shows
  both notations whenever the restriction allows digits and letters —
  exactly his own original spec's "1, 3, 5, … or a, c, e, …" wording — so
  the dialog stays honest regardless of which branch runs. An alpha-only
  restriction still shows just its own letter example, as before.

### Delete key now clears a full ctrl-click code selection, not just the focused cell (PR #249)
James's report: ctrl-clicking several code cells into one highlighted
selection, then pressing Delete, only cleared the single cell that happened
to hold keyboard focus — forcing him to delete one cell at a time by hand.
Root cause: the keyboard Delete handler only had a case for description
cells; a code cell's Delete key press fell through to the browser's own
native per-input clearing, which can only ever reach the one focused
`<input>`, never the rest of a multi-row selection.

Delete now clears every row in the active selection (when the focused cell
is part of one), cascading this column and everything after it per row —
the same rule the existing right-click "Delete Codes" menu item already
used. A single, unselected Delete still clears just that one cell, exactly
as before.

### Auto Code's Numeric Only overflow handling, four rounds, plus Find bug fixes (PRs #250–#253)
"Numeric Only" only has nine digits to spread a sibling group across — this
stretch worked through how Auto Code should behave once a group genuinely
doesn't fit, round by round against James's own live testing:

- **Pre-check and ask before spilling into letters (PR #250).** Previously,
  a group with more ordinary members than nine silently spilled into
  letters with no warning — breaking the very restriction the taxonomy was
  set to. Auto Code now checks the whole taxonomy for this before writing
  anything, and stops at the first group it finds to ask: overflow into
  letters for just this group, overflow for the rest of this run, or stop
  to fix it manually (writing nothing at all, since a manual fix — e.g.
  splitting the group into two headings — could change what the rest of
  the taxonomy needs anyway, so there's no safe partial state to leave in
  place). Also fixed a genuine off-by-one along the way: a plain group of
  exactly 9 ordinary members with no Other/Miscellaneous entry was already
  spilling into letters today, because the spread always reserved a 9th
  slot for an Other entry whether or not the group actually had one — nine
  digits fit nine ordinary siblings cleanly, so the reservation now only
  applies when there's a real Other row to make room for, which also makes
  the new overflow check's own threshold (more than 9) correct in the
  first place. Unlocked every Code Restriction in the Auto Code dialog
  (previously only one was selectable, with the rest marked "coming
  soon") — the character-pool work from the last few rounds already makes
  the underlying engine produce correct codes for all five, so there was
  nothing left to build before enabling them.
- **Jump to the problem before asking, and show the gap setting (PR #251).**
  James's feedback on PR #250's pre-check: "Stop to Fix" left him hunting
  through the grid for the problem group himself. The overflow check now
  drops the cursor onto the group's own first code cell and scrolls it to
  the top of the work area the moment it's found — before the warning
  dialog appears at all, so it's visible underneath regardless of which of
  the three choices gets picked, not only after choosing to stop. Auto
  Code's dialog now also shows (and lets him override) the gap it's about
  to use, the same facility Fill Missing Codes already has — previously
  it silently applied whatever Settings' Auto Code Gap Increment held,
  with no way to see or change it from the Auto Code dialog itself.
  Computed across the whole taxonomy (Auto Code sweeps every level in one
  pass, so the practical ceiling is the smallest fit found anywhere),
  defaulting to the Settings value when that still fits; hidden for
  Numeric Only, which has no fixed-gap concept to show. A one-off choice
  for this run, same as Fill Missing Codes' own prompt — never written
  back to Settings.
- **Layout and overlap fixes (PR #252).** James's report on PR #251's two
  additions: the "How do you want me to space the codes?" prompt was
  tagged onto the same line as the code-type dropdown, with nothing to
  force a line break — switched to the same `<p>` + sibling `<select>`
  shape Fill Missing Codes' own gap dialog already uses, which puts it on
  its own line. Separately, the overflow warning still masked the very
  row it had just scrolled to — `.validation-overlay` centers its dialog
  over the whole viewport, so a row scrolled merely to "the top of the
  grid" can still sit squarely behind a vertically centered dialog's own
  footprint; `focusCodeCell` now checks, once the dialog it's about to
  open has actually rendered, whether the two still overlap, and nudges
  the row down just clear of the dialog's bottom edge if so.
- **Dialog tidy-up, clearer overflow message, Find fixes (PR #253).** Auto
  Code's type/gap dropdowns now have consistent spacing instead of being
  crammed together. The Numeric Only overflow prompt now focuses the
  description cell of the first affected row (readable text), not the
  blank code cell, and its message names the code column and the full
  ancestor breadcrumb (so a repeated heading name like "Costs" is no
  longer ambiguous), explains the Other/Miscellaneous "9" reservation in
  plain language, and calls out that overflowing moves Other to "Z".
  Numeric Only auto-coding now always stretches a group's codes across the
  full available range (gaps distributed between entries) instead of
  clustering near the start, per James's explicit confirmation reversing
  earlier guidance; this also makes an overflowing group's Other entry
  land on "Z" as a natural consequence of the same change, with no
  separate special case needed. Three Find bugs fixed in the same round:
  the cursor landing one row off the actual match (the match banner's own
  mount was shifting the layout after a single animation frame; now waits
  two, matching the fix already used for the overflow dialog's focus
  jump), re-invoking "Find" while a match was active advanced straight to
  the next match instead of reopening the search box (changed again next
  round once James reported the downside — see PR #255 below), and the
  search box now keeps the last search text instead of clearing it.

### The scroll/sticky-header investigation: freeze the header, a polling-based "robustness improvement," then the real root cause (PRs #254–#258)
A five-round investigation into the grid's work-area height and
sticky-header behaviour, each round driven directly by James testing the
previous one against a real taxonomy — notably including a round (PR #256)
whose own commit message explicitly frames it as a robustness improvement
papering over an unidentified cause, not a confirmed fix for a known one,
with the actual root cause only found two rounds later (PR #258).

- **Freeze the header; disambiguate overflow location with a row number
  (PR #254).** James's report, testing the previous (pre-#254) round's
  overflow fixes: the overflow message's breadcrumb ("under 'Costs'") was
  still ambiguous when the literal heading text repeats elsewhere in the
  taxonomy at a different depth — two separate headings can share an
  identical name and an identical-looking ancestor chain. Added the
  grid's own 1-based row number (`NumericOverflowGroup.rowNumber`, exactly
  what the row-number column shows) to both the dialog message and the
  "Stop to Fix" error, which is never ambiguous. Separately, any activity
  that highlights a cell could still land it hidden above the top of the
  work area — scrolling a row to the top of the page can leave it tucked
  behind the app's own sticky header bar, which occupies that space
  without taking up room in the page's scroll flow. Extracted the existing
  dialog-overlap nudge into a shared helper (`scrollHelpers.ts`) that also
  checks the app's sticky bar and the grid's own header, and wired it into
  every "jump to a cell" action in the app (the overflow prompt, Find, the
  Audit panel, Go to Code). Froze the grid's own header row (the one
  showing each column's number) for the first time, which needed
  `.grid-wrapper` to become a genuine, bounded, independently-scrolling
  box (`position: sticky` has nothing to stick within otherwise —
  `overflow-x: auto`, needed for a wide grid's horizontal scrollbar, was
  already silently forcing `overflow-y: auto` too by a standing CSS rule,
  but that forced-on scroll container never actually moved since nothing
  constrained its height). Its max-height and its header's own row-1
  height are kept in sync with the live page layout via a small
  `ResizeObserver` in Grid.tsx.
- **Frozen-header bleed-through, dialog positioning, Find, and a gap bug
  (PR #255).** James's report testing PR #254's fixes against a real
  taxonomy: the frozen header showed scrolled-past body rows bleeding
  through it — `getLevelColor` returns `undefined` for every uncoloured
  level (the alternating-colour design itself, Section 4.2), which left
  those header cells with no background at all, invisible before the
  header could ever sit on top of scrolled content, very visible now that
  it does; both header rows now fall back to white when the level isn't
  coloured. A second, smaller bleed-through: `.grid-wrapper`'s own
  `padding-top` doesn't stay reserved once genuinely scrolled
  (`position: sticky` offsets are computed against the padding edge, but
  the padding itself isn't blank once there's real scrolling to do) —
  moved that breathing room to a margin on `.taxonomy-grid` instead, which
  scrolls away with the rest of the content exactly as expected. The
  overflow prompt's focus jump no longer also nudges clear of the dialog
  itself, only the sticky top bar and the frozen grid header — James's
  report: doing both pushed the row almost to the bottom of the (fairly
  short, bounded) work area when the dialog was tall; he'd rather it sit
  at the top, right below the header, even if the dialog ends up
  overlapping it, since the dialog's own text already names the row,
  column and heading unambiguously. Find's "progressive" behaviour from
  the previous round (reinvoking Find jumped straight to the next match
  with no dialog) left no way to see or change what was being searched
  for; reinvoking Find now always reopens the search box, prefilled with
  the last query — submitting it unchanged advances to the next match,
  typing something different starts a fresh search. An approved Numeric
  Only overflow into letters was always stretching across the full
  alphanumeric range regardless of the taxonomy's configured gap, with no
  way to see or change it beforehand — only a genuinely overflowing group
  now switches to the same fixed-gap spread every other restriction's own
  overflow already uses, and Auto Code's dialog shows the gap selector
  whenever the taxonomy has an overflow candidate, the same as it already
  does for the fixed-gap restrictions.
- **Work-area height made self-correcting via polling — explicitly not a
  confirmed root-cause fix (PR #256).** James's report: the work area
  stayed noticeably shorter than the real remaining screen space (about 6
  rows of unused page below it) even after the previous round's extra
  re-measurement triggers (a delayed re-check, the window `load` event) —
  a persistent shortfall, not a one-off timing gap, so whatever layout
  change was leaving the measurement stale wasn't one those triggers
  actually caught. Rather than keep chasing the exact trigger,
  `--grid-wrapper-max-height` now also re-measures on a plain 250ms
  interval for as long as the grid is mounted, on top of the existing
  resize/body-size/load triggers — cheap (one bounding-rect read per tick)
  and self-correcting within a quarter second of any layout change,
  however it was caused, since it no longer depends on identifying which
  specific event should have fired. This round's own commit message is
  explicit that this is a robustness improvement standing in for an
  unidentified root cause, not a confirmed fix for a known one — borne out
  two rounds later when PR #258 found the real cause.
- **Overflow message names the flagged row's own text (PR #257).** James's
  report, with a snip confirming the coordinates (Row 29, Column 2) were
  already correct: the message's wording made it read as if "COSTS" (the
  ancestor named in the breadcrumb) was itself at row 29, when row 29 is
  actually "Cost of Sales" — a child of "Costs", one level down. The
  breadcrumb was never wrong, but naming only the ancestor and never the
  flagged row's own text left it reading like the two were the same thing.
  `NumericOverflowGroup` now also carries `firstRowDescription` (the
  flagged row's own text), shown alongside the row number in both the
  dialog message and the "Stop to Fix" error, ahead of the ancestor
  breadcrumb.
- **The real work-area shortfall finally root-caused (PR #258).** James's
  report, with a screenshot pinning down the real cause at last: scrolling
  moved the work area's *bottom* edge too, not just its top — the page was
  genuinely taller than the viewport. Root cause: the app's own copyright
  footer renders directly after `.grid-wrapper` and needs its own real
  space below it, plus its own `margin-top`, plus `.app`'s own trailing
  padding past it — none of which the height calculation ever subtracted,
  since it only ever measured what's *above* `.grid-wrapper`. Rather than
  enumerate each contributor by hand, `--grid-wrapper-max-height` now
  folds back however far the page's current total height already
  overshoots the viewport into this box's own height each time it runs —
  self-correcting within a tick or two regardless of what's actually
  consuming the space below the grid, including anything added later;
  verified live that the page no longer scrolls at all once settled
  (document height now matches the viewport exactly). Also acted on
  James's correction that the ancestor breadcrumb added in PR #257
  ("each a direct child of 'Costs'") wasn't actually wanted in that form
  now that the row's own text is shown directly — removed outright
  (`ancestorPath` and its computation) in favour of his own exact wording:
  `Row N ("description"), Column C: this is the first of a group of
  sibling entries that together has too many to fit under Numeric Only.`
  And a new report: clicking "Stop to Fix" could also trip the unrelated
  "Other or Miscellaneous Should be the Last Entry in a Segment" notice
  and lose the highlighted row — the dialog button taking focus blurs the
  description cell that was only ever focused to show where the problem
  is, the same incidental side effect `auditActive` already guards this
  blur handler's own notices against; added the same guard for this case
  (`autoCodeOverflowActive`), and re-focuses that same cell right after
  dismissing, since a blur happens regardless of the notice itself —
  "Stop to Fix" no longer loses the highlight either way.

### Scrolling reworked from scratch: the grid itself becomes the sticky, screen-filling work area (PR #259)
James's report, after the five rounds above: the page still had several
scroll regions moving independently (the work area on its own, the whole
header block together, the copyright message along with it), the taxonomy
heading was duplicated with a "Table:" line, and three things that should
have scrolled away with the page instead stayed pinned above the grid
indefinitely (the taxonomy heading, the Code Restrictions row, and the
guidance banner), squeezing the work area down to a fraction of the screen
with no way to reclaim that space by scrolling.

Removed the copyright footer and the duplicate "Table: ..." line entirely.
Restructured the sticky region to hold only the app's own title and
toolbar; the taxonomy heading, Code Restrictions row, and guidance banner
are now ordinary page content that scrolls away like anything else. The
grid itself is now the sticky element: as the page scrolls past that
content, the grid's own top edge rises to meet the toolbar and locks there,
filling the entire remaining screen for as long as the user keeps
scrolling, with rows inside it scrolling via its own existing internal
mechanism exactly as before.

This replaces the JS polling/self-correcting feedback loop from PRs #256
and #258 (built to chase the grid's available height around the footer
eating into it) with a plain, constant CSS formula — nothing varies below
the grid any more, so nothing needs to be measured there. Also fixed two
bugs this surfaced: a stale ref-based effect that could measure the
toolbar's height before it had even mounted and then never run again
(silently dead code until this round gave it a real job), and a genuine CSS
mechanic where the page's own trailing bottom padding was clamping the
grid's sticky offset short by exactly that amount — removed, which also
happens to be exactly what was asked for (zero wasted space below the
grid).

### App heading and toolbar squeezed down, plus a new "Full Screen" toggle (PR #260)
James's ask: maximise the work area further. The app's own heading was
still 36pt with a full margin/padding allowance around it, taking up far
more of the sticky bar than it needs to now that it's just a title rather
than the page's main visual anchor (per PR #259) — shrunk to 12pt with the
bar's padding and the header's margin squeezed down to match, and the
heading now carries the copyright line directly ("— Copyright (c) James A
Robertson and Associates Limited") rather than that living only in the
landing-page tagline.

Also added a "Full Screen" toggle to the toolbar, right before Help: it
wasn't obvious a user could scroll past the guidance banner, taxonomy
heading, and Code Restrictions row to get more of the grid on screen, so
this collapses all three in one click (shown by default on opening a
taxonomy, matching how it's always worked), relabelling itself to "Display
Details" to bring them back.

### Reference Documents library added to the Help page (PR #261)
James's ask: somewhere to put a growing set of standalone reference papers
(starting with "Two-Digit Code Levels and Precision Taxonomies" — why the
tool keeps to one character per code level) that don't fit
help-text.csv's short, per-field wording. Agreed with James to put these in
the existing Help page rather than the landing menu, since it's reachable
both before a taxonomy is open and from the toolbar at any point while
working on one, and a list there scales better than growing an
already-long landing page.

New `public/reference-docs/` folder holds each document as its own static
HTML file; `src/referenceDocuments.ts` lists title + description + filename
for each one, so adding the next document later is just appending an entry
and dropping its file alongside this one.

### Subscription/Stripe billing: the 4-tier pricing structure, Stripe account & product setup, tier-config migrations, the Checkout-Session Edge Function, and a live end-to-end test (PRs #262–#274)
A substantial, multi-session piece of business/engineering work, all dated
2026-11-24 in `MASTER_BRIEFING.md` — the first real paid-subscription
mechanics built into the app. Walked through as a bite-sized, agreed
delivery plan (Stages A–G), each stage a separate PR, each one a step James
could actually see and (where it involved his own Stripe/Supabase
dashboards) run himself before the next began. Recorded here on the
engineering side — files, migrations, function logic — in less depth on
the pricing/business decisions themselves, which `MASTER_BRIEFING.md`
already covers in detail.

- **The 4-tier pricing structure agreed (PR #262).** A full review of
  James's refined subscription-structure spreadsheet, across two revision
  rounds, plus the standalone WordPress pricing page, resolving every open
  mechanic to a concrete decision before any engineering started: Free /
  Basic / Advanced / Enterprise, replacing an earlier 3-tier draft; a real
  tier conflict caught and fixed (the original draft gated Lock Taxonomy to
  Basic but Audit Taxonomy — a hard prerequisite for Lock — to Advanced+;
  Lock moved up to Advanced+ alongside Audit, so no tier can be sold a
  feature it can't actually use); category names and tier break-points
  kept as supervisor-editable data rather than hardcoded constants, since
  James expects to tune them with real-world experience; annual billing as
  an editable flat discount per tier (his own default: 25%) shown at launch
  but labelled "Coming soon"; a new, agreed piece of scope — lower tiers
  see the *full* starter-sample Library, not a cut-down one, but a sample
  exceeding that tier's own limits opens read-only rather than being hidden
  or blocked; a Beta tester override (a hidden tier giving full access at
  no charge, still excluded from the supervisor-only Edit Help capability
  regardless); and two new feature asks (a paid-subscriber report,
  starred-Library-update notifications) parked rather than built yet. Also
  corrects the record that Stripe account creation had not actually been
  started, superseding an earlier ambiguous note. Pure planning — no app
  code changed.
- **Stripe Stage B — account and products created live (PR #263).** Walked
  through with James step by step: Stripe account created (test mode),
  Stripe Tax enabled in the sandbox, all three paid-tier Products/Prices
  created (GBP, Monthly, tax-exclusive — his confirmed choice, so the
  advertised price is net of tax), and the test-mode publishable key
  recorded. Also notes a live-UI change for whoever picks up the next
  walkthrough: Stripe's current dashboard has no literal "Developers"
  sidebar entry any more. Pure documentation — no app code changed.
- **Subscription tier-config tables (Stage C, piece 1 — PR #264).** New
  migration `supabase/0010_create_subscription_plans.sql` creates
  `subscription_plans` and `subscription_settings`: the 4-tier structure
  (plus a hidden `beta` override row) as live, editable Postgres data
  rather than hardcoded app constants. Seeded with the structure agreed in
  PR #262. Readable by anyone, signed in or not (the Pricing page shows
  before sign-in too) — this is published pricing data, not sensitive —
  writable only by the supervisor account, the same `auth.email()` gating
  used throughout. No app code reads this table yet; like every migration
  before it, it's a one-time manual step James runs himself in Supabase's
  SQL Editor.
- **Tier-config migration confirmed run (PR #265).** James ran `0010`
  successfully; `subscription_plans` and `subscription_settings` now exist
  for real. Also records an unrelated live-account issue found along the
  way: Stripe's automated compliance check flagged an unrecognised
  "missing director" on James's live account (surfaced early, since
  confirming his email led straight into live-account activation rather
  than waiting for Stage G) — confirmed this cannot affect the sandbox or
  anything in Stages B–F, only Stage G (accepting real payments); left
  open for James to revisit before go-live.
- **Per-account subscriptions table (Stage C, piece 2 — PR #266).** New
  migration `supabase/0011_create_subscriptions.sql` creates
  `subscriptions`: one row per account, recording which plan it's actually
  on, defaulting every new signup to `free` via a trigger mirroring
  `profiles`' own (PR #1-era `0001`). Scope narrowed from the original
  "capture chosen plan at signup" plan for a concrete reason: a real "pick
  Basic and sign up" flow needs Stripe Checkout to exist first (otherwise
  nothing stops a free signup from self-claiming a paid tier), so that UI
  moment moves into Stage C3 instead, once Checkout is real — this piece
  is just the database record itself. Deliberately no write access for
  ordinary users at all, not even to their own row — only the signup
  trigger (`security definer`) and, later, the Stripe webhook function
  (`service_role`) can ever change a row, so nothing in the regular app can
  self-grant a paid tier.
- **Stage C database plumbing complete (PR #267).** James ran
  `0011_create_subscriptions.sql` successfully — both subscription
  tier-config migrations (`0010`, `0011`) are now live in Supabase. Stage
  C3 (the two Stripe Edge Functions) is broken into six sub-pieces, since
  it's genuinely new ground for this project: adding the Stripe secret key
  to Supabase's Edge Function secrets, writing/deploying the
  Checkout-Session function, a minimal "Upgrade" entry point to test it,
  registering the webhook in Stripe and adding its signing secret,
  writing/deploying the webhook function, and one real end-to-end test.
  Also fixes a couple of leftover merge artifacts from the previous
  round's PR (missing blank lines/word-joins where origin/main's squash
  commit and this branch's local history diverged over the same text).
- **Stripe Price ID columns added (Stage C3, piece a/b — PR #268).** James
  added the Stripe secret key to Supabase's Edge Function secrets
  (`STRIPE_SECRET_KEY`) — found under Project Settings → Edge Functions →
  Secrets, a different area from Project Settings → API Keys (Supabase's
  own keys, not Stripe's). New migration
  `supabase/0012_add_stripe_price_ids.sql` adds two nullable columns to
  `subscription_plans`: `stripe_price_id_monthly` and
  `stripe_price_id_annual`, holding the actual Stripe Price ID that charges
  for each tier — kept alongside the rest of the tier config as live,
  editable data, same philosophy as everything else in that table, rather
  than hardcoded into the Checkout Edge Function itself. The three paid
  tiers' monthly IDs still needed copying in by hand from Stripe's Product
  catalog once this migration ran.
- **Stripe Price IDs populated (PR #269).** James ran `0012` and populated
  all three paid tiers' Stripe Price IDs, found via Stripe's Workbench →
  Inspector, since a Product's own ID is a distinct object from its Price
  ID — the one Checkout actually needs. Everything Stage C3's
  Checkout-Session Edge Function needs was now in place except the
  function itself. Pure documentation — no app code changed.
- **The Checkout-Session Stripe Edge Function written (Stage C3, piece b —
  PR #270).** New `supabase/functions/create-checkout-session/index.ts`:
  called when a signed-in user clicks "Upgrade" to a paid tier. Creates
  (or reuses) a Stripe Customer tied to the account, looks up the
  requested tier's Price ID from `subscription_plans`, creates a Stripe
  Checkout Session for it, and returns the Checkout URL for the frontend
  to redirect to. Deliberately never writes `plan_key` on `subscriptions`
  itself — only the webhook function (a later piece, once Stripe actually
  confirms payment) can do that, so starting a Checkout Session can never
  itself grant paid access. Identifies the caller from their own Supabase
  session (passed through as the request's Authorization header); uses a
  service-role client only for the one thing the signed-in user's own
  client is deliberately never allowed to do — writing to `subscriptions`
  at all. Needs no new secret beyond `STRIPE_SECRET_KEY` (already
  configured) — `SUPABASE_URL`/`SUPABASE_SERVICE_ROLE_KEY` are
  auto-injected into every Edge Function by Supabase itself. Lives outside
  both `tsconfig.app.json`'s and `tsconfig.node.json`'s include globs, so
  it can't affect the Vite build — confirmed via a clean `tsc -b --force`
  and `npm run build`. Like every migration before it, this is a one-time
  manual step James deploys himself, via Supabase Dashboard → Edge
  Functions.
- **Checkout-Session function deployed (PR #271).** James deployed
  `create-checkout-session` successfully via Supabase's in-browser editor,
  after catching and redoing a first attempt where the editor's own
  auto-generated placeholder name and generic template code got deployed
  unmodified. JWT verification turned off on the deployed function, per
  Supabase's own on-screen recommendation for functions with custom auth
  logic in their code (which this one has). Pure documentation — no app
  code changed.
- **A supervisor-only Test Checkout entry point (Stage C3, piece c — PR
  #272).** New `src/checkout.ts`: calls the `create-checkout-session` Edge
  Function via Supabase's own client (which attaches the signed-in session
  automatically as the request's Authorization header) and redirects the
  browser to the returned Stripe Checkout URL. App.tsx gained a "Test
  Checkout" toolbar dropdown, visible only to James's own supervisor
  account, with one item per paid tier (Basic/Advanced/Enterprise) — lets
  the real Checkout flow be exercised end to end before any of this is
  wired into the real, customer-facing Pricing page (still showing the old
  3-tier draft with its own "not purchasable yet" disclaimer, deliberately
  untouched — that visual overhaul is its own later piece, Stage D/F). Not
  yet tested live as of this PR — James still needed to click one and
  confirm it reached a real Stripe Checkout page.
- **Checkout proven fully working end to end (PR #273).** James tested the
  Test Checkout buttons live, including a full real test payment with
  Stripe's standard test card (`4242 4242 4242 4242`) — Stripe accepted the
  payment and redirected cleanly back to the app in the same browser tab
  afterward, confirmed as correct, expected behaviour (a same-tab redirect
  is how Stripe Checkout is meant to work, not a bug). Nothing in the app
  visibly reacted to the payment yet, as expected, since that's the
  webhook's job — the only remaining Stage C3 work. Pure documentation —
  no app code changed.
- **A standing documentation rule recorded (PR #274).** James's explicit
  standing instruction: `MASTER_BRIEFING.md`'s version number increments
  every time the file is shared with him, not only when its content
  changes. Recorded as a standing rule for future sessions to follow. Pure
  documentation — no app code changed.

As of this entry, Stage C3 still has three sub-pieces left before paid
subscriptions actually take effect in the app: registering the webhook in
Stripe with its signing secret, writing and deploying the
webhook-receiving Edge Function itself (the only thing allowed to write
`plan_key` onto a `subscriptions` row), and one real end-to-end test of
the whole chain. The customer-facing Pricing page also still shows the
older 3-tier draft, with real "Upgrade" buttons wired in deliberately left
for a later stage (D/F) once the visual overhaul to the agreed 4-tier
structure happens.

### Documentation gap: PRs #276 through #338 not individually logged here (noted 2026-12-10)
This History section's own narrative entries stop at PR #274 above (PR
#275 was itself a doc-only commit titled as closing this exact gap, but
nothing was actually appended here afterward — a slip, not deliberate).
Rather than leave a bare gap, here's a reconstruction from the PR titles
and dates on GitHub (`drjamesarobertson-design/taxonomy_builder`) —
thematic, not the full round-by-round engineering narrative the rest of
this file gives, since no session summary survives for this stretch:

- **PRs #276–#298 (2026-11-25).** Disaster recovery (a supervisor-only
  "Export Full Backup" button), the landing-page heading restore, Stripe
  Stage C3's remaining piece (the `stripe-webhook` Edge Function itself)
  and Stage C4 (renewal/expiry handling, staged reminder emails) — with
  this, Stages C1–C4 (the whole Stripe/Supabase subscription backend)
  were complete and proven end to end. Then **Stage D in full**:
  app-side tier enforcement — fetching live plan limits at sign-in, the
  expired-subscription hard-block screen, numeric caps (columns, rows,
  Library entries), Cubic Business Model workflow-type gating,
  read-only-over-limit mode for an oversized starter sample (later
  widened to every Library entry, not just starter samples), and the
  Lock Taxonomy count cap — plus a run of live-testing fixes across all
  of it (greyed-out gated buttons, clearer cap wording, Settings-dialog
  validation-field focus, Library-cap error display). `MASTER_BRIEFING.md`
  tracked this round by round (v1.18 through v1.21).
- **PRs #299–#307 (2026-12-01/02).** An Insert Row gap-check fix (missed
  existing blank rows sharing a code gap), audible beeps added to a few
  discard-changes pop-ups, every native `alert()`/`confirm()` replaced
  with a custom "Taxonomy Builder says" dialog (so a browser's own
  "<domain> says" attribution — which can't be overridden — never
  appears), code cells opted out of browser autofill/OTP-suggestion
  heuristics, an ascending-code validation bug (wrongly applying to
  ancestor columns) fixed, a description-less row now blocks code entry
  with a clear message instead of silently misbehaving, and a Library
  entry duplicate-title check was added (no such check had existed
  before this).
- **PRs #308–#327 (2026-12-03).** The Simple Taxonomy wizard's Numeric
  Only choice wired through to Auto Code's own gap-coding; **Stage E**
  (starter-sample lifecycle for paid subscribers): a paid-subscriber
  report, starter-sample update detection with in-place replace, asking
  a subscriber to keep-or-remove a copy whose source was un-starred or
  deleted, and an email notification when a starter sample is updated —
  plus fixes along the way (mnemonic-coding stranding, the items-per-
  level warning firing one entry too early, an invisible "View Pricing"
  link, the duplicate-title check skipping starred entries). Then a
  30-day free trial added to Checkout Sessions; a new "My Account" page
  (current plan, live limits, Stripe-managed upgrade/billing — later
  moved into the top-right toolbar); a fix preventing duplicate live
  Stripe subscriptions on a repeated Checkout; and a fix for the webhook
  clobbering a live subscription's plan using a stale, unrelated
  cancellation event. `MASTER_BRIEFING.md` tracked this round by round
  (v1.22 through v1.26).
- **PRs #328–#338 (2026-12-07/08).** The real WordPress pricing page went
  live and the in-app Pricing panel was retired; the mobile-number field
  now sanitizes as you type; an expired email-confirmation link is
  detected and offered a resend; a tier-specific "Start Free Trial" click
  now actually lands on that tier (it previously always granted a plain
  Free account); two landing-menu text-legibility fixes. Then the
  beginning of this round's own CSV-import work: an over-plan-limit CSV
  import became read-only instead of silently blocking, a misaligned CSV
  import got a step-through choice instead of a hard block, that became
  a live floating step-through panel (the direct precursor to this
  session's Import Issues panel, below), and a size-blocked CSV import's
  message was sharpened to name the specific tier and mention any
  unresolved errors.

For the full engineering detail behind any of the above, `MASTER_BRIEFING.md`
and the PR history itself are the reliable record. This file's own
round-by-round narrative resumes properly below, starting from this
session (PRs #339–#360), and should be kept current from here on.

### Billing-portal plan switching, a critical webhook bug fix, and a full CSV-import overhaul (PRs #339–#360, 2026-12-08 through 2026-12-10)
One long working session, across several rounds of direct back-and-forth
with James testing against his own real taxonomy files.

**Billing and account polish (PRs #339–#347).** Every plan-limit message
gained a clickable "upgrade" link and was broken onto one sentence per
line for readability. The Stripe Billing Portal's plan-switching was set
up via the Stripe API directly (the Dashboard had no working click-path
for it), opening straight onto the plan-switch screen, then onto a
specific recommended tier's own confirm screen when one plan size clearly
fits — named on the "Manage Subscription" button itself. An over-plan-
limit CSV import now offers a choice and rechecks plan limits fresh
first (closing a race where a just-completed upgrade could still read
stale numbers). A standing "Plan: X" badge was added next to My Account;
"Log Out" was moved to the very end of the toolbar, after Help.

**Critical bug: plan switches silently not taking effect (PR #348).**
James reported that upgrading or downgrading via the Billing Portal
wasn't being reflected in the app at all. Root-caused together with
James from a real failed webhook delivery payload he pulled from
Stripe's own dashboard: Stripe's account had moved
`current_period_end` off the `Subscription` object onto each
subscription item in a newer API version than the webhook code
expected, so `new Date(undefined * 1000).toISOString()` threw on every
single `customer.subscription.updated` event — silent 500s, forever,
with no visible symptom beyond "nothing happens." Fixed via a defensive
`resolveCurrentPeriodEnd()` helper in `supabase/functions/stripe-webhook/
index.ts` that tries the item-level field first, falls back to the
subscription-level one, and returns `null` (never throws) if neither is
present. James redeployed the function by hand and confirmed live: "The
account level updates instantly, much better."

**CSV import: three real files, round after round of real fixes
(PRs #349–#360).** Working directly from James's own uploaded source
files (the Milling Master Chart, ~1840 rows/7 levels; the Milling
Locations file, 222 rows/5 levels) rather than hypothetical test cases:
- A "fill to end" sentinel exemption (rows like "END OF INCOME" using a
  repeated filler letter as code padding, e.g. `z,z,z,...` with only the
  final character distinct where several such rows are siblings) was
  added, then refined twice more against real examples, ending up keyed
  purely on the CODE's own shape (not the description's case, which
  varied wildly across James's own real sentinel rows) so it couldn't be
  fooled by a mismatched heading style.
- A real whole-row-wipe bug in the alignment-issue resolver was fixed;
  `resolveAlignmentIssueRow`'s "keep the description's level" choice now
  PADS the row's trailing codes with the taxonomy's own configured
  padding character rather than blanking them outright.
- A parser bug where one anomalous row (a single missing comma) threw
  off the spacer-column detection for the ENTIRE file was fixed with a
  new absolute-count `mostlyBlank()` check, replacing a ratio-based one
  that couldn't safely tell "a one-off typo" from "a genuinely sparse
  but real description column."
- Invalid code characters (anything outside `.`/digits/letters) are now
  flagged per-row and auto-fixable when they're pure overhang past a
  row's own description level, instead of hard-blocking the whole
  import — reversing an earlier, James-rejected attempt at a pre-import
  hard block ("I need the functionality that you had working so well a
  few minutes ago").
- The Import Issues panel now stays in place after a single-row resolve
  (instead of auto-advancing), re-centers on the worksheet instead of
  anchoring to the flagged cell (which could land off-screen on a huge
  file), and — after "Apply this choice to every row with the same
  issue" — stays open on the same row and offers a one-click "Fixed N
  rows — clear their flags too?" prompt, rather than closing outright
  and stranding every just-fixed row still flagged pink with no way to
  clear them in bulk.
- Once every flagged row's flag is cleared, the panel now shows a plain
  "Processing complete" with a single OK button, instead of continuing
  to show per-row review controls for a row that's no longer part of
  anything.
- `Grid.tsx`'s "Delete Column" treated only a literal empty string as
  "blank" for a code cell, never the project's own configured padding
  character — a column where every row correctly held "." (fully
  unused, by design) could never be deleted. It now counts genuinely
  non-blank code/description rows separately and offers an informative
  "Delete Anyway" override (naming what's there, how many rows, and
  letting the user step through them one at a time) instead of an
  unconditional block.
- Ctrl+Up/Down in a description column with no non-blank cell at all
  (a genuinely unused level) did nothing, reading as broken — it now
  lands on the top/bottom row, matching Excel's own edge behaviour.
- The "Multi-Column Description Table Without Code" import (no code
  columns at all, level read off column position) now handles a
  trailing suffix column instead of rejecting any row that has one; the
  "ERP Doctor Delimited Format" import now ALSO handles a file whose
  code columns were cleared in place (blanked, not removed) by falling
  back to the same positional-level detection and handing back real,
  blank code columns to recode by hand — rather than losing them
  entirely, which is what the codeless import path does instead (by
  design, for a file that never had code columns to begin with). A
  `detectPositionalDescriptionBlock()` helper was factored out so both
  paths share one rule.
- Auto Code now codes an "END OF X" row (any taxonomy, not just one
  file) as all "z"s across every level, own level included — it's a
  fixed sentinel marking the bottom of a branch for reporting-range
  purposes, never a real sibling to gap-code.
- A Library name-collision with a starred Starter Sample now says so
  directly ("it's a starred Starter Sample — it can't be overwritten
  with this name"), rather than reading as an ordinary same-name clash
  with the subscriber's own entry.

Every fix in this stretch was verified live via Playwright against
James's own real files before shipping (not just unit-level), following
the same drive-to-green workflow as every other round: typecheck
(`npx tsc -b --noEmit`), lint, build, live test, commit, PR, squash-merge,
confirm the GitHub Pages deploy actually completed, then resync the
working branch.

James separately asked for (and received, in chat, not committed here) a
ready-to-use prompt for a future, context-free subagent session to run a
skeptical "software QA lead" audit of the whole codebase against
world-class commercial standards — deliberately deferred until after a
further round of his own refinements and a detailed end-to-end manual
test pass, specifically so the audit isn't immediately re-litigating
things found and fixed in the meantime.

---

*Maintained alongside each PR — update the "Current status" section and add
a new history entry whenever a round ships.*
