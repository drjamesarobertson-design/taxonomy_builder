// Data model for a taxonomy project, per CLAUDE.md Section 4 (data model) and Section 8 (persistence).

/** Internal cap on how many code/description levels a taxonomy can have. */
export const MAX_LEVELS = 15;

// Item 1: a per-taxonomy restriction on what a *real* (non-padding) code character may be,
// narrower than the fixed global charset (".", 0-9, a-z, A-Z). The padding character itself
// is always exempt — it marks "no further hierarchy here", not a code value, so it stays
// enterable no matter which restriction is active.
export const CODE_RESTRICTIONS = [
  'Numeric Only',
  'Alpha Numeric with All Alpha',
  'Alpha Numeric with Upper Case Alpha Only',
  'Alpha Upper Case Only',
  'Alpha Both Cases Only',
] as const;

export type CodeRestriction = (typeof CODE_RESTRICTIONS)[number];

// The sign-on landing menu's starting points for a new taxonomy (WorkflowMenu). All of them
// currently open the same taxonomy setup screen except Simple Taxonomy (which has its own
// guided wizard) — per-level guided workflows for the rest are a later piece of work.
export const WORKFLOW_LEVELS = [
  'Simple Taxonomy',
  'One Column List with Multiple Character Codes',
  'Advanced Complexity Taxonomy',
  'Experienced User',
  'Item / Product Master',
  'Division',
  'Location',
  'Function',
  'Chart of Accounts',
] as const;

export type WorkflowLevel = (typeof WORKFLOW_LEVELS)[number];

// Division/Location/Function/Chart of Accounts are grouped on the menu under a plain,
// non-clickable "Cubic Business Model" heading (CLAUDE.md Section 9's Cubic Business Model©)
// rather than sitting as top-level buttons like every other WORKFLOW_LEVELS entry.
export const CUBIC_BUSINESS_MODEL_WORKFLOW_LEVELS: readonly WorkflowLevel[] = [
  'Division',
  'Location',
  'Function',
  'Chart of Accounts',
];

// The Simple Taxonomy guided wizard's stages, in order. 'headings' shows only description
// column 1 with every code column hidden; 'subItems' reveals column 2 (still no codes) for
// whichever headings need breaking down (not all of them have to); 'coding' reveals exactly as
// many code columns as description levels actually got used. `guidance` is cleared (undefined)
// once the wizard is exited or completed — from then on the taxonomy behaves exactly like any
// other, same as a taxonomy built via "Experienced User" from the start.
export const GUIDANCE_STAGES = ['headings', 'subItems', 'coding'] as const;
export type GuidanceStage = (typeof GUIDANCE_STAGES)[number];

export interface GuidanceState {
  level: WorkflowLevel;
  stage: GuidanceStage;
}

export interface SuffixField {
  /** Max characters this suffix column can hold (1 to 8). */
  width: number;
  /** Single-character delimiter shown immediately before this suffix column. Default '-'. */
  delimiter: string;
  /** 'constant': one value, set here, applies to every row and isn't edited in the grid.
   *  'editable': each row holds its own value, edited directly in the grid like a description. */
  mode: 'constant' | 'editable';
  /** Only meaningful when mode === 'constant' — the value shown (and exported) for every row. */
  constantValue: string;
}

export interface TaxonomySettings {
  /** Number of hierarchy levels (code columns / description columns). Default 8, max 15. */
  numLevels: number;
  /**
   * Code-column counts after which a delimiter appears (e.g. [3, 6] puts one after the
   * 3rd and another after the 6th code column). Delimiters are optional — an empty array
   * means none. Set at taxonomy creation via a sequence of "insert a delimiter?" prompts.
   */
  delimiterPositions: number[];
  /**
   * Character used to pad unused code positions. Default '.'; some ERPs won't accept "."
   * in a code field, in which case "0" should be used instead (Section 4.4).
   */
  paddingChar: string;
  /** Character used for the code-column delimiters (Section 4.1). Default '-'; some ERPs
   * need a different character in a code field. Independent of each suffix's own delimiter. */
  codeDelimiterChar: string;
  /** Maximum ERP description field length, captured at taxonomy creation (Section 6.7). */
  maxDescriptionLength: number;
  /**
   * Character used as the per-level leading indent in Concatenated exports (Section 9).
   * Default a single space (ASCII 32); some ERPs prefer a visible character such as "_"
   * instead, since leading spaces can be trimmed on import.
   */
  indentChar: string;
  /**
   * User-defined suffix columns (0 to 6) appended after the wide description column on the
   * working screen and in the Discrete Columns export, each preceded by its own delimiter.
   */
  suffixes: SuffixField[];
  /** Item 1: narrows which characters a real code may use, beyond the fixed global charset.
   * Defaults to 'Alpha Numeric with All Alpha' — the full existing charset, i.e. unrestricted —
   * so older project files without this field behave exactly as before. */
  codeRestriction: CodeRestriction;
  /**
   * Lock Taxonomy: once a taxonomy has gone live in an ERP and carries real transactions
   * against its codes, further free-form editing risks corrupting that history. Locking
   * marks every row currently in the table `protected` (see TaxonomyRow) and switches on:
   * no editing an existing (protected) row's own code or description, no deleting one
   * (Mark as Delete instead), and new rows can only be inserted where an actual code gap
   * exists between neighbours. Unlocking clears none of that history — it only lifts the
   * enforcement, so the taxonomy can be worked on again (with an explicit warning).
   */
  locked: boolean;
  /** James's ask (2026-10-14): captured in the Lock confirm dialog, each time the taxonomy is
   * locked or a later increment is locked — who locked it (the signed-in email, known at that
   * moment), why, and who authorised it. Reflects only the most recent lock/lock-updates event,
   * not a full history of every one — a bigger ask (a real multi-user activity log) explicitly
   * parked for now. All three stay absent for a taxonomy that's never been locked. */
  lockedBy?: string;
  lockReason?: string;
  lockAuthorisedBy?: string;
  /** Stage D5b: true only when this `locked` state came from a real, user-initiated Lock
   * Taxonomy (performLockTaxonomy, App.tsx) -- a real Lock is the only thing that ever sets this,
   * so it stays false (and the corresponding count is never touched) for every taxonomy that's
   * merely read-only for some other reason, e.g. readOnlyDueToPlanLimit below. Absent/false for
   * every taxonomy never really locked. */
  lockCounted?: boolean;
  /** Stage D5a: James's report -- Read Only (this) and Locked (`locked`, above) are two entirely
   * separate attributes and must never be conflated or shown as the same thing, even though both
   * are enforced the same way underneath (every row marked `protected`). True when a starter
   * sample's own size exceeds the signed-in viewer's current plan limit (App.tsx's
   * applyReadOnlyOverLimit) -- completely independent of `locked`: a sample can be read-only for
   * this reason, genuinely locked, both at once, or neither. readOnlyReason (its own field, never
   * lockReason) carries the explanation -- Lock Taxonomy's own generic data-integrity wording
   * would be actively misleading here, since there's no live ERP data at risk, just a plan's own
   * size cap. */
  readOnlyDueToPlanLimit?: boolean;
  readOnlyReason?: string;
  /** Set only while the Simple Taxonomy guided wizard is active; absent for every other
   * taxonomy (including ones created via the other five workflow-menu starting points, which
   * still just open today's ordinary setup screen — their own guided wizards aren't built
   * yet). Cleared once the wizard completes or is exited early. */
  guidance?: GuidanceState;
  /** James's ask: column 1 (level 0) may hold more than the usual single character — 1 to 5,
   * set in Settings, defaulting to 1 so every older project file (and every other column, which
   * always stays exactly 1 character) behaves exactly as before. Ascending-order and charset
   * validation apply per character within the value; Lock Taxonomy's insert-gap check is a
   * single-character-only feature and is skipped (never hard-blocks) once this is above 1. */
  column1CodeLength: number;
  /** James's ask: once column 1 carries a multi-character code, the Simple Taxonomy setup
   * screen offers to keep every description in Proper Case throughout, skipping the usual
   * ALL CAPS-for-structural-entries convention (Section 4.3) entirely for this taxonomy. Only
   * ever set true via that one prompt; defaults false so every other taxonomy (and every
   * older project file) keeps today's ALL CAPS behaviour unchanged. */
  properCaseOnly: boolean;
  /** James's realisation, after using Column 1 Code Length for a while: a multi-character
   * column 1 code only really makes sense for a genuinely FLAT list — a single code/description
   * column with no further hierarchy at all (e.g. Reason Codes), never for an ordinary
   * multi-level taxonomy where each level still needs its own single-character column. Set only
   * via the Simple Taxonomy setup screen's "Limit to Single Code Column" checkbox, which also
   * forces `properCaseOnly` true (a flat list has no headings, so every entry is a leaf) and
   * skips the wizard's "Another Description Column?" step entirely. Defaults false so every
   * other taxonomy (and every older project file) is unaffected. */
  singleCodeColumn: boolean;
  /** "Format Descriptions" (James's ask): abbreviations this taxonomy's user has confirmed keep
   * their own exact casing (e.g. "CoA") when Format Descriptions Proper-Cases a description,
   * on top of the built-in seed list (abbreviations.ts's DEFAULT_ABBREVIATIONS). Grows one entry
   * at a time as the user answers "keep this in caps?" prompts; defaults to [] so every older
   * project file behaves exactly as before. */
  customAbbreviations: string[];
  /** James's ask: Auto Code / Fill Missing Codes' gap-coding step, for Alpha and Alpha Numeric
   * Code Restrictions only (Numeric Only keeps its existing adaptive spread-to-fill-1-8 rule —
   * with only nine digits available there's no room to hold a fixed step and still cover a
   * typical group). A fixed step of 1 (consecutive, "1, 2, 3...") or 2 ("1, 3, 5, 7, 9, B, D...",
   * James's own example, continuing past "9" into letters exactly as CODE_SLOTS already orders
   * them) rather than the previous adaptive floor(8 / count) step, which produced a different gap
   * for almost every group size. Defaults to 2, matching his example; every older project file
   * gets this same default via storage.ts's migration. */
  autoCodeGapIncrement: 1 | 2;
  /** James's ask: a taxonomy imported with no codes at all (e.g. "Multi-Column Description
   * Table Without Code" -- a folder-structure export) has a full set of empty code columns
   * that are just visual noise until the user is ready to code it, and made an already-dense
   * screen ("going to get too difficult with codes concatenating") harder to read. Purely a
   * display concern, same mechanism as the Simple Taxonomy wizard's own headings/subItems
   * stages (Grid.tsx's hideAllCodes) -- the code columns and their data are still there
   * underneath, just not rendered, and toggling this back off reveals them exactly as they
   * were. Defaults false so every other taxonomy is unaffected; set true automatically right
   * after a codeless import, and freely toggleable afterwards from Settings. */
  codeColumnsHidden: boolean;
}

export interface TaxonomyRow {
  id: string;
  /** One entry per level; each entry is a single character or ''. */
  codes: string[];
  /** One entry per level; only the column matching the row's deepest level is expected to hold text. */
  descriptions: string[];
  /** One entry per configured suffix column; only meaningful where that suffix is 'editable'. */
  suffixValues: string[];
  /**
   * Lock Taxonomy: set true on every row present at the moment the taxonomy was last locked
   * (see TaxonomySettings.locked). Persists across a later Unlock — it's a permanent record
   * of "this row existed when this taxonomy was live", not a live enforcement switch — so a
   * protected row stays visually flagged (greyed out) even after unlocking, while a
   * subsequent Lock sweeps in any rows added or left unprotected since.
   */
  protected?: boolean;
  /** Section 6.9: an optional free-text note on this entry, added/edited via right-click.
   * Absent or '' means no note — an on-row indicator only shows when this is non-empty. */
  note?: string;
  /** CSV import (James's report): set true on a row whose code and description didn't line up
   * at the same level when imported — a persistent "worth a look" marker (pink row highlight,
   * Alt+Up/Down jump, ImportIssuesPanel), independent of whether that row has actually been
   * mechanically resolved since. Stays true across save/reload — a large real-world file's worth
   * of these can take several sessions to work through — and is cleared only by the user actually
   * editing that row's own code or description (Grid.tsx), or explicitly from the panel; applying
   * a resolution (ImportIssuesPanel) deliberately does NOT clear it on its own, since e.g. "blank
   * the code for manual recoding" still leaves a human job undone on that row. */
  importIssue?: boolean;
}

export interface TaxonomyProject {
  /** Project file format version, for forward compatibility. */
  version: 1;
  title: string;
  tableName: string;
  purpose: string;
  settings: TaxonomySettings;
  rows: TaxonomyRow[];
  /**
   * Per-output-file save/export counters, keyed by a stable id for each producible file
   * (the project save, and each export format/layout combination). Incremented every time
   * that particular file is written, and used to build its " v1.NN" filename suffix.
   */
  fileVersions: Record<string, number>;
}

export const DEFAULT_SETTINGS: TaxonomySettings = {
  numLevels: 8,
  delimiterPositions: [3],
  paddingChar: '.',
  codeDelimiterChar: '-',
  maxDescriptionLength: 40,
  indentChar: ' ',
  suffixes: [],
  codeRestriction: 'Alpha Numeric with All Alpha',
  locked: false,
  column1CodeLength: 1,
  properCaseOnly: false,
  singleCodeColumn: false,
  customAbbreviations: [],
  autoCodeGapIncrement: 2,
  codeColumnsHidden: false,
};

export function createEmptyRow(numLevels: number, suffixes: SuffixField[] = []): TaxonomyRow {
  return {
    id: crypto.randomUUID(),
    codes: Array(numLevels).fill(''),
    descriptions: Array(numLevels).fill(''),
    // A "constant" suffix seeds every new row with its configured default value — still
    // editable per row from there (e.g. to duplicate a different value across a later block
    // of rows) rather than being locked to one value for the whole taxonomy.
    suffixValues: suffixes.map((s) => (s.mode === 'constant' ? s.constantValue : '')),
  };
}

// Grows every row's codes/descriptions arrays to a new (larger) column count, padding with ''
// — used whenever numLevels increases, whether from Import Block needing more depth or from
// adding columns directly (Settings, or the grid's own right-click "Add Column"). Never shrinks
// — a caller wanting fewer columns is responsible for confirming that's actually safe first.
export function growRowsToLevels(rows: TaxonomyRow[], newNumLevels: number): TaxonomyRow[] {
  return rows.map((row) => {
    const pad = newNumLevels - row.codes.length;
    if (pad <= 0) return row;
    return {
      ...row,
      codes: [...row.codes, ...Array(pad).fill('')],
      descriptions: [...row.descriptions, ...Array(pad).fill('')],
    };
  });
}

export function createProject(
  title: string,
  tableName: string,
  purpose: string,
  maxDescriptionLength: number,
  delimiterPositions: number[],
  indentChar: string = ' ',
  numLevels: number = DEFAULT_SETTINGS.numLevels,
  suffixes: SuffixField[] = [],
  paddingChar: string = DEFAULT_SETTINGS.paddingChar,
  codeDelimiterChar: string = DEFAULT_SETTINGS.codeDelimiterChar,
): TaxonomyProject {
  return {
    version: 1,
    title,
    tableName,
    purpose,
    settings: {
      ...DEFAULT_SETTINGS,
      maxDescriptionLength,
      delimiterPositions,
      indentChar,
      numLevels,
      suffixes,
      paddingChar,
      codeDelimiterChar,
    },
    rows: [],
    fileVersions: {},
  };
}
