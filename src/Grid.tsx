import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { TaxonomyRow, TaxonomySettings } from './types';
import { createEmptyRow, growRowsToLevels } from './types';
import { getLevelColor } from './colors';
import { toggleCase } from './caseUtils';
import { toProperCasePreservingAbbreviations } from './abbreviations';
import { isValidCodeChar, isAllowedByCodeRestriction, hasCodeGap, validCodesInRange } from './codeValidation';
import {
  findOtherNotLastInGroup,
  isOtherEntryNotLast,
  isOtherOrMiscellaneousLabel,
  findOrphanChildRowId,
  findLeafCaseMismatch,
} from './guidance';
import { codeInputId, descInputId } from './domIds';
import { nudgeBelowStickyObstructions } from './scrollHelpers';
import { fillMissingCodesAtLevel, gapExampleParts, practicalGapOptions } from './autoCode';
import type { TaxonomyBlock } from './blockTransfer';
import { parseBlockFile } from './blockTransfer';
import type { HelpTextMap } from './helpText';
import { useMenuTooltip, MenuTooltipPortal } from './menuTooltip';

interface GridProps {
  settings: TaxonomySettings;
  rows: TaxonomyRow[];
  /**
   * coalesceKey, when present, identifies the single field being edited (e.g. a specific
   * code or description cell) — the caller uses it to merge consecutive edits to the same
   * field into one undo step, without Grid needing to know anything about undo itself.
   */
  onChange: (rows: TaxonomyRow[], coalesceKey?: string) => void;
  /** For a change that touches settings and rows together — Import Block's anchor/level-growth
   * flow, or the grid's own right-click "Add Column" — unlike onChange, this can also grow
   * settings.numLevels. The caller applies both in one update, so it never sees an inconsistent
   * settings/rows pairing along the way. */
  onSettingsAndRowsChange: (settings: TaxonomySettings, rows: TaxonomyRow[]) => void;
  /** Field-level help text (see helpText.ts) — also covers the right-click menus' own "Help"
   * entries here (gridCodeMenuHelp / gridDescMenuHelp / gridSuffixMenuHelp). */
  helpText: HelpTextMap;
  /** Focus the first row's first description cell once, on mount (freshly created taxonomy). */
  autoFocusFirstRow?: boolean;
  /** Item 3: right-click "Export Block" on a selected range of rows — App.tsx owns the actual
   * Include Suffix?/filename flow, Grid just hands up which rows the selection covered. */
  onExportBlock: (rowsSubset: TaxonomyRow[]) => void;
  /** James's ask: "Format Descriptions" needs to default to formatting just the currently
   * selected range, offering the whole taxonomy as a separate, confirmed action — App.tsx has
   * no visibility into Grid's own internal `selection` state otherwise, so this fires whenever
   * it changes (any cell kind — a code-column selection still identifies real rows just as
   * well as a description one for this purpose). Null means nothing is currently selected. */
  onSelectionChange?: (rowIds: ReadonlySet<string> | null) => void;
  /** James's report: while the Audit Taxonomy panel is open, Grid's own separate deferred
   * blur-triggered notices (item-count, orphan-child, caps/leaf-case-mismatch, "Other" not
   * last, multi-char order) can pop up stacked directly on top of it — a genuinely different
   * dialog system with its own .validation-overlay, at the same z-space, whose clicks then
   * bleed into whatever's visually underneath (his report: dragging what he thought was the
   * Audit panel's header actually landed on the other dialog's own button/overlay, advancing
   * or dismissing something he never intended). Audit's own messaging is already the
   * purpose-built guidance during that specific workflow, so these are suppressed entirely
   * while it's open, rather than risk two dialog systems fighting for the same click. */
  auditActive?: boolean;
  /** James's report (2026-11-24): clicking "Stop to Fix" on the Auto Code Numeric Only overflow
   * prompt blurs the description cell that was focused purely to show him WHERE the problem is
   * (focusDescriptionCell, App.tsx) — an incidental side effect of a dialog button taking focus,
   * not a genuine edit — which could then trip one of this blur handler's own validations (e.g.
   * "Other should be last") on that row's sibling group, stealing back the cursor/highlight he
   * explicitly asked to keep. Same suppress-while-another-dialog-owns-the-moment treatment as
   * auditActive, above. */
  autoCodeOverflowActive?: boolean;
  /** James's ask (2026-10-14): once locked, the only two things still possible — adding a new
   * row, and Mark as Delete — now require a mandatory reason, recorded as that row's own Note
   * (Section 6.9) rather than a new, parallel field: "possibly as a text suffix", in James's own
   * words. Stamping who made the change needs to know who's actually signed in. */
  signedInEmail: string;
  /** Stage D3: the signed-in user's real column ceiling right now (subscription.ts's
   * effectiveMaxLevels) -- the app's absolute MAX_LEVELS, or their plan's own lower cap,
   * whichever is smaller. */
  maxLevels: number;
  /** Stage D3: the signed-in user's plan's row cap, or null for unlimited (subscription.ts's
   * effectiveMaxRows) -- unlike maxLevels there's no app-wide absolute row ceiling, so null here
   * really does mean no cap at all, not "unknown." */
  maxRows: number | null;
}

type CellKind = 'code' | 'desc' | 'suffix';

interface Selection {
  kind: CellKind;
  level: number;
  /** For a code-cell selection spanning several columns; absent (or equal to level) for a
   * single-column selection. Description selections are always single-column. */
  levelEnd?: number;
  rowIds: Set<string>;
  /** Item 3: set once a drag or shift-click has crossed from one cell kind to another (e.g.
   * a code cell to a description cell — "top-left code cell to bottom-right description
   * cell"). There's no single column/level range left to represent across two different
   * kinds, so every code AND description column highlights for these rows instead, and it
   * stays set for the rest of that selection's life (kind/level are left as whatever they
   * were at the point of crossing — nothing reads them while this flag is set). */
  allColumns?: boolean;
}

interface ContextMenuState {
  kind: CellKind;
  x: number;
  y: number;
  level: number;
  rowId: string;
}

const suffixInputId = (index: number, rowId: string) => `suffix-${index}-${rowId}`;

export default function Grid({
  settings,
  rows,
  onChange,
  onSettingsAndRowsChange,
  helpText,
  autoFocusFirstRow,
  onExportBlock,
  onSelectionChange,
  auditActive,
  autoCodeOverflowActive,
  signedInEmail,
  maxLevels,
  maxRows,
}: GridProps) {
  const {
    numLevels,
    delimiterPositions,
    maxDescriptionLength,
    suffixes,
    paddingChar,
    codeDelimiterChar,
    codeRestriction,
    locked,
    readOnlyDueToPlanLimit,
    readOnlyReason,
    guidance,
    column1CodeLength,
    properCaseOnly,
    customAbbreviations,
    autoCodeGapIncrement,
  } = settings;

  // Stage D5a fix: Locked (`locked`) and Read Only (`readOnlyDueToPlanLimit`) are two separate
  // attributes -- a taxonomy can be either, both, or neither -- but every edit-blocking check
  // below needs to fire for either one, since both mean the same thing underneath (every row
  // marked `protected`, nothing structural allowed). `locked` alone still gates anything that's
  // specific to a REAL lock (the reason-prompt flows, for one -- a prompt asking for a reason
  // makes no sense against a plan's own size cap, which no reason can override).
  const readOnly = locked || readOnlyDueToPlanLimit;

  // The grid's own frozen header's second row needs to sit exactly one row below the first — but
  // the first row's own rendered height isn't the plain 1.7rem every cell's `height` is set to:
  // padding and the (collapsed) border add to that, and guessing the exact extra pixels here
  // would be fragile. Measured straight off a real, non-row-spanning cell in that row (the
  // "Code"/"Description" section heading, not .row-number-col, which spans both rows and so
  // reports their combined height instead of just the first's). (.grid-wrapper's own sticky
  // position and max-height, which this used to also drive, are now a constant CSS formula
  // against --grid-sticky-offset — see App.css — so no longer need measuring here.)
  const gridWrapperRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = gridWrapperRef.current;
    if (!el) return;
    const updateRow1Height = () => {
      const row1Cell = el.querySelector('.taxonomy-grid thead tr:first-child th.section-heading');
      if (row1Cell) {
        document.documentElement.style.setProperty('--grid-header-row1-height', `${row1Cell.getBoundingClientRect().height}px`);
      }
    };
    updateRow1Height();
    window.addEventListener('resize', updateRow1Height);
    const observer = new ResizeObserver(updateRow1Height);
    observer.observe(el);
    return () => {
      window.removeEventListener('resize', updateRow1Height);
      observer.disconnect();
    };
  }, []);

  // Simple Taxonomy wizard: no code column is shown at all until the coding stage — the
  // 'headings' and 'subItems' stages are description-only by design. `numLevels` itself grows
  // as those stages advance, so this is purely a display concern layered on top, not a change
  // to how many levels actually exist.
  const hideAllCodes = guidance?.stage === 'headings' || guidance?.stage === 'subItems' || settings.codeColumnsHidden;
  const levels = Array.from({ length: numLevels }, (_, i) => i);
  // The wide overflow column gets whatever's left of the configured max description length
  // after reserving one character per description level (Section 6.7's indent padding) and
  // the width of every suffix column plus its own delimiter.
  const suffixTotalWidth = suffixes.reduce((sum, s) => sum + 1 + s.width, 0);
  const overflowChars = Math.max(4, maxDescriptionLength - numLevels - suffixTotalWidth);

  // Items 5/6: a caret button under each column header collapses/filters the working view —
  // so a long taxonomy can be worked on level by level without scrolling past everything
  // beneath. Purely a display filter: it never touches `rows` itself, so every index-based
  // operation elsewhere (context menus, insert-row math, drag-select) keeps working against
  // the real, complete row list exactly as before — hidden rows are hidden with CSS only.
  // The two column types filter differently: a description-column caret collapses to that
  // level (show that column or shallower); a code-column caret instead filters on content —
  // only rows whose code in that exact column is the padding character "." — since James
  // asked for the code side to literally filter on "." rather than mirror the level collapse.
  // null means nothing is filtered (show every row).
  const [collapseFilter, setCollapseFilter] = useState<
    { kind: 'level'; level: number } | { kind: 'codeDot'; level: number } | null
  >(null);
  const [selection, setSelection] = useState<Selection | null>(null);
  useEffect(() => {
    onSelectionChange?.(selection?.rowIds ?? null);
    // onSelectionChange is a fresh closure from App.tsx on every render; including it would
    // fire this effect (and Format Descriptions' selection tracking) on every keystroke rather
    // than only on an actual selection change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selection]);
  const [anchorRowId, setAnchorRowId] = useState<string | null>(null);
  const [anchorLevel, setAnchorLevel] = useState<number | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const { tooltip: menuTooltip, showTooltip: showMenuTooltip, hideTooltip: hideMenuTooltip } = useMenuTooltip();
  // Closing the menu (e.g. a click elsewhere) doesn't itself fire the <li>'s onMouseLeave —
  // without this the last-hovered item's tooltip could stay stuck on screen after the menu
  // it belonged to is gone.
  useEffect(() => {
    if (!contextMenu) hideMenuTooltip();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contextMenu]);
  const [validationError, setValidationError] = useState<string | null>(null);
  // An optional action to run once the validation-error dialog above is dismissed — e.g.
  // Check Ascending Order jumping the cursor to the first offending cell, so the user lands
  // right where they need to fix it instead of having to hunt for it themselves.
  const validationFollowUpRef = useRef<(() => void) | null>(null);
  // James's report: dismissing a description-side warning (item count, orphan child, ALL CAPS
  // notice, etc.) left nothing focused, forcing a click back in with the mouse to keep going —
  // e.g. to start the next row after Insert Row. Every one of these warnings fires from the
  // description cell's own onBlur below, which runs as part of whatever focus change triggered
  // it (a Tab key press has already moved focus to the next cell by the time onBlur runs) — so
  // capturing document.activeElement right there, before the dialog steals it, and refocusing
  // that element once the dialog closes, picks up exactly where the user was headed. Left as a
  // targeted fix for this one blur handler's own dialogs rather than every dialog in the app —
  // code cells already have their own equivalent (focusCodeInputAtEnd above).
  const focusAfterDescDialogRef = useRef<HTMLElement | null>(null);
  function restoreFocusAfterDescDialog() {
    const el = focusAfterDescDialogRef.current;
    focusAfterDescDialogRef.current = null;
    if (el && document.contains(el)) requestAnimationFrame(() => el.focus());
  }
  // Every one of this blur handler's own dialogs already defers opening by a tick (setTimeout
  // 0) so an overlay appearing mid-click doesn't swallow the very click that triggered the
  // blur. Blur fires as focus is LEAVING the old element, not once it's landed on the new one —
  // document.activeElement briefly reads as document.body in between, so capturing it has to
  // wait for that same later tick too, once the browser's own native Tab/click focus change has
  // actually settled onto its real destination.
  function openDescDialogDeferred(action: () => void) {
    setTimeout(() => {
      focusAfterDescDialogRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      action();
    }, 0);
  }
  // James's ask: once column 1 holds a multi-character code, descriptions should be entered in
  // the alphabetical order their codes are meant to sort in — much harder to keep codes
  // ascending later if the rows themselves aren't already in that order. A one-time reminder
  // the first time any column-1 description is entered, same pattern as the ALL CAPS notice
  // above (and mutually exclusive with it on the same blur, so the two never stack).
  const [showMultiCharOrderNotice, setShowMultiCharOrderNotice] = useState(false);
  const multiCharOrderNoticeShownRef = useRef(false);
  // A multi-character column-1 value left deliberately shorter than the maximum gets its
  // ascending-order check deferred to blur (see updateCode/the code cell's onBlur below), rather
  // than on every keystroke. Without this, simply refocusing and reblurring that same,
  // already-accepted value later (nothing about it changed) would re-ask the same Override
  // question every single time — this remembers which exact rowId+level+value combinations have
  // already been checked (passed cleanly, or accepted via Override) so a repeat blur of the same
  // unchanged value is a no-op; a genuine edit to the value checks fresh, since it gets its own key.
  const multiCharOrderCheckedRef = useRef<Set<string>>(new Set());
  // A one-time notice the first time a code character's case is silently auto-corrected to
  // match the taxonomy's Code Restriction (James's ask: typing continues smoothly either way).
  // Earlier versions of both this and the heading notice above suggested "turn Caps Lock on"
  // based on KeyboardEvent.getModifierState('CapsLock') — James reported that firing even with
  // Caps Lock genuinely on, and since both cells force/convert case regardless of the physical
  // key anyway, the suggestion was never load-bearing — dropped rather than chasing a browser
  // modifier-state quirk that can't be verified from here.
  const [showCodeCaseNotice, setShowCodeCaseNotice] = useState(false);
  const codeCaseNoticeShownRef = useRef(false);
  // Section 5, step 6: an "Other"/"Miscellaneous" catch-all is supposed to sit last in its
  // segment. Warned once per row while the condition holds (cleared again if the row stops
  // qualifying — renamed, or a later sibling that pushed it out of last place gets removed —
  // so it can re-warn if the same row becomes a problem again later), rather than nagging on
  // every incidental blur.
  const [otherNotLastWarningRowId, setOtherNotLastWarningRowId] = useState<string | null>(null);
  const otherNotLastWarnedRef = useRef<Set<string>>(new Set());
  // James's newer ask: nudge the MOMENT an Other/Miscellaneous description is typed anywhere —
  // not just once a later sibling retroactively turns it into the stronger not-last violation
  // above — so the recommendation lands right when the intent is formed. Warned once per row
  // while the text still reads as Other/Miscellaneous (cleared if edited away from that), and
  // skipped for this blur if the not-last dialog is already firing, so the two never overlap.
  const [otherEncounteredWarningRowId, setOtherEncounteredWarningRowId] = useState<string | null>(null);
  const otherEncounteredWarnedRef = useRef<Set<string>>(new Set());
  // James's report: after Insert Row, it's possible to type a description that leaves the row
  // beneath it an "orphan" — more than one column deeper, with no row in between to bridge the
  // hierarchy (findOrphanChildRowId, guidance.ts). Same warned-once-until-fixed pattern as the
  // Other/Miscellaneous notices above.
  const [orphanChildWarningRowId, setOrphanChildWarningRowId] = useState<string | null>(null);
  const orphanChildWarnedRef = useRef<Set<string>>(new Set());
  // James's report: a brand-new, currently-childless entry (a leaf, per Section 4.3 — meant to
  // be Proper Case) can be typed in ALL CAPS even while its nearest sibling at the same level is
  // already Proper Case — usually an accidental Caps Lock, not a deliberate choice. Same
  // warned-once-until-fixed pattern as the other soft description warnings above
  // (findLeafCaseMismatch, guidance.ts).
  const [leafCaseMismatchWarningRowId, setLeafCaseMismatchWarningRowId] = useState<string | null>(null);
  const leafCaseMismatchWarnedRef = useRef<Set<string>>(new Set());
  // James's report: the description item-count warning (below, updateDescription) used to pop
  // up mid-keystroke — the instant a blank->non-blank description pushed its segment to 7+ —
  // which stole focus after just the first character and forced a click back into the cell to
  // finish typing. Checked on blur instead, like every other description-side soft warning:
  // updateDescription just marks the row/level as "became non-blank this edit" here, and the
  // count itself (which needs the FINAL text, not the first character) is checked once the
  // user actually leaves the cell.
  const descItemCountPendingRef = useRef<Set<string>>(new Set());
  // Section 6.9: an optional free-text note per entry, added/edited via right-click "Add
  // Note"/"Edit Note" on the description cell. `noteEditRowId` is the row currently being
  // edited (null when the dialog is closed); `noteEditDraft` is the textarea's own live value,
  // committed to `row.note` only on Save.
  const [noteEditRowId, setNoteEditRowId] = useState<string | null>(null);
  const [noteEditDraft, setNoteEditDraft] = useState('');
  // James's ask (2026-10-14): once locked, the only two things still possible on the table —
  // adding a new row, and Mark as Delete — now require a mandatory reason first. Recorded as a
  // dated, attributed line appended to that row's own Note (Section 6.9) — "a text suffix", in
  // James's own words — rather than a new, separate field, and rather than overwriting whatever
  // note (if any) was already there.
  const [memoPrompt, setMemoPrompt] = useState<{ message: string; onConfirm: (memo: string) => void } | null>(null);
  const [memoDraft, setMemoDraft] = useState('');

  function formatChangeMemo(reason: string): string {
    const date = new Date().toISOString().slice(0, 10);
    return `[${date} — ${signedInEmail || 'unknown user'}] ${reason.trim()}`;
  }

  function appendChangeMemo(existingNote: string | undefined, reason: string): string {
    const stamped = formatChangeMemo(reason);
    return existingNote && existingNote.trim() ? `${existingNote}\n\n${stamped}` : stamped;
  }
  // Right-click toggle: when on, Down Arrow in a description cell always inserts a new row
  // immediately beneath the current one and focuses it (like Insert Row Below), rather than
  // only doing that at the very last row — James found the "necessary" right-click detour
  // tedious while adding a heading's children one at a time in column 2+.
  const [addRowOnDownArrow, setAddRowOnDownArrow] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<{
    message: string;
    confirmLabel?: string;
    cancelLabel?: string;
    onConfirm: () => void;
    /** James's ask: a dialog overriding a recommended practice (ascending order, avoiding "0",
     * the 5-9 items guidance, inserting into a code gap that doesn't exist) should lead people
     * TOWARD the recommendation, not toward ignoring it — Cancel (declining the override) is
     * the one styled/Enter-activated as default here, not the override action itself. Ordinary
     * confirmations for something the user deliberately chose to do (Clear All Codes, Add
     * Column, Width of Col 1 truncation) aren't overriding a stated recommendation, so those
     * keep the normal "confirm is default" convention. */
    defaultToCancel?: boolean;
    /** James's ask, on hitting exactly this dialog himself: "be useful if in a case like this
     * to suggest the fix" — an actual valid code, already computed, one click away, rather than
     * making the user go work it out by hand or fall back to Override on a value that's really
     * just a typo/misread. Only offered when a genuinely valid code exists to suggest (a real
     * gap between the two bounding siblings) — becomes the new default action (last/blue) when
     * present, ahead of both Cancel and Override, since it's the one response that's actually
     * correct rather than either abandoning the edit or deliberately breaking the rule. */
    suggestLabel?: string;
    onSuggest?: () => void;
    /** James's ask (Delete Column's non-blank warning): naming how many rows still hold real
     * content didn't say WHICH rows -- this lets the dialog step through them (Next Row, see
     * reviewStep below) without closing, so the user can actually look before deciding. */
    reviewRowIds?: string[];
  } | null>(null);
  // Which of confirmDialog.reviewRowIds is currently focused/scrolled-to -- reset to 0 whenever
  // a new confirmDialog with reviewRowIds opens (see handleDeleteColumnClick).
  const [reviewStep, setReviewStep] = useState(0);
  // Right-click "Width of Col 1…" (James's ask, column 1 only): lets an existing taxonomy's
  // Column 1 code width be changed after the fact — previously settable only once, at creation,
  // via the Simple Taxonomy wizard's own 1-5 dropdown. This one runs 1-10 and works on any
  // taxonomy, matching how Auto Code (also column-1-agnostic) already isn't wizard-only.
  const [widthOfCol1Dialog, setWidthOfCol1Dialog] = useState<{ value: number } | null>(null);
  // James's ask (2026-11-23): "Fill Missing Codes" should let the user choose the gap for just
  // this fill — Sequential, Skip 1, Skip 2, … — rather than always using the taxonomy's one
  // configured default (autoCodeGapIncrement). Only ever opened when practicalGapOptions
  // (autoCode.ts) says there's a real choice to make; `options` is already filtered to whatever
  // actually fits, so every value in it is safe to apply as-is.
  const [gapChoiceDialog, setGapChoiceDialog] = useState<{
    level: number;
    options: number[];
    value: number;
    clickedRowIdx: number;
  } | null>(null);
  const [promoteDemoteChoice, setPromoteDemoteChoice] = useState<{
    direction: 'promote' | 'demote';
  } | null>(null);
  // A duplicate editable-suffix value found on blur (Section 3-adjacent): offers Accept (keep
  // it), Edit (jump back into the cell), or Cancel (revert to what it held before this edit).
  const [suffixDuplicateChoice, setSuffixDuplicateChoice] = useState<{
    rowId: string;
    index: number;
    previousValue: string;
  } | null>(null);
  // The value an editable suffix cell held just before the user started typing into it —
  // captured on focus, used to revert if a duplicate is found and the user chooses Cancel.
  const suffixEditOriginalRef = useRef<{ rowId: string; index: number; value: string } | null>(null);
  // "Move" mode (click a cell, choose Move, then click a target row): the set of row ids
  // being relocated, and — once a target row has been clicked — that target, awaiting an
  // above/below choice.
  const [moveMode, setMoveMode] = useState<{ rowIds: Set<string> } | null>(null);
  const [moveTarget, setMoveTarget] = useState<{ rowId: string } | null>(null);
  // "Copy Rows" mode (Section 6.5-adjacent, item 9): like Move, but the selected rows and
  // their descendants stay put — a duplicate block is inserted at the chosen target instead.
  const [copyMode, setCopyMode] = useState<{ rowIds: Set<string> } | null>(null);
  const [copyTarget, setCopyTarget] = useState<{ rowId: string } | null>(null);
  // Description right-click "Find…" (James's ask): a plain in-string search across every
  // description cell, in every row and level — findResults tracks the current match set and
  // position so "Next" can step through them without re-running the search each time.
  const [showFindDialog, setShowFindDialog] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [findResults, setFindResults] = useState<{
    query: string;
    matches: Array<{ rowId: string; level: number }>;
    index: number;
  } | null>(null);
  // James's ask: code-column right-click navigation for a taxonomy that runs to hundreds or
  // thousands of rows — "Go to Line" and "Go to Code" need a small prompt (the same pattern as
  // Find…, above), so both share one dialog state; "level" and "fromIndex" are captured at the
  // moment the menu was opened (contextMenu itself is cleared before the dialog is even shown),
  // and "Go to Code" searches forward from fromIndex and wraps around, so repeating it steps
  // through every row sharing that code the same way Find's own "Next" does.
  const [goToPrompt, setGoToPrompt] = useState<{ mode: 'line' | 'code'; level: number; fromIndex: number } | null>(
    null,
  );
  const [goToInput, setGoToInput] = useState('');
  // Item 10's Copy Codes / Paste Codes clipboard: a rectangular block of code values (one
  // array per column, top-to-bottom within each), pasted back in starting wherever the user
  // next right-clicks "Paste Codes" — a plain overtype, independent of row selection.
  const [codeClipboard, setCodeClipboard] = useState<{
    colValues: string[][];
    numRows: number;
    numCols: number;
  } | null>(null);
  // Right-clicking a delimiter cell (item 11) shows a tiny "Not editable" notice instead of
  // either doing nothing or leaking the browser's own native context menu through.
  const [delimNotice, setDelimNotice] = useState<{ x: number; y: number } | null>(null);

  // Import Block: right-clicking a code cell and choosing "Import Block" stashes that cell as
  // the anchor, then opens a hidden file picker — the rest of the flow (level-growth
  // confirmation, suffix-1 concatenate/right-justify choice, dropped-suffix notice) runs off
  // pendingImport, which carries everything the later steps need to finish the job.
  const importBlockFileInputRef = useRef<HTMLInputElement>(null);
  const importBlockAnchorRef = useRef<{ rowId: string; level: number } | null>(null);
  const [pendingImport, setPendingImport] = useState<{
    block: TaxonomyBlock;
    anchorRowId: string;
    anchorLevel: number;
    requiredLevels: number;
    baseLevel: number;
  } | null>(null);
  const [addColumnsChoice, setAddColumnsChoice] = useState<{ addCount: number } | null>(null);
  // Suffix 1's value can come from a fresh value typed just for this import, or from the
  // source block's own per-row data — asked as three small sequential steps: which source,
  // then (only for "Enter Text") the text itself, then where it goes (Concatenate/Right
  // Justify) — rather than one crowded dialog trying to cover all of it at once.
  const [suffix1SourceChoice, setSuffix1SourceChoice] = useState(false);
  const [suffixTextEntryPending, setSuffixTextEntryPending] = useState(false);
  // The text typed for Suffix 1 when "Enter Text" is chosen — unused for "Use Existing Text".
  const [suffixTextValue, setSuffixTextValue] = useState('');
  const [suffixModePending, setSuffixModePending] = useState<{
    suffix1Source: 'enterText' | 'useExisting';
    suffix1Text: string;
  } | null>(null);
  const [droppingSuffixesNotice, setDroppingSuffixesNotice] = useState(false);

  const contextMenuRef = useRef<HTMLUListElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const confirmDialogRef = useRef<HTMLDivElement>(null);
  const promoteDemoteDialogRef = useRef<HTMLDivElement>(null);
  const suffixDuplicateDialogRef = useRef<HTMLDivElement>(null);
  const moveDialogRef = useRef<HTMLDivElement>(null);
  const copyDialogRef = useRef<HTMLDivElement>(null);
  const addColumnsDialogRef = useRef<HTMLDivElement>(null);
  const suffix1SourceDialogRef = useRef<HTMLDivElement>(null);
  const suffixTextInputRef = useRef<HTMLInputElement>(null);
  const suffixModeDialogRef = useRef<HTMLDivElement>(null);
  const droppingSuffixesDialogRef = useRef<HTMLDivElement>(null);
  // Tracks a click-and-drag range-select in progress; a ref (not state) since it doesn't
  // itself need to trigger a render, only the selection it produces does.
  const isDraggingRef = useRef(false);

  useEffect(() => {
    // A native window.alert() can be dismissed by keystrokes the user is still buffering
    // in from typing (e.g. a focused OK button treats a buffered Enter as a click), so it
    // can flash and vanish before it's read. This dialog closes only on an explicit mouse
    // click: focus goes to the (non-interactive) dialog itself, not the OK button, so no
    // keystroke — buffered or otherwise — can activate anything.
    if (validationError) dialogRef.current?.focus();
  }, [validationError]);

  useLayoutEffect(() => {
    // Right-clicking a row near the bottom of a long grid opened the menu at the click
    // position with no regard for whether it would actually fit — with enough rows above it,
    // the menu ran off the bottom of the screen with no way to scroll to its lower items.
    // Runs before paint, so it corrects the position in place rather than flashing the
    // overflowing menu first and re-rendering a moment later.
    if (!contextMenu || !contextMenuRef.current) return;
    const el = contextMenuRef.current;
    const rect = el.getBoundingClientRect();
    const overflowY = rect.bottom - window.innerHeight;
    if (overflowY > 0) {
      el.style.top = `${Math.max(8, contextMenu.y - overflowY - 8)}px`;
    }
    const overflowX = rect.right - window.innerWidth;
    if (overflowX > 0) {
      el.style.left = `${Math.max(8, contextMenu.x - overflowX - 8)}px`;
    }
  }, [contextMenu]);

  useEffect(() => {
    if (confirmDialog) confirmDialogRef.current?.focus();
  }, [confirmDialog]);

  useEffect(() => {
    if (promoteDemoteChoice) promoteDemoteDialogRef.current?.focus();
  }, [promoteDemoteChoice]);

  useEffect(() => {
    if (suffixDuplicateChoice) suffixDuplicateDialogRef.current?.focus();
  }, [suffixDuplicateChoice]);

  useEffect(() => {
    if (moveTarget) moveDialogRef.current?.focus();
  }, [moveTarget]);

  useEffect(() => {
    if (copyTarget) copyDialogRef.current?.focus();
  }, [copyTarget]);

  useEffect(() => {
    if (addColumnsChoice) addColumnsDialogRef.current?.focus();
  }, [addColumnsChoice]);

  useEffect(() => {
    if (suffix1SourceChoice) suffix1SourceDialogRef.current?.focus();
  }, [suffix1SourceChoice]);

  useEffect(() => {
    // Focuses the text field itself, not the dialog container — unlike the app's other
    // OK/Cancel-only dialogs, this one has a real field to type into, so it needs actual
    // keyboard input to reach it rather than being trapped at the dialog level.
    if (suffixTextEntryPending) suffixTextInputRef.current?.focus();
  }, [suffixTextEntryPending]);

  useEffect(() => {
    if (suffixModePending) suffixModeDialogRef.current?.focus();
  }, [suffixModePending]);

  useEffect(() => {
    if (droppingSuffixesNotice) droppingSuffixesDialogRef.current?.focus();
  }, [droppingSuffixesNotice]);

  useEffect(() => {
    // Ends a click-and-drag range-select no matter where the mouse is released.
    const endDrag = () => {
      isDraggingRef.current = false;
    };
    window.addEventListener('mouseup', endDrag);
    return () => window.removeEventListener('mouseup', endDrag);
  }, []);

  useEffect(() => {
    // Code cells are only 1 character wide, so a real (non-synthetic) mouse drag easily
    // moves fast enough to skip straight over one without ever firing its own mouseenter —
    // especially sideways, across several of them, to form a multi-column block. A mousemove
    // listener that re-derives the cell under the cursor on every move (via elementFromPoint,
    // keyed by the data-* attributes below) doesn't depend on "entering" any single narrow
    // target, so it keeps up regardless of how fast the drag moves.
    function handleMouseMove(e: MouseEvent) {
      if (!isDraggingRef.current || moveMode || copyMode) return;
      const el = document.elementFromPoint(e.clientX, e.clientY);
      const cell = el instanceof Element ? el.closest('[data-cell-kind]') : null;
      if (!cell) return;
      const kind = cell.getAttribute('data-cell-kind') as CellKind | null;
      const rowId = cell.getAttribute('data-row-id');
      const levelAttr = cell.getAttribute('data-level');
      if (!kind || !rowId || levelAttr === null) return;
      extendDragSelection(kind, rowId, Number(levelAttr));
    }
    window.addEventListener('mousemove', handleMouseMove);
    return () => window.removeEventListener('mousemove', handleMouseMove);
  });

  useEffect(() => {
    if (!moveMode) return;
    const cancelOnEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMoveMode(null);
        setMoveTarget(null);
      }
    };
    window.addEventListener('keydown', cancelOnEscape);
    return () => window.removeEventListener('keydown', cancelOnEscape);
  }, [moveMode]);

  useEffect(() => {
    if (!findResults) return;
    const cancelOnEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFindResults(null);
    };
    window.addEventListener('keydown', cancelOnEscape);
    return () => window.removeEventListener('keydown', cancelOnEscape);
  }, [findResults]);

  useEffect(() => {
    if (!copyMode) return;
    const cancelOnEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setCopyMode(null);
        setCopyTarget(null);
      }
    };
    window.addEventListener('keydown', cancelOnEscape);
    return () => window.removeEventListener('keydown', cancelOnEscape);
  }, [copyMode]);

  useEffect(() => {
    // A freshly created taxonomy starts with one empty row already in place — put the
    // cursor straight on it instead of leaving the user to click in.
    if (autoFocusFirstRow && rows.length > 0) {
      const firstRowId = rows[0].id;
      requestAnimationFrame(() => {
        document.getElementById(descInputId(0, firstRowId))?.focus();
      });
    }
    // Mount-only: this is meant to fire once for the row the taxonomy was created with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    const closeOnEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setContextMenu(null);
    };
    window.addEventListener('click', close);
    window.addEventListener('keydown', closeOnEscape);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('keydown', closeOnEscape);
    };
  }, [contextMenu]);

  useEffect(() => {
    if (!delimNotice) return;
    const close = () => setDelimNotice(null);
    window.addEventListener('click', close);
    window.addEventListener('keydown', close);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('keydown', close);
    };
  }, [delimNotice]);

  // Opens the validation-error dialog, optionally arming a one-shot action that runs once the
  // dialog is dismissed (e.g. Check Ascending Order jumping the cursor straight to the first
  // offending cell). Every call sets (or clears) the follow-up explicitly, so an earlier
  // dialog's follow-up can never leak into an unrelated later one.
  function showValidationError(message: string, followUp?: () => void) {
    validationFollowUpRef.current = followUp ?? null;
    setValidationError(message);
  }

  // Stage D5a fix: James's report -- a starter sample opened read-only for exceeding the plan's
  // size limit still showed Lock Taxonomy's generic data-integrity wording ("will corrupt the
  // long term integrity...") when blocking an edit, which is actively wrong here -- there's no
  // live ERP data at risk, just a plan's own cap. Every read-only-related block below calls this
  // instead of using its own hardcoded message directly, substituting the real reason whenever
  // that's why this taxonomy is actually read-only.
  function lockBlockMessage(fallback: string): string {
    return readOnlyDueToPlanLimit && readOnlyReason ? readOnlyReason : fallback;
  }

  function dismissValidationError() {
    const followUp = validationFollowUpRef.current;
    validationFollowUpRef.current = null;
    setValidationError(null);
    followUp?.();
  }

  // The rightmost description column used anywhere in the taxonomy. A code (real or "."
  // padding) can only exist at or to the left of this column — there's no level of the
  // hierarchy deeper than the deepest description anyone has actually written yet.
  function getMaxDescriptionColumn(): number {
    let max = -1;
    for (const row of rows) {
      const lvl = levelOf(row);
      if (lvl > max) max = lvl;
    }
    return max;
  }

  // Nearest enclosing values in this column, within the same parent group, that the new
  // code must sort between (ASCII, ascending) per CLAUDE.md Section 4.4 / 6.7. The lower
  // bound skips any row that the cascade below will sweep up (blank, or smaller than char)
  // since those aren't real boundaries — only a row that will survive the cascade is.
  function findOrderBounds(editIndex: number, level: number, char: string) {
    const parent = level > 0 ? immediateParentIndex(editIndex) : null;

    let upper: string | null = null;
    for (let i = editIndex - 1; i >= 0; i--) {
      const li = levelOf(rows[i]);
      if (li === -1) continue;
      if (li < level) break; // walked past this group's own parent — exited the segment
      if (li > level) continue; // a deeper descendant of an earlier sibling — not a bound itself
      if (parent !== null && immediateParentIndex(i) !== parent) break; // a different segment
      const v = rows[i].codes[level] ?? '';
      if (v !== '') {
        upper = v;
        break;
      }
    }

    // The rightmost column never cascades (each row holds its own distinct leaf identifier,
    // never inherited from a neighbour — see updateCode), so a smaller real value below it is
    // a genuine ascending-order violation there, not something a cascade would sweep away.
    const isRightmost = level === numLevels - 1;
    let lower: string | null = null;
    for (let i = editIndex + 1; i < rows.length; i++) {
      const li = levelOf(rows[i]);
      if (li === -1) continue;
      if (li < level) break;
      if (li > level) continue;
      if (parent !== null && immediateParentIndex(i) !== parent) break;
      const v = rows[i].codes[level] ?? '';
      if (v === '' || (!isRightmost && v < char)) continue; // will be swept up by the cascade
      lower = v;
      break;
    }

    return { upper, lower };
  }

  // James's ask: as codes are entered, keep track of how many siblings now hold a real code
  // within one code block (bounded by "." padding at either end — CLAUDE.md Section 3's "5 to
  // 9 items at every level", applied live at code-entry time rather than only as a stage-advance
  // confirmation, per Section 5). Walks the same same-level/same-immediate-parent segment
  // findOrderBounds does. Counts DISTINCT real code values, not just non-blank cells — a genuine
  // code typed into a still-blank cell sweeps down through every blank (or smaller) sibling
  // below it as a placeholder (see updateCode's own cascade below), so right after typing the
  // very first code in a 9-row segment every one of those 9 cells already shows that same one
  // value; counting non-blank cells would read that as "9 entries" instantly, when really only
  // one distinct code has been decided so far. `codesSource` is whichever row array (pre- or
  // post-edit) the caller wants counted from.
  function countSegmentCodes(editIndex: number, level: number, codesSource: TaxonomyRow[]): number {
    const parent = level > 0 ? immediateParentIndex(editIndex) : null;
    const indices = [editIndex];
    for (let i = editIndex - 1; i >= 0; i--) {
      const li = levelOf(rows[i]);
      if (li === -1) continue;
      if (li < level) break;
      if (li > level) continue;
      if (parent !== null && immediateParentIndex(i) !== parent) break;
      indices.push(i);
    }
    for (let i = editIndex + 1; i < rows.length; i++) {
      const li = levelOf(rows[i]);
      if (li === -1) continue;
      if (li < level) break;
      if (li > level) continue;
      if (parent !== null && immediateParentIndex(i) !== parent) break;
      indices.push(i);
    }
    const values = new Set<string>();
    for (const i of indices) {
      const v = codesSource[i]?.codes[level] ?? '';
      if (v !== '' && v !== padValueForColumn(level)) values.add(v);
    }
    return values.size;
  }

  // Same idea as countSegmentCodes, but for descriptions — James's follow-up: the item-count
  // warnings need to fire while descriptions are being entered too, not only once codes exist,
  // since Section 5's own workflow writes every description before any code. Descriptions don't
  // cascade the way codes do (each row's is typed independently — updateDescription has no
  // sweep-down), so no distinct-value counting is needed here, just non-blank cells. The row
  // being edited may not have a resolved level yet (still blank, about to receive its very
  // first description), so its own segment boundary is computed via `level` — what it's about
  // to become — rather than derived from its current (possibly unset) state.
  function countSegmentDescriptions(editIndex: number, level: number, descSource: TaxonomyRow[]): number {
    const parent = level > 0 ? immediateParentIndexAtLevel(editIndex, level) : null;
    const indices = [editIndex];
    for (let i = editIndex - 1; i >= 0; i--) {
      const li = levelOf(rows[i]);
      if (li === -1) continue;
      if (li < level) break;
      if (li > level) continue;
      if (parent !== null && immediateParentIndex(i) !== parent) break;
      indices.push(i);
    }
    for (let i = editIndex + 1; i < rows.length; i++) {
      const li = levelOf(rows[i]);
      if (li === -1) continue;
      if (li < level) break;
      if (li > level) continue;
      if (parent !== null && immediateParentIndex(i) !== parent) break;
      indices.push(i);
    }
    return indices.filter((i) => (descSource[i]?.descriptions[level] ?? '').trim() !== '').length;
  }

  // Fills columns [fromLevel, toLevel] of the row at editIndex with the padding character, then
  // cascades that same padding down through each of those columns independently into every row
  // below within the same parent group, stopping at the first non-blank cell in each column —
  // identical mechanics whether triggered by the user typing the padding character directly, or
  // automatically once a leaf row's own real code is completed (Section 5: "the remaining Code
  // Columns on that row will auto populate with '.'"). toLevel is always the deepest description
  // column written anywhere in the taxonomy (the caller passes getMaxDescriptionColumn()) —
  // padding only ever spans the range of columns that actually correspond to a description
  // somewhere; there's no level of hierarchy deeper than that yet for it to mean anything.
  // Column 1's own padding value repeats the padding character to fill its configured width
  // (Settings, 1 to 5) rather than the single character every other column pads with.
  function padValueForColumn(columnIndex: number): string {
    return columnIndex === 0 ? paddingChar.repeat(column1CodeLength) : paddingChar;
  }

  function padFromLevel(rowsIn: TaxonomyRow[], editIndex: number, fromLevel: number, toLevel: number): TaxonomyRow[] {
    const parentValue = fromLevel > 0 ? (rowsIn[editIndex].codes[fromLevel - 1] ?? '') : null;
    let end = rowsIn.length;
    for (let i = editIndex + 1; i < rowsIn.length; i++) {
      const rowParent = fromLevel > 0 ? (rowsIn[i].codes[fromLevel - 1] ?? '') : null;
      if (parentValue !== null && rowParent !== parentValue) {
        end = i;
        break;
      }
    }
    const updated = rowsIn.map((row, idx) => {
      if (idx !== editIndex) return { ...row, codes: [...row.codes] };
      const codes = row.codes.map((c, i) => (i >= fromLevel && i <= toLevel ? padValueForColumn(i) : c));
      return { ...row, codes };
    });
    for (let c = fromLevel; c <= toLevel; c++) {
      for (let i = editIndex + 1; i < end; i++) {
        if ((updated[i].codes[c] ?? '') === '') {
          updated[i].codes[c] = padValueForColumn(c);
        } else {
          break;
        }
      }
    }
    return updated;
  }

  // James's report: overriding the ascending-order warning on a multi-character column-1 cell
  // left the field unfocused, forcing the user to click back in and retype from scratch to enter
  // the remaining characters. The cell types via the input's own native onChange (see the
  // maxLength/onChange wiring below column1CodeLength requires), so clicking the dialog's
  // Override button blurs it same as any other click; nothing was refocusing it afterwards. This
  // puts focus (and the cursor) back at the end of whatever the override just committed, so
  // typing can continue exactly where it left off — harmless for an ordinary single-character
  // cell too, where the cursor position doesn't matter.
  function focusCodeInputAtEnd(rowId: string, level: number) {
    requestAnimationFrame(() => {
      const input = document.getElementById(codeInputId(level, rowId)) as HTMLInputElement | null;
      if (!input) return;
      input.focus();
      const end = input.value.length;
      input.setSelectionRange(end, end);
    });
  }

  function updateCode(
    rowId: string,
    level: number,
    value: string,
    options?: {
      skipOrderCheck?: boolean;
      skipZeroWarning?: boolean;
      forceOrderCheck?: boolean;
      skipItemCountWarning?: boolean;
    },
  ) {
    // James's ask: column 1 (level 0) may hold more than the usual single character (Settings,
    // 1 to 5, default 1) — every other column stays exactly 1, unchanged.
    const maxCharsHere = level === 0 ? column1CodeLength : 1;
    if (value.length > maxCharsHere) {
      showValidationError(maxCharsHere === 1 ? 'Only one character permitted' : `Only ${maxCharsHere} characters permitted`);
      return;
    }
    let char = value;
    const editIndex = rows.findIndex((r) => r.id === rowId);
    if (editIndex === -1) return;

    // Lock Taxonomy: a protected row's own code is off-limits — it may already be posted
    // against in the live ERP, and recoding it here has no way to reach or correct whatever
    // already used the old value there.
    if (readOnly && rows[editIndex].protected) {
      showValidationError(
        lockBlockMessage(
          'Change of existing codes will corrupt the long term integrity of the existing data and is therefore not allowed',
        ),
      );
      return;
    }

    // A letter typed in the "wrong" case for this taxonomy's Code Restriction (e.g. lower case
    // with Alpha Upper Case Only active) is silently flipped to the case that IS allowed,
    // rather than rejected outright — typing continues smoothly regardless of Caps Lock state.
    // A one-time notice nudges the user to just turn Caps Lock on instead of relying on this.
    // Applied per character so a multi-character column-1 value can mix a fine character with
    // one that needs flipping.
    if (char !== '' && ![...char].every((c) => isAllowedByCodeRestriction(c, codeRestriction))) {
      const flipped = [...char]
        .map((c) => {
          if (isAllowedByCodeRestriction(c, codeRestriction)) return c;
          const f = c === c.toUpperCase() ? c.toLowerCase() : c.toUpperCase();
          return isAllowedByCodeRestriction(f, codeRestriction) ? f : c;
        })
        .join('');
      if (flipped !== char && [...flipped].every((c) => isAllowedByCodeRestriction(c, codeRestriction))) {
        char = flipped;
        if (!codeCaseNoticeShownRef.current) {
          codeCaseNoticeShownRef.current = true;
          setTimeout(() => setShowCodeCaseNotice(true), 0);
        }
      }
    }

    const oldValue = rows[editIndex].codes[level] ?? '';
    // Retyping the same character(s) is a deliberate re-entry (e.g. re-cascading padding), not
    // a no-op — it still runs the full cascade/clear-right logic below. A multi-character
    // column-1 value counts as padding once every character in it is the padding character —
    // it doesn't have to already be the full configured length to be recognised while typing.
    const isPadding = char !== '' && [...char].every((c) => c === paddingChar);

    // James's report (2026-12-01): a row with no description anywhere yet has no known level --
    // there's no way to tell whether a code typed into it is a fresh, ascending sibling (its own
    // level) or a repeated, inherited ancestor code (a future child's level), so the ascending-
    // sibling check below necessarily has to guess, and guessed wrong here (James's own case: "1"
    // repeating the row above, correct for a child-to-be, flagged as a duplicate sibling instead).
    // Rather than guess either way, this is blocked outright until a description resolves which
    // one it actually is -- same precedent as Fill Missing Codes' own "this row doesn't have a
    // description yet" diagnosis, just one step earlier.
    if (char !== '' && !isPadding && levelOf(rows[editIndex]) === -1) {
      showValidationError(
        "This row doesn't have a description yet, so Taxonomy Builder can't tell what code belongs here — type a description in first, then enter the code.",
      );
      return;
    }

    if (char !== '' && ![...char].every((c) => isValidCodeChar(c))) {
      showValidationError('Invalid code. Valid codes are: ".", 0 to 9, A to Z, a to z');
      return;
    }

    // Item 1: a per-taxonomy Code Restriction narrows the charset above further, for any
    // real (non-padding) character — the padding character itself is always exempt.
    if (char !== '' && !isPadding && ![...char].every((c) => isAllowedByCodeRestriction(c, codeRestriction))) {
      showValidationError(`Code Limited to "${codeRestriction}" — Please Correct Your Entry`);
      return;
    }

    // Codes must populate left to right — every column before this one must already hold a
    // value before this one can. The padding character is a filler that only ever belongs at
    // the end of a code string (Section 4.4) — it's never a valid "real" code to build on top
    // of, so a padding character sitting to the left doesn't satisfy this for a genuinely new
    // real code (only for more padding continuing the same run rightward). Not enforced while
    // the guided wizard is active: its own coding stage deliberately has the user enter each
    // row's own code before Fill Codes has carried the ancestor columns down, so a genuinely
    // blank ancestor cell at that point is expected, not a mistake.
    if (char !== '' && !guidance) {
      for (let i = 0; i < level; i++) {
        const leftValue = rows[editIndex].codes[i] ?? '';
        if (!leftValue || (!isPadding && leftValue === padValueForColumn(i))) {
          showValidationError('Codes must advance from left to right');
          return;
        }
      }
    }

    // No code — real or "." padding — can exist to the right of the deepest description
    // written anywhere in the taxonomy; there's no level of hierarchy deeper than that yet.
    const maxDescCol = getMaxDescriptionColumn();
    if (char !== '' && level > maxDescCol) {
      showValidationError('Enter Descriptions Before Entering Codes');
      return;
    }

    // The deepest code column has no column to its right to distinguish siblings under
    // different parents, so every row sharing this row's own immediate parent (the heading
    // range one column to the left — not just the immediately adjacent rows) must hold a
    // distinct value here. This runs BEFORE the softer, overridable ascending-order check
    // below — an exact duplicate here is a hard block with no override (an "Override" on the
    // order check would otherwise let two identical rightmost codes straight through, since
    // equal counts as "not greater" there too) — and, since the rightmost column never
    // cascades (below), it has to scan the whole sibling range itself rather than relying on
    // a cascade to have already kept things apart.
    if (char !== '' && !isPadding && level === numLevels - 1 && char !== oldValue) {
      const parent = level > 0 ? immediateParentIndex(editIndex) : null;
      const collides = rows.some((row, idx) => {
        if (idx === editIndex) return false;
        if (levelOf(row) !== level) return false;
        if (parent !== null && immediateParentIndex(idx) !== parent) return false;
        const v = row.codes[level] ?? '';
        return v !== '' && v !== padValueForColumn(level) && v === char;
      });
      if (collides) {
        // James's report: stuck here with no way forward — the row above (a completely
        // different segment) made "7" look like the obvious next value, but this row's actual
        // siblings already reach up to "7" themselves, and there's no Override for an exact
        // duplicate (rightly — two identical rightmost codes can never both be valid). Same
        // "suggest an actual valid code" treatment the softer ascending-order check already
        // gives (James's own earlier ask, on hitting that one first) rather than leaving him to
        // work out by hand which of the group's remaining slots is actually free.
        const { upper, lower } = findOrderBounds(editIndex, level, char);
        const suggestion =
          maxCharsHere === 1
            ? // "0" is excluded even though it's a technically-valid character in range: suggesting
              // it collides with the SEPARATE "0 is discouraged" confirmation (below) — that one's
              // own onConfirm/onSuggest wrapper unconditionally clears whatever confirmDialog is
              // showing right after running, so a suggestion click that tries to open IT immediately
              // gets wiped out again before the user can act on it, silently dropping the edit
              // instead of applying anything. Section 4.4's own guidance ("ideally start at 1
              // rather than 0") already makes "0" a worse suggestion than the very next character
              // up, so skipping it here is no real loss.
              (validCodesInRange(upper, lower).find(
                (c) => c !== paddingChar && c !== '0' && isAllowedByCodeRestriction(c, codeRestriction),
              ) ?? null)
            : null;
        if (suggestion) {
          setConfirmDialog({
            message: `Ending codes within a code block delimited by "." at start and end must be unique. Did you mean "${suggestion}"?`,
            confirmLabel: `Use "${suggestion}"`,
            cancelLabel: 'Cancel',
            onConfirm: () => {
              updateCode(rowId, level, suggestion, options);
              focusCodeInputAtEnd(rowId, level);
            },
          });
          return;
        }
        showValidationError(
          'Ending codes within a code block delimited by "." at start and end must be unique, please change one of these codes',
        );
        return;
      }
    }

    // A multi-character column-1 value types natively, one character at a time (see the
    // onChange wiring below) — checking order against every incomplete prefix ("A", then "AB",
    // then "ABC"...) means almost every keystroke of a value that starts low would re-trigger
    // this same dialog, since a shorter or partial prefix is still "less than" a taller sibling
    // regardless of what's typed after it (James's report: had to click Override repeatedly and
    // still couldn't get the remaining letters in). Deferred until the value reaches its full
    // configured length here — the single-character case (maxCharsHere === 1) is unaffected,
    // since every value there already IS its own full length. A value the user deliberately
    // leaves shorter than the maximum is still checked, just on blur (see the code cell's
    // onBlur below) via `forceOrderCheck` instead of on every keystroke.
    // The already-checked cache only ever matters for a multi-character column-1 cell (only
    // that path can call this with an unchanged value via forceOrderCheck) — scoped to
    // maxCharsHere > 1 so a single-character cell's behaviour is exactly what it always was,
    // never short-circuited by an earlier pass of the same value.
    // James's report (2026-12-01): typing "1" into column 1 for a row whose own deepest content
    // sits further right (a genuine child, e.g. its description is in column 2) was rejected as
    // "codes should increase, lesser value is invalid" against the row ABOVE's own column-1 value
    // -- but column 1 here isn't this row's own level at all, it's an ANCESTOR column, which is
    // meant to simply repeat whatever its nearest real ancestor holds there (Insert Row's own
    // comment: "ancestor levels genuinely share the same parent and are safe to inherit, but the
    // new row's own level always needs a fresh, distinct code"). The ascending-sibling rule below
    // only makes sense for a row's OWN level -- an ancestor column, for a row whose level is
    // already known and genuinely deeper, is exempt from it entirely.
    const rowOwnLevel = levelOf(rows[editIndex]);
    const isAncestorColumnForThisRow = rowOwnLevel !== -1 && level < rowOwnLevel;

    const orderCheckKey = `${rowId}:${level}:${char}`;
    const alreadyOrderChecked = maxCharsHere > 1 && multiCharOrderCheckedRef.current.has(orderCheckKey);
    if (
      char !== '' &&
      !isPadding &&
      !isAncestorColumnForThisRow &&
      (char !== oldValue || options?.forceOrderCheck) &&
      !options?.skipOrderCheck &&
      !alreadyOrderChecked &&
      (maxCharsHere === 1 || char.length === maxCharsHere || options?.forceOrderCheck)
    ) {
      const { upper, lower } = findOrderBounds(editIndex, level, char);
      const tooLow = upper !== null && char <= upper;
      const tooHigh = lower !== null && char >= lower;
      if (tooLow || tooHigh) {
        // James's own report, hitting exactly this dialog: he'd promoted rows and no longer
        // registered that the value he typed collided with an existing sibling, so the plain
        // Override/Cancel choice left him guessing — "be useful in a case like this to suggest
        // the fix". Computing an actual valid code is only attempted for a genuine single-
        // character column (maxCharsHere === 1, i.e. every column except a multi-character
        // Column 1) — a multi-character suggestion would need to search far more combinations
        // for comparatively little benefit, since James's own case (and the overwhelming
        // majority of real columns) is single-character anyway.
        const suggestion =
          maxCharsHere === 1
            ? // "0" excluded — see the rightmost-duplicate block's own version of this same find()
              // above for why suggesting it is actively broken, not just discouraged.
              (validCodesInRange(upper, lower).find(
                (c) => c !== paddingChar && c !== '0' && isAllowedByCodeRestriction(c, codeRestriction),
              ) ?? null)
            : null;
        // Section 4.4/6.7's ascending-order rule is a hard rule everywhere else, but James
        // asked for an escape hatch here specifically — mid-restructure, a user may know a
        // "backwards" value is exactly what they want for now. Override re-runs this same
        // update bypassing only this check, not the others (charset, left-to-right, etc).
        setConfirmDialog({
          message: suggestion
            ? `Codes should increase, lesser value is invalid. Did you mean "${suggestion}"?`
            : 'Codes should increase, lesser value is invalid—Override?',
          confirmLabel: 'Override',
          defaultToCancel: true,
          suggestLabel: suggestion ? `Use "${suggestion}"` : undefined,
          onSuggest: suggestion
            ? () => {
                updateCode(rowId, level, suggestion, { ...options, skipOrderCheck: true });
                focusCodeInputAtEnd(rowId, level);
              }
            : undefined,
          onConfirm: () => {
            if (maxCharsHere > 1) multiCharOrderCheckedRef.current.add(orderCheckKey);
            updateCode(rowId, level, value, { ...options, skipOrderCheck: true });
            focusCodeInputAtEnd(rowId, level);
          },
        });
        return;
      }
      if (maxCharsHere > 1) multiCharOrderCheckedRef.current.add(orderCheckKey);
      // A forced re-check (blur, on a value left intentionally shorter than the maximum) that
      // passed cleanly, on a value that hasn't actually changed, has nothing left to do — the
      // cascade/re-apply below would just be a costly no-op re-render and an empty undo step.
      if (options?.forceOrderCheck && char === oldValue) return;
    }

    // "0" reads awkwardly in later analysis (easy to confuse with a genuine zero total, or
    // with the padding character on a taxonomy that pads with "."), so flag it — but only
    // when it isn't itself the configured padding character, in which case it's not a code
    // at all and this warning doesn't apply.
    if (char === '0' && !isPadding && char !== oldValue && !options?.skipZeroWarning) {
      setConfirmDialog({
        message: 'It is strongly recommended that you avoid using "0" as a valid code for analysis purposes.',
        confirmLabel: 'Override',
        defaultToCancel: true,
        onConfirm: () => updateCode(rowId, level, value, { ...options, skipZeroWarning: true }),
      });
      return;
    }

    // Entering a real value clears a real code sitting to the right — it was scoped to the
    // old value at this column and may no longer make sense — but leaves an existing padding
    // character alone: padding just means "no further hierarchy here", which stays true
    // regardless of what this column's own code changes to.
    function applyCode(row: TaxonomyRow): TaxonomyRow {
      const codes = row.codes.map((c, i) => {
        if (i === level) return char;
        if (i < level) return c;
        return c === paddingChar ? c : '';
      });
      return { ...row, codes };
    }

    if (isPadding) {
      onChange(padFromLevel(rows, editIndex, level, maxDescCol), `code:${level}:${rowId}`);
      return;
    }

    // The rightmost column holds each row's own distinct leaf identifier — never inherited
    // from a neighbour — so entering a real code there only ever touches the row being
    // edited; every other column keeps the existing sweep-down cascade.
    let updated: TaxonomyRow[];
    if (level === numLevels - 1) {
      updated = rows.map((row, idx) => (idx === editIndex ? applyCode(row) : row));
    } else {
      let cascadeActive = true;
      updated = rows.map((row, idx) => {
        if (idx < editIndex) return row;
        if (idx === editIndex) return applyCode(row);
        if (!cascadeActive) return row;
        // This column is only ever an INHERITED ancestor slot for a genuine descendant of the
        // edited row (its own identity living at a deeper column) — never for a sibling at the
        // exact same level, who needs its own distinct code, not a copy of the edited row's.
        // Both share the same immediate parent (the check just below), so that alone can't tell
        // them apart — James's real file turned up exactly this gap: promoting a block of rows
        // blanks their codes (by design), and typing a code for the first of them cascaded the
        // identical value into its now-blank SIBLINGS too, an outright duplicate the moment they
        // needed their own separate codes. Reaching a row at this level or shallower means the
        // edited row's own subtree has ended (row order is depth-first), so the cascade stops
        // here entirely, not just for this one row.
        if (levelOf(row) <= level) {
          cascadeActive = false;
          return row;
        }
        const rowParent = level > 0 ? (row.codes[level - 1] ?? '') : null;
        const parentValue = level > 0 ? (rows[editIndex].codes[level - 1] ?? '') : null;
        if (parentValue !== null && rowParent !== parentValue) {
          cascadeActive = false;
          return row;
        }
        const rowOwnOld = row.codes[level] ?? '';
        if (char === '') {
          // Clearing propagates only through rows that held the exact value being cleared.
          if (rowOwnOld !== oldValue) {
            cascadeActive = false;
            return row;
          }
        } else {
          // A real code sweeps through blank cells and any smaller value below it, and
          // stops at the first cell that already holds an equal or greater one.
          if (rowOwnOld !== '' && rowOwnOld >= char) {
            cascadeActive = false;
            return row;
          }
        }
        return applyCode(row);
      });
    }

    // Completing a leaf row's own code (Section 5: "the remaining Code Columns on that row
    // will auto populate with '.'") — any row that just received this real value at exactly
    // its own significant level, and has no children, gets its remaining columns padded up to
    // the deepest description written anywhere (never further — there's no code delimiter
    // "-" or otherwise deeper hierarchy for padding to mean anything past that), exactly as
    // if the user had typed the padding character into the next column themselves.
    if (char !== '' && !isPadding) {
      for (let idx = editIndex; idx < updated.length; idx++) {
        const row = updated[idx];
        if (rows[idx] === row) continue; // untouched by this edit
        if (row.codes[level] !== char) continue;
        if (levelOf(row) !== level) continue;
        if (getDescendantEndIndex(idx) > idx + 1) continue; // has children — real codes still needed
        if (level + 1 > maxDescCol) continue; // nothing deeper in use anywhere — nothing to pad
        updated = padFromLevel(updated, idx, level + 1, maxDescCol);
      }
    }

    // James's ask: only fire when this edit actually introduced a genuinely NEW distinct code
    // into the segment — not on every edit of an already-there value. Gating on "was this row's
    // own old value blank" doesn't work here: the very first code typed into a blank segment
    // sweeps that value into every other still-blank sibling too (the cascade above), so by the
    // time the user gets to the second row its "old value" already reads as that placeholder,
    // not blank, even though they haven't typed anything into it themselves yet. Comparing the
    // segment's distinct-value count before and after this edit sidesteps that entirely.
    // James's report: entering a code Audit had just jumped him to tripped this live 7+/9+
    // coaching dialog instead — updateCode returns early before the value is ever committed, so
    // the edit silently didn't register at all. His own follow-up: "for Audit ONLY more than 9
    // entries is an issue" — Audit already has its own dedicated 'oversized' check (>9,
    // codeValidation.ts) for exactly this, run fresh on every issue; this live 7+/9+ coaching is
    // for ordinary typing outside Audit and just gets in the way of an Audit-driven fix.
    if (char !== '' && !isPadding && !options?.skipItemCountWarning && !auditActive) {
      const countBefore = countSegmentCodes(editIndex, level, rows);
      const count = countSegmentCodes(editIndex, level, updated);
      // >= rather than === so a segment that already had 9+ entries (imported, or built up
      // across several earlier Overrides) keeps escalating correctly on every further addition,
      // not just the one that happens to land exactly on 9.
      if (count > countBefore && count >= 9 && codeRestriction === 'Numeric Only') {
        setConfirmDialog({
          message: 'Numeric only, no available codes, change to Alpha numeric?',
          confirmLabel: 'Yes',
          cancelLabel: 'No',
          onConfirm: () => {
            onSettingsAndRowsChange({ ...settings, codeRestriction: 'Alpha Numeric with All Alpha' }, updated);
          },
        });
        return;
      }
      // James's report: 7 is the IDEAL count (Section 6.7's "five to nine", center seven), not
      // itself the threshold — this used to fire the moment a segment reached 7, warning about
      // the exact size it's supposed to land on. Only 8+ (genuinely past ideal) should prompt.
      if (count > countBefore && count > 7) {
        setConfirmDialog({
          message:
            count >= 9
              ? `${count} entries, ideal number of entries is seven plus or minus two, seriously consider splitting this section in two`
              : `${count} entries, ideal number of entries is seven plus or minus two, consider splitting this section in two`,
          confirmLabel: 'Override',
          defaultToCancel: true,
          onConfirm: () => updateCode(rowId, level, value, { ...options, skipItemCountWarning: true }),
        });
        return;
      }
    }

    // CSV import (James's ask): a manual edit to this row's own code is the "a human has actually
    // looked at this" signal that clears its importIssue flag -- deliberately only the row being
    // typed into, not any sibling this edit's own cascade/clear-right logic above also touched
    // (they didn't get a deliberate look from the user, just a side effect of this one).
    const withFlagCleared = updated.map((row) => (row.id === rowId && row.importIssue ? { ...row, importIssue: false } : row));
    onChange(withFlagCleared, `code:${level}:${rowId}`);
  }

  function updateDescription(rowId: string, level: number, rawValue: string) {
    const editIndex = rows.findIndex((r) => r.id === rowId);
    if (editIndex === -1) return;

    // Lock Taxonomy: a protected row's own description is off-limits for the same reason as
    // its code — it may already be shown against live transactions. Mark as Delete (not a
    // direct edit) is the sanctioned way to retire one.
    if (readOnly && rows[editIndex].protected) {
      showValidationError(
        lockBlockMessage(
          'Change of existing descriptions will corrupt the long term integrity of the existing data and is therefore not allowed',
        ),
      );
      return;
    }

    // Column 1 entries are the top level of the hierarchy — virtually always structural
    // (Section 4.3) — so force ALL CAPS as the user types, matching the case toggle's own
    // convention rather than requiring a separate manual toggle for the common case. Skipped
    // entirely when this taxonomy opted into Proper Case throughout (James's ask, offered when
    // Column 1 Code Length is raised above 1) — Toggle Case remains available manually either way.
    const value = level === 0 && !properCaseOnly ? rawValue.toUpperCase() : rawValue;

    // A row has exactly one populated description column — the one matching its level
    // (Section 4.1). Typing into a second column while another already holds text would
    // leave the row with two simultaneous descriptions, which breaks that invariant, so it's
    // blocked outright; the existing entry must be cleared first.
    if (value.trim()) {
      const otherFilledLevel = rows[editIndex].descriptions.findIndex(
        (d, i) => i !== level && (d ?? '').trim(),
      );
      if (otherFilledLevel !== -1) {
        showValidationError('A row can only have one description — clear the existing entry first.');
        return;
      }
    }

    // A description can move left any number of columns, but rightward only one column
    // at a time — it can't skip a level of the hierarchy that was never established.
    const wasEmpty = !(rows[editIndex].descriptions[level] ?? '').trim();

    let prevDepth: number | null = null;
    let prevDepthIdx = -1;
    if (wasEmpty && value.trim()) {
      for (let i = editIndex - 1; i >= 0 && prevDepth === null; i--) {
        for (let j = rows[i].descriptions.length - 1; j >= 0; j--) {
          if ((rows[i].descriptions[j] ?? '').trim()) {
            prevDepth = j;
            prevDepthIdx = i;
            break;
          }
        }
      }
      if (prevDepth !== null && level > prevDepth + 1) {
        showValidationError('Descriptions must cascade no more than one column right');
        return;
      }
    }

    // A brand-new entry one level deeper than the nearest row above it turns that row into a
    // parent. If that row picked up trailing padding while it still looked like a leaf
    // (Section 5's auto-pad), that padding is now stale — it genuinely has a child, so those
    // columns need a real code, not blanket "no further hierarchy" padding.
    const newParentIdx = prevDepth !== null && level === prevDepth + 1 ? prevDepthIdx : -1;

    const updated = rows.map((row, idx) => {
      if (row.id === rowId) {
        return { ...row, descriptions: row.descriptions.map((d, i) => (i === level ? value : d)) };
      }
      if (idx === newParentIdx) {
        const codes = row.codes.map((c, i) => (i > prevDepth! && c === padValueForColumn(i) ? '' : c));
        const codesChanged = codes.some((c, i) => c !== row.codes[i]);
        // Simple Taxonomy wizard convenience (guidance-only, not a general app behaviour —
        // Section 6.2 keeps case toggling manual everywhere else): a heading that just
        // gained its first child is structural now, so switch it to ALL CAPS automatically
        // rather than leaving that as a Toggle Case the user has to remember. Skipped under
        // Proper Case throughout, same as the forced-uppercase-while-typing rule above.
        if (guidance && !properCaseOnly) {
          const descriptions = row.descriptions.map((d, i) => (i === prevDepth ? d.toUpperCase() : d));
          return { ...row, codes, descriptions };
        }
        return codesChanged ? { ...row, codes } : row;
      }
      return row;
    });

    // James's follow-up: the item-count warnings need to fire on description entry too, not
    // only once codes exist — Section 5's own workflow writes every description before any
    // code, so relying on code entry alone left the whole heading-building stage uncovered.
    // Only a genuinely new (blank -> non-blank) description changes how many siblings this
    // segment holds — marked here for the description cell's own onBlur to actually check
    // (see descItemCountPendingRef above), not checked immediately: the count that matters is
    // the segment's count once this entry is a real, finished description, not after its first
    // character.
    if (wasEmpty && value.trim() !== '') {
      descItemCountPendingRef.current.add(`${rowId}:${level}`);
    }

    // Same importIssue-clearing rule as updateCode above, for a manual edit to this row's own
    // description.
    const withFlagCleared = updated.map((row) => (row.id === rowId && row.importIssue ? { ...row, importIssue: false } : row));
    onChange(withFlagCleared, `desc:${level}:${rowId}`);
  }

  // Lock Taxonomy: several bulk operations can alter a protected row just as directly as
  // typing into it can — overwriting/blanking its code (Delete Codes, Clear Codes and Start
  // Again, Paste Codes, Promote/Demote), rewriting its description's case (Toggle Case), or
  // moving it out of its recorded position relative to its siblings (Alpha Sort, Move) — which
  // can silently break the ascending-code-order invariant even though the code value itself
  // never changes. One shared guard, with the message tailored to what's actually at risk.
  const CORRUPT_CODES_MESSAGE =
    'Change of existing codes will corrupt the long term integrity of the existing data and is therefore not allowed';
  const CORRUPT_DESCRIPTIONS_MESSAGE =
    'Change of existing descriptions will corrupt the long term integrity of the existing data and is therefore not allowed';
  const CORRUPT_ORDER_MESSAGE =
    'Reordering an existing entry protected by Lock Taxonomy could break its recorded position relative to its siblings and is therefore not allowed';
  function blockIfAnyProtected(ids: Iterable<string>, message: string = CORRUPT_CODES_MESSAGE): boolean {
    if (!readOnly) return false;
    const idSet = ids instanceof Set ? ids : new Set(ids);
    if (!rows.some((r) => idSet.has(r.id) && r.protected)) return false;
    showValidationError(lockBlockMessage(message));
    return true;
  }

  // Edits an "editable" suffix column's per-row value (Section 3-adjacent: user-defined
  // suffixes). "Constant" suffixes aren't edited in the grid at all — their value comes
  // straight from settings and is the same for every row.
  function updateSuffix(rowId: string, index: number, value: string) {
    const width = settings.suffixes[index]?.width ?? 8;
    const clamped = value.slice(0, width);
    onChange(
      rows.map((row) =>
        row.id === rowId
          ? { ...row, suffixValues: row.suffixValues.map((v, i) => (i === index ? clamped : v)) }
          : row,
      ),
      `suffix:${index}:${rowId}`,
    );
  }

  // Editable suffix values are free text, not a code, so a duplicate isn't invalid — just
  // flagged once the user leaves the cell, in case it wasn't intentional (e.g. a copy/paste
  // slip). Offers Accept (keep it), Edit (jump back in), or Cancel (revert to what it held
  // before this edit) — never silently blocks or changes the entry on its own.
  function checkSuffixDuplicate(rowId: string, index: number) {
    const value = (rows.find((r) => r.id === rowId)?.suffixValues[index] ?? '').trim();
    if (!value) return;
    const isDuplicate = rows.some((r) => r.id !== rowId && (r.suffixValues[index] ?? '').trim() === value);
    if (!isDuplicate) return;
    const original = suffixEditOriginalRef.current;
    const previousValue = original && original.rowId === rowId && original.index === index ? original.value : '';
    setSuffixDuplicateChoice({ rowId, index, previousValue });
  }

  // Enter/Up/Down move between rows in the same suffix column, matching the code/description
  // cells' own row-to-row navigation.
  function handleSuffixKeyDown(e: React.KeyboardEvent<HTMLInputElement>, index: number, rowIndex: number) {
    switch (e.key) {
      case 'Enter':
      case 'ArrowDown': {
        e.preventDefault();
        const targetRow = rows[rowIndex + 1];
        if (targetRow) document.getElementById(suffixInputId(index, targetRow.id))?.focus();
        return;
      }
      case 'ArrowUp': {
        e.preventDefault();
        const targetRow = rows[rowIndex - 1];
        if (targetRow) document.getElementById(suffixInputId(index, targetRow.id))?.focus();
        return;
      }
      default:
        return;
    }
  }

  // Right-click "Duplicate to Selected Rows" on a suffix cell — copies that cell's own value
  // into every row currently selected in the same suffix column. Meant for a "constant"-style
  // suffix that actually varies in blocks down the list (e.g. one value per quarter): overtype
  // one cell, select the block it should apply to, and duplicate it across — rather than
  // requiring the same value to be retyped into every row by hand.
  function handleDuplicateSuffixToSelection() {
    if (!contextMenu || contextMenu.kind !== 'suffix' || !selection || selection.kind !== 'suffix') return;
    const { level: index, rowId: sourceRowId } = contextMenu;
    const sourceValue = rows.find((r) => r.id === sourceRowId)?.suffixValues[index] ?? '';
    onChange(
      rows.map((row) =>
        selection.rowIds.has(row.id)
          ? { ...row, suffixValues: row.suffixValues.map((v, i) => (i === index ? sourceValue : v)) }
          : row,
      ),
    );
    setSelection(null);
    setContextMenu(null);
  }

  function createRowInheritingFrom(previous?: TaxonomyRow): TaxonomyRow {
    const newRow = createEmptyRow(numLevels, settings.suffixes);
    if (previous) {
      const prevLevel = levelOf(previous);
      // Only inherit the ANCESTOR portion of the previous row's codes — strictly shallower than
      // its own level — not the previous row's own leaf code, and not any trailing padding it
      // happens to carry (e.g. as a leaf, per Section 5's auto-pad). James's report: the new
      // row's own rightmost code column was coming through pre-filled with a copy of the row
      // above's code instead of blank, which reads as an unnoticed duplicate rather than a code
      // that still needs assigning — ancestor levels genuinely share the same parent and are
      // safe to inherit, but the new row's own level always needs a fresh, distinct code.
      newRow.codes = previous.codes.map((c, i) => (prevLevel === -1 || i < prevLevel ? c : ''));
    }
    return newRow;
  }

  function addRow() {
    if (readOnlyDueToPlanLimit) {
      showValidationError(lockBlockMessage('This taxonomy is read-only.'));
      return;
    }
    if (locked) {
      setMemoPrompt({
        message: 'This taxonomy is locked — enter a reason for adding this row (recorded on the row as a Note):',
        onConfirm: (memo) => {
          const newRow = createRowInheritingFrom(rows[rows.length - 1]);
          newRow.note = formatChangeMemo(memo);
          onChange([...rows, newRow]);
        },
      });
      return;
    }
    onChange([...rows, createRowInheritingFrom(rows[rows.length - 1])]);
  }

  // Deletes a row (Section 6.5). If it has children, warns first — they'd be deleted along
  // with it — via a confirm dialog rather than the immediate delete used for a childless row.
  function deleteRow(rowId: string) {
    const idx = rows.findIndex((r) => r.id === rowId);
    if (idx === -1) return;
    const level = levelOf(rows[idx]);
    const end = level === -1 ? idx + 1 : getDescendantEndIndex(idx);
    const hasChildren = end > idx + 1;

    // Lock Taxonomy: deleting a protected row (or a protected descendant caught up in the
    // same delete) would remove its code from history — the same integrity risk as editing
    // it. Mark as Delete is the sanctioned way to retire one instead.
    if (locked && rows.slice(idx, end).some((r) => r.protected)) {
      showValidationError(
        'This entry (or one of its children) is protected by Lock Taxonomy and cannot be deleted — use "Mark as Delete" on its description instead.',
      );
      return;
    }
    const doDelete = () => onChange(rows.filter((_, i) => i < idx || i >= end));
    if (hasChildren) {
      setConfirmDialog({
        message: 'This entry has child entries — deleting it will delete its children too. Continue?',
        onConfirm: doDelete,
      });
    } else {
      doDelete();
    }
  }

  // Deletes every row in a multi-row selection at once (James's ask): "Delete Row" from the
  // right-click menu used to only ever remove the single row actually clicked, silently
  // ignoring the rest of an active drag/shift-click selection. Each selected row's own
  // descendant subtree comes along too, exactly like a single-row delete already does — the
  // confirm message says so whenever that pulls in more rows than were actually highlighted.
  function deleteMultipleRows(rowIds: Set<string>) {
    const selectedIndices = rows.map((r, i) => (rowIds.has(r.id) ? i : -1)).filter((i) => i !== -1);
    if (selectedIndices.length === 0) return;

    const toRemove = new Set<number>();
    for (const idx of selectedIndices) {
      const level = levelOf(rows[idx]);
      const end = level === -1 ? idx + 1 : getDescendantEndIndex(idx);
      for (let i = idx; i < end; i++) toRemove.add(i);
    }

    if (locked && [...toRemove].some((i) => rows[i].protected)) {
      showValidationError(
        'One or more of these entries (or their children) is protected by Lock Taxonomy and cannot be deleted — use "Mark as Delete" on its description instead.',
      );
      return;
    }

    const extraCount = toRemove.size - selectedIndices.length;
    const message =
      extraCount > 0
        ? `Delete ${selectedIndices.length} rows? Their children will be deleted too (${toRemove.size} rows in total).`
        : `Delete ${selectedIndices.length} rows?`;
    setConfirmDialog({
      message,
      onConfirm: () => {
        onChange(rows.filter((_, i) => !toRemove.has(i)));
        setSelection(null);
      },
    });
  }

  // How many rows "Insert Row Above/Below" would add for the current context menu: more
  // than one when the row it was opened on is part of a multi-row drag/shift-click
  // selection — dragging down a column to highlight a range is how many rows to insert.
  function pendingInsertCount(): number {
    if (!contextMenu) return 1;
    if (selection && selection.rowIds.has(contextMenu.rowId) && selection.rowIds.size > 1) {
      return selection.rowIds.size;
    }
    return 1;
  }

  // Right-click "Insert Row(s) Above" / "Insert Row(s) Below" (Section 6.5) — one or more
  // blank new entries. For a single row, relative to whichever row the context menu was
  // opened on; for a multi-row drag/shift-click selection, both Above and Below are relative
  // to the TOP row of the selected range, not wherever within it was right-clicked — James
  // found "Below" landing after the whole range's bottom meant a range starting at row 1 could
  // never get new rows placed immediately under row 1 itself.
  function handleInsertRow(position: 'above' | 'below') {
    if (!contextMenu) return;
    const count = pendingInsertCount();
    // Stage D3: checked here rather than in performInsertRow itself -- every other row-adding
    // path (paste, CSV import, Promote/Demote splitting a row into children) already has its own
    // natural place to grow row count, but right-click Insert Row is the one genuinely open-ended
    // "just keep adding more" action, so it's the one place this needs an explicit ceiling.
    if (maxRows != null && rows.length + count > maxRows) {
      setContextMenu(null);
      showValidationError(
        rows.length > maxRows
          ? `This taxonomy already has ${rows.length} rows, over your current plan's limit of ${maxRows}. Upgrade to add more.`
          : `Your current plan allows up to ${maxRows} rows. Upgrade for more.`,
      );
      return;
    }
    let idx: number;
    if (count > 1 && selection) {
      const selectedIndices = rows
        .map((r, i) => (selection.rowIds.has(r.id) ? i : -1))
        .filter((i) => i !== -1);
      idx = Math.min(...selectedIndices);
    } else {
      idx = rows.findIndex((r) => r.id === contextMenu.rowId);
    }
    if (idx === -1) return;
    // James's report (2026-10-22): inserting beside a row that has codes typed in but no
    // description yet (levelOf -- deliberately description-driven everywhere in this codebase,
    // see its own comment below) returns -1 for it, which used to fall back to column 1
    // regardless of which column was actually right-clicked. For Insert Row above/below that
    // same blank row, that meant comparing the row's own level-1 code to ITSELF (both "above"
    // and "below" resolved to the one row) and reporting a false "no gap" — contextMenu.level,
    // the column genuinely right-clicked, is the correct fallback instead of a hardcoded 0.
    const rowLevel = levelOf(rows[idx]);
    const refLevel = rowLevel === -1 ? contextMenu.level : rowLevel;
    const insertAt = position === 'above' ? idx : idx + 1;

    // If the rows that would end up either side of the new gap already have ASCII-adjacent codes
    // at this level (e.g. "1" then "2", nothing able to fit between them), there's no obvious
    // code left for the new row without recoding a neighbour too — worth flagging before creating
    // a row that starts out in exactly that spot.
    //
    // James's report (2026-12-01): checking only the IMMEDIATELY adjacent row missed a real,
    // live-tested case — insert one blank row between codes "3" and "5" (fine, "4" fits), then
    // insert a SECOND blank row right next to the first, still-uncoded one. That second insert's
    // immediate neighbour is itself blank, so the old check saw "no real neighbour here" and
    // skipped the gap check entirely — silently creating a second row in a gap that can only ever
    // hold one new code between "3" and "5". Fixed by scanning past any already-blank (or not-
    // yet-leveled) rows at this exact level to find the nearest row that actually HAS a code,
    // in each direction, and counting every blank row crossed along the way — those all still
    // need a code squeezed into the very same gap. A deeper DESCENDANT of a sibling (its own level
    // is deeper than refLevel) doesn't carry its own distinct code at refLevel at all, so it's
    // skipped over without counting or stopping the scan; a SHALLOWER row (a different parent's
    // own heading) means the sibling group has ended, so the scan stops there with no bound on
    // that side at all, same as if nothing existed there before this fix.
    function scanForBoundingCode(startIdx: number, step: 1 | -1): { code: string | null; blankCount: number } {
      let blankCount = 0;
      for (let i = startIdx; i >= 0 && i < rows.length; i += step) {
        const rowLvl = levelOf(rows[i]);
        if (rowLvl !== -1 && rowLvl < refLevel) return { code: null, blankCount };
        if (rowLvl !== -1 && rowLvl > refLevel) continue;
        // James's report (2026-10-14): inserting below a row coded "1", where the next row is a
        // shallower heading with nothing of its own at this level (padded with "." rather than a
        // real code), was wrongly treated as "1" and "." being adjacent real neighbours with no
        // room between them — blocking 2-9 from ever being used. The padding character means "no
        // code here at all", not a real value to leave room around, so it's normalized to '' (no
        // neighbour) here, same as a genuinely blank cell.
        const raw = rows[i].codes[refLevel];
        const normalized = raw === paddingChar ? '' : (raw ?? '');
        if (normalized !== '') return { code: normalized, blankCount };
        blankCount++;
      }
      return { code: null, blankCount };
    }
    const aboveScan = scanForBoundingCode(insertAt - 1, -1);
    const belowScan = scanForBoundingCode(insertAt, 1);
    const aboveCode = aboveScan.code ?? '';
    const belowCode = belowScan.code ?? '';
    const hasNeighboursBothWays = aboveScan.code !== null && belowScan.code !== null;
    // Every already-blank row crossed while scanning in either direction will ALSO need a code
    // squeezed into this exact same gap, same as the `count` new ones about to be inserted now.
    const neededCount = aboveScan.blankCount + count + belowScan.blankCount;

    // James's ask (2026-10-14): once locked, adding a row (the one structural change still
    // possible) needs a mandatory reason first — see memoPrompt's own comment above.
    const doInsert = () => {
      if (readOnlyDueToPlanLimit) {
        // A plan's size cap can't be reasoned around the way a genuine Lock Taxonomy's
        // integrity rule can -- no "enter a reason" prompt here, just a hard block.
        showValidationError(lockBlockMessage('This taxonomy is read-only.'));
        return;
      }
      if (locked) {
        setMemoPrompt({
          message:
            count > 1
              ? `This taxonomy is locked — enter a reason for adding these ${count} rows (recorded on each new row as a Note):`
              : 'This taxonomy is locked — enter a reason for adding this row (recorded on the row as a Note):',
          onConfirm: (memo) => performInsertRow(insertAt, count, refLevel, memo),
        });
      } else {
        performInsertRow(insertAt, count, refLevel);
      }
    };

    // Both gap checks below are single-character-only: they can't reliably tell whether a real
    // multi-character column-1 value (e.g. "AA" vs "AB") leaves room for something between it
    // and its neighbour, so they're skipped entirely once either neighbour is more than one
    // character — never a false hard block for Lock Taxonomy, never a false soft nag either.
    const bothSingleChar = aboveCode.length <= 1 && belowCode.length <= 1;

    // How many of `neededCount` were ALREADY sitting blank in this gap before this insert, versus
    // the `count` new ones about to join them — only used to word the message accurately; the
    // gap check itself always runs against the combined `neededCount`.
    const existingBlanks = aboveScan.blankCount + belowScan.blankCount;

    // Lock Taxonomy: once locked, a new row can only go where a real code actually fits
    // between its two neighbours (e.g. "1"/"3" has room for "2"; "1"/"2" doesn't) — otherwise
    // it would force recoding an existing, possibly-protected neighbour, which locking exists
    // to prevent. Unlike the soft warning below, this is a hard block with no override.
    if (
      locked &&
      hasNeighboursBothWays &&
      bothSingleChar &&
      !hasCodeGap(aboveCode, belowCode, codeRestriction, paddingChar, neededCount)
    ) {
      setContextMenu(null);
      showValidationError(
        existingBlanks > 0
          ? `There isn't room between "${aboveCode}" and "${belowCode}" at this level for ${neededCount} rows needing a code here (${existingBlanks} already waiting, plus ${count} new) while the taxonomy is locked — recoding an existing entry is not allowed.`
          : count > 1
            ? `There isn't room for ${count} new codes between "${aboveCode}" and "${belowCode}" at this level — inserting that many entries here would require renumbering an existing entry while the taxonomy is locked, which is not allowed.`
            : `There is no available code between "${aboveCode}" and "${belowCode}" at this level — inserting a new entry here would require renumbering an existing entry while the taxonomy is locked, which is not allowed.`,
      );
      return;
    }

    // James's report (2026-10-14): this used to just check the two neighbours' codes were
    // ASCII-adjacent (e.g. "1"/"2"), regardless of how many rows were actually being inserted —
    // so a gap of exactly 1 ("1"/"3", room for a single "2") raised no warning at all when
    // inserting 3 rows at once, even though 2 of the 3 would have nowhere valid to go. Reusing
    // the same count-aware hasCodeGap the hard block above already uses fixes that.
    //
    // James's report (2026-12-01): and the count-aware check itself still missed a real case —
    // see scanForBoundingCode's own comment above — fixed by checking against `neededCount`
    // (new rows AND any already-blank ones sharing the same gap), not just `count`.
    const noGap =
      hasNeighboursBothWays &&
      bothSingleChar &&
      !hasCodeGap(aboveCode, belowCode, codeRestriction, paddingChar, neededCount);
    if (noGap) {
      setContextMenu(null);
      setConfirmDialog({
        message:
          neededCount <= 1
            ? 'There is no gap in the codes to insert this row'
            : existingBlanks > 0
              ? `There isn't a code gap wide enough between "${aboveCode}" and "${belowCode}" at this level for ${neededCount} rows needing a code here (${existingBlanks} already waiting, plus ${count} new) — at least one will need recoding.`
              : `There isn't a code gap wide enough for ${count} new rows between "${aboveCode}" and "${belowCode}" at this level — at least one will need recoding.`,
        confirmLabel: 'Insert Anyway',
        defaultToCancel: true,
        onConfirm: doInsert,
      });
    } else {
      doInsert();
    }
  }

  function performInsertRow(insertAt: number, count: number, refLevel: number, memo?: string) {
    // Each new row's codes are duplicated from whichever row ends up directly above it —
    // the same "inherit, then recode manually" convention Add Row already uses — rather
    // than left blank; only the descriptions start empty.
    let previous = insertAt > 0 ? rows[insertAt - 1] : undefined;
    const newRows: TaxonomyRow[] = [];
    for (let i = 0; i < count; i++) {
      const newRow = createRowInheritingFrom(previous);
      if (memo) newRow.note = formatChangeMemo(memo);
      newRows.push(newRow);
      previous = newRow;
    }
    onChange([...rows.slice(0, insertAt), ...newRows, ...rows.slice(insertAt)]);
    setSelection(null);
    setContextMenu(null);
    requestAnimationFrame(() => {
      document.getElementById(descInputId(refLevel, newRows[0].id))?.focus();
    });
  }

  function handleDeleteRowFromMenu() {
    if (!contextMenu) return;
    const rowId = contextMenu.rowId;
    setContextMenu(null);
    if (selection && selection.rowIds.has(rowId) && selection.rowIds.size > 1) {
      deleteMultipleRows(selection.rowIds);
      return;
    }
    deleteRow(rowId);
  }

  function focusCell(kind: CellKind, level: number, rowIndex: number) {
    if (level < 0 || level >= numLevels) return;
    const row = rows[rowIndex];
    if (!row) return;
    const id = kind === 'code' ? codeInputId(level, row.id) : descInputId(level, row.id);
    document.getElementById(id)?.focus();
  }

  function handleCellKeyDown(
    e: React.KeyboardEvent<HTMLInputElement>,
    kind: CellKind,
    level: number,
    rowIndex: number,
  ) {
    // Code cells handle every printable keystroke here directly, rather than letting the
    // browser insert it natively and relying on onChange: a maxLength=1 field that's
    // already focused (no fresh focus event, so nothing gets selected) silently blocks a
    // second character at the native level, and separately, retyping the exact character
    // already there (e.g. re-cascading "." padding) never fires a change event because the
    // value doesn't change. Handling the key ourselves sidesteps both. A genuinely
    // multi-character column-1 cell (column1CodeLength > 1) is the one exception — it needs
    // real native typing (accumulating characters, backspace, cursor position, select-on-focus
    // replacing on the first keystroke), so it's left to the input's own onChange instead.
    if (kind === 'code' && level === 0 && column1CodeLength > 1) {
      // fall through to native handling below
    } else if (kind === 'code' && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      const row = rows[rowIndex];
      if (row) {
        const typedChar = e.key;
        updateCode(row.id, level, typedChar);
        // In the rightmost column, move straight down to the next row after a successful
        // entry — it's filled one leaf code after another, so this matches the same rhythm
        // as typing down a description column. Only advances if the value actually took (not
        // rejected, and not left pending behind a confirm-override dialog).
        if (level === numLevels - 1) {
          requestAnimationFrame(() => {
            const input = document.getElementById(codeInputId(level, row.id)) as HTMLInputElement | null;
            if (input && input.value === typedChar) focusCell('code', level, rowIndex + 1);
          });
        }
      }
      return;
    }

    // Excel-style Ctrl+Up/Ctrl+Down: jump to the next row that actually has a value in this
    // same description column, skipping over the (usually many) blank ones in between, rather
    // than moving one row at a time.
    if ((e.ctrlKey || e.metaKey) && (e.key === 'ArrowDown' || e.key === 'ArrowUp') && kind === 'desc') {
      e.preventDefault();
      const dir = e.key === 'ArrowDown' ? 1 : -1;
      let i = rowIndex + dir;
      while (i >= 0 && i < rows.length && !(rows[i].descriptions[level] ?? '').trim()) {
        i += dir;
      }
      // James's report: a column with NO non-blank cell anywhere (a genuinely unused level)
      // read as "Ctrl+Up/Down doesn't work" -- the loop above ran off the end without ever
      // finding one, so focus never moved at all. Excel's own behaviour when there's nothing
      // to land on is to jump to the edge of the sheet instead of doing nothing -- same here:
      // land on the top/bottom row rather than silently refusing to move.
      const target = i < 0 ? 0 : i >= rows.length ? rows.length - 1 : i;
      if (target !== rowIndex) focusCell('desc', level, target);
      return;
    }

    switch (e.key) {
      case 'Enter': {
        e.preventDefault();
        const isLastRow = rowIndex === rows.length - 1;
        if (kind === 'desc' && isLastRow) {
          const newRow = createRowInheritingFrom(rows[rowIndex]);
          onChange([...rows, newRow]);
          requestAnimationFrame(() => {
            document.getElementById(descInputId(level, newRow.id))?.focus();
          });
          return;
        }
        focusCell(kind, level, rowIndex + 1);
        return;
      }
      case 'ArrowDown': {
        e.preventDefault();
        const isLastRow = rowIndex === rows.length - 1;
        // The "Add Row on Down Arrow" toggle inserts a new row right here regardless of
        // position, not just at the very bottom — the same insertion Enter already does at
        // the last row, just available everywhere while the toggle is on.
        if (kind === 'desc' && (isLastRow || addRowOnDownArrow)) {
          const newRow = createRowInheritingFrom(rows[rowIndex]);
          const insertAt = rowIndex + 1;
          onChange([...rows.slice(0, insertAt), newRow, ...rows.slice(insertAt)]);
          requestAnimationFrame(() => {
            document.getElementById(descInputId(level, newRow.id))?.focus();
          });
          return;
        }
        focusCell(kind, level, rowIndex + 1);
        return;
      }
      case 'ArrowUp':
        e.preventDefault();
        focusCell(kind, level, rowIndex - 1);
        return;
      case 'ArrowLeft':
        // Code cells (always exactly one character) exit to the adjacent cell unconditionally
        // — there's no meaningful text caret to move within a single character. Description
        // cells, though, behave like Excel: the arrow key moves the text caret within the
        // field while there's still somewhere for it to go, and only exits to the adjacent
        // cell once the caret is already sitting at that edge of the text (this is exactly
        // what makes F2 followed by Left actually resume editing, instead of immediately
        // hopping to the previous cell). Off the left edge of the description block (column
        // 1), wrap onto the rightmost code column of the same row rather than doing nothing.
        if (kind === 'desc') {
          const input = e.currentTarget;
          if (input.selectionStart !== 0 || input.selectionEnd !== 0) return;
        }
        e.preventDefault();
        if (kind === 'desc' && level === 0) {
          focusCell('code', numLevels - 1, rowIndex);
        } else {
          focusCell(kind, level - 1, rowIndex);
        }
        return;
      case 'ArrowRight':
        // Mirrors ArrowLeft above: only exits the cell once the caret is at the end of the
        // text. Off the right edge of the code block (its last column), wrap onto description
        // column 1 of the same row, mirroring the left-edge wrap above.
        if (kind === 'desc') {
          const input = e.currentTarget;
          const end = input.value.length;
          if (input.selectionStart !== end || input.selectionEnd !== end) return;
        }
        e.preventDefault();
        if (kind === 'code' && level === numLevels - 1) {
          focusCell('desc', 0, rowIndex);
        } else {
          focusCell(kind, level + 1, rowIndex);
        }
        return;
      case 'F2':
        // Excel-style: F2 puts the field into edit mode with the cursor at the end of its
        // existing text, rather than wherever the browser's own focus handling left it.
        if (kind === 'desc') {
          e.preventDefault();
          const input = e.currentTarget;
          const end = input.value.length;
          input.setSelectionRange(end, end);
        }
        return;
      case 'Delete':
        // Excel-style: Delete clears an entire cell's content outright, rather than removing
        // just the character to the right of the cursor.
        if (kind === 'desc') {
          e.preventDefault();
          const row = rows[rowIndex];
          if (row) updateDescription(row.id, level, '');
        } else if (kind === 'code') {
          // James's report (2026-11-23): ctrl-clicking several code cells into one highlighted
          // selection, then pressing Delete, only ever cleared the one cell that happened to
          // hold keyboard focus — DOM focus can only ever be in one <input> at a time, so native
          // per-input deletion could never reach the rest of the selection, forcing them to be
          // cleared one at a time. Mirrors handleDeleteCodes' own cascade (this column and every
          // column after it, same as the right-click "Delete Codes" menu item) across every row
          // in the selection when the focused cell is actually part of one, falling back to just
          // this one cell otherwise -- so a single, unselected Delete still works exactly as
          // before.
          e.preventDefault();
          const row = rows[rowIndex];
          if (!row) return;
          const rowIds =
            selection && selection.kind === 'code' && selection.rowIds.size > 1 && selection.rowIds.has(row.id)
              ? selection.rowIds
              : new Set([row.id]);
          if (blockIfAnyProtected(rowIds)) return;
          onChange(rows.map((r) => (rowIds.has(r.id) ? { ...r, codes: r.codes.map((c, i) => (i >= level ? '' : c)) } : r)));
        }
        return;
      default:
        return;
    }
  }

  // Shift-click extends a contiguous range from the anchor; ctrl/cmd-click toggles one row
  // in or out; a plain click starts a fresh single-cell selection (and arms drag-select, so
  // dragging down the column extends it the same way shift-click would). Shared by code and
  // description cells. A code selection can also span several columns — shift-clicking or
  // dragging into a different column extends a rectangular block, so codes can be replicated
  // across more than one column at once — but a description selection always stays within
  // its own column, since Toggle Case/Promote/Demote/Move are inherently single-column.
  function handleCellMouseDown(kind: CellKind, rowId: string, level: number, e: React.MouseEvent) {
    if (e.button !== 0) return; // right/middle click: leave selection to handleCellContextMenu
    if (moveMode) {
      if (moveMode.rowIds.has(rowId)) {
        showValidationError('Cannot move an entry into itself or its own children.');
        return;
      }
      setMoveTarget({ rowId });
      return;
    }
    if (copyMode) {
      if (copyMode.rowIds.has(rowId)) {
        showValidationError('Choose a position outside the copied rows.');
        return;
      }
      setCopyTarget({ rowId });
      return;
    }
    if (e.shiftKey && selection && anchorRowId && anchorLevel !== null) {
      const ids = rows.map((r) => r.id);
      const anchorIdx = ids.indexOf(anchorRowId);
      const clickIdx = ids.indexOf(rowId);
      const [start, end] = anchorIdx < clickIdx ? [anchorIdx, clickIdx] : [clickIdx, anchorIdx];
      const rowIds = new Set(ids.slice(start, end + 1));
      // Shift-clicking into a *different* cell kind than the selection started in (e.g. from
      // a code cell across to a description cell, per item 3's "top-left code cell to
      // bottom-right description cell") switches into "every column highlights" mode for
      // these rows — sticky for the rest of this selection, even if a later shift-click in
      // the same gesture lands back on the original kind.
      if (selection.allColumns || kind !== selection.kind) {
        setSelection({ ...selection, rowIds, allColumns: true });
      } else if (kind === 'code') {
        const [colStart, colEnd] = anchorLevel <= level ? [anchorLevel, level] : [level, anchorLevel];
        setSelection({ kind, level: colStart, levelEnd: colEnd, rowIds });
      } else {
        setSelection({ kind, level: anchorLevel, rowIds });
      }
      return;
    }
    if (
      (e.ctrlKey || e.metaKey) &&
      selection &&
      selection.kind === kind &&
      selection.level === level &&
      !selection.levelEnd
    ) {
      const rowIds = new Set(selection.rowIds);
      if (rowIds.has(rowId)) rowIds.delete(rowId);
      else rowIds.add(rowId);
      setSelection({ kind, level, rowIds });
      return;
    }
    setSelection({ kind, level, rowIds: new Set([rowId]) });
    setAnchorRowId(rowId);
    setAnchorLevel(level);
    isDraggingRef.current = true;
  }

  // Extends the selection to include (rowId, level) while a click-and-drag is in progress
  // (Section 6.5's "drag cursor down column to highlight range"), matching shift-click's
  // range-from-anchor behaviour — including, for code cells, dragging sideways into a
  // rectangular multi-column block. Dragging into a *different* cell kind than the drag
  // started in (e.g. from a code cell across to a description cell — item 3's "top-left code
  // cell to bottom-right description cell") switches into "every column highlights" mode for
  // these rows, same as the shift-click equivalent above — sticky for the rest of the drag.
  function extendDragSelection(kind: CellKind, rowId: string, level: number) {
    if (!selection || anchorRowId === null || anchorLevel === null) return;
    const ids = rows.map((r) => r.id);
    const anchorIdx = ids.indexOf(anchorRowId);
    const hoverIdx = ids.indexOf(rowId);
    if (anchorIdx === -1 || hoverIdx === -1) return;
    const [start, end] = anchorIdx < hoverIdx ? [anchorIdx, hoverIdx] : [hoverIdx, anchorIdx];
    const rowIds = new Set(ids.slice(start, end + 1));
    if (selection.allColumns || kind !== selection.kind) {
      setSelection({ ...selection, rowIds, allColumns: true });
    } else if (kind === 'code') {
      const [colStart, colEnd] = anchorLevel <= level ? [anchorLevel, level] : [level, anchorLevel];
      setSelection({ kind, level: colStart, levelEnd: colEnd, rowIds });
    } else {
      setSelection({ kind, level: anchorLevel, rowIds });
    }
  }

  function handleCellMouseEnter(kind: CellKind, rowId: string, level: number) {
    if (!isDraggingRef.current || moveMode || copyMode) return;
    extendDragSelection(kind, rowId, level);
  }

  function handleDelimiterContextMenu(e: React.MouseEvent) {
    e.preventDefault();
    setDelimNotice({ x: e.clientX, y: e.clientY });
  }

  function handleCellContextMenu(kind: CellKind, rowId: string, level: number, e: React.MouseEvent) {
    e.preventDefault();
    // James's ask: a read-only-due-to-plan-limit taxonomy blocks the right-click menu entirely --
    // unlike a genuine Lock Taxonomy (where right-click still opens a restricted menu, since some
    // actions, like adding a row with a reason, remain legitimately possible), nothing here is
    // ever legitimately possible, so there's no menu worth opening at all.
    if (readOnlyDueToPlanLimit) {
      showValidationError(lockBlockMessage('This taxonomy is read-only.'));
      return;
    }
    // Right-clicking a cell of the *same* kind as the current selection still needs to fall
    // within its highlighted column(s) to count as "in range" (so right-clicking outside a
    // deliberately narrow code-column block doesn't silently widen it). An "every column
    // highlights" selection (item 3's cross-kind row range) has no column bound to check
    // against, so row membership alone keeps it — every action still targets whichever column
    // was actually clicked, via contextMenu.level, not the selection's own.
    const inRange =
      selection &&
      selection.rowIds.has(rowId) &&
      (selection.allColumns ||
        (selection.kind === kind && level >= selection.level && level <= (selection.levelEnd ?? selection.level)));
    if (!inRange) {
      setSelection({ kind, level, rowIds: new Set([rowId]) });
      setAnchorRowId(rowId);
      setAnchorLevel(level);
    }
    setContextMenu({ kind, x: e.clientX, y: e.clientY, level, rowId });
  }

  function handleToggleCase() {
    if (!contextMenu || contextMenu.kind !== 'desc' || !selection) return;
    const { level } = contextMenu;
    setContextMenu(null);
    if (blockIfAnyProtected(selection.rowIds, CORRUPT_DESCRIPTIONS_MESSAGE)) return;
    onChange(
      rows.map((row) =>
        selection.rowIds.has(row.id)
          ? {
              ...row,
              descriptions: row.descriptions.map((d, i) => (i === level ? toggleCase(d, customAbbreviations) : d)),
            }
          : row,
      ),
    );
    setContextMenu(null);
  }

  // Section 6.9: opens the note editor for the right-clicked row specifically — unlike Toggle
  // Case, a note is a single-row concept (one text value can't sensibly apply to a whole
  // selection), so this always targets contextMenu.rowId, not the broader `selection`. Not
  // gated behind Lock Taxonomy's protected-row checks, matching the existing, deliberate
  // precedent for suffix values (PROGRESS.md's Lock Taxonomy notes): only code/description were
  // ever named as protected.
  function handleOpenNoteEditor() {
    if (!contextMenu || contextMenu.kind !== 'desc') return;
    const rowId = contextMenu.rowId;
    setNoteEditDraft(rows.find((r) => r.id === rowId)?.note ?? '');
    setNoteEditRowId(rowId);
    setContextMenu(null);
  }

  function handleSaveNote() {
    if (!noteEditRowId) return;
    const trimmed = noteEditDraft.trim();
    onChange(rows.map((row) => (row.id === noteEditRowId ? { ...row, note: trimmed } : row)));
    setNoteEditRowId(null);
  }

  function handleDeleteNote() {
    if (!noteEditRowId) return;
    onChange(rows.map((row) => (row.id === noteEditRowId ? { ...row, note: '' } : row)));
    setNoteEditRowId(null);
  }

  // Description right-click "Find…" — opens the search box; the actual search runs in
  // runFind() once a query is submitted. James's report: jumping straight to the next match
  // without ever showing the dialog again (an earlier attempt at "progressive" find) left him no
  // way to see or change what he was searching for. Always reopens the dialog instead, pre-filled
  // with the last query (not cleared) — submitting it unchanged continues to the next match
  // (see runFind), typing something different starts a fresh search.
  function handleOpenFind() {
    setContextMenu(null);
    setShowFindDialog(true);
  }

  function jumpToFindMatch(match: { rowId: string; level: number }) {
    // A single rAF here used to land one row off the real match — the "Match X of Y" banner
    // (which mounts in the same update as the jump) hadn't finished settling into the layout
    // yet, so scrollIntoView measured against a stale position. Waiting two frames (the same
    // fix used for the Auto Code overflow dialog's focus jump) lets that settle first.
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        const input = document.getElementById(descInputId(match.level, match.rowId)) as HTMLInputElement | null;
        if (!input) return;
        input.scrollIntoView({ block: 'center' });
        // A match near the very top of the taxonomy can get clamped against the top of the page
        // (there's nothing above it left to scroll past), landing it under the app's sticky header
        // bar and the grid's own frozen column-number rows instead of truly centered.
        nudgeBelowStickyObstructions(input);
        input.focus();
        input.select();
      });
    });
  }

  // Plain case-insensitive in-string search across every description cell, every row and
  // level, in on-screen order — not scoped to the row that was right-clicked, since "find"
  // means searching the whole taxonomy, not just one entry. Submitting the SAME query as the
  // currently-active search (James's ask: a pop-up each time, to either continue on this word or
  // change it) advances to the next match instead of restarting from the first — exactly what
  // the persistent "Match X of Y … Next" banner's own button does, just reachable from the
  // right-click menu too, without retyping the term.
  function runFind() {
    const query = findQuery.trim();
    if (!query) {
      setShowFindDialog(false);
      return;
    }
    if (findResults && query === findResults.query) {
      setShowFindDialog(false);
      findNext();
      return;
    }
    const needle = query.toLowerCase();
    const matches: Array<{ rowId: string; level: number }> = [];
    rows.forEach((row) => {
      row.descriptions.forEach((desc, level) => {
        if ((desc ?? '').toLowerCase().includes(needle)) matches.push({ rowId: row.id, level });
      });
    });
    setShowFindDialog(false);
    if (matches.length === 0) {
      showValidationError(`No matches found for "${query}".`);
      return;
    }
    setFindResults({ query, matches, index: 0 });
    jumpToFindMatch(matches[0]);
  }

  function findNext() {
    if (!findResults) return;
    const index = (findResults.index + 1) % findResults.matches.length;
    setFindResults({ ...findResults, index });
    jumpToFindMatch(findResults.matches[index]);
  }

  function jumpToCodeCell(level: number, rowId: string) {
    requestAnimationFrame(() => {
      const input = document.getElementById(codeInputId(level, rowId)) as HTMLInputElement | null;
      if (!input) return;
      input.scrollIntoView({ block: 'center' });
      nudgeBelowStickyObstructions(input);
      input.focus();
      input.select();
    });
  }

  // Right-click "Go to Top" / "Go to End" — jump straight to the first or last row's code cell
  // in the same column that was right-clicked, no prompt needed.
  function handleGoToTop() {
    if (!contextMenu || contextMenu.kind !== 'code' || rows.length === 0) return;
    const level = contextMenu.level;
    setContextMenu(null);
    jumpToCodeCell(level, rows[0].id);
  }

  function handleGoToEnd() {
    if (!contextMenu || contextMenu.kind !== 'code' || rows.length === 0) return;
    const level = contextMenu.level;
    setContextMenu(null);
    jumpToCodeCell(level, rows[rows.length - 1].id);
  }

  // Right-click "Go to Line…" / "Go to Code…" — opens the small prompt; runGoTo() below does
  // the actual jump once a value is submitted. The row right-clicked (if any) is captured now,
  // since contextMenu is cleared the moment the dialog opens.
  function handleOpenGoToLine() {
    if (!contextMenu || contextMenu.kind !== 'code') return;
    const level = contextMenu.level;
    const fromIndex = rows.findIndex((r) => r.id === contextMenu.rowId);
    setGoToInput('');
    setGoToPrompt({ mode: 'line', level, fromIndex });
    setContextMenu(null);
  }

  function handleOpenGoToCode() {
    if (!contextMenu || contextMenu.kind !== 'code') return;
    const level = contextMenu.level;
    const fromIndex = rows.findIndex((r) => r.id === contextMenu.rowId);
    setGoToInput('');
    setGoToPrompt({ mode: 'code', level, fromIndex });
    setContextMenu(null);
  }

  function runGoTo() {
    if (!goToPrompt) return;
    const { mode, level, fromIndex } = goToPrompt;
    const query = goToInput.trim();
    if (!query) {
      setGoToPrompt(null);
      return;
    }
    if (mode === 'line') {
      const n = Number(query);
      if (!Number.isInteger(n) || n < 1 || n > rows.length) {
        showValidationError(`Enter a row number between 1 and ${rows.length}.`);
        return;
      }
      setGoToPrompt(null);
      jumpToCodeCell(level, rows[n - 1].id);
      return;
    }
    // "Go to Code": searches forward from the row the menu was opened on (or the top, if that
    // row's gone) and wraps around, so repeating the same search steps through every row that
    // shares this code — the same "Next" behaviour Find already gives on the description side.
    const needle = query.toLowerCase();
    const start = fromIndex === -1 ? 0 : fromIndex;
    let matchIndex = -1;
    for (let offset = 1; offset <= rows.length; offset++) {
      const idx = (start + offset) % rows.length;
      if ((rows[idx].codes[level] ?? '').toLowerCase() === needle) {
        matchIndex = idx;
        break;
      }
    }
    if (matchIndex === -1) {
      showValidationError(`No row found with code "${query}" in this column.`);
      return;
    }
    setGoToPrompt(null);
    jumpToCodeCell(level, rows[matchIndex].id);
  }

  // Lock Taxonomy: the sanctioned way to retire a protected row, since it can no longer be
  // edited or deleted directly (Section-equivalent: preserves the historical code/description
  // instead of erasing it). Prefixes the description with "XXX " rather than replacing it, so
  // the original wording — and the row's place in the sequence — stays visible. Works even on
  // an unprotected row (harmless, just not required there); a description already marked is
  // left alone rather than getting a second "XXX ".
  function performMarkAsDelete(level: number, rowIds: Set<string>, memo?: string) {
    const prefix = 'XXX ';
    onChange(
      rows.map((row) =>
        rowIds.has(row.id)
          ? {
              ...row,
              descriptions: row.descriptions.map((d, i) =>
                i === level && d && !d.startsWith(prefix) ? `${prefix}${d}` : d,
              ),
              note: memo ? appendChangeMemo(row.note, memo) : row.note,
            }
          : row,
      ),
    );
    setContextMenu(null);
  }

  // James's ask (2026-10-14): once locked, Mark as Delete — the other structural change still
  // possible — also needs a mandatory reason first, same as adding a row.
  function handleMarkAsDelete() {
    if (!contextMenu || contextMenu.kind !== 'desc' || !selection) return;
    const { level } = contextMenu;
    const rowIds = selection.rowIds;
    if (readOnlyDueToPlanLimit) {
      setContextMenu(null);
      showValidationError(lockBlockMessage('This taxonomy is read-only.'));
      return;
    }
    if (locked) {
      setContextMenu(null);
      setMemoPrompt({
        message:
          rowIds.size > 1
            ? `This taxonomy is locked — enter a reason for marking these ${rowIds.size} entries as deleted (recorded on each as a Note):`
            : 'This taxonomy is locked — enter a reason for marking this entry as deleted (recorded on the row as a Note):',
        onConfirm: (memo) => performMarkAsDelete(level, rowIds, memo),
      });
      return;
    }
    performMarkAsDelete(level, rowIds);
  }

  // Clears every selected code cell in this column, and blanks each affected row's deeper
  // codes too, per the same rule as any other code change (Section 4.4/6.3).
  function handleDeleteCodes() {
    if (!contextMenu || contextMenu.kind !== 'code' || !selection) return;
    const { level } = contextMenu;
    if (blockIfAnyProtected(selection.rowIds)) return;
    onChange(
      rows.map((row) =>
        selection.rowIds.has(row.id)
          ? { ...row, codes: row.codes.map((c, i) => (i >= level ? '' : c)) }
          : row,
      ),
    );
    setSelection(null);
    setContextMenu(null);
  }

  // Right-click "Clear Codes and Start Again" — a deliberate reset of every code in the whole
  // taxonomy, not just the selected column/rows (unlike "Delete Codes" above), for when coding
  // has gone wrong enough that starting over is easier than fixing it cell by cell. Descriptions
  // and the hierarchy itself are untouched. Destructive across the entire grid, so it's always
  // gated behind an explicit confirmation, with no way to target just part of the taxonomy.
  function handleClearAllCodes() {
    if (!contextMenu || contextMenu.kind !== 'code') return;
    setContextMenu(null);
    if (blockIfAnyProtected(rows.map((r) => r.id))) return;
    setConfirmDialog({
      message: 'This will clear every code in the entire taxonomy. Continue?',
      confirmLabel: 'Confirm',
      onConfirm: () => {
        onChange(rows.map((row) => ({ ...row, codes: row.codes.map(() => '') })));
      },
    });
  }

  // Right-click "Replicate Codes Above" — recovers codes that were deleted (or never
  // entered) by copying the value from the row directly above the selection into every
  // selected cell in this column. A deliberate copy, not a fresh entry, so it skips the
  // ascending-order check that would otherwise reject a duplicate of the row above.
  function handleReplicateAbove() {
    if (!contextMenu || contextMenu.kind !== 'code' || !selection) return;
    const levelStart = selection.level;
    const levelEnd = selection.levelEnd ?? selection.level;
    const selectedIndices = rows
      .map((r, i) => (selection.rowIds.has(r.id) ? i : -1))
      .filter((i) => i !== -1)
      .sort((a, b) => a - b);
    if (selectedIndices.length === 0) return;
    const topIndex = selectedIndices[0];
    const updated = rows.map((row) => ({ ...row, codes: [...row.codes] }));
    // For each column in the selected block, take the value from the row directly above the
    // block's top row and roll it down through every blank cell below — not just the ones
    // actually selected, but on through any further run of blanks immediately beneath the
    // selection too — stopping at the first cell that already holds something. Never
    // overwrites real content; the selection only marks where the source row and the columns
    // to replicate come from, not how far down the cascade is allowed to reach.
    //
    // "A source exists above" and "something was actually filled in" are tracked separately:
    // Add Row/Insert Row already duplicate the row above's codes into a new row, so the very
    // cell a user right-clicks is often already holding that same value by the time they ask
    // to replicate it — that's not a missing source, it's nothing left to do, and shouldn't
    // be reported as the same error as a genuinely blank column with nothing above it at all.
    let anySourceFound = false;
    let anyReplicated = false;
    for (let level = levelStart; level <= levelEnd; level++) {
      const sourceValue = topIndex > 0 ? (rows[topIndex - 1].codes[level] ?? '') : '';
      if (!sourceValue) continue;
      anySourceFound = true;
      for (let idx = topIndex; idx < updated.length; idx++) {
        if ((updated[idx].codes[level] ?? '') !== '') break;
        updated[idx].codes[level] = sourceValue;
        anyReplicated = true;
      }
    }
    if (!anySourceFound) {
      showValidationError('No code above to replicate from.');
      return;
    }
    if (!anyReplicated) {
      // Every selected cell already holds a value (most commonly because Add/Insert Row had
      // already duplicated it in) — nothing needs filling in, so this is a silent no-op
      // rather than an error.
      setSelection(null);
      setContextMenu(null);
      return;
    }
    onChange(updated);
    setSelection(null);
    setContextMenu(null);
  }

  // Right-click "Replicate Codes Below" — the mirror of Replicate Codes Above: takes the
  // value from the TOP row of the current selection itself (rather than the row above it)
  // and rolls it down through every blank cell beneath, stopping at the first cell in each
  // column that already holds something (a real code, or a "." padding character — either
  // way, a genuine boundary the replication shouldn't cross).
  function handleReplicateBelow() {
    if (!contextMenu || contextMenu.kind !== 'code' || !selection) return;
    const levelStart = selection.level;
    const levelEnd = selection.levelEnd ?? selection.level;
    const selectedIndices = rows
      .map((r, i) => (selection.rowIds.has(r.id) ? i : -1))
      .filter((i) => i !== -1)
      .sort((a, b) => a - b);
    if (selectedIndices.length === 0) return;
    const topIndex = selectedIndices[0];
    const updated = rows.map((row) => ({ ...row, codes: [...row.codes] }));
    let anySourceFound = false;
    let anyReplicated = false;
    for (let level = levelStart; level <= levelEnd; level++) {
      const sourceValue = rows[topIndex].codes[level] ?? '';
      if (!sourceValue) continue;
      anySourceFound = true;
      for (let idx = topIndex + 1; idx < updated.length; idx++) {
        if ((updated[idx].codes[level] ?? '') !== '') break;
        updated[idx].codes[level] = sourceValue;
        anyReplicated = true;
      }
    }
    if (!anySourceFound) {
      showValidationError('The selected cell is empty — nothing to replicate.');
      return;
    }
    if (!anyReplicated) {
      showValidationError('The cell(s) below already hold a value — nothing to replicate into.');
      return;
    }
    onChange(updated);
    setSelection(null);
    setContextMenu(null);
  }

  // Right-click "Fill Missing Codes" (James's ask): the everyday case the toolbar's Auto Code
  // was really built for but is awkward to reach for — a manual entry, Insert Row, Promote or
  // Demote has left a few rows' own-level code blank partway down an otherwise fully-coded
  // column. Scoped to the single column actually right-clicked, not every level like Auto Code
  // — generates a gap-coded sequence for this column's blanks, carries ancestor codes down, and
  // pads the trailing columns (fillMissingCodesAtLevel, autoCode.ts). Same whole-table-structural
  // precedent as Auto Code: blocked outright while locked rather than threading protected-row
  // guards through a bulk fill.
  function handleFillMissingCodes() {
    if (!contextMenu || contextMenu.kind !== 'code') return;
    const clickedRowIdx = rows.findIndex((r) => r.id === contextMenu.rowId);
    setContextMenu(null);
    if (readOnly) {
      showValidationError(lockBlockMessage('This taxonomy is read-only and codes cannot be auto-filled.'));
      return;
    }
    const level = contextMenu.level;
    // James's ask (2026-11-23): ask which gap to use for this fill, but only when there's a real
    // choice to make — practicalGapOptions comes back empty for a column with nothing genuinely
    // "greenfield" in it (nothing to fill at all, or every blank is a single-row group, or every
    // group is already partly coded and just needs its gaps patched — none of those change with
    // the gap), so in every one of those cases this runs the fill directly exactly as before.
    const options = practicalGapOptions(rows, level, codeRestriction);
    if (options.length >= 2) {
      const value = options.includes(autoCodeGapIncrement) ? autoCodeGapIncrement : options[0];
      setGapChoiceDialog({ level, options, value, clickedRowIdx });
      return;
    }
    runFillMissingCodes(level, options[0] ?? autoCodeGapIncrement, clickedRowIdx);
  }

  function runFillMissingCodes(level: number, gapIncrement: number, clickedRowIdx: number) {
    const result = fillMissingCodesAtLevel(rows, level, paddingChar, codeRestriction, gapIncrement);
    // James's report (2026-11-23): a column with a real but UNFILLABLE gap (e.g. three blank rows
    // between already-coded "B" and "D", with room for only one more code) said "No missing codes
    // to fill in this column" -- technically read as "there's nothing to do here", when actually
    // there WAS something to do, it just couldn't fit. Root cause of that specific wording, plus a
    // second, separate bug it was masking: comparing EVERY row's own `codes[level]` (not just the
    // rows genuinely AT this level) meant padCodes -- always run as the last step of this same
    // pipeline -- padding some unrelated ancestor/heading row's trailing cell at this column for
    // the first time could register as "something changed" even when nothing the user actually
    // asked about moved. Scoping both checks to rows whose OWN level is this one fixes both: only
    // a real sibling's own code counts as "changed", and a real sibling left blank after the fill
    // is reported honestly as "no room", not folded into "nothing needed filling".
    const realRowAtLevel = (i: number) => levelOf(rows[i]) === level;
    const anyChanged = rows.some((row, i) => realRowAtLevel(i) && row.codes[level] !== result[i].codes[level]);
    const anyStillBlank = rows.some((_, i) => realRowAtLevel(i) && !result[i].codes[level]);
    const noRoomMessage =
      "There's a gap here, but not enough room between the existing codes to fit every blank row — you'll need to adjust a neighbouring code, or recode this group manually.";
    if (!anyChanged) {
      // James's report (2026-10-22): right-clicking a visibly blank code cell on a row that has
      // no description yet still said "No missing codes" -- true of every OTHER row in the
      // column, but misleading here: levelOf (description-driven everywhere, deliberately) can't
      // place this one row in any group at all, so it's invisible to the fill regardless of its
      // blank code cell. Diagnosed specifically so the fix (type a description first) is clear,
      // rather than reading as "nothing needed filling."
      const clickedRowBlank = clickedRowIdx !== -1 && levelOf(rows[clickedRowIdx]) === -1 && !rows[clickedRowIdx].codes[level];
      showValidationError(
        clickedRowBlank
          ? "This row doesn't have a description yet, so Taxonomy Builder can't tell which group it belongs to — type a description in first, then Fill Missing Codes can code it."
          : anyStillBlank
            ? noRoomMessage
            : 'No missing codes to fill in this column.',
      );
      return;
    }
    onChange(result);
    setSelection(null);
    if (anyStillBlank) showValidationError(`Some rows were filled. ${noRoomMessage}`);
  }

  // Shared with the gap-choice dialog's own <select> (below) so its option text and the actual
  // gap value it applies can never drift apart. James's report: a single example (always read
  // from the pool's own start) was right for a greenfield fill but wrong for a patch fill
  // continuing on from an existing letter anchor — shows both a numeric and a letter example,
  // his own original spec's "1, 3, 5, … or a, c, e, …" notation, whenever the restriction allows
  // both, so the dialog stays honest regardless of which branch actually runs this fill.
  function gapOptionLabel(gapIncrement: number): string {
    const { numeric, alpha } = gapExampleParts(codeRestriction, gapIncrement);
    const example = numeric ? `${numeric}, … or ${alpha}, …` : `${alpha}, …`;
    return gapIncrement === 1 ? `Sequential — ${example}` : `Skip ${gapIncrement - 1} — ${example}`;
  }

  // James's ask: with no manual selection active, "Export Block" should still work from a
  // single right-click — from the cursor's own row down through everything under it (every
  // following row deeper than its own level), stopping the moment a row at its own level or
  // shallower turns up (a sibling, or an ancestor's next entry — row order is depth-first, so
  // that's exactly where this row's own subtree ends, the same boundary rule the code-cascade
  // logic above already relies on). "With knowledge of headings": a heading with no children of
  // its own is just itself, a one-row block.
  function autoBlockRange(rowId: string): { start: number; end: number } | null {
    const start = rows.findIndex((r) => r.id === rowId);
    if (start === -1) return null;
    const level = levelOf(rows[start]);
    let end = start + 1;
    while (end < rows.length && levelOf(rows[end]) > level) end++;
    return { start, end };
  }

  // Right-click "Export Block" (item 3) — an alternative to the toolbar's whole-table Create
  // Block, for exporting just a range. With a genuine multi-row selection active (highlight from
  // a top-left code cell down to a bottom-right description cell, or any other selection),
  // exports exactly that contiguous run. Otherwise falls back to the cursor row's own subtree
  // (autoBlockRange above) — James's ask, so a single right-click on a heading exports that
  // heading's whole block without first having to drag-select it. "Otherwise" rather than "with
  // no selection" deliberately: handleCellContextMenu above always sets a one-row selection as a
  // side effect of the right-click itself (other menu actions need that), so `selection` is never
  // actually empty here — checking for more than one row is what actually distinguishes "the user
  // deliberately drag-selected a range" from "this is just the row that got right-clicked".
  // Available from either the code or description context menu, whichever the click happens to
  // land in, since the exported block always carries each row's full code path and description
  // regardless of which cell kind was clicked.
  function handleExportBlockMenuClick() {
    if (!contextMenu) return;
    let start: number;
    let end: number;
    if (selection && selection.rowIds.size > 1) {
      const selectedIndices = rows
        .map((r, i) => (selection.rowIds.has(r.id) ? i : -1))
        .filter((i) => i !== -1)
        .sort((a, b) => a - b);
      if (selectedIndices.length === 0) return;
      start = selectedIndices[0];
      end = selectedIndices[selectedIndices.length - 1] + 1;
    } else {
      const range = autoBlockRange(contextMenu.rowId);
      if (!range) return;
      ({ start, end } = range);
    }
    onExportBlock(rows.slice(start, end));
    setContextMenu(null);
  }

  // Right-click "Copy Codes" / "Paste Codes" (item 10) — copies the values of a selected code
  // block (one or more columns, one or more rows) into an in-memory clipboard, then pastes
  // them back in starting at wherever the user right-clicks next, overwriting downward and
  // rightward from that cell — a plain overtype, like Excel's own copy/paste, not a validated
  // entry (Replicate Above/Below and Delete Codes are bulk operations in the same spirit).
  function handleCopyCodesBlock() {
    if (!contextMenu || contextMenu.kind !== 'code' || !selection || selection.kind !== 'code') return;
    const levelStart = selection.level;
    const levelEnd = selection.levelEnd ?? selection.level;
    const selectedIndices = rows
      .map((r, i) => (selection.rowIds.has(r.id) ? i : -1))
      .filter((i) => i !== -1)
      .sort((a, b) => a - b);
    if (selectedIndices.length === 0) return;
    const colValues: string[][] = [];
    for (let level = levelStart; level <= levelEnd; level++) {
      colValues.push(selectedIndices.map((idx) => rows[idx].codes[level] ?? ''));
    }
    setCodeClipboard({ colValues, numRows: selectedIndices.length, numCols: levelEnd - levelStart + 1 });
    setSelection(null);
    setContextMenu(null);
  }

  function handlePasteCodesBlock() {
    if (!contextMenu || contextMenu.kind !== 'code' || !codeClipboard) return;
    const startIdx = rows.findIndex((r) => r.id === contextMenu.rowId);
    if (startIdx === -1) return;
    const startLevel = contextMenu.level;
    const pastedRowIds = rows.slice(startIdx, startIdx + codeClipboard.numRows).map((r) => r.id);
    if (blockIfAnyProtected(pastedRowIds)) return;
    const updated = rows.map((row) => ({ ...row, codes: [...row.codes] }));
    for (let c = 0; c < codeClipboard.numCols; c++) {
      const level = startLevel + c;
      if (level >= numLevels) break;
      for (let r = 0; r < codeClipboard.numRows; r++) {
        const idx = startIdx + r;
        if (idx >= updated.length) break;
        updated[idx].codes[level] = codeClipboard.colValues[c][r];
      }
    }
    onChange(updated);
    setContextMenu(null);
  }

  // Right-click a code OR description cell → "Import Block": stashes that cell's row/level as
  // the anchor for wherever the block's own top row should land, then opens a hidden file
  // picker. Available on both kinds (matching Export Block, which is also on both menus) since
  // a description cell and its matching code cell at the same row/level identify the same
  // anchor. The rest of the flow (handleBlockFileSelected → beginImport →
  // continueImportAfterColumns → finalizeImport) runs off pendingImport once a file is chosen.
  function handleImportBlockMenuClick() {
    if (!contextMenu) return;
    importBlockAnchorRef.current = { rowId: contextMenu.rowId, level: contextMenu.level };
    setContextMenu(null);
    importBlockFileInputRef.current?.click();
  }

  async function handleBlockFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    const anchor = importBlockAnchorRef.current;
    if (!file || !anchor) return;
    try {
      const block = await parseBlockFile(file);
      beginImport(block, anchor.rowId, anchor.level);
    } catch (err) {
      showValidationError(err instanceof Error ? err.message : 'Could not load this block file.');
    }
  }

  // Works out whether the block needs more columns than the taxonomy currently has (the
  // block's own deepest entry, shifted right by the anchor's column) and, if so, asks before
  // growing the grid — the one step in this flow the user might genuinely want to abort on,
  // since it changes the shape of the whole table, not just the rows being inserted.
  function beginImport(block: TaxonomyBlock, anchorRowId: string, anchorLevel: number) {
    if (block.entries.length === 0) {
      showValidationError('This block has no entries to import.');
      return;
    }

    // Lock Taxonomy: Import Block inserts its rows right at the anchor, pushing the anchor
    // row (and everything below it) down — the same "wedge in between two existing
    // neighbours" as Insert Row, and the same hard gap-only rule applies while locked: the
    // anchor's own code and its previous sibling's code at this level must actually have room
    // for something between them, or this would force recoding an existing (likely protected)
    // neighbour.
    const anchorIndex = rows.findIndex((r) => r.id === anchorRowId);
    if (locked && anchorIndex > 0) {
      // Same normalization as handleInsertRow's own gap check (2026-10-14 report): the padding
      // character means "no code here at all" (a shallower heading), not a real neighbouring
      // value to leave room around.
      const anchorAbove = rows[anchorIndex - 1].codes[anchorLevel] ?? '';
      const anchorBelow = rows[anchorIndex].codes[anchorLevel] ?? '';
      const aboveCode = anchorAbove === paddingChar ? '' : anchorAbove;
      const belowCode = anchorBelow === paddingChar ? '' : anchorBelow;
      // Only entries whose OWN level is the anchor's level need a distinct code in this column —
      // a deeper entry inherits/reuses an ancestor's code there instead of consuming its own
      // slot, same reasoning as fillCodesDown (guidance.ts). James's report: the single-row
      // Insert Row gap check (above) didn't account for how many new codes were actually needed
      // either — same fix applied here.
      const neededAtAnchorLevel = block.entries.filter((entry) => entry.codes.length - 1 === anchorLevel).length;
      // Single-character-only check (see the same guard in handleInsertRow above) — skipped
      // for a real multi-character column-1 value rather than risk a false hard block.
      if (
        aboveCode !== '' &&
        belowCode !== '' &&
        aboveCode.length <= 1 &&
        belowCode.length <= 1 &&
        !hasCodeGap(aboveCode, belowCode, codeRestriction, paddingChar, neededAtAnchorLevel)
      ) {
        showValidationError(
          neededAtAnchorLevel > 1
            ? `There isn't room for ${neededAtAnchorLevel} new codes between "${aboveCode}" and "${belowCode}" at this level — importing this block here would require renumbering an existing entry while the taxonomy is locked, which is not allowed.`
            : `There is no available code between "${aboveCode}" and "${belowCode}" at this level — importing a block here would require renumbering an existing entry while the taxonomy is locked, which is not allowed.`,
        );
        return;
      }
    }

    // Each entry's `codes` is the row's FULL ancestor path from the SOURCE taxonomy's own root
    // (buildBlock: `row.codes.slice(0, level + 1)`) — not a path relative to the block's own
    // shallowest entry. A block cut from deep inside a table (e.g. a level-2 heading and its
    // level-3 children) still carries 3- and 4-element `codes` arrays, even though the heading
    // itself is meant to land exactly on the anchor. Only the portion from that shallowest
    // entry downward belongs at the destination; the ancestor prefix above it is context from
    // the source table that means nothing here (prefixCodes below supplies the destination's
    // own ancestor context instead) and must be stripped before placing anything.
    const baseLevel = Math.min(...block.entries.map((entry) => entry.codes.length - 1));
    const maxBlockDepth = Math.max(...block.entries.map((entry) => entry.codes.length - 1 - baseLevel));
    const requiredLevels = anchorLevel + maxBlockDepth + 1;
    const pending = { block, anchorRowId, anchorLevel, requiredLevels, baseLevel };
    if (requiredLevels > numLevels) {
      setPendingImport(pending);
      setAddColumnsChoice({ addCount: requiredLevels - numLevels });
    } else {
      continueImportAfterColumns(pending);
    }
  }

  function continueImportAfterColumns(pending: NonNullable<typeof pendingImport>) {
    const maxSuffixCount = Math.max(0, ...pending.block.entries.map((entry) => entry.suffixValues.length));
    if (maxSuffixCount >= 1) {
      setPendingImport(pending);
      setSuffix1SourceChoice(true);
    } else {
      finalizeImport(pending, null, 'useExisting', '');
    }
  }

  // Builds the new rows, grows the grid's own columns if the earlier step called for it, and
  // hands the finished settings + rows to the caller in one shot (Section 4.4: delimiters and
  // padding are the target's own — this only ever carries over real code characters and text).
  //
  // Suffix 1's value is either a fresh value typed once for this whole import ("Enter Text" —
  // e.g. tagging this import with the Division or Location it's landing in, since a block built
  // from a "master" table typically has nothing instance-specific filled in yet), applied the
  // same way to every row, or each row's own value from the source block ("Use Existing Text").
  // Suffixes beyond the first always come straight from the source block's own per-row values.
  function finalizeImport(
    pending: NonNullable<typeof pendingImport>,
    suffix1Mode: 'concatenate' | 'rightJustify' | null,
    suffix1Source: 'enterText' | 'useExisting',
    suffix1Text: string,
  ) {
    const { block, anchorRowId, anchorLevel, requiredLevels, baseLevel } = pending;
    const newNumLevels = Math.max(numLevels, requiredLevels);
    const anchorIndex = rows.findIndex((r) => r.id === anchorRowId);
    if (anchorIndex === -1) {
      setPendingImport(null);
      return;
    }

    // Columns to the left of the anchor are inherited from the anchor row's own current codes
    // — the same "insert here, nested under this context" convention Add Row/Insert Row already
    // use — rather than invented or left for the user to fill in from scratch.
    const prefixCodes = rows[anchorIndex].codes.slice(0, anchorLevel);
    const targetSuffixCount = suffixes.length;
    let droppedSuffixes = false;

    const newRows: TaxonomyRow[] = block.entries.map((entry) => {
      const ownCodes = entry.codes.slice(baseLevel);
      const codes = Array(newNumLevels).fill('');
      for (let i = 0; i < anchorLevel; i++) codes[i] = prefixCodes[i] ?? '';
      for (let i = 0; i < ownCodes.length; i++) codes[anchorLevel + i] = ownCodes[i] ?? '';

      let description = entry.description;
      // Constant-mode suffixes the block doesn't cover fall back to their configured default —
      // the same seeding createEmptyRow already does for a brand-new row.
      const suffixValues = suffixes.map((s) => (s.mode === 'constant' ? s.constantValue : ''));

      const suffix1Value = suffix1Source === 'enterText' ? suffix1Text : (entry.suffixValues[0] ?? '');
      if (suffix1Mode === 'concatenate') {
        if (suffix1Value) description = `${description}-${suffix1Value}`;
      } else if (suffix1Mode === 'rightJustify') {
        if (targetSuffixCount >= 1) {
          suffixValues[0] = suffix1Value;
        } else if (suffix1Value) {
          droppedSuffixes = true;
        }
      }

      // Suffixes beyond the first still come straight from the source block's own per-row
      // values (Section spec: "the remaining suffixes should remain right justified").
      entry.suffixValues.forEach((value, i) => {
        if (i === 0) return;
        if (i < targetSuffixCount) {
          suffixValues[i] = value;
        } else if (value) {
          droppedSuffixes = true;
        }
      });

      const descriptions = Array(newNumLevels).fill('');
      descriptions[anchorLevel + ownCodes.length - 1] = description;
      return { id: crypto.randomUUID(), codes, descriptions, suffixValues };
    });

    // Every existing row grows to match, so the grid stays rectangular (Section 6.1: added
    // columns go to the right of everything already there).
    const pad = newNumLevels - numLevels;
    const updatedExisting = pad === 0 ? rows : growRowsToLevels(rows, newNumLevels);

    // Inserted right at the anchor position itself (pushing the anchor row and everything
    // below it down), not after it — more intuitive when the anchor is a blank row already
    // prepared for the import, which would otherwise be left sitting oddly above the block.
    const insertAt = anchorIndex;
    const finalRows = [...updatedExisting.slice(0, insertAt), ...newRows, ...updatedExisting.slice(insertAt)];
    const newSettings: TaxonomySettings = pad === 0 ? settings : { ...settings, numLevels: newNumLevels };

    onSettingsAndRowsChange(newSettings, finalRows);
    setPendingImport(null);
    setSelection(null);
    if (droppedSuffixes) setDroppingSuffixesNotice(true);
  }

  // Right-click "Add Column" (on either a code or a description cell) — the quick, one-off
  // counterpart to changing "Number of Code Columns" in Settings: adds exactly one more
  // Right-click "Help" (on any of the three menu kinds) — shows that menu's own guidance text
  // from public/help-text.csv, the same mechanism as the setup screens' field-level help icons.
  function handleGridMenuHelp(field: 'gridCodeMenuHelp' | 'gridDescMenuHelp' | 'gridSuffixMenuHelp') {
    setContextMenu(null);
    showValidationError(helpText[field]?.helpText?.trim() || 'No help text has been added for this menu yet.');
  }

  // code/description column pair at the far right. Always safe (Section 6.1: new columns start
  // blank), so it's a plain Yes/No confirm rather than a data-loss warning.
  function handleAddColumnClick() {
    if (!contextMenu) return;
    setContextMenu(null);
    // James's report (2026-10-14): this control had no ceiling at all -- unlike the Settings
    // dialog's own numLevels field, which already clamps to MAX_LEVELS, a user could keep
    // right-clicking "Add Column" past it indefinitely with no warning.
    if (numLevels >= maxLevels) {
      showValidationError(
        numLevels > maxLevels
          ? `This taxonomy already has ${numLevels} columns, over your current plan's limit of ${maxLevels}. Upgrade to add more.`
          : `This taxonomy is already at the maximum of ${maxLevels} levels.`,
      );
      return;
    }
    // James's gap: column 1 of a flat, single-level taxonomy may hold a multi-character code
    // (singleCodeColumn / column1CodeLength -- see Width of Col 1 below, and the Flat Code and
    // Description List CSV import). The moment a second level is added this stops being a flat
    // list, so column 1 needs to go back to the same one-character rule every other column
    // already has -- same truncate-with-confirm UX applyWidthOfCol1 already uses when narrowing
    // Width of Col 1 directly, just folded into this confirmation instead of a second prompt.
    const needsReset = numLevels === 1 && (settings.singleCodeColumn || column1CodeLength > 1);
    const overflowing = needsReset ? rows.filter((row) => (row.codes[0] ?? '').length > 1) : [];
    const commitAdd = () => {
      const newRows = growRowsToLevels(rows, numLevels + 1).map((row) =>
        needsReset && (row.codes[0] ?? '').length > 1
          ? { ...row, codes: [row.codes[0].slice(0, 1), ...row.codes.slice(1)] }
          : row,
      );
      onSettingsAndRowsChange(
        needsReset
          ? { ...settings, numLevels: numLevels + 1, column1CodeLength: 1, singleCodeColumn: false }
          : { ...settings, numLevels: numLevels + 1 },
        newRows,
      );
    };
    setConfirmDialog({
      message: !needsReset
        ? 'Add a new code and description column at the far right?'
        : `Add a new code and description column at the far right? This taxonomy's Column 1 holds a multi-character code (a flat, single-level list) — adding a level turns Column 1 back into a single character like every other column${
            overflowing.length > 0
              ? `, cutting ${overflowing.length} existing code${overflowing.length === 1 ? '' : 's'} down to 1 character`
              : ''
          }.`,
      confirmLabel: 'Yes',
      onConfirm: commitAdd,
    });
  }

  // Right-click "Delete Column" — the mirror of Add Column: removes the far-right code and
  // description column pair. James's report (a real file, column 5): the old "genuinely
  // unused" check treated only a literal empty string as blank for the CODE side -- but an
  // unused code cell in this app is always the padding character (Section 4.1), never a bare
  // empty string, so a column where every row correctly held "." (nothing real there) was
  // refused exactly like one with genuine codes in it, with no way to proceed. Now compares
  // against paddingChar too, and the two sides (code, description) are checked and reported
  // separately -- his column 5 had real description text nowhere, but DID have one genuine code
  // value (a "z" sentinel row), and the old shared, generic message ("still holds a code or
  // description") couldn't say which. Genuinely empty on both sides still deletes with the
  // plain, no-warning confirm as before; real content on either side now offers an explicit
  // override (what's actually there, how many rows) rather than an unconditional block --
  // deleting is still the user's call, just an informed one.
  function handleDeleteColumnClick() {
    if (!contextMenu) return;
    setContextMenu(null);
    if (numLevels <= 1) {
      showValidationError('This is the last column — a taxonomy needs at least one.');
      return;
    }
    const lastLevel = numLevels - 1;
    const commitDelete = () => {
      const newNumLevels = numLevels - 1;
      const newRows = rows.map((row) => ({
        ...row,
        codes: row.codes.slice(0, newNumLevels),
        descriptions: row.descriptions.slice(0, newNumLevels),
      }));
      onSettingsAndRowsChange(
        { ...settings, numLevels: newNumLevels, delimiterPositions: delimiterPositions.filter((p) => p < newNumLevels) },
        newRows,
      );
    };

    const rowHasRealCode = (row: TaxonomyRow) => {
      const c = row.codes[lastLevel] ?? '';
      return c !== '' && c !== paddingChar;
    };
    const rowHasRealDesc = (row: TaxonomyRow) => (row.descriptions[lastLevel] ?? '').trim() !== '';
    const codeRowCount = rows.filter(rowHasRealCode).length;
    const descRowCount = rows.filter(rowHasRealDesc).length;

    if (codeRowCount === 0 && descRowCount === 0) {
      setConfirmDialog({
        message: 'Delete the last code and description column?',
        confirmLabel: 'Yes',
        onConfirm: commitDelete,
      });
      return;
    }

    const parts: string[] = [];
    if (codeRowCount > 0) {
      parts.push(`a real code (not just "${paddingChar}") in ${codeRowCount} row${codeRowCount === 1 ? '' : 's'}`);
    }
    if (descRowCount > 0) {
      parts.push(`description text in ${descRowCount} row${descRowCount === 1 ? '' : 's'}`);
    }
    const reviewRowIds = rows.filter((row) => rowHasRealCode(row) || rowHasRealDesc(row)).map((row) => row.id);
    setReviewStep(0);
    if (reviewRowIds.length > 0) {
      requestAnimationFrame(() => focusDeleteColumnReviewRow(reviewRowIds[0]));
    }
    setConfirmDialog({
      message: `Column ${numLevels} still holds ${parts.join(' and ')} — deleting it will permanently remove ${parts.length > 1 ? 'these' : 'that'}. Delete anyway?`,
      confirmLabel: 'Delete Anyway',
      cancelLabel: 'Cancel',
      defaultToCancel: true,
      onConfirm: commitDelete,
      reviewRowIds,
    });
  }

  // Scrolls/focuses the given row's code or description cell in the column Delete Column is
  // about to remove, so its own non-blank confirm dialog's "Next Row" can actually show which
  // row it means, one at a time, rather than just naming a count.
  function focusDeleteColumnReviewRow(rowId: string) {
    const lastLevel = numLevels - 1;
    const idx = rows.findIndex((r) => r.id === rowId);
    if (idx === -1) return;
    const row = rows[idx];
    const code = row.codes[lastLevel] ?? '';
    const hasRealCode = code !== '' && code !== paddingChar;
    focusCell(hasRealCode ? 'code' : 'desc', lastLevel, idx);
  }

  // Right-click "Width of Col 1…" — column 1 only, per James's ask: opens a 1-10 picker,
  // defaulting to the current width. Widening is always safe (existing codes just have room
  // to spare). Narrowing only warns when it would actually cut something off — if every
  // Column 1 code already fits the new width, it applies immediately with no prompt.
  function handleOpenWidthOfCol1() {
    if (!contextMenu) return;
    setContextMenu(null);
    // James's ask: a multi-character column 1 only makes sense for a genuinely flat, single-
    // column list — with a second code column already in the taxonomy, column 1 needs to stay
    // exactly one character like every other column. The context menu item itself is already
    // hidden once numLevels > 1; this is a defensive backstop, not the only guard.
    if (numLevels !== 1) return;
    setWidthOfCol1Dialog({ value: column1CodeLength });
  }

  function applyWidthOfCol1(newWidth: number) {
    setWidthOfCol1Dialog(null);
    if (newWidth === column1CodeLength) return;
    const overflowing = rows.filter((row) => (row.codes[0] ?? '').length > newWidth);
    const commit = () => {
      const newRows =
        overflowing.length === 0
          ? rows
          : rows.map((row) =>
              (row.codes[0] ?? '').length > newWidth
                ? { ...row, codes: [row.codes[0].slice(0, newWidth), ...row.codes.slice(1)] }
                : row,
            );
      onSettingsAndRowsChange({ ...settings, column1CodeLength: newWidth }, newRows);
    };
    if (overflowing.length === 0) {
      commit();
      return;
    }
    setConfirmDialog({
      message: `Confirm truncate codes: ${overflowing.length} code${overflowing.length === 1 ? '' : 's'} in Column 1 ${
        overflowing.length === 1 ? 'is' : 'are'
      } longer than ${newWidth} character${newWidth === 1 ? '' : 's'} and will be cut down to fit. Truncate codes?`,
      confirmLabel: 'Truncate',
      onConfirm: commit,
    });
  }

  // Right-click "Check Ascending Order" — an on-demand audit distinct from the hard rule
  // enforced as codes are typed (Section 4.4/6.7), since Override, promote/demote, Move, and
  // sort can all rearrange rows without necessarily re-checking every column afterward. On
  // column 1, checks the whole column top to bottom; anywhere else, checks only the currently
  // selected block in that column. Consecutive equal values are fine — only an actual decrease
  // is flagged. Blank cells are skipped, not treated as violations.
  function handleCheckAscendingOrder() {
    if (!contextMenu || contextMenu.kind !== 'code') return;
    const level = contextMenu.level;
    setContextMenu(null);
    let indices: number[];
    if (level === 0) {
      indices = rows.map((_, i) => i);
    } else if (
      selection &&
      selection.kind === 'code' &&
      level >= selection.level &&
      level <= (selection.levelEnd ?? selection.level)
    ) {
      indices = rows
        .map((r, i) => (selection.rowIds.has(r.id) ? i : -1))
        .filter((i) => i !== -1)
        .sort((a, b) => a - b);
    } else {
      showValidationError('Select a block of rows in this column first, then check its order.');
      return;
    }
    let prevValue: string | null = null;
    let prevRowNumber: number | null = null;
    for (const idx of indices) {
      const value = rows[idx].codes[level] ?? '';
      if (!value) continue;
      if (prevValue !== null && value < prevValue) {
        showValidationError(
          `Out of order: row ${idx + 1} ("${value}") comes after row ${prevRowNumber} ("${prevValue}").`,
          () => focusCell('code', level, idx),
        );
        return;
      }
      prevValue = value;
      prevRowNumber = idx + 1;
    }
    showValidationError('Codes are in ascending order — no issues found.');
  }

  // A row's level is the position of its deepest populated description column (Section
  // 4.1); -1 means the row has no description at all yet.
  function levelOf(row: TaxonomyRow): number {
    for (let i = row.descriptions.length - 1; i >= 0; i--) {
      if ((row.descriptions[i] ?? '').trim()) return i;
    }
    return -1;
  }

  // The row index of idx's nearest shallower row above it — its actual parent by STRUCTURE, not
  // by matching a code value. James's "ERROR ON CODE FOR FIRST IN SEGMENT" repro: during the
  // Simple Taxonomy wizard's coding stage, every not-yet-Fill-Codes'd child row's ancestor
  // column genuinely reads "" — the same blank value for every segment in the whole taxonomy —
  // so grouping siblings by `codes[level-1] === parentValue` (the old approach here and in
  // findOrderBounds/the rightmost-column duplicate check below) collapsed every segment's
  // children into one giant false "sibling group" sharing that blank parent value. A code
  // that only collided with an unrelated heading's child several segments away (both
  // legitimately using the same mnemonic letter, since letters recur across independent
  // segments) then read as a same-segment duplicate or an ascending-order violation, blocking
  // entry outright with no way through until Fill Codes happened to carry the real ancestor
  // codes down and made the code-based grouping accidentally correct again.
  function immediateParentIndex(idx: number): number {
    return immediateParentIndexAtLevel(idx, levelOf(rows[idx]));
  }

  // Same walk as immediateParentIndex, but takes the level explicitly instead of reading it off
  // the row's own current state — needed for a row that doesn't have a resolved level yet (a
  // still-blank row about to receive its first-ever description at some level), where
  // levelOf(rows[idx]) reads -1 and immediateParentIndex's own lookup would therefore never
  // find a parent at all.
  function immediateParentIndexAtLevel(idx: number, level: number): number {
    for (let i = idx - 1; i >= 0; i--) {
      const l = levelOf(rows[i]);
      if (l !== -1 && l < level) return i;
    }
    return -1;
  }

  // The end (exclusive) of the contiguous run of descendant rows following startIndex —
  // every row deeper than it, stopping at the first row at the same level or shallower.
  function getDescendantEndIndex(startIndex: number): number {
    const startLevel = levelOf(rows[startIndex]);
    let i = startIndex + 1;
    while (i < rows.length && levelOf(rows[i]) > startLevel) i++;
    return i;
  }

  // Decides whether promote/demote needs to ask "just this entry, or with children?" — only
  // relevant when at least one selected entry actually has children — then dispatches. A
  // boundary violation on one of the selected entries themselves is reported immediately,
  // before ever asking about scope, since it fails regardless of which scope is chosen.
  function requestPromoteDemote(direction: 'promote' | 'demote') {
    if (!selection || selection.kind !== 'desc') return;
    const offset = direction === 'promote' ? -1 : 1;
    const selectedIndices = rows
      .map((r, i) => (selection.rowIds.has(r.id) ? i : -1))
      .filter((i) => i !== -1 && levelOf(rows[i]) !== -1);
    if (selectedIndices.length === 0) return;
    setContextMenu(null);
    const outOfBounds = selectedIndices.some((idx) => {
      const newLevel = levelOf(rows[idx]) + offset;
      return newLevel < 0 || newLevel >= numLevels;
    });
    if (outOfBounds) {
      showValidationError(
        direction === 'promote'
          ? 'Cannot promote further — already at the leftmost level'
          : 'Cannot demote further — no levels remain to the right',
      );
      return;
    }
    const hasChildren = selectedIndices.some((idx) => getDescendantEndIndex(idx) > idx + 1);
    if (hasChildren) {
      setPromoteDemoteChoice({ direction });
    } else {
      handlePromoteDemote(direction, 'withChildren');
    }
  }

  function handlePromoteDemote(direction: 'promote' | 'demote', scope: 'entry' | 'withChildren') {
    if (!selection || selection.kind !== 'desc') return;
    const offset = direction === 'promote' ? -1 : 1;
    const selectedIndices = rows
      .map((r, i) => (selection.rowIds.has(r.id) ? i : -1))
      .filter((i) => i !== -1 && levelOf(rows[i]) !== -1)
      .sort((a, b) => a - b);
    if (selectedIndices.length === 0) return;

    // Each selected entry moves either alone, or together with all of its descendants
    // (Section 6.3), per the chosen scope.
    const affected = new Set<number>();
    const ranges: Array<{ start: number; end: number }> = [];
    for (const idx of selectedIndices) {
      if (affected.has(idx)) continue; // already covered by an earlier ancestor's range
      const end = scope === 'withChildren' ? getDescendantEndIndex(idx) : idx + 1;
      ranges.push({ start: idx, end });
      for (let i = idx; i < end; i++) affected.add(i);
    }

    for (const i of affected) {
      const newLevel = levelOf(rows[i]) + offset;
      if (newLevel < 0 || newLevel >= numLevels) {
        showValidationError(
          direction === 'promote'
            ? 'Cannot promote further — already at the leftmost level'
            : 'Cannot demote further — no levels remain to the right',
        );
        return;
      }
    }

    // Moving the block can't leave its new position skipping a level relative to its
    // still-unmoved neighbours above or below — the same cascade rule that governs typing
    // a description directly (Section 4.1 / the description-cascade rule). Deliberately
    // skipped when moving "just this entry" away from its children — detaching it from
    // them is the entire point, so the gap it leaves behind is expected, not an error.
    if (scope === 'withChildren') {
      for (const { start, end } of ranges) {
        const newTopLevel = levelOf(rows[start]) + offset;
        for (let i = start - 1; i >= 0; i--) {
          if (affected.has(i)) continue;
          const lvl = levelOf(rows[i]);
          if (lvl === -1) continue;
          if (newTopLevel > lvl + 1) {
            showValidationError('Descriptions must cascade no more than one column right');
            return;
          }
          break;
        }
        const newBottomLevel = levelOf(rows[end - 1]) + offset;
        if (end < rows.length) {
          const lvl = levelOf(rows[end]);
          if (lvl !== -1 && lvl > newBottomLevel + 1) {
            showValidationError('Descriptions must cascade no more than one column right');
            return;
          }
        }
      }
    }

    // Lock Taxonomy: promote/demote blanks every affected row's own code (Section 6.3) — the
    // same integrity risk as editing it directly, so a protected row (or a protected
    // descendant swept along with it) blocks the whole move.
    if (blockIfAnyProtected([...affected].map((i) => rows[i].id))) return;

    // James's report (2026-10-14), simplified after trying an auto-insert version that proved
    // more trouble than it was worth: promoting or demoting an entry whose nearest unmoved
    // neighbour was previously its own SIBLING (same old level) silently re-parents something
    // that was never meant to relate that way:
    // - Promote moves the block to a SHALLOWER level — an unmoved sibling immediately BELOW,
    //   scanning backward for its own parent, would now land on the promoted block instead of
    //   whatever heading it actually belongs under.
    // - Demote moves the block to a DEEPER level — an unmoved sibling immediately ABOVE becomes
    //   the nearest shallower row, i.e. the moved block's new (unintended) parent.
    // Only that one direction's neighbour actually risks reparenting in each case — the other
    // side is unaffected. Rather than guessing at an inserted heading's description/code, this
    // just flags it afterward and leaves the actual fix to the user.
    let needsHeadingWarning = false;
    for (const { start, end } of ranges) {
      const topOldLevel = levelOf(rows[start]);
      if (direction === 'promote') {
        for (let i = end; i < rows.length; i++) {
          if (affected.has(i)) continue;
          if (levelOf(rows[i]) === topOldLevel) needsHeadingWarning = true;
          break;
        }
      } else {
        for (let i = start - 1; i >= 0; i--) {
          if (affected.has(i)) continue;
          if (levelOf(rows[i]) === topOldLevel) needsHeadingWarning = true;
          break;
        }
      }
    }

    performPromoteDemoteMove(direction, affected);
    if (needsHeadingWarning) {
      showValidationError(
        direction === 'promote'
          ? 'Promote requires changes to headings, please make changes as you require after Promote.'
          : 'Demote requires changes to headings, please make changes as you require after Demote.',
      );
    }
  }

  // Applies the actual level/code/description change for every affected row.
  function performPromoteDemoteMove(direction: 'promote' | 'demote', affected: Set<number>) {
    const offset = direction === 'promote' ? -1 : 1;
    const newRows = rows.map((row, i) => {
      if (!affected.has(i)) return row;
      const oldLevel = levelOf(row);
      const newLevel = oldLevel + offset;
      // Only the description moves; colour follows the column automatically since it's
      // never stored per-row. The code cell at the entry's new column is blanked — that's
      // the one whose value is no longer trustworthy at the new level and needs a fresh
      // code — and so is the one at its old column, since the entry no longer sits there;
      // leaving a stale value behind would make it look like an untouched ancestor code.
      // Every other code cell on the row (its actual ancestor path) is left alone
      // (Section 6.3).
      const descriptions = row.descriptions.map((d, idx) => {
        if (idx === newLevel) return row.descriptions[oldLevel];
        if (idx === oldLevel) return '';
        return d;
      });
      const codes = row.codes.map((c, idx) => (idx === newLevel || idx === oldLevel ? '' : c));
      return { ...row, descriptions, codes };
    });

    onChange(newRows);
    setSelection(null);
    setContextMenu(null);
  }

  // Right-click "Alpha Sort" (Section 6.4) — sorts a selected block of sibling entries within
  // one description column alphabetically, each carrying its own descendants along with it.
  // The block may be the whole column or any contiguous subset; rows outside the selection are
  // untouched.
  function handleAlphaSort() {
    if (!contextMenu || contextMenu.kind !== 'desc' || !selection || selection.kind !== 'desc') return;
    const { level } = selection;
    const selectedIndices = rows
      .map((r, i) => (selection.rowIds.has(r.id) ? i : -1))
      .filter((i) => i !== -1)
      .sort((a, b) => a - b);
    if (selectedIndices.length < 2) {
      setContextMenu(null);
      return;
    }
    const topIndex = selectedIndices[0];
    const bottomIndex = selectedIndices[selectedIndices.length - 1];
    setContextMenu(null);
    if (blockIfAnyProtected(rows.slice(topIndex, bottomIndex + 1).map((r) => r.id), CORRUPT_ORDER_MESSAGE)) return;
    // Split the selected range into chunks — each selected sibling plus every descendant row
    // that immediately follows it — then sort the chunks as units by the sibling's own text,
    // never disturbing a chunk's internal (parent-then-children) order.
    const chunks: TaxonomyRow[][] = [];
    for (let i = topIndex; i <= bottomIndex; ) {
      const end = getDescendantEndIndex(i);
      chunks.push(rows.slice(i, end));
      i = end;
    }
    const sorted = [...chunks].sort((a, b) =>
      (a[0].descriptions[level] ?? '').localeCompare(b[0].descriptions[level] ?? '', undefined, {
        sensitivity: 'base',
      }),
    );
    const updated = [...rows.slice(0, topIndex), ...sorted.flat(), ...rows.slice(bottomIndex + 1)];
    onChange(updated);
    setSelection(null);
    setContextMenu(null);
  }

  // Right-click "Alpha Sort" on a code cell (James's ask, multi-character Column 1 codes in
  // particular): the code-column counterpart to the description column's own Alpha Sort above —
  // sorts a selected block of sibling entries by their own CODE value (ascending), each carrying
  // its own descendants along. Useful once Override has let a temporarily out-of-order code
  // through (Section 4.4/6.7's ascending-order rule is only a soft, overridable check for column
  // 1 — see updateCode) and the rows themselves now need reordering to match. Sorts by whichever
  // single column was right-clicked, even if the selection itself spans several code columns.
  function handleAlphaSortByCode() {
    if (!contextMenu || contextMenu.kind !== 'code' || !selection || selection.kind !== 'code') return;
    const level = selection.level;
    const selectedIndices = rows
      .map((r, i) => (selection.rowIds.has(r.id) ? i : -1))
      .filter((i) => i !== -1)
      .sort((a, b) => a - b);
    if (selectedIndices.length < 2) {
      setContextMenu(null);
      return;
    }
    const topIndex = selectedIndices[0];
    const bottomIndex = selectedIndices[selectedIndices.length - 1];
    setContextMenu(null);
    if (blockIfAnyProtected(rows.slice(topIndex, bottomIndex + 1).map((r) => r.id), CORRUPT_ORDER_MESSAGE)) return;
    const chunks: TaxonomyRow[][] = [];
    for (let i = topIndex; i <= bottomIndex; ) {
      const end = getDescendantEndIndex(i);
      chunks.push(rows.slice(i, end));
      i = end;
    }
    const sorted = [...chunks].sort((a, b) => {
      const ca = a[0].codes[level] ?? '';
      const cb = b[0].codes[level] ?? '';
      return ca < cb ? -1 : ca > cb ? 1 : 0;
    });
    const updated = [...rows.slice(0, topIndex), ...sorted.flat(), ...rows.slice(bottomIndex + 1)];
    onChange(updated);
    setSelection(null);
    setContextMenu(null);
  }

  // Right-click "Move" — arms move mode with the selected entry (or entries) and all of
  // their descendants (always the whole hierarchy; unlike promote/demote there's no "just
  // this one" here, since detaching a moved entry from its children mid-move would leave
  // them stranded at the old position). The next plain click on any row picks the target.
  function handleMoveStart() {
    if (!contextMenu || contextMenu.kind !== 'desc' || !selection) return;
    setContextMenu(null);
    const selectedIndices = rows
      .map((r, i) => (selection.rowIds.has(r.id) ? i : -1))
      .filter((i) => i !== -1 && levelOf(rows[i]) !== -1)
      .sort((a, b) => a - b);
    if (selectedIndices.length === 0) return;
    const affected = new Set<number>();
    for (const idx of selectedIndices) {
      if (affected.has(idx)) continue;
      const end = getDescendantEndIndex(idx);
      for (let i = idx; i < end; i++) affected.add(i);
    }
    const movingIds = Array.from(affected).map((i) => rows[i].id);
    if (blockIfAnyProtected(movingIds, CORRUPT_ORDER_MESSAGE)) return;
    setMoveMode({ rowIds: new Set(movingIds) });
    setSelection(null);
    setContextMenu(null);
  }

  // Relocates the moving block to sit directly above/below the target row, preserving the
  // moving rows' own internal order, descriptions, and codes untouched — a pure reorder.
  function executeMove(position: 'above' | 'below') {
    if (!moveMode || !moveTarget) return;
    const movingIds = moveMode.rowIds;
    const movingRows = rows.filter((r) => movingIds.has(r.id));
    const remaining = rows.filter((r) => !movingIds.has(r.id));
    const targetIndex = remaining.findIndex((r) => r.id === moveTarget.rowId);
    if (targetIndex === -1) {
      setMoveMode(null);
      setMoveTarget(null);
      return;
    }
    const insertAt = position === 'above' ? targetIndex : targetIndex + 1;
    onChange([...remaining.slice(0, insertAt), ...movingRows, ...remaining.slice(insertAt)]);
    setMoveMode(null);
    setMoveTarget(null);
  }

  // Right-click "Copy Rows" (item 9) — arms copy mode with the selected entry (or entries)
  // and all of their descendants, same block-selection rule as Move. Unlike Move, the
  // originals are left exactly where they are; the next plain click on any other row picks
  // where a duplicate of the whole block is inserted.
  function handleCopyStart() {
    if (!contextMenu || contextMenu.kind !== 'desc' || !selection) return;
    const selectedIndices = rows
      .map((r, i) => (selection.rowIds.has(r.id) ? i : -1))
      .filter((i) => i !== -1 && levelOf(rows[i]) !== -1)
      .sort((a, b) => a - b);
    if (selectedIndices.length === 0) return;
    const affected = new Set<number>();
    for (const idx of selectedIndices) {
      if (affected.has(idx)) continue;
      const end = getDescendantEndIndex(idx);
      for (let i = idx; i < end; i++) affected.add(i);
    }
    setCopyMode({ rowIds: new Set(Array.from(affected).map((i) => rows[i].id)) });
    setSelection(null);
    setContextMenu(null);
  }

  // Inserts a fresh-id duplicate of the copied block directly above/below the target row,
  // preserving the copied rows' own internal order, descriptions, and codes — the originals
  // stay untouched at their existing position.
  function executeCopy(position: 'above' | 'below') {
    if (!copyMode || !copyTarget) return;
    const copyingIds = copyMode.rowIds;
    const originals = rows.filter((r) => copyingIds.has(r.id));
    const copies = originals.map((r) => ({
      ...r,
      id: crypto.randomUUID(),
      codes: [...r.codes],
      descriptions: [...r.descriptions],
      suffixValues: [...r.suffixValues],
    }));
    const targetIndex = rows.findIndex((r) => r.id === copyTarget.rowId);
    if (targetIndex === -1) {
      setCopyMode(null);
      setCopyTarget(null);
      return;
    }
    const insertAt = position === 'above' ? targetIndex : targetIndex + 1;
    onChange([...rows.slice(0, insertAt), ...copies, ...rows.slice(insertAt)]);
    setCopyMode(null);
    setCopyTarget(null);
  }

  return (
    <div className="grid-wrapper" ref={gridWrapperRef}>
      <input
        ref={importBlockFileInputRef}
        type="file"
        accept="application/json"
        style={{ display: 'none' }}
        onChange={handleBlockFileSelected}
      />
      {collapseFilter !== null && (
        <div className="collapse-banner">
          {collapseFilter.kind === 'level'
            ? `Showing entries down to column ${collapseFilter.level + 1} only.`
            : `Showing only rows padded with "${padValueForColumn(collapseFilter.level)}" in code column ${collapseFilter.level + 1}.`}
          <button type="button" onClick={() => setCollapseFilter(null)}>
            Show All
          </button>
        </div>
      )}
      <table className={`taxonomy-grid${locked ? ' taxonomy-grid-locked' : ''}`}>
        <thead>
          <tr>
            <th className="row-number-col" rowSpan={2}>
              &nbsp;
            </th>
            {!hideAllCodes && (
              <>
                <th colSpan={numLevels + delimiterPositions.length} className="section-heading">
                  Code
                </th>
                <th className="gap-col">&nbsp;</th>
              </>
            )}
            <th colSpan={numLevels + 1} className="section-heading">
              Description
            </th>
            <th className="row-actions-col">&nbsp;</th>
          </tr>
          <tr>
            {!hideAllCodes && (
              <>
                {levels.map((level) => (
                  <Fragment key={`code-h-${level}`}>
                    {/* James's report: the frozen header showed scrolled-past body rows bleeding
                        through it — getLevelColor returns undefined for every UNCOLOURED level
                        (Section 4.2's own alternating design, fine for an ordinary body cell
                        resting on .grid-wrapper's opaque white background), which left this cell
                        with no background at all. Invisible before the header could ever sit on
                        top of scrolled content; very visible now that it does. */}
                    <th className="code-col" style={{ backgroundColor: getLevelColor(level) ?? '#fff' }}>
                      <div className="level-header">
                        <span>{level + 1}</span>
                        <button
                          type="button"
                          className={`collapse-caret${collapseFilter?.kind === 'codeDot' && collapseFilter.level === level ? ' collapse-caret-active' : ''}`}
                          onClick={() =>
                            setCollapseFilter(
                              collapseFilter?.kind === 'codeDot' && collapseFilter.level === level
                                ? null
                                : { kind: 'codeDot', level },
                            )
                          }
                          title={
                            collapseFilter?.kind === 'codeDot' && collapseFilter.level === level
                              ? 'Show all rows again'
                              : `Filter — show only rows padded with "${padValueForColumn(level)}" in this column`
                          }
                        >
                          ▾
                        </button>
                      </div>
                    </th>
                    {delimiterPositions.includes(level + 1) && <th className="delim-col">&nbsp;</th>}
                  </Fragment>
                ))}
                <th className="gap-col">&nbsp;</th>
              </>
            )}
            {levels.map((level) => (
              <th
                key={`desc-h-${level}`}
                className="desc-col"
                style={{ backgroundColor: getLevelColor(level) ?? '#fff' }}
              >
                <div className="level-header">
                  <span>{level + 1}</span>
                  <button
                    type="button"
                    className={`collapse-caret${collapseFilter?.kind === 'level' && collapseFilter.level === level ? ' collapse-caret-active' : ''}`}
                    onClick={() =>
                      setCollapseFilter(
                        collapseFilter?.kind === 'level' && collapseFilter.level === level
                          ? null
                          : { kind: 'level', level },
                      )
                    }
                    title={
                      collapseFilter?.kind === 'level' && collapseFilter.level === level
                        ? 'Show all rows again'
                        : `Filter/Collapse — hide rows with descriptions beyond column ${level + 1}`
                    }
                  >
                    ▾
                  </button>
                </div>
              </th>
            ))}
            <th className="overflow-col" style={{ width: `${overflowChars}ch` }}>
              &nbsp;
            </th>
            {suffixes.map((suffix, index) => (
              <Fragment key={`suffix-h-${index}`}>
                <th className="delim-col">&nbsp;</th>
                <th className="suffix-col" style={{ width: `${suffix.width}ch` }}>
                  Suffix {index + 1}
                </th>
              </Fragment>
            ))}
            <th className="row-actions-col">&nbsp;</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rowIndex) => {
            const isFilteredOut =
              collapseFilter?.kind === 'level'
                ? levelOf(row) > collapseFilter.level
                : collapseFilter?.kind === 'codeDot'
                  ? (row.codes[collapseFilter.level] ?? '') !== padValueForColumn(collapseFilter.level)
                  : false;
            const rowClasses = [
              moveMode?.rowIds.has(row.id) ? 'row-moving' : copyMode?.rowIds.has(row.id) ? 'row-copying' : null,
              isFilteredOut ? 'row-collapsed' : null,
              row.protected ? 'row-protected' : null,
              row.importIssue ? 'row-import-issue' : null,
            ]
              .filter(Boolean)
              .join(' ');
            return (
            <tr
              key={row.id}
              className={rowClasses || undefined}
            >
              <td className="row-number-col">{rowIndex + 1}</td>
              {!hideAllCodes && (
                <>
                  {levels.map((level) => {
                    const isCodeSelected =
                      !!selection &&
                      selection.rowIds.has(row.id) &&
                      (selection.allColumns ||
                        (selection.kind === 'code' &&
                          level >= selection.level &&
                          level <= (selection.levelEnd ?? selection.level)));
                    return (
                      <Fragment key={`code-${row.id}-${level}`}>
                        <td
                          className={`code-col${isCodeSelected ? ' code-col-selected' : ''}`}
                          style={{ backgroundColor: getLevelColor(level) }}
                          data-cell-kind="code"
                          data-row-id={row.id}
                          data-level={level}
                          onMouseDown={(e) => handleCellMouseDown('code', row.id, level, e)}
                          onMouseEnter={() => handleCellMouseEnter('code', row.id, level)}
                          onContextMenu={(e) => handleCellContextMenu('code', row.id, level, e)}
                        >
                          <input
                            id={codeInputId(level, row.id)}
                            className="code-cell"
                            type="text"
                            autoComplete="off"
                            // James's report (2026-12-01): a blank single-character code cell in
                            // a row that already has a real code in column 1 -- but never column
                            // 1 itself, and never a row with no code anywhere -- popped a native,
                            // empty-looking browser bubble that vanished on its own after a few
                            // seconds. That's exactly the layout Chrome's own verification-code/
                            // OTP-autofill heuristic looks for (one adjacent single-character box
                            // already filled, the next ones still blank) -- autoComplete="off"
                            // is the standard way to opt a field out of that.
                            maxLength={level === 0 ? column1CodeLength : 1}
                            style={level === 0 && column1CodeLength > 1 ? { width: `${column1CodeLength}ch` } : undefined}
                            value={row.codes[level] ?? ''}
                            onChange={(e) => updateCode(row.id, level, e.target.value)}
                            onKeyDown={(e) => handleCellKeyDown(e, 'code', level, rowIndex)}
                            // Select-all-on-focus is right for the ordinary single-character
                            // case (the ONLY way to type there is to replace whatever's already
                            // in the cell), but a widened, multi-character column-1 cell types
                            // natively and is meant to be clicked into and extended/edited like
                            // any other text field — selecting everything on focus silently
                            // discarded the existing value the instant the user clicked back in
                            // to add more characters (James's report: widening column 1 to 3
                            // left only room for 2 new characters, because the first keystroke
                            // replaced the char already there instead of extending it).
                            onFocus={(e) => {
                              if (level === 0 && column1CodeLength > 1) return;
                              e.currentTarget.select();
                            }}
                            onBlur={() => {
                              // A multi-character column-1 value deliberately left shorter than
                              // the maximum never reached the "full length" point the order
                              // check above fires at while typing — check it now, once, on the
                              // way out of the cell. Skipped whenever a dialog (confirmDialog:
                              // Override, "0" warning, etc.) is already open — that's exactly
                              // what just blurred this input (its own useEffect steals focus the
                              // moment it appears), not a genuine "user left the cell" blur, and
                              // re-checking the stale, not-yet-committed value here would open a
                              // second dialog for it that clobbers the real one's own Override.
                              const current = row.codes[level] ?? '';
                              if (
                                !confirmDialog &&
                                level === 0 &&
                                column1CodeLength > 1 &&
                                current.length > 0 &&
                                current.length < column1CodeLength
                              ) {
                                updateCode(row.id, level, current, { forceOrderCheck: true });
                              }
                            }}
                          />
                        </td>
                        {delimiterPositions.includes(level + 1) && (
                          <td className="delim-col" onContextMenu={handleDelimiterContextMenu}>
                            {codeDelimiterChar}
                          </td>
                        )}
                      </Fragment>
                    );
                  })}
                  <td className="gap-col">&nbsp;</td>
                </>
              )}
              {levels.map((level) => {
                const isSelected =
                  !!selection &&
                  selection.rowIds.has(row.id) &&
                  (selection.allColumns || (selection.kind === 'desc' && selection.level === level));
                return (
                  <td
                    key={`desc-${row.id}-${level}`}
                    className={`desc-col${isSelected ? ' desc-col-selected' : ''}`}
                    style={{ backgroundColor: getLevelColor(level) }}
                    data-cell-kind="desc"
                    data-row-id={row.id}
                    data-level={level}
                    onMouseDown={(e) => handleCellMouseDown('desc', row.id, level, e)}
                    onMouseEnter={() => handleCellMouseEnter('desc', row.id, level)}
                    onContextMenu={(e) => handleCellContextMenu('desc', row.id, level, e)}
                  >
                    <input
                      id={descInputId(level, row.id)}
                      className="desc-cell"
                      style={{
                        width: `${Math.max(1, (row.descriptions[level]?.length ?? 0) + 2)}ch`,
                      }}
                      type="text"
                      // James asked whether spell checking needs a separate add-in — it doesn't;
                      // this just makes the browser's own native spellcheck explicit rather than
                      // relying on whatever a given browser defaults an <input> to.
                      spellCheck
                      // Column 1 is forced to ALL CAPS as you type (Section 4.3) — hinting the
                      // same at the virtual-keyboard level, so a mobile/tablet keyboard visibly
                      // shows itself shifted into caps for this field, like a locked Caps Lock.
                      autoCapitalize={level === 0 && !properCaseOnly ? 'characters' : undefined}
                      value={row.descriptions[level] ?? ''}
                      onChange={(e) => updateDescription(row.id, level, e.target.value)}
                      onKeyDown={(e) => handleCellKeyDown(e, 'desc', level, rowIndex)}
                      onBlur={() => {
                        // Audit Taxonomy's own panel is already the active guidance while it's
                        // open — none of this blur handler's dialogs (all deferred via
                        // openDescDialogDeferred) should compete with it for the same click
                        // (James's report: they can stack visually and misdirect a click meant
                        // for the Audit panel underneath). Every "warned" ref below is left
                        // untouched by skipping this early, so a genuinely still-relevant notice
                        // gets its normal turn again on a later blur once Audit closes.
                        if (auditActive || autoCodeOverflowActive) return;
                        // Shown once leaving the cell, not on the first keystroke — a popup
                        // grabbing focus mid-word would swallow the rest of what's being typed.
                        // Deferred a tick past the blur itself: blur fires as part of whatever
                        // click moved focus away (e.g. "+ Add Row"), and showing the overlay
                        // within that same synchronous dispatch can cover the very element being
                        // clicked before its own click finishes — swallowing that click instead
                        // of acting on it.
                        // Highest priority: the item-count warning updateDescription marked as
                        // pending (a blank -> non-blank edit that may have pushed this segment
                        // past ideal size). Checked here, once, with the finished text — not
                        // mid-keystroke, which used to steal focus after just the first character.
                        // James's report: 7 is the IDEAL count (Section 6.7), not the threshold —
                        // only 8+ should prompt, same fix as updateCode's own copy of this check.
                        const itemCountKey = `${row.id}:${level}`;
                        let itemCountFiredThisBlur = false;
                        if (descItemCountPendingRef.current.has(itemCountKey)) {
                          descItemCountPendingRef.current.delete(itemCountKey);
                          const count = countSegmentDescriptions(rowIndex, level, rows);
                          if (count > 7) {
                            itemCountFiredThisBlur = true;
                            openDescDialogDeferred(() =>
                              setConfirmDialog({
                                message:
                                  count >= 9
                                    ? `${count} entries, ideal number of entries is seven plus or minus two, seriously consider splitting this section in two`
                                    : `${count} entries, ideal number of entries is seven plus or minus two, consider splitting this section in two`,
                                confirmLabel: 'Override',
                                defaultToCancel: true,
                                onConfirm: () => {},
                              }),
                            );
                          }
                        }
                        // Second priority: this edit may have left the row immediately below as
                        // an orphan — more than one column deeper with nothing bridging the gap
                        // (typically from Insert Row placing a new, shallower heading directly
                        // above pre-existing deeper content). Warned once per row while the
                        // condition holds, cleared once it's fixed so it can warn again later.
                        const orphanRowId = findOrphanChildRowId(rows, row.id);
                        const orphanFiredThisBlur =
                          !itemCountFiredThisBlur && !!orphanRowId && !orphanChildWarnedRef.current.has(orphanRowId);
                        if (orphanRowId) {
                          if (orphanFiredThisBlur) {
                            orphanChildWarnedRef.current.add(orphanRowId);
                            openDescDialogDeferred(() => setOrphanChildWarningRowId(orphanRowId));
                          }
                        } else {
                          orphanChildWarnedRef.current.delete(row.id);
                        }
                        // James's report, three times now: the ALL CAPS heading notice kept
                        // firing in cases that read as wrong from the outside -- first on a
                        // getModifierState('CapsLock') misread, then even once that was replaced
                        // with a "did the raw keystrokes actually contain lowercase" check, since
                        // by the time Enter is pressed the force-uppercase has already made the
                        // text visibly correct and a notice saying "should be capitalized" reads
                        // as contradicting what's right there on screen. Removed outright rather
                        // than attempt a fourth refinement -- the force-uppercase itself is silent
                        // and self-explanatory enough not to need one.
                        // James's report: a currently-childless (leaf) entry typed in ALL CAPS
                        // while its nearest sibling at the same level already reads Proper Case —
                        // likely an accidental Caps Lock rather than "this one will have
                        // children". Skipped entirely under Proper Case throughout, same as the
                        // other case-related notices.
                        const leafCaseMismatchRowId = properCaseOnly ? null : findLeafCaseMismatch(rows, row.id);
                        const leafCaseMismatchFiredThisBlur =
                          !itemCountFiredThisBlur &&
                          !orphanFiredThisBlur &&
                          !!leafCaseMismatchRowId &&
                          !leafCaseMismatchWarnedRef.current.has(leafCaseMismatchRowId);
                        if (leafCaseMismatchRowId) {
                          if (leafCaseMismatchFiredThisBlur) {
                            leafCaseMismatchWarnedRef.current.add(leafCaseMismatchRowId);
                            openDescDialogDeferred(() => setLeafCaseMismatchWarningRowId(leafCaseMismatchRowId));
                          }
                        } else {
                          leafCaseMismatchWarnedRef.current.delete(row.id);
                        }
                        // A later sibling being typed just now is exactly what can turn an
                        // EARLIER "Other" row into a violation without that earlier cell ever
                        // being touched again, so the whole sibling group is re-checked here,
                        // not just this row.
                        const groupViolators = findOtherNotLastInGroup(rows, row.id);
                        const toWarn =
                          !itemCountFiredThisBlur &&
                          !orphanFiredThisBlur &&
                          !leafCaseMismatchFiredThisBlur &&
                          groupViolators.find((id) => !otherNotLastWarnedRef.current.has(id));
                        if (toWarn) {
                          otherNotLastWarnedRef.current.add(toWarn);
                          openDescDialogDeferred(() => setOtherNotLastWarningRowId(toWarn));
                        } else if (!isOtherEntryNotLast(rows, row.id)) {
                          otherNotLastWarnedRef.current.delete(row.id);
                        }
                        const multiCharOrderNoticeFiredThisBlur =
                          !itemCountFiredThisBlur &&
                          !orphanFiredThisBlur &&
                          !leafCaseMismatchFiredThisBlur &&
                          !toWarn &&
                          column1CodeLength > 1 &&
                          level === 0 &&
                          !multiCharOrderNoticeShownRef.current &&
                          !!(row.descriptions[0] ?? '').trim();
                        if (multiCharOrderNoticeFiredThisBlur) {
                          multiCharOrderNoticeShownRef.current = true;
                          openDescDialogDeferred(() => setShowMultiCharOrderNotice(true));
                        }
                        // The earlier, softer nudge — fires the moment this row's own text reads
                        // as Other/Miscellaneous, regardless of position — skipped when the
                        // stronger not-last dialog is already firing this same blur, so no two
                        // overlays ever stack; not marked as "warned" when skipped this way, so
                        // it still gets its own turn on a later blur once nothing else is
                        // competing for the dialog.
                        const startsOtherOrMisc = isOtherOrMiscellaneousLabel(row.descriptions[level] ?? '');
                        if (!startsOtherOrMisc) {
                          otherEncounteredWarnedRef.current.delete(row.id);
                        } else if (
                          !otherEncounteredWarnedRef.current.has(row.id) &&
                          !itemCountFiredThisBlur &&
                          !orphanFiredThisBlur &&
                          !toWarn &&
                          !leafCaseMismatchFiredThisBlur &&
                          !multiCharOrderNoticeFiredThisBlur
                        ) {
                          otherEncounteredWarnedRef.current.add(row.id);
                          openDescDialogDeferred(() => setOtherEncounteredWarningRowId(row.id));
                        }
                      }}
                    />
                  </td>
                );
              })}
              <td className="overflow-col" style={{ width: `${overflowChars}ch` }} />
              {suffixes.map((suffix, index) => {
                const isSuffixSelected =
                  selection?.kind === 'suffix' && selection.level === index && selection.rowIds.has(row.id);
                return (
                  <Fragment key={`suffix-${row.id}-${index}`}>
                    <td className="delim-col" onContextMenu={handleDelimiterContextMenu}>
                      {suffix.delimiter || '-'}
                    </td>
                    <td
                      className={`suffix-col${isSuffixSelected ? ' desc-col-selected' : ''}`}
                      data-cell-kind="suffix"
                      data-row-id={row.id}
                      data-level={index}
                      onMouseDown={(e) => handleCellMouseDown('suffix', row.id, index, e)}
                      onMouseEnter={() => handleCellMouseEnter('suffix', row.id, index)}
                      onContextMenu={(e) => handleCellContextMenu('suffix', row.id, index, e)}
                    >
                      <input
                        id={suffixInputId(index, row.id)}
                        className="suffix-cell"
                        type="text"
                        maxLength={suffix.width}
                        value={row.suffixValues[index] ?? ''}
                        onFocus={() => {
                          suffixEditOriginalRef.current = { rowId: row.id, index, value: row.suffixValues[index] ?? '' };
                        }}
                        onChange={(e) => updateSuffix(row.id, index, e.target.value)}
                        onBlur={() => checkSuffixDuplicate(row.id, index)}
                        onKeyDown={(e) => handleSuffixKeyDown(e, index, rowIndex)}
                      />
                    </td>
                  </Fragment>
                );
              })}
              <td className="row-actions-col">
                {row.note && (
                  <button
                    type="button"
                    className="note-indicator"
                    title={row.note}
                    onClick={() => {
                      setNoteEditDraft(row.note ?? '');
                      setNoteEditRowId(row.id);
                    }}
                  >
                    📝
                  </button>
                )}
                <button
                  type="button"
                  className="remove-row-btn"
                  onClick={() => deleteRow(row.id)}
                  title="Remove row"
                >
                  ×
                </button>
              </td>
            </tr>
            );
          })}
        </tbody>
      </table>
      <button type="button" className="add-row-btn" onClick={addRow}>
        + Add Row
      </button>

      {moveMode && (
        <p className="move-mode-banner">
          Click a row to move the selected {moveMode.rowIds.size} row
          {moveMode.rowIds.size > 1 ? 's' : ''} there — Escape to cancel.
        </p>
      )}

      {copyMode && (
        <p className="move-mode-banner">
          Click a row to copy the selected {copyMode.rowIds.size} row
          {copyMode.rowIds.size > 1 ? 's' : ''} there — Escape to cancel.
        </p>
      )}

      {findResults && (
        <p className="move-mode-banner">
          Match {findResults.index + 1} of {findResults.matches.length} for "{findResults.query}"
          {findResults.matches.length > 1 && (
            <button type="button" className="find-next-btn" onClick={findNext}>
              Next
            </button>
          )}
          <button type="button" className="find-next-btn" onClick={() => setFindResults(null)}>
            Done
          </button>
        </p>
      )}

      {delimNotice && (
        <ul
          className="context-menu"
          style={{ top: delimNotice.y, left: delimNotice.x }}
          onClick={(e) => e.stopPropagation()}
        >
          <li className="context-menu-disabled">Not editable</li>
        </ul>
      )}

      {contextMenu && (
        <ul
          ref={contextMenuRef}
          className="context-menu"
          style={{ top: contextMenu.y, left: contextMenu.x }}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Sequence per James's spreadsheet ("Taxonomy Builder Right Click Menus v1.2") —
              groups separated by a `context-menu-separator` border, same convention the
              "Add Row on Down Arrow" divider already used. Alpha Sort isn't in his sheet (added
              to the code menu the round before he sent it) — kept, grouped with the other
              order-related actions at the top, rather than dropped silently. */}
          {contextMenu.kind === 'desc' && (
            <>
              <li onClick={handleToggleCase} onMouseEnter={showMenuTooltip('menuDescToggleCase')} onMouseLeave={hideMenuTooltip}>
                Toggle Case
              </li>
              <li onClick={handleAlphaSort} onMouseEnter={showMenuTooltip('menuDescAlphaSort')} onMouseLeave={hideMenuTooltip}>
                Alpha Sort
              </li>
              <li
                onClick={() => requestPromoteDemote('promote')}
                onMouseEnter={showMenuTooltip('menuDescPromote')}
                onMouseLeave={hideMenuTooltip}
              >
                Promote
              </li>
              <li
                onClick={() => requestPromoteDemote('demote')}
                onMouseEnter={showMenuTooltip('menuDescDemote')}
                onMouseLeave={hideMenuTooltip}
              >
                Demote
              </li>
              <li
                className="context-menu-separator"
                onClick={handleAddColumnClick}
                onMouseEnter={showMenuTooltip('menuAddColumn')}
                onMouseLeave={hideMenuTooltip}
              >
                Add Column
              </li>
              <li onClick={handleDeleteColumnClick} onMouseEnter={showMenuTooltip('menuDeleteColumn')} onMouseLeave={hideMenuTooltip}>
                Delete Column
              </li>
              <li
                className="context-menu-separator"
                onClick={() => {
                  setAddRowOnDownArrow((v) => !v);
                  setContextMenu(null);
                }}
                onMouseEnter={showMenuTooltip('menuAddRowOnDownArrow')}
                onMouseLeave={hideMenuTooltip}
              >
                {addRowOnDownArrow ? '✓ ' : ''}Add Row on Down Arrow
              </li>
              <li onClick={handleCopyStart} onMouseEnter={showMenuTooltip('menuDescCopyRows')} onMouseLeave={hideMenuTooltip}>
                Copy Rows
              </li>
              <li onClick={handleMoveStart} onMouseEnter={showMenuTooltip('menuDescMove')} onMouseLeave={hideMenuTooltip}>
                Move
              </li>
              <li
                onClick={() => handleInsertRow('above')}
                onMouseEnter={showMenuTooltip('menuInsertRowAbove')}
                onMouseLeave={hideMenuTooltip}
              >
                {pendingInsertCount() > 1 ? `Insert ${pendingInsertCount()} Rows Above` : 'Insert Row Above'}
              </li>
              <li
                onClick={() => handleInsertRow('below')}
                onMouseEnter={showMenuTooltip('menuInsertRowBelow')}
                onMouseLeave={hideMenuTooltip}
              >
                {pendingInsertCount() > 1 ? `Insert ${pendingInsertCount()} Rows Below` : 'Insert Row Below'}
              </li>
              <li onClick={handleDeleteRowFromMenu} onMouseEnter={showMenuTooltip('menuDeleteRow')} onMouseLeave={hideMenuTooltip}>
                Delete Row
              </li>
              <li onClick={handleMarkAsDelete} onMouseEnter={showMenuTooltip('menuDescMarkAsDelete')} onMouseLeave={hideMenuTooltip}>
                Mark as Delete
              </li>
              <li
                className="context-menu-separator"
                onClick={handleExportBlockMenuClick}
                onMouseEnter={showMenuTooltip('menuExportBlock')}
                onMouseLeave={hideMenuTooltip}
              >
                Export Block
              </li>
              <li onClick={handleImportBlockMenuClick} onMouseEnter={showMenuTooltip('menuImportBlock')} onMouseLeave={hideMenuTooltip}>
                Import Block
              </li>
              <li
                className="context-menu-separator"
                onClick={handleOpenFind}
                onMouseEnter={showMenuTooltip('menuDescFind')}
                onMouseLeave={hideMenuTooltip}
              >
                Find…
              </li>
              <li onClick={handleOpenNoteEditor} onMouseEnter={showMenuTooltip('menuDescNote')} onMouseLeave={hideMenuTooltip}>
                {rows.find((r) => r.id === contextMenu.rowId)?.note ? 'Edit Note' : 'Add Note'}
              </li>
              <li onClick={() => handleGridMenuHelp('gridDescMenuHelp')}>Help</li>
            </>
          )}
          {contextMenu.kind === 'code' && (
            <>
              <li
                onClick={handleCheckAscendingOrder}
                onMouseEnter={showMenuTooltip('menuCheckAscendingOrder')}
                onMouseLeave={hideMenuTooltip}
              >
                Check Ascending Order
              </li>
              <li onClick={handleAlphaSortByCode} onMouseEnter={showMenuTooltip('menuCodeAlphaSort')} onMouseLeave={hideMenuTooltip}>
                Alpha Sort
              </li>
              <li onClick={handleCopyCodesBlock} onMouseEnter={showMenuTooltip('menuCopyCodes')} onMouseLeave={hideMenuTooltip}>
                Copy Codes
              </li>
              {codeClipboard && (
                <li onClick={handlePasteCodesBlock} onMouseEnter={showMenuTooltip('menuPasteCodes')} onMouseLeave={hideMenuTooltip}>
                  Paste Codes
                </li>
              )}
              <li onClick={handleDeleteCodes} onMouseEnter={showMenuTooltip('menuDeleteCodes')} onMouseLeave={hideMenuTooltip}>
                Delete Codes
              </li>
              <li onClick={handleClearAllCodes} onMouseEnter={showMenuTooltip('menuClearAllCodes')} onMouseLeave={hideMenuTooltip}>
                Clear Codes and Start Again
              </li>
              <li
                className="context-menu-separator"
                onClick={handleReplicateAbove}
                onMouseEnter={showMenuTooltip('menuReplicateAbove')}
                onMouseLeave={hideMenuTooltip}
              >
                Replicate Codes Above
              </li>
              <li onClick={handleReplicateBelow} onMouseEnter={showMenuTooltip('menuReplicateBelow')} onMouseLeave={hideMenuTooltip}>
                Replicate Codes Below
              </li>
              <li
                onClick={handleFillMissingCodes}
                onMouseEnter={showMenuTooltip('menuFillMissingCodes')}
                onMouseLeave={hideMenuTooltip}
              >
                Fill Missing Codes
              </li>
              <li
                className="context-menu-separator"
                onClick={handleAddColumnClick}
                onMouseEnter={showMenuTooltip('menuAddColumn')}
                onMouseLeave={hideMenuTooltip}
              >
                Add Column
              </li>
              <li onClick={handleDeleteColumnClick} onMouseEnter={showMenuTooltip('menuDeleteColumn')} onMouseLeave={hideMenuTooltip}>
                Delete Column
              </li>
              {contextMenu.level === 0 && numLevels === 1 && (
                <li
                  onClick={handleOpenWidthOfCol1}
                  onMouseEnter={showMenuTooltip('menuWidthOfCol1')}
                  onMouseLeave={hideMenuTooltip}
                >
                  Width of Col 1…
                </li>
              )}
              <li
                className="context-menu-separator"
                onClick={handleExportBlockMenuClick}
                onMouseEnter={showMenuTooltip('menuExportBlock')}
                onMouseLeave={hideMenuTooltip}
              >
                Export Block
              </li>
              <li onClick={handleImportBlockMenuClick} onMouseEnter={showMenuTooltip('menuImportBlock')} onMouseLeave={hideMenuTooltip}>
                Import Block
              </li>
              <li
                className="context-menu-separator"
                onClick={() => {
                  setAddRowOnDownArrow((v) => !v);
                  setContextMenu(null);
                }}
                onMouseEnter={showMenuTooltip('menuAddRowOnDownArrow')}
                onMouseLeave={hideMenuTooltip}
              >
                {addRowOnDownArrow ? '✓ ' : ''}Add Row on Down Arrow
              </li>
              <li
                onClick={() => handleInsertRow('above')}
                onMouseEnter={showMenuTooltip('menuInsertRowAbove')}
                onMouseLeave={hideMenuTooltip}
              >
                {pendingInsertCount() > 1 ? `Insert ${pendingInsertCount()} Rows Above` : 'Insert Row Above'}
              </li>
              <li
                onClick={() => handleInsertRow('below')}
                onMouseEnter={showMenuTooltip('menuInsertRowBelow')}
                onMouseLeave={hideMenuTooltip}
              >
                {pendingInsertCount() > 1 ? `Insert ${pendingInsertCount()} Rows Below` : 'Insert Row Below'}
              </li>
              <li onClick={handleDeleteRowFromMenu} onMouseEnter={showMenuTooltip('menuDeleteRow')} onMouseLeave={hideMenuTooltip}>
                Delete Row
              </li>
              <li
                className="context-menu-separator"
                onClick={handleGoToTop}
                onMouseEnter={showMenuTooltip('menuGoToTop')}
                onMouseLeave={hideMenuTooltip}
              >
                Go to Top
              </li>
              <li onClick={handleGoToEnd} onMouseEnter={showMenuTooltip('menuGoToEnd')} onMouseLeave={hideMenuTooltip}>
                Go to End
              </li>
              <li onClick={handleOpenGoToLine} onMouseEnter={showMenuTooltip('menuGoToLine')} onMouseLeave={hideMenuTooltip}>
                Go to Line…
              </li>
              <li onClick={handleOpenGoToCode} onMouseEnter={showMenuTooltip('menuGoToCode')} onMouseLeave={hideMenuTooltip}>
                Go to Code…
              </li>
              <li className="context-menu-separator" onClick={() => handleGridMenuHelp('gridCodeMenuHelp')}>
                Help
              </li>
            </>
          )}
          {contextMenu.kind === 'suffix' && (
            <>
              <li
                onClick={handleDuplicateSuffixToSelection}
                onMouseEnter={showMenuTooltip('menuSuffixDuplicate')}
                onMouseLeave={hideMenuTooltip}
              >
                Duplicate to Selected Rows
              </li>
              <li onClick={() => handleGridMenuHelp('gridSuffixMenuHelp')}>Help</li>
              <li
                className="context-menu-separator"
                onClick={() => {
                  setAddRowOnDownArrow((v) => !v);
                  setContextMenu(null);
                }}
                onMouseEnter={showMenuTooltip('menuAddRowOnDownArrow')}
                onMouseLeave={hideMenuTooltip}
              >
                {addRowOnDownArrow ? '✓ ' : ''}Add Row on Down Arrow
              </li>
              <li
                onClick={() => handleInsertRow('above')}
                onMouseEnter={showMenuTooltip('menuInsertRowAbove')}
                onMouseLeave={hideMenuTooltip}
              >
                {pendingInsertCount() > 1 ? `Insert ${pendingInsertCount()} Rows Above` : 'Insert Row Above'}
              </li>
              <li
                onClick={() => handleInsertRow('below')}
                onMouseEnter={showMenuTooltip('menuInsertRowBelow')}
                onMouseLeave={hideMenuTooltip}
              >
                {pendingInsertCount() > 1 ? `Insert ${pendingInsertCount()} Rows Below` : 'Insert Row Below'}
              </li>
              <li onClick={handleDeleteRowFromMenu} onMouseEnter={showMenuTooltip('menuDeleteRow')} onMouseLeave={hideMenuTooltip}>
                Delete Row
              </li>
            </>
          )}
        </ul>
      )}
      <MenuTooltipPortal tooltip={menuTooltip} helpText={helpText} />

      {confirmDialog && (
        <div
          className="validation-overlay"
          onClick={() => {
            setConfirmDialog(null);
            restoreFocusAfterDescDialog();
          }}
        >
          <div
            ref={confirmDialogRef}
            className="validation-dialog"
            tabIndex={-1}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
          >
            <p>{confirmDialog.message}</p>
            {confirmDialog.reviewRowIds && confirmDialog.reviewRowIds.length > 0 && (
              <div className="confirm-dialog-review">
                <p>
                  Row {reviewStep + 1} of {confirmDialog.reviewRowIds.length} — scrolled into view behind this dialog.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    const ids = confirmDialog.reviewRowIds!;
                    const next = (reviewStep + 1) % ids.length;
                    setReviewStep(next);
                    focusDeleteColumnReviewRow(ids[next]);
                  }}
                >
                  Next Row
                </button>
              </div>
            )}
            <div className="confirm-dialog-actions">
              {(() => {
                const cancelButton = (
                  <button
                    key="cancel"
                    type="button"
                    onClick={() => {
                      setConfirmDialog(null);
                      restoreFocusAfterDescDialog();
                    }}
                  >
                    {confirmDialog.cancelLabel ?? 'Cancel'}
                  </button>
                );
                const confirmButton = (
                  <button
                    key="confirm"
                    type="button"
                    onClick={() => {
                      confirmDialog.onConfirm();
                      setConfirmDialog(null);
                      restoreFocusAfterDescDialog();
                    }}
                  >
                    {confirmDialog.confirmLabel ?? 'Delete'}
                  </button>
                );
                // James's ask: an actual computed fix, when one exists, is the one response that's
                // genuinely correct — ahead of both Cancel (abandons the edit) and Override
                // (deliberately keeps the invalid value) — so it takes the default (last/blue) slot.
                if (confirmDialog.onSuggest) {
                  const suggestButton = (
                    <button
                      key="suggest"
                      type="button"
                      onClick={() => {
                        confirmDialog.onSuggest?.();
                        setConfirmDialog(null);
                        restoreFocusAfterDescDialog();
                      }}
                    >
                      {confirmDialog.suggestLabel}
                    </button>
                  );
                  return [cancelButton, confirmButton, suggestButton];
                }
                // Last button = default (Enter-activated, styled blue) — see the confirmDialog
                // state's own comment: declining an override of a recommended practice is the
                // one that goes last here, not the override itself.
                return confirmDialog.defaultToCancel ? [confirmButton, cancelButton] : [cancelButton, confirmButton];
              })()}
            </div>
          </div>
        </div>
      )}

      {gapChoiceDialog && (
        <div className="validation-overlay" onClick={() => setGapChoiceDialog(null)}>
          <div className="validation-dialog" tabIndex={-1} onClick={(e) => e.stopPropagation()}>
            <p>How do you want me to fill the codes?</p>
            <select
              className="library-category-select"
              value={gapChoiceDialog.value}
              onChange={(e) => setGapChoiceDialog({ ...gapChoiceDialog, value: Number(e.target.value) })}
            >
              {gapChoiceDialog.options.map((g) => (
                <option key={g} value={g}>
                  {gapOptionLabel(g)}
                </option>
              ))}
            </select>
            <p className="workflow-menu-hint">Only gaps that actually fit this group are offered.</p>
            <div className="confirm-dialog-actions">
              <button type="button" onClick={() => setGapChoiceDialog(null)}>
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  runFillMissingCodes(gapChoiceDialog.level, gapChoiceDialog.value, gapChoiceDialog.clickedRowIdx);
                  setGapChoiceDialog(null);
                }}
              >
                Fill Codes
              </button>
            </div>
          </div>
        </div>
      )}

      {widthOfCol1Dialog && (
        <div className="validation-overlay" onClick={() => setWidthOfCol1Dialog(null)}>
          <div className="validation-dialog" tabIndex={-1} onClick={(e) => e.stopPropagation()}>
            <p>Set the width of Column 1 (code characters):</p>
            <select
              className="library-category-select"
              value={widthOfCol1Dialog.value}
              onChange={(e) => setWidthOfCol1Dialog({ value: Number(e.target.value) })}
            >
              {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>
                  {n} character{n === 1 ? '' : 's'}
                </option>
              ))}
            </select>
            <div className="confirm-dialog-actions">
              <button type="button" onClick={() => setWidthOfCol1Dialog(null)}>
                Cancel
              </button>
              <button type="button" onClick={() => applyWidthOfCol1(widthOfCol1Dialog.value)}>
                Apply
              </button>
            </div>
          </div>
        </div>
      )}

      {promoteDemoteChoice && (
        <div className="validation-overlay" onClick={() => setPromoteDemoteChoice(null)}>
          <div
            ref={promoteDemoteDialogRef}
            className="validation-dialog"
            tabIndex={-1}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
          >
            <p>
              {promoteDemoteChoice.direction === 'promote' ? 'Promote' : 'Demote'} just this
              entry, or this entry and its children?
            </p>
            <div className="confirm-dialog-actions">
              <button type="button" onClick={() => setPromoteDemoteChoice(null)}>
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  handlePromoteDemote(promoteDemoteChoice.direction, 'entry');
                  setPromoteDemoteChoice(null);
                }}
              >
                Just This Entry
              </button>
              <button
                type="button"
                onClick={() => {
                  handlePromoteDemote(promoteDemoteChoice.direction, 'withChildren');
                  setPromoteDemoteChoice(null);
                }}
              >
                Entry + Children
              </button>
            </div>
          </div>
        </div>
      )}

      {suffixDuplicateChoice && (
        <div className="validation-overlay" onClick={() => setSuffixDuplicateChoice(null)}>
          <div
            ref={suffixDuplicateDialogRef}
            className="validation-dialog"
            tabIndex={-1}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
          >
            <p>Duplicate Entry</p>
            <div className="confirm-dialog-actions">
              <button
                type="button"
                onClick={() => {
                  updateSuffix(suffixDuplicateChoice.rowId, suffixDuplicateChoice.index, suffixDuplicateChoice.previousValue);
                  setSuffixDuplicateChoice(null);
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const { rowId, index } = suffixDuplicateChoice;
                  setSuffixDuplicateChoice(null);
                  const input = document.getElementById(suffixInputId(index, rowId)) as HTMLInputElement | null;
                  input?.focus();
                  input?.select();
                }}
              >
                Edit
              </button>
              <button type="button" onClick={() => setSuffixDuplicateChoice(null)}>
                Accept
              </button>
            </div>
          </div>
        </div>
      )}

      {moveTarget && (
        <div
          className="validation-overlay"
          onClick={() => {
            setMoveTarget(null);
            setMoveMode(null);
          }}
        >
          <div
            ref={moveDialogRef}
            className="validation-dialog"
            tabIndex={-1}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
          >
            <p>Insert the moved row(s) above or below this row?</p>
            <div className="confirm-dialog-actions">
              <button
                type="button"
                onClick={() => {
                  setMoveTarget(null);
                  setMoveMode(null);
                }}
              >
                Cancel
              </button>
              <button type="button" onClick={() => executeMove('above')}>
                Insert Above
              </button>
              <button type="button" onClick={() => executeMove('below')}>
                Insert Below
              </button>
            </div>
          </div>
        </div>
      )}

      {copyTarget && (
        <div
          className="validation-overlay"
          onClick={() => {
            setCopyTarget(null);
            setCopyMode(null);
          }}
        >
          <div
            ref={copyDialogRef}
            className="validation-dialog"
            tabIndex={-1}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
          >
            <p>Insert the copied row(s) above or below this row?</p>
            <div className="confirm-dialog-actions">
              <button
                type="button"
                onClick={() => {
                  setCopyTarget(null);
                  setCopyMode(null);
                }}
              >
                Cancel
              </button>
              <button type="button" onClick={() => executeCopy('above')}>
                Insert Above
              </button>
              <button type="button" onClick={() => executeCopy('below')}>
                Insert Below
              </button>
            </div>
          </div>
        </div>
      )}

      {validationError && (
        <div className="validation-overlay" onClick={dismissValidationError}>
          <div
            ref={dialogRef}
            className="validation-dialog"
            tabIndex={-1}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              // Absorb every keystroke while the dialog is up — including a buffered
              // Enter from typing that hasn't reached the browser yet — so nothing can
              // dismiss it or leak through to the grid underneath except a real click.
              e.preventDefault();
              e.stopPropagation();
            }}
          >
            <p>{validationError}</p>
            <button type="button" onClick={dismissValidationError}>
              OK
            </button>
          </div>
        </div>
      )}


      {showMultiCharOrderNotice && (
        <div
          className="validation-overlay"
          onClick={() => {
            setShowMultiCharOrderNotice(false);
            restoreFocusAfterDescDialog();
          }}
        >
          <div className="validation-dialog" onClick={(e) => e.stopPropagation()}>
            <p>
              With a multi-character Column 1 code, it helps to enter descriptions in the
              alphabetical order you'd like their codes to end up in — much easier to keep codes
              in ascending order that way.
            </p>
            <button
              type="button"
              onClick={() => {
                setShowMultiCharOrderNotice(false);
                restoreFocusAfterDescDialog();
              }}
            >
              OK
            </button>
          </div>
        </div>
      )}

      {showCodeCaseNotice && (
        <div className="validation-overlay" onClick={() => setShowCodeCaseNotice(false)}>
          <div className="validation-dialog" onClick={(e) => e.stopPropagation()}>
            <p>Codes typed in the wrong case are automatically converted to match this taxonomy's Code Restriction.</p>
            <button type="button" onClick={() => setShowCodeCaseNotice(false)}>
              OK
            </button>
          </div>
        </div>
      )}

      {orphanChildWarningRowId && (
        <div
          className="validation-overlay"
          onClick={() => {
            setOrphanChildWarningRowId(null);
            restoreFocusAfterDescDialog();
          }}
        >
          <div className="validation-dialog" onClick={(e) => e.stopPropagation()}>
            <p>Remember to add child descriptions that respect the hierarchy</p>
            <button
              type="button"
              onClick={() => {
                setOrphanChildWarningRowId(null);
                restoreFocusAfterDescDialog();
              }}
            >
              OK
            </button>
          </div>
        </div>
      )}

      {leafCaseMismatchWarningRowId && (
        <div
          className="validation-overlay"
          onClick={() => {
            setLeafCaseMismatchWarningRowId(null);
            restoreFocusAfterDescDialog();
          }}
        >
          <div className="validation-dialog" onClick={(e) => e.stopPropagation()}>
            <p>
              This entry is in ALL CAPS, but the entry above it at this level is in Proper Case —
              entries with no children of their own are normally Proper Case; only entries with
              children go in ALL CAPS.
            </p>
            <div className="confirm-dialog-actions">
              <button
                type="button"
                onClick={() => {
                  setLeafCaseMismatchWarningRowId(null);
                  restoreFocusAfterDescDialog();
                }}
              >
                Keep as ALL CAPS
              </button>
              <button
                type="button"
                onClick={() => {
                  const rowId = leafCaseMismatchWarningRowId;
                  onChange(
                    rows.map((row) =>
                      row.id === rowId
                        ? {
                            ...row,
                            descriptions: row.descriptions.map((d) =>
                              d ? toProperCasePreservingAbbreviations(d, customAbbreviations) : d,
                            ),
                          }
                        : row,
                    ),
                  );
                  setLeafCaseMismatchWarningRowId(null);
                  restoreFocusAfterDescDialog();
                }}
              >
                Fix to Proper Case
              </button>
            </div>
          </div>
        </div>
      )}

      {otherNotLastWarningRowId && (
        <div
          className="validation-overlay"
          onClick={() => {
            setOtherNotLastWarningRowId(null);
            restoreFocusAfterDescDialog();
          }}
        >
          <div className="validation-dialog" onClick={(e) => e.stopPropagation()}>
            <p>Other or Miscellaneous Should be the Last Entry in a Segment</p>
            <button
              type="button"
              onClick={() => {
                setOtherNotLastWarningRowId(null);
                restoreFocusAfterDescDialog();
              }}
            >
              OK
            </button>
          </div>
        </div>
      )}

      {otherEncounteredWarningRowId && (
        <div
          className="validation-overlay"
          onClick={() => {
            setOtherEncounteredWarningRowId(null);
            restoreFocusAfterDescDialog();
          }}
        >
          <div className="validation-dialog" onClick={(e) => e.stopPropagation()}>
            <p>
              It is recommended that "Other" and "Miscellaneous" should be at end of the segment and coded 9 / Z / z —
              please confirm
            </p>
            <button
              type="button"
              onClick={() => {
                setOtherEncounteredWarningRowId(null);
                restoreFocusAfterDescDialog();
              }}
            >
              Confirm
            </button>
          </div>
        </div>
      )}

      {noteEditRowId && (
        <div className="validation-overlay" onClick={() => setNoteEditRowId(null)}>
          <div className="validation-dialog note-dialog" onClick={(e) => e.stopPropagation()}>
            <p>Note</p>
            <textarea
              className="note-textarea"
              value={noteEditDraft}
              onChange={(e) => setNoteEditDraft(e.target.value)}
              autoFocus
              rows={5}
            />
            <div className="confirm-dialog-actions">
              <button type="button" onClick={() => setNoteEditRowId(null)}>
                Cancel
              </button>
              {rows.find((r) => r.id === noteEditRowId)?.note && (
                <button type="button" onClick={handleDeleteNote}>
                  Delete Note
                </button>
              )}
              <button type="button" onClick={handleSaveNote}>
                Save
              </button>
            </div>
          </div>
        </div>
      )}

      {memoPrompt && (
        <div className="validation-overlay" onClick={() => { setMemoPrompt(null); setMemoDraft(''); }}>
          <div className="validation-dialog note-dialog" onClick={(e) => e.stopPropagation()}>
            <p>{memoPrompt.message}</p>
            <textarea
              className="note-textarea"
              value={memoDraft}
              onChange={(e) => setMemoDraft(e.target.value)}
              autoFocus
              rows={4}
            />
            <div className="confirm-dialog-actions">
              <button type="button" onClick={() => { setMemoPrompt(null); setMemoDraft(''); }}>
                Cancel
              </button>
              <button
                type="button"
                disabled={!memoDraft.trim()}
                onClick={() => {
                  const memo = memoDraft.trim();
                  const onConfirm = memoPrompt.onConfirm;
                  setMemoPrompt(null);
                  setMemoDraft('');
                  onConfirm(memo);
                }}
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}

      {showFindDialog && (
        <div className="validation-overlay" onClick={() => setShowFindDialog(false)}>
          <div className="validation-dialog" onClick={(e) => e.stopPropagation()}>
            <p>Find in descriptions:</p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                runFind();
              }}
            >
              <input
                type="text"
                autoFocus
                value={findQuery}
                onChange={(e) => setFindQuery(e.target.value)}
                onFocus={(e) => e.target.select()}
                placeholder="Text to search for"
              />
              <div className="confirm-dialog-actions">
                <button type="button" onClick={() => setShowFindDialog(false)}>
                  Cancel
                </button>
                <button type="submit">Find</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {goToPrompt && (
        <div className="validation-overlay" onClick={() => setGoToPrompt(null)}>
          <div className="validation-dialog" onClick={(e) => e.stopPropagation()}>
            <p>{goToPrompt.mode === 'line' ? 'Go to row number:' : 'Go to code:'}</p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                runGoTo();
              }}
            >
              <input
                type="text"
                autoFocus
                value={goToInput}
                onChange={(e) => setGoToInput(e.target.value)}
                placeholder={goToPrompt.mode === 'line' ? `1 to ${rows.length}` : 'e.g. 8'}
              />
              <div className="confirm-dialog-actions">
                <button type="button" onClick={() => setGoToPrompt(null)}>
                  Cancel
                </button>
                <button type="submit">Go</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {addColumnsChoice && (
        <div
          className="validation-overlay"
          onClick={() => {
            setAddColumnsChoice(null);
            setPendingImport(null);
          }}
        >
          <div
            ref={addColumnsDialogRef}
            className="validation-dialog"
            tabIndex={-1}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
          >
            <p>
              This will add {addColumnsChoice.addCount} column{addColumnsChoice.addCount === 1 ? '' : 's'}
            </p>
            <div className="confirm-dialog-actions">
              <button
                type="button"
                onClick={() => {
                  setAddColumnsChoice(null);
                  setPendingImport(null);
                }}
              >
                Abort
              </button>
              <button
                type="button"
                onClick={() => {
                  const pending = pendingImport;
                  setAddColumnsChoice(null);
                  if (pending) continueImportAfterColumns(pending);
                }}
              >
                Add Columns
              </button>
            </div>
          </div>
        </div>
      )}

      {suffix1SourceChoice && (
        <div
          className="validation-overlay"
          onClick={() => {
            setSuffix1SourceChoice(false);
            setPendingImport(null);
          }}
        >
          <div
            ref={suffix1SourceDialogRef}
            className="validation-dialog"
            tabIndex={-1}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
          >
            <p>Enter Text for Suffix 1 or Use Existing Text?</p>
            <div className="confirm-dialog-actions">
              <button
                type="button"
                onClick={() => {
                  setSuffix1SourceChoice(false);
                  setPendingImport(null);
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setSuffix1SourceChoice(false);
                  setSuffixTextValue('');
                  setSuffixTextEntryPending(true);
                }}
              >
                Enter Text
              </button>
              <button
                type="button"
                onClick={() => {
                  setSuffix1SourceChoice(false);
                  setSuffixModePending({ suffix1Source: 'useExisting', suffix1Text: '' });
                }}
              >
                Use Existing Text
              </button>
            </div>
          </div>
        </div>
      )}

      {suffixTextEntryPending && (
        <div
          className="validation-overlay"
          onClick={() => {
            setSuffixTextEntryPending(false);
            setPendingImport(null);
          }}
        >
          <div className="validation-dialog" tabIndex={-1} onClick={(e) => e.stopPropagation()}>
            <p>Enter Text for Suffix 1{suffixes[0] ? ` (up to ${suffixes[0].width} characters)` : ''}</p>
            <input
              ref={suffixTextInputRef}
              type="text"
              value={suffixTextValue}
              maxLength={suffixes[0]?.width}
              onChange={(e) => setSuffixTextValue(e.target.value)}
              onKeyDown={(e) => {
                // Stops here rather than reaching a dialog-level trap (this field needs to
                // accept ordinary typing) — Enter still submits, matching the default action
                // of the first button in most native dialogs.
                e.stopPropagation();
                if (e.key === 'Enter') {
                  e.preventDefault();
                  setSuffixTextEntryPending(false);
                  setSuffixModePending({ suffix1Source: 'enterText', suffix1Text: suffixTextValue });
                }
              }}
            />
            <div className="confirm-dialog-actions">
              <button
                type="button"
                onClick={() => {
                  setSuffixTextEntryPending(false);
                  setPendingImport(null);
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setSuffixTextEntryPending(false);
                  setSuffixModePending({ suffix1Source: 'enterText', suffix1Text: suffixTextValue });
                }}
              >
                Continue
              </button>
            </div>
          </div>
        </div>
      )}

      {suffixModePending && (
        <div
          className="validation-overlay"
          onClick={() => {
            setSuffixModePending(null);
            setPendingImport(null);
          }}
        >
          <div
            ref={suffixModeDialogRef}
            className="validation-dialog"
            tabIndex={-1}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
          >
            <p>Concatenate Suffix 1 or Right Justify?</p>
            <div className="confirm-dialog-actions">
              <button
                type="button"
                onClick={() => {
                  setSuffixModePending(null);
                  setPendingImport(null);
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const pending = pendingImport;
                  const { suffix1Source, suffix1Text } = suffixModePending;
                  setSuffixModePending(null);
                  if (pending) finalizeImport(pending, 'concatenate', suffix1Source, suffix1Text);
                }}
              >
                Concatenate
              </button>
              <button
                type="button"
                onClick={() => {
                  const pending = pendingImport;
                  const { suffix1Source, suffix1Text } = suffixModePending;
                  setSuffixModePending(null);
                  if (pending) finalizeImport(pending, 'rightJustify', suffix1Source, suffix1Text);
                }}
              >
                Right Justify
              </button>
            </div>
          </div>
        </div>
      )}

      {droppingSuffixesNotice && (
        <div className="validation-overlay" onClick={() => setDroppingSuffixesNotice(false)}>
          <div
            ref={droppingSuffixesDialogRef}
            className="validation-dialog"
            tabIndex={-1}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
          >
            <p>Dropping Excess Suffixes</p>
            <button type="button" onClick={() => setDroppingSuffixesNotice(false)}>
              OK
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
