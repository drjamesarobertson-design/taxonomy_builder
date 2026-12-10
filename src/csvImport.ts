// Item 2: importing an existing taxonomy already built in the "correct format" — per James,
// each code column in its own adjacent column left to right, immediately followed by each
// description column in its own adjacent column. Real files James has supplied have no header
// row at all — they start straight into data — so structure (level count, delimiter positions,
// suffix columns) has to be inferred from the data itself, not read off column labels. This
// also happens to accept the richer, headered shape this app's own "Export to CSV — Discrete
// Columns" produces (gridExport.ts's buildDiscreteGrid) when a header row IS present, since
// that's a superset of the same basic layout. Metadata a CSV has no way to carry (title, table
// name, purpose) is collected separately once parsing succeeds (see App.tsx).

import type { SuffixField, TaxonomyRow } from './types';
import { MAX_LEVELS } from './types';

export interface ParsedDiscreteCsv {
  numLevels: number;
  delimiterPositions: number[];
  codeDelimiterChar: string;
  suffixes: SuffixField[];
  rows: TaxonomyRow[];
  /** Rows whose code and description don't sit at the same level — present (non-empty) only when
   * at least one such row was found; absent otherwise. Left for the caller to resolve (see
   * applyAlignmentResolution below) rather than blocking the import outright — James's report: a
   * real file routinely has a handful of these (mis-copied codes, a handful of blank descriptions)
   * among thousands of otherwise-fine rows, and refusing the whole file for that left no way to
   * even look at it. */
  alignmentIssues?: CsvAlignmentIssue[];
}

export interface CsvAlignmentIssue {
  /** Index into `rows` above. */
  rowIndex: number;
  /** Short, human-findable label — row *numbers* drift from what's seen in Excel the moment a
   * blank row upstream got dropped, but a row's own longest cell is something to Ctrl+F for. */
  label: string;
  /** One-line description of what's wrong with this specific row. */
  message: string;
  /** This row's deepest populated code column, or null if it has no code at all. */
  codeLevel: number | null;
  /** Every column index where this row has description text — normally exactly one entry
   * (elsewhere in the row's own description columns) when it's just sitting at the wrong level;
   * zero or more than one means there's no single position to resolve against (see
   * applyAlignmentResolution), so those two shapes are left untouched by every resolution. */
  descLevels: number[];
}

const CODE_CHARSET = new Set(['.', ..."0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ".split('')]);

// A short, human-findable label for a row in an error message — row *numbers* drift from what a
// user sees in Excel the moment any blank row upstream got dropped, but the row's own longest
// cell (almost always its description, since codes/mnemonics are short) is something they can
// actually Ctrl+F for.
function rowLabel(row: string[], index: number): string {
  const longest = row.reduce((best, v) => (v.trim().length > best.trim().length ? v : best), '');
  const snippet = longest.trim();
  const shown = snippet.length > 40 ? `${snippet.slice(0, 40)}…` : snippet;
  return shown ? `row ${index + 1} ("${shown}")` : `row ${index + 1}`;
}

const MAX_LISTED_ISSUES = 8;

function joinIssueList(issues: string[]): string {
  const shown = issues.slice(0, MAX_LISTED_ISSUES).join('; ');
  const more = issues.length > MAX_LISTED_ISSUES ? `; and ${issues.length - MAX_LISTED_ISSUES} more` : '';
  return `${shown}${more}`;
}

// James's ask after a real file silently mis-imported: don't just fail (or worse, succeed with
// the wrong structure) when a file's code columns and description columns don't actually line up
// row by row — say exactly which rows are wrong and what's wrong with them. Ground truth is
// Section 4.1: a row's level is the position of its deepest populated code column, and that must
// be exactly where its one populated description column sits. Runs on the fully-built rows (not
// raw CSV columns) so it applies uniformly regardless of which detection path produced them; a
// row with no code entered yet (every cell blank/pad) is left alone, since that's just a taxonomy
// not coded yet, not a structural problem.
//
// James's second report: a real file (1800+ rows) had 18 of these, scattered among otherwise
// perfectly good data — refusing the whole import left no way to even look at the file, let alone
// fix the 18 rows inside the tool rather than back in whatever produced the export. Returns the
// full structured list instead of a single blocking error message. App.tsx imports every row as-is
// (flagging each one found here, TaxonomyRow.importIssue), then ImportIssuesPanel lets the user
// step through and resolve them live in the grid — exported since that panel re-runs this same
// check against the grid's current rows on every step, rather than relying on a frozen snapshot
// from import time (a row already fixed since then simply stops appearing here).
export function findCodeDescriptionAlignmentIssues(rows: TaxonomyRow[]): CsvAlignmentIssue[] {
  if (rows.length === 0 || rows[0].codes.length === 0) return []; // this import shape has no code columns at all
  const issues: CsvAlignmentIssue[] = [];
  rows.forEach((row, i) => {
    const label = `row ${i + 1}`;
    let deepestCodeIdx = -1;
    row.codes.forEach((c, idx) => {
      if (c !== '' && c !== '.') deepestCodeIdx = idx;
    });
    if (deepestCodeIdx === -1) return;
    const populatedDescIdxs = row.descriptions
      .map((d, idx) => (d.trim() !== '' ? idx : -1))
      .filter((idx) => idx !== -1);

    // James's report: an invalid code character (anything other than a digit, a letter, or the
    // padding character, Section 4.4) used to always be a dead end -- flagged with no resolve
    // button, manual retyping the only way out, even in cases where the fix is fully
    // determinable. James's follow-up: when the row's own description sits at a shallower level
    // and EVERY invalid character is past that level (pure overhang -- exactly the shape the
    // mismatch branch below already fixes by padding), there's nothing to guess: it's the same
    // "code goes deeper than its description" case, just with an invalid character sitting in
    // the part that gets padded over either way. Falls through to that branch instead of
    // reporting a separate, unfixable issue -- "Keep the description's level, fix the code"
    // overwrites it along with everything else past that level. Only a genuinely unplaceable
    // invalid character (within the row's own true depth, or no single description column to
    // anchor against) still gets the dedicated, manual-only message below.
    const invalidIdxs = row.codes
      .map((c, idx) => ({ idx, c }))
      .filter(({ c }) => c !== '' && !(c.length === 1 && CODE_CHARSET.has(c)))
      .map(({ idx }) => idx);
    const invalidIsFixableOverhang =
      invalidIdxs.length > 0 && populatedDescIdxs.length === 1 && invalidIdxs.every((idx) => idx > populatedDescIdxs[0]);
    if (invalidIdxs.length > 0 && !invalidIsFixableOverhang) {
      const badIdx = invalidIdxs[0];
      issues.push({
        rowIndex: i,
        label,
        message:
          `${label} has an invalid code character "${row.codes[badIdx]}" at level ${badIdx + 1} — only ` +
          `a digit, a letter, or "." is valid; fix it directly in the grid, then Clear Flag`,
        codeLevel: null,
        descLevels: [],
      });
      return;
    }

    if (populatedDescIdxs.length === 0) {
      issues.push({
        rowIndex: i,
        label,
        message: `${label} (code "${row.codes.join('')}") has no description text at all`,
        codeLevel: deepestCodeIdx,
        descLevels: [],
      });
    } else if (populatedDescIdxs.length > 1) {
      issues.push({
        rowIndex: i,
        label,
        message: `${label} has description text in more than one column (levels ${populatedDescIdxs.map((n) => n + 1).join(', ')})`,
        codeLevel: deepestCodeIdx,
        descLevels: populatedDescIdxs,
      });
    } else if (populatedDescIdxs[0] !== deepestCodeIdx) {
      const descLevel = populatedDescIdxs[0];
      const text = row.descriptions[descLevel].trim();
      // James's report (the real Milling file): a deliberate "fill to end" sentinel -- a heading
      // (row 438, "END OF INCOME") whose code then repeats a single letter (e.g. "z") all the way
      // to the last column, past its own description's level, to give a report an inclusive range
      // up to "end of everything here" rather than stopping at a specific sibling. Not a real
      // mismatch: a genuine deeper code would have distinct values level by level, not the same
      // letter repeated.
      //
      // A second family of these (rows 1835-1840) are a run of such sentinels in a row -- each
      // needs its own distinct code to satisfy the hard ascending-sort-order rule (4.4), so only
      // the levels UP TO the last one repeat the same filler letter ("z"); the very last level
      // counts up through whatever letters are still free (u, v, w, x, y, z) to keep each row
      // uniquely sortable. Their descriptions vary wildly -- ALL CAPS, Proper Case, a bare row of
      // dashes, even plain lowercase ("for") -- a deliberate compromise on James's end for a
      // downstream tool (GL Builder) that reads these as fixed delimiter text, so unlike the
      // single-sentinel case above this is detected purely from the CODE's own shape, not the
      // description's case.
      //
      // Requires at least two extra levels (not just one): with only one, there's no separate
      // "body" to check for uniformity at all, so this would trivially exempt ANY single-level
      // overhang -- which is exactly James's own row 797, a genuine, ordinary one-level-too-deep
      // mismatch, not a deliberate fill.
      if (deepestCodeIdx - descLevel >= 2) {
        const tail = row.codes.slice(descLevel + 1, deepestCodeIdx + 1);
        const body = tail.slice(0, -1);
        const last = tail[tail.length - 1];
        const filler = body[0];
        if (/^[A-Za-z]$/.test(filler) && body.every((c) => c === filler) && last !== '' && last !== '.') {
          return;
        }
      }
      const shown = text.length > 40 ? `${text.slice(0, 40)}…` : text;
      const invalidNote =
        invalidIdxs.length > 0
          ? ` (including an invalid character, "${row.codes[invalidIdxs[0]]}", at level ${invalidIdxs[0] + 1})`
          : '';
      issues.push({
        rowIndex: i,
        label: `${label} ("${shown}")`,
        message:
          `${label} ("${shown}") has its code stopping at level ${deepestCodeIdx + 1} but its description ` +
          `is in the level ${populatedDescIdxs[0] + 1} column${invalidNote}`,
        codeLevel: deepestCodeIdx,
        descLevels: populatedDescIdxs,
      });
    }
  });
  return issues;
}

export type CsvAlignmentResolution = 'keepDescriptionLevel' | 'keepCodeLevel' | 'asIs';

// ImportIssuesPanel's own per-row (or "apply to all remaining") resolution, run live against the
// grid's current rows rather than the import-time parse — James's ask, after reviewing the first
// version (one blanket choice for the whole file, decided up front): offer the same three options,
// but per row, so a real file's handful of genuinely different cases (one row's code is right,
// another's description is) don't have to be forced into a single answer. A row with zero or more
// than one populated description column has no single position to resolve against under any
// option, so it's returned unchanged either way — ImportIssuesPanel leaves those for a manual fix.
// Does NOT touch TaxonomyRow.importIssue itself (see its own doc comment in types.ts) — clearing
// that flag is a separate, deliberate signal that a human has actually looked at this row.
export function resolveAlignmentIssueRow(
  row: TaxonomyRow,
  issue: CsvAlignmentIssue,
  resolution: CsvAlignmentResolution,
  paddingChar: string,
): TaxonomyRow {
  if (resolution === 'asIs' || issue.codeLevel === null || issue.descLevels.length !== 1) return row;
  const [descLevel] = issue.descLevels;
  if (resolution === 'keepDescriptionLevel') {
    // The description stays put; that column becomes this row's true level. Levels up to and
    // including the description's own are left alone: James's report (the real Milling file, row
    // 797) was a code one level too deep ("3,5,6,1,1" where the description sat at level 4, not
    // 5) -- this used to blank the ENTIRE code, including the three leading levels that were
    // already correct, forcing a full manual re-type instead of fixing the one wrong digit.
    //
    // James's further report (rows 1195/1196): the portion PAST the description's level isn't
    // just untrustworthy, it's known -- an unused level at this row's true (description-matching)
    // depth is always the taxonomy's own padding character, exactly like every other row's unused
    // trailing levels already are. Filling it in directly, rather than leaving it blank for a
    // manual ".", is the whole fix in cases like these -- nothing left to recode by hand.
    return { ...row, codes: row.codes.map((c, idx) => (idx <= descLevel ? c : paddingChar)) };
  }
  // keepCodeLevel: the code's own depth is trusted instead; move the description text into the
  // column matching how deep the code goes.
  const descriptions = row.descriptions.map(() => '');
  descriptions[issue.codeLevel] = row.descriptions[descLevel];
  return { ...row, descriptions };
}

// A minimal RFC4180-style CSV parser: quoted fields (with embedded commas/newlines/escaped
// "" for a literal quote) and bare fields, CRLF or bare LF line endings.
// Exported for libraryBulkReplace.ts, which re-parses a CSV that's an edited copy of this
// app's own raw-grid export -- it reuses this exact row-splitting primitive rather than a
// second one, so the two agree on quoting/embedded-newline handling.
export function parseCsvTable(text: string): string[][] {
  const table: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += c;
      }
      continue;
    }
    if (c === '"') {
      inQuotes = true;
    } else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\r') {
      // handled on the following \n, or ignored if the file uses bare \r (not expected here)
    } else if (c === '\n') {
      row.push(field);
      table.push(row);
      row = [];
      field = '';
    } else {
      field += c;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    table.push(row);
  }
  // Drop stray fully-blank lines -- a single empty field (most commonly a trailing newline at
  // EOF), or a whole row of empty fields (James's report: a real file exported from Excel had
  // ~80 trailing rows that were nothing but commas -- every row allocated in the sheet but never
  // used). Left in, those rows used to drag every column's "is this mostly a single code
  // character?" ratio below the detection threshold in parseHeaderlessCsv below, so a perfectly
  // normal file failed with "Could not find any code columns" for a reason that had nothing to
  // do with its actual code/description columns.
  return table.filter((r) => r.some((cell) => cell !== ''));
}

// Builds the final rows/suffixes once every column's role (code / description / suffix value /
// note) is known, regardless of which detection path worked it out. `numLevels` is passed
// explicitly rather than inferred from codeCols.length, since the description-only path below
// has no code columns at all (numLevels there comes from the description columns instead).
function buildResult(
  dataRows: string[][],
  numLevels: number,
  codeCols: number[],
  descCols: number[],
  delimiterPositions: number[],
  codeDelimiterChar: string,
  suffixValueCols: number[],
  suffixDelimiterChars: string[],
  noteCol: number | null = null,
): ParsedDiscreteCsv | { error: string } {
  const suffixes: SuffixField[] = suffixValueCols.map((c, i) => {
    const maxLen = dataRows.reduce((m, r) => Math.max(m, (r[c] ?? '').length), 1);
    // James's ask for an imported old GL code column: "6 char but allow for 10" — a generous
    // ceiling, not a target width; every suffix here is still sized to the longest value the
    // file actually has (down to 1), this just raises how far that can stretch.
    return {
      width: Math.max(1, Math.min(10, maxLen)),
      delimiter: suffixDelimiterChars[i] || '-',
      mode: 'editable',
      constantValue: '',
    };
  });
  const rows: TaxonomyRow[] = dataRows
    .filter((r) => r.some((cell) => (cell ?? '').trim() !== ''))
    .map((r) => ({
      id: crypto.randomUUID(),
      codes: codeCols.length > 0 ? codeCols.map((c) => r[c] ?? '') : Array(numLevels).fill(''),
      descriptions: descCols.map((c) => r[c] ?? ''),
      suffixValues: suffixValueCols.map((c) => r[c] ?? ''),
      ...(noteCol !== null && (r[noteCol] ?? '').trim() !== '' ? { note: (r[noteCol] ?? '').trim() } : {}),
    }));

  // James's report: a stray "_" in a code column was silently carried through as though it were
  // a real code -- a column's overall classification above tolerates a small minority of odd
  // values (mostlyMatches, not every row), which let an invalid character slip through unflagged.
  // Originally a hard pre-import block here (same treatment as the near-miss code-column error
  // above); James's follow-up report, after actually using it: that undid the whole point of the
  // step-through import flow, refusing the entire file over a handful of bad cells instead of
  // flagging just those rows and letting the rest in. findCodeDescriptionAlignmentIssues now
  // checks for this itself, per row, the same way it checks for a level mismatch.
  const alignmentIssues = findCodeDescriptionAlignmentIssues(rows);
  return {
    numLevels,
    delimiterPositions,
    codeDelimiterChar,
    suffixes,
    rows,
    ...(alignmentIssues.length > 0 ? { alignmentIssues } : {}),
  };
}

// Tries reading table[0] as a genuine header row — numbered code/description columns ("1",
// "2", "3", ...), an optional blank spacer between the two blocks, and optional "Suffix N"
// columns — the shape this app's own CSV export produces. Returns null (not an error) on any
// mismatch, since a plain file with no header at all is just as valid; parseDiscreteCsv falls
// back to the data-driven detection below when this comes back empty-handed.
function tryParseHeaderedCsv(table: string[][]): ParsedDiscreteCsv | { error: string } | null {
  const header = table[0];
  const dataRows = table.slice(1);

  const codeCols: number[] = [];
  const codeDelimiterCols: number[] = [];
  let col = 0;
  let expect = 1;
  while (col < header.length) {
    const h = (header[col] ?? '').trim();
    if (h === String(expect)) {
      codeCols.push(col);
      expect++;
      col++;
      continue;
    }
    if (h === '') {
      let peek = col + 1;
      while (peek < header.length && (header[peek] ?? '').trim() === '') peek++;
      if (peek < header.length && (header[peek] ?? '').trim() === String(expect)) {
        codeDelimiterCols.push(col);
        col++;
        continue;
      }
    }
    break;
  }
  const numLevels = codeCols.length;
  if (numLevels === 0 || numLevels > MAX_LEVELS) return null;

  if ((header[col] ?? '').trim() === '') col++; // optional spacer column

  const descCols: number[] = [];
  let expectDesc = 1;
  while (col < header.length && expectDesc <= numLevels) {
    if ((header[col] ?? '').trim() === String(expectDesc)) {
      descCols.push(col);
      expectDesc++;
      col++;
    } else {
      break;
    }
  }
  if (descCols.length !== numLevels) return null;

  const suffixValueCols: number[] = [];
  const suffixDelimiterChars: string[] = [];
  let suffixIndex = 1;
  while (col < header.length) {
    if ((header[col] ?? '').trim() !== '') return null;
    const suffixCol = col + 1;
    if ((header[suffixCol] ?? '').trim() !== `Suffix ${suffixIndex}`) return null;
    suffixDelimiterChars.push(dataRows[0]?.[col] || '-');
    suffixValueCols.push(suffixCol);
    suffixIndex++;
    col += 2;
  }

  const delimiterPositions = codeDelimiterCols.map((dCol) => codeCols.filter((c) => c < dCol).length);
  const codeDelimiterChar = codeDelimiterCols.length > 0 ? dataRows[0]?.[codeDelimiterCols[0]] || '-' : '-';
  return buildResult(dataRows, numLevels, codeCols, descCols, delimiterPositions, codeDelimiterChar, suffixValueCols, suffixDelimiterChars);
}

// The single most frequent value in a list — used to decide "what character does this
// delimiter column actually use" even when a handful of rows don't have it.
function mostCommonValue(values: string[]): string {
  const counts = new Map<string, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  let best = values[0] ?? '';
  let bestCount = 0;
  for (const [v, c] of counts) {
    if (c > bestCount) {
      best = v;
      bestCount = c;
    }
  }
  return best;
}

// True when at least `threshold` of the rows' values in this column satisfy `predicate` — not
// unanimous agreement, since a real spreadsheet built by hand over years can easily have a
// handful of rows with a missing trailing padding character or similar slip (the actual file
// James supplied has exactly this: 9 rows out of 1840 short one padding column). Those rows
// still import — just with whatever's actually in that cell for them — rather than a few
// stray rows throwing off the detected shape of the other 99%.
function mostlyMatches(values: string[], predicate: (v: string) => boolean, threshold = 0.9): boolean {
  if (values.length === 0) return false;
  const matches = values.filter(predicate).length;
  return matches / values.length >= threshold;
}

// James's report (the real Milling Locations file): the spacer-skip loop below required a
// column to be blank on literally EVERY row to count as part of the spacer between the code and
// description blocks -- one single row (its very first, "SOUTH AFRICA") had one fewer blank
// column than the rest of the file (almost certainly a one-off missing comma), which was enough
// to stop the loop a column early for the ENTIRE file, silently shifting nearly every other
// row's description reading by one level.
//
// A ratio-based "mostly blank" (mostlyMatches above) wouldn't actually fix this safely: in a deep
// hierarchy, a column genuinely holding real description text can ALSO look "mostly blank"
// overall, simply because only a handful of rows are shallow enough to use it (e.g. this file's
// level-1 headings are a genuine but sparse ~8 rows out of 222 -- comfortably "mostly blank" by
// any normal ratio, yet entirely real data, not a spacer). What actually distinguishes a genuine
// spacer is that it has only a tiny, fixed handful of stray exceptions at most (one rare typo),
// never dozens -- an absolute count, not a percentage.
function mostlyBlank(values: string[], maxExceptions = 2): boolean {
  return values.filter((v) => v !== '').length <= maxExceptions;
}

// Shared by parseMultiColumnDescriptionCsv and parseHeaderlessCsv's own blank-code fallback
// (below): once there's no code block left to anchor on (none at all, or every code cell is
// genuinely blank), a row's own hierarchy level is read off the POSITION of its one populated
// column instead -- the deepest level actually used anywhere in `rows` sets numLevels, and
// anything genuinely further right, after skipping blank filler, is a trailing suffix column
// (same convention the code-column path already uses). `rows` must already be sliced to start
// at the real level-1 column (no leading all-blank columns) and padded to `numCols` width.
function detectPositionalDescriptionBlock(
  rows: string[][],
  numCols: number,
): { numLevels: number; suffixValueCols: number[] } | { error: string } {
  const firstPopulatedCols = rows.map((r) => r.findIndex((v) => v.trim() !== ''));
  const numLevels = Math.max(...firstPopulatedCols) + 1;
  if (numLevels <= 0) return { error: 'No data rows found in this file.' };
  if (numLevels > MAX_LEVELS) {
    return { error: `Detected ${numLevels} levels, more than this tool supports (${MAX_LEVELS}).` };
  }

  const tooManyLevels: string[] = [];
  rows.forEach((r, i) => {
    const populatedInLevels = r.slice(0, numLevels).filter((v) => v.trim() !== '').length;
    if (populatedInLevels > 1) tooManyLevels.push(rowLabel(r, i));
  });
  if (tooManyLevels.length > 0) {
    return {
      error:
        `${tooManyLevels.length} row(s) have more than one populated column within the hierarchy's ${numLevels} ` +
        `levels (expected exactly one per row, at the position matching its level): ${joinIssueList(tooManyLevels)}.`,
    };
  }

  const columnValues = (c: number) => rows.map((r) => r[c]);
  let col = numLevels;
  while (col < numCols && mostlyBlank(columnValues(col))) col++;
  const suffixValueCols: number[] = [];
  while (col < numCols) {
    if (rows.some((r) => r[col] !== '')) suffixValueCols.push(col);
    col++;
  }
  return { numLevels, suffixValueCols };
}

// No header at all — every row, including what would otherwise look like "row 1", is data.
// Structure is inferred purely from the columns' own content: a run of columns that are
// (almost always) a single character from the code charset is the code block, optionally
// interrupted by columns that are (almost always) the same single non-code character — a
// delimiter. The first column that's blank in every row ends the code block; the description
// block is exactly the next `numLevels` columns after skipping any number of such blank
// columns (this app's own export has one; James's files have two). Anything left over that
// isn't blank in every row is treated as suffix data.
function parseHeaderlessCsv(table: string[][]): ParsedDiscreteCsv | { error: string } {
  const numCols = Math.max(...table.map((r) => r.length));
  const rows = table.map((r) => Array.from({ length: numCols }, (_, i) => r[i] ?? ''));
  const columnValues = (c: number) => rows.map((r) => r[c]);

  const codeCols: number[] = [];
  const delimiterCols: number[] = [];
  const delimiterChars: string[] = [];
  let col = 0;
  while (col < numCols) {
    const values = columnValues(col);
    if (mostlyMatches(values, (v) => v.length === 1 && CODE_CHARSET.has(v))) {
      codeCols.push(col);
      col++;
      continue;
    }
    const common = mostCommonValue(values.filter((v) => v !== ''));
    if (common.length === 1 && !CODE_CHARSET.has(common) && mostlyMatches(values, (v) => v === common)) {
      delimiterCols.push(col);
      delimiterChars.push(common);
      col++;
      continue;
    }
    // James's report: a real file had a run of clean single-character code columns, then one
    // more column that was STILL mostly single characters but with a batch of rows (one whole
    // branch of the taxonomy) using two-character codes instead -- not enough to pass
    // mostlyMatches' 90% bar, but nowhere near "this is actually free-text descriptions" either.
    // The old behaviour silently treated that column as the start of the description block (and
    // everything genuinely further right as stray suffix data), which is exactly how James ended
    // up with "only one code column, and the second one in the description" and no clue why.
    // Catching the near-miss here instead -- a column that's AT LEAST half single-character code
    // but short of mostlyMatches' bar -- turns that into a specific, fixable error instead of a
    // silently wrong parse.
    const nonBlank = values.filter((v) => v !== '');
    const codeLikeCount = nonBlank.filter((v) => v.length === 1 && CODE_CHARSET.has(v)).length;
    if (nonBlank.length > 0 && codeLikeCount / nonBlank.length >= 0.5) {
      const issues = rows
        .map((r, i) => ({ r, i, v: r[col] }))
        .filter(({ v }) => v !== '' && !(v.length === 1 && CODE_CHARSET.has(v)))
        .map(({ r, i, v }) => `${rowLabel(r, i)} has "${v}"`);
      return {
        error:
          `Column ${col + 1} looks like it should be a code column — most rows there hold a single character — ` +
          `but ${issues.length} row(s) have something else: ${joinIssueList(issues)}. Codes must be exactly ` +
          `one character per level; recode these rows (or give that level its own extra column) and re-import.`,
      };
    }
    break;
  }
  const numLevels = codeCols.length;
  if (numLevels === 0) {
    // James's ask: a file whose code columns were cleared in place (blanked, not removed, so
    // he can recode them by hand) rather than genuinely never having had any -- there's no code
    // character left anywhere to anchor a code block on, so this falls back to reading the
    // description block positionally instead (same rule parseMultiColumnDescriptionCsv uses: a
    // row's own level is the position of its one populated column), and gives back that many
    // BLANK code columns (buildResult's own codeCols:[] behaviour) rather than losing the code
    // columns entirely or refusing the file outright.
    let blankStartCol = 0;
    while (blankStartCol < numCols && rows.every((r) => r[blankStartCol].trim() === '')) blankStartCol++;
    const descRegionRows = rows.map((r) => r.slice(blankStartCol));
    const fallback = detectPositionalDescriptionBlock(descRegionRows, numCols - blankStartCol);
    if (!('error' in fallback)) {
      const descCols = Array.from({ length: fallback.numLevels }, (_, i) => blankStartCol + i);
      const suffixValueCols = fallback.suffixValueCols.map((c) => blankStartCol + c);
      const suffixDelimiterChars = suffixValueCols.map(() => '-');
      return buildResult(rows, fallback.numLevels, [], descCols, [], '-', suffixValueCols, suffixDelimiterChars);
    }
    return {
      error:
        'Could not find any code columns (a run of columns each holding a single "." or code character) — this doesn\'t look like a taxonomy in code-columns/description-columns format.',
    };
  }
  if (numLevels > MAX_LEVELS) {
    return { error: `Detected ${numLevels} code columns, more than this tool supports (${MAX_LEVELS}).` };
  }

  // Skip however many consecutive columns are blank in (almost) every row — the spacer between
  // the code and description blocks. Different files use a different number of these (or none).
  while (col < numCols && mostlyBlank(columnValues(col))) col++;

  if (col + numLevels > numCols) {
    return {
      error: `Expected ${numLevels} description columns (matching the ${numLevels} code columns) after the code block, but only ${numCols - col} column(s) remain.`,
    };
  }
  const descCols = Array.from({ length: numLevels }, (_, i) => col + i);
  col += numLevels;

  // More blank filler, then anything with real content left becomes a suffix column — no
  // header to name its delimiter, so it defaults to "-".
  while (col < numCols && mostlyBlank(columnValues(col))) col++;
  const suffixValueCols: number[] = [];
  while (col < numCols) {
    if (rows.some((r) => r[col] !== '')) suffixValueCols.push(col);
    col++;
  }
  const suffixDelimiterChars = suffixValueCols.map(() => '-');

  const delimiterPositions = delimiterCols.map((dCol) => codeCols.filter((c) => c < dCol).length);
  const codeDelimiterChar = delimiterChars[0] || '-';
  return buildResult(rows, numLevels, codeCols, descCols, delimiterPositions, codeDelimiterChar, suffixValueCols, suffixDelimiterChars);
}

// James's elaboration on this shape: a GL-mapping tool's export ("GL Analyser") can carry the
// client's existing GL code, a confidence/certainty rating, and a reason/notes column after the
// "Level N" run — recognised by header name (case-insensitive), in this fixed order, each
// independently optional. Widened beyond one literal spelling each since there's no reason to
// assume every such export names them identically.
const OLD_CODE_HEADER_NAMES = [
  'code',
  'old acc',
  'old account',
  'old code',
  'old gl code',
  'account code',
  'gl code',
  'client account code',
  'evidence',
  'evidence (case studies)',
];
const CERTAINTY_HEADER_NAMES = ['certainty', 'confidence'];
const NOTES_HEADER_NAMES = ['notes', 'note', 'reason / notes', 'reason', 'comments', 'comment'];

// James's real "GBG Chart of Accounts" export used "G/L Code" — punctuation the fixed candidate
// list above didn't have a literal entry for. Rather than chase every future spelling one at a
// time, normalise both sides down to bare letters/digits before comparing, so "G/L Code",
// "G.L. Code" and "gl code" all read the same.
function normalizeHeader(header: string): string {
  return header.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
}

function matchesHeader(header: string | undefined, candidates: string[]): boolean {
  const normalized = normalizeHeader(header ?? '');
  return candidates.some((c) => normalizeHeader(c) === normalized);
}

function isKnownTrailingHeader(header: string | undefined): boolean {
  return (
    matchesHeader(header, OLD_CODE_HEADER_NAMES) ||
    matchesHeader(header, CERTAINTY_HEADER_NAMES) ||
    matchesHeader(header, NOTES_HEADER_NAMES)
  );
}

// A file's deepest items sometimes overflow one (or more) columns past the last named "Level N"
// header — this app has no way to know that column's own name in advance (James's own GL
// Analyser export reuses "Account (from client CoA)" for exactly this, a column name that
// otherwise means something else entirely). Recognised structurally instead: a genuine extra
// level never holds text on the same row as the column immediately before it — it's one row's
// *next* level down, not a second value for the same entry — while a real trailing metadata
// column (an old code, say) is populated on the very rows where that last level is used.
function isOverflowDescriptionColumn(dataRows: string[][], col: number, prevDescCol: number): boolean {
  let sawBoth = false;
  let nonBlank = 0;
  for (const row of dataRows) {
    const cur = (row[col] ?? '').trim();
    if (cur) {
      nonBlank++;
      if ((row[prevDescCol] ?? '').trim()) {
        sawBoth = true;
        break;
      }
    }
  }
  return !sawBoth && nonBlank > 0;
}

const COMMENT_MIN_LENGTH = 60;
const COMMENT_LOWERCASE_RATIO = 0.5;

// James's report: some source files carry an explanatory comment as though it were its own
// entry — sitting alone in one description column, with no old code or certainty of its own
// (every real posting-level leaf has picked up at least one by the time a file reaches this
// stage) — meant to annotate the row immediately above it, not to stand as an entry in its own
// right. Recognised by long, prose-like text (mostly lower-case, well past a heading's usual
// length) rather than a short heading or item name.
function looksLikeCommentText(text: string): boolean {
  if (text.length <= COMMENT_MIN_LENGTH) return false;
  const letters = [...text].filter((c) => /[a-zA-Z]/.test(c));
  if (letters.length === 0) return false;
  const lower = letters.filter((c) => c === c.toLowerCase()).length;
  return lower / letters.length > COMMENT_LOWERCASE_RATIO;
}

// Folds each detected comment row into a Notes entry on the row directly above it (James: "move
// those into the notes column and move up one row against the heading"), then drops the comment
// row entirely. A comment row with nothing above it (the very first row in the file) has nowhere
// to attach to, so it's left as an ordinary row rather than silently discarded.
function mergeCommentRowsIntoNotesAbove(
  dataRows: string[][],
  descCols: number[],
  oldCodeCol: number | null,
  certaintyCol: number | null,
  noteCol: number | null,
): string[][] {
  if (noteCol === null) return dataRows;
  const result: string[][] = [];
  for (const row of dataRows) {
    const hasCodeOrCertainty =
      (oldCodeCol !== null && (row[oldCodeCol] ?? '').trim() !== '') ||
      (certaintyCol !== null && (row[certaintyCol] ?? '').trim() !== '');
    const descValues = descCols.map((c) => (row[c] ?? '').trim()).filter((v) => v !== '');
    const isCommentRow = !hasCodeOrCertainty && descValues.length === 1 && looksLikeCommentText(descValues[0]);
    if (isCommentRow && result.length > 0) {
      const previous = result[result.length - 1];
      const existingNote = (previous[noteCol] ?? '').trim();
      previous[noteCol] = existingNote ? `${existingNote} ${descValues[0]}` : descValues[0];
      continue;
    }
    result.push([...row]);
  }
  return result;
}

// A taxonomy with no codes at all yet — just a "Level 1", "Level 2", ... run of description
// columns (as many as the file actually has, in order — James's own ask: "bring in all
// columns"), optionally overflowing into further, arbitrarily-named description columns, then
// optionally an old GL code / a certainty rating / a reason-notes column, each independently
// optional (see the header-matching helpers above). This is deliberately its own detection path
// rather than folded into the code-column heuristics above: with zero code columns there's
// nothing for that logic to anchor on, and a codeless file is a completely unambiguous shape in
// its own right once the header names itself this way. Returns null (not an error) on any
// header mismatch, so parseDiscreteCsv's other two paths still get a turn.
function tryParseDescriptionOnlyCsv(table: string[][]): ParsedDiscreteCsv | { error: string } | null {
  const header = table[0];
  const dataRows = table.slice(1);

  const descCols: number[] = [];
  let col = 0;
  let expectLevel = 1;
  while (col < header.length) {
    // James's report: a real file numbered its first three columns "L1"/"L2"/"L3" then
    // switched to "Level 4" for the fourth — the abbreviated and spelled-out forms mixed
    // within the very same header row. Both are accepted at every position independently,
    // rather than committing to one style for a whole file.
    const h = (header[col] ?? '').trim().toLowerCase();
    if (h === `level ${expectLevel}` || h === `l${expectLevel}`) {
      descCols.push(col);
      expectLevel++;
      col++;
    } else {
      break;
    }
  }

  // James's report: a second real GL Analyser export didn't name each level column
  // individually ("L1","L2"...) at all — just one label over the whole block ("Payroll Class /
  // Pay Component"), followed by a run of blank header cells reserving extra depth, immediately
  // followed by its own trailing metadata ("Evidence (case studies)", "Notes"). The reserved
  // blank run is only an upper bound on depth — real depth comes from how many of those columns
  // the data actually uses, trimmed from the end exactly like the overflow logic below already
  // does for the per-column style. Only attempted when the strict "L1".."Ln" style above found
  // nothing, and only trusted as a match when a real trailing metadata column turns up
  // afterward — otherwise this would be indistinguishable from a genuinely headerless file (e.g.
  // a Multi-Column Description Table Without Code export) whose first DATA row would otherwise
  // be misread as a header and silently dropped.
  let singleLabelFallback = false;
  if (descCols.length === 0) {
    const label = (header[0] ?? '').trim();
    if (label !== '' && !isKnownTrailingHeader(header[0])) {
      let end = 1;
      while (end < header.length && (header[end] ?? '').trim() === '') end++;
      if (end > 1) {
        let windowEnd = end;
        while (windowEnd > 1 && dataRows.every((r) => (r[windowEnd - 1] ?? '').trim() === '')) windowEnd--;
        const atMostOnePerRow = dataRows.every((r) => {
          let count = 0;
          for (let c = 0; c < windowEnd; c++) if ((r[c] ?? '').trim() !== '') count++;
          return count <= 1;
        });
        if (atMostOnePerRow) {
          for (let c = 0; c < windowEnd; c++) descCols.push(c);
          col = end;
          singleLabelFallback = true;
        }
      }
    }
  }

  if (descCols.length === 0 || descCols.length > MAX_LEVELS) return null;

  if (!singleLabelFallback) {
    while (descCols.length < MAX_LEVELS && col < header.length && !isKnownTrailingHeader(header[col])) {
      if (!isOverflowDescriptionColumn(dataRows, col, descCols[descCols.length - 1])) break;
      descCols.push(col);
      col++;
    }
  }

  // James's report: a real GL Analyser export sometimes leaves a single unnamed, always-blank
  // column between the last "Level N" column and the trailing metadata ("Level 1,Level
  // 2,Level 3,,Notes") — the same spacer convention the other two CSV import paths already
  // tolerate. The overflow loop above already declines to consume it as a genuine extra level
  // (it's never populated, so isOverflowDescriptionColumn's nonBlank check fails), but nothing
  // was skipping over it before checking for old code/certainty/notes, so a file shaped exactly
  // like this fell through to "isn't this shape" and then to the headerless parser, which
  // rejected it outright with a "Could not find any code columns" error that has nothing to do
  // with the actual problem.
  //
  // James's second report: the Payroll Block export above leaves a blank the same way between
  // its old-code-equivalent "Evidence" column and "Notes", with no Confidence column in between
  // — a blank can turn up before ANY of the three, not just the first, so this now runs before
  // each check rather than just once up front.
  const skipBlankHeaderCols = () => {
    while (col < header.length && (header[col] ?? '').trim() === '') col++;
  };
  skipBlankHeaderCols();

  let oldCodeCol: number | null = null;
  if (col < header.length && matchesHeader(header[col], OLD_CODE_HEADER_NAMES)) {
    oldCodeCol = col;
    col++;
  }
  skipBlankHeaderCols();

  let certaintyCol: number | null = null;
  if (col < header.length && matchesHeader(header[col], CERTAINTY_HEADER_NAMES)) {
    certaintyCol = col;
    col++;
  }
  skipBlankHeaderCols();

  let noteCol: number | null = null;
  if (col < header.length) {
    if (!matchesHeader(header[col], NOTES_HEADER_NAMES)) return null;
    noteCol = col;
    col++;
  }
  if (col < header.length) return null; // anything else left over means this isn't this shape

  // The single-label fallback above is only trustworthy once it's actually found a recognised
  // trailing metadata column — with none at all, this is just as likely to be a genuinely
  // headerless file whose first data row looks like a label-plus-blanks by coincidence.
  if (singleLabelFallback && oldCodeCol === null && certaintyCol === null && noteCol === null) return null;

  const mergedRows = mergeCommentRowsIntoNotesAbove(dataRows, descCols, oldCodeCol, certaintyCol, noteCol);
  const suffixValueCols = [oldCodeCol, certaintyCol].filter((c): c is number => c !== null);
  return buildResult(
    mergedRows,
    descCols.length,
    [],
    descCols,
    [],
    '-',
    suffixValueCols,
    suffixValueCols.map(() => '-'),
    noteCol,
  );
}

export function parseDiscreteCsv(text: string): ParsedDiscreteCsv | { error: string } {
  const table = parseCsvTable(text);
  if (table.length === 0) return { error: 'This file is empty.' };
  const result = tryParseHeaderedCsv(table) ?? tryParseDescriptionOnlyCsv(table) ?? parseHeaderlessCsv(table);
  // James's report: a file with one combined code per row (e.g. "2111" instead of one column per
  // code character) fails every path above with a generic "no code columns found" error that
  // gives no hint what to actually do about it — check whether parseCompositeCodeCsv (below)
  // would succeed on this exact file, and if so, redirect to the menu item built for it rather
  // than leaving the user stuck on a dead end.
  //
  // James's second report: a real file had a plain "Code"/"Description" header (so
  // parseCompositeCodeCsv's own header match succeeded) but was ALREADY one character per code
  // column -- not a combined code at all. parseCompositeCodeCsv happily "succeeds" on that too
  // (numLevels ends up 1, since every value in that one matched column is a single character),
  // which used to override a genuinely useful error from the paths above with this misleading
  // redirect. A real combined/composite code is the whole point of that import path, so only
  // redirect when it actually found multi-character codes to split -- numLevels === 1 there means
  // "this column was already single characters," which is a different problem the error above
  // already describes correctly.
  const asComposite = parseCompositeCodeCsv(text);
  if ('error' in result && !('error' in asComposite) && asComposite.numLevels > 1) {
    return {
      error:
        'This file has one combined code per row (e.g. "2111") rather than one column per code character — on the "Import CSV" menu, choose "Third Party Concatenated Codes" instead of "ERP Doctor Delimited Format" for this file.',
    };
  }
  return result;
}

// James's ask: "Separate Out Code Elements" — a file from another system that carries one
// composite/concatenated code per row (e.g. "2111") instead of this app's own one-character-
// per-column layout. Recognised by a plain "Code"/"Description" header pair (widened slightly,
// same normalise-and-compare approach as matchesHeader above, rather than one literal spelling
// each) — deliberately a separate, explicit import path rather than folded into
// parseDiscreteCsv's own detection, since a composite code column would otherwise just look like
// a column of over-long, non-single-character "code" values and fail every existing heuristic
// outright rather than risk being silently misread as something it isn't.
const COMPOSITE_CODE_HEADER_NAMES = ['code', 'account code', 'gl code', 'composite code', 'concatenated code', 'old code'];
const COMPOSITE_DESC_HEADER_NAMES = ['description', 'name', 'desc', 'account name'];

export interface ParsedCompositeCsvRow {
  /** One character per detected level, left to right, right-padded with "." to numLevels. */
  codeChars: string[];
  description: string;
}

export interface ParsedCompositeCsv {
  numLevels: number;
  rows: ParsedCompositeCsvRow[];
}

// Splits each row's composite code into one character per column and finds the deepest level
// actually reached — everything from there is exactly what buildSeparatedCsv (below) needs once
// the user has chosen where to put delimiters, which this function has no way to know on its own.
export function parseCompositeCodeCsv(text: string): ParsedCompositeCsv | { error: string } {
  const table = parseCsvTable(text);
  if (table.length === 0) return { error: 'This file is empty.' };
  const header = table[0];
  const dataRows = table.slice(1);

  const codeCol = header.findIndex((h) => matchesHeader(h, COMPOSITE_CODE_HEADER_NAMES));
  const descCol = header.findIndex((h) => matchesHeader(h, COMPOSITE_DESC_HEADER_NAMES));
  if (codeCol === -1 || descCol === -1) {
    return {
      error:
        'Could not find a "Code" column and a "Description" column in the header row — this import expects exactly one composite code column plus one description column.',
    };
  }

  const dataRowsWithContent = dataRows.filter(
    (r) => (r[codeCol] ?? '').trim() !== '' || (r[descCol] ?? '').trim() !== '',
  );
  const codeValues = dataRowsWithContent.map((r) => (r[codeCol] ?? '').trim());
  const numLevels = Math.max(0, ...codeValues.map((c) => c.length));
  if (numLevels === 0) {
    return { error: 'No code values found in the "Code" column.' };
  }
  if (numLevels > MAX_LEVELS) {
    return { error: `Detected codes up to ${numLevels} characters long, more than this tool supports (${MAX_LEVELS}).` };
  }

  const rows: ParsedCompositeCsvRow[] = dataRowsWithContent.map((r) => {
    const code = (r[codeCol] ?? '').trim();
    const codeChars = Array.from({ length: numLevels }, (_, i) => code[i] ?? '.');
    return { codeChars, description: (r[descCol] ?? '').trim() };
  });

  return { numLevels, rows };
}

// Turns a parsed composite-code file into the same shape every other import path produces, once
// the user has chosen delimiter positions and a delimiter character (SeparateCodeElementsSetup.tsx)
// — reusing CsvImportConfirm/handleCsvImportConfirm downstream exactly as-is. A row's level (and
// so which description column its text lands in) is wherever its own code stops before running
// into trailing "." padding — the same convention the rest of this app already uses for "." as
// the universal blank/no-further-hierarchy marker, independent of whatever padding character the
// taxonomy is ultimately configured to use.
export function buildSeparatedCsv(
  parsed: ParsedCompositeCsv,
  delimiterPositions: number[],
  codeDelimiterChar: string,
): ParsedDiscreteCsv {
  const rows: TaxonomyRow[] = parsed.rows.map((r) => {
    let level = 0;
    for (let i = r.codeChars.length - 1; i >= 0; i--) {
      if (r.codeChars[i] !== '.') {
        level = i;
        break;
      }
    }
    const descriptions = Array(parsed.numLevels).fill('');
    descriptions[level] = r.description;
    return {
      id: crypto.randomUUID(),
      codes: [...r.codeChars],
      descriptions,
      suffixValues: [],
    };
  });
  return { numLevels: parsed.numLevels, delimiterPositions, codeDelimiterChar, suffixes: [], rows };
}

// James's ask: "Multi-Column Description Table Without Code" -- his HDD folder-structure export
// (no header row, no code columns at all): one column per hierarchy level, and each row has
// exactly ONE populated cell, whose column position IS that row's level (matching indentation by
// position rather than by any marker). Neither existing path fits this shape: the headerless
// code-column detector (parseHeaderlessCsv) has no code columns to anchor on at all, and the
// headered description-only path (tryParseDescriptionOnlyCsv) requires "Level 1"/"L1" column
// headers this file doesn't have. Recognised structurally instead, the same way
// parseHeaderlessCsv recognises its own shape: no header assumed, every row is data.
export function parseMultiColumnDescriptionCsv(text: string): ParsedDiscreteCsv | { error: string } {
  const table = parseCsvTable(text);
  if (table.length === 0) return { error: 'This file is empty.' };
  const rawNumCols = Math.max(...table.map((r) => r.length));
  const paddedRows = table
    .map((r) => Array.from({ length: rawNumCols }, (_, i) => r[i] ?? ''))
    .filter((r) => r.some((v) => v.trim() !== '')); // a blank line -- skip rather than error
  if (paddedRows.length === 0) return { error: 'No data rows found in this file.' };

  // Skip any columns that are blank in EVERY row before the real level block starts -- e.g. a
  // file built by blanking out this app's own code columns while keeping their position, same
  // "skip blank filler" reasoning as parseHeaderlessCsv's own spacer skip.
  let startCol = 0;
  while (startCol < rawNumCols && paddedRows.every((r) => r[startCol].trim() === '')) startCol++;
  const rows = paddedRows.map((r) => r.slice(startCol));
  const numCols = rawNumCols - startCol;

  // Each row's own hierarchy level is its FIRST (leftmost) populated column -- the position
  // encodes the level, same convention as every other shape here. James's real files append a
  // trailing suffix value the same way the ERP Doctor Delimited Format does (a short per-row
  // code after the description, e.g. a GL account suffix), so that's handled the same way here:
  // see detectPositionalDescriptionBlock.
  const detected = detectPositionalDescriptionBlock(rows, numCols);
  if ('error' in detected) {
    return { error: `${detected.error} — this doesn't look like a Multi-Column Description Table Without Code file.` };
  }
  const { numLevels, suffixValueCols } = detected;
  const suffixDelimiterChars = suffixValueCols.map(() => '-');

  const descCols = Array.from({ length: numLevels }, (_, i) => i);
  return buildResult(rows, numLevels, [], descCols, [], '-', suffixValueCols, suffixDelimiterChars);
}

// The widest a multi-character column-1 code can be -- matches the Grid's own "Width of Col 1…"
// picker (Grid.tsx, 1-10) and storage.ts's clamp on settings.column1CodeLength, so a file this
// import accepts is always one the rest of the app can actually display and hold onto.
const MAX_COLUMN1_CODE_LENGTH = 10;

// James's ask: a fourth import shape -- a flat, single-level list where the "code" column is a
// multi-character mnemonic (e.g. Incoterms: "CFR,Cost and Freight") rather than this app's usual
// single-character-per-level code. There's no level for a code like "CFR" to split across --
// unlike "Third Party Concatenated Codes" (parseCompositeCodeCsv), where each character of a
// composite code narrows down one more level of a real hierarchy, these are unrelated flat
// entries that just happen to be a few characters long. The code goes straight into the real
// level-1 code cell (codeCols = [0]) -- safe because a flat list is the one place this app
// already allows column 1 to hold more than one character (settings.column1CodeLength /
// singleCodeColumn, the Grid's "Width of Col 1…" and the Simple Taxonomy wizard's "Limit to
// Single Code Column"); the caller (App.tsx) sets those on the created project from the widest
// code this file actually has. No header row is assumed (matches every real file James has
// supplied this way), but one is skipped if the first row's first two cells read as "Code"/
// "Description" (or a close variant), the same names parseCompositeCodeCsv already recognises.
export function parseFlatCodeDescriptionCsv(text: string): ParsedDiscreteCsv | { error: string } {
  const table = parseCsvTable(text);
  if (table.length === 0) return { error: 'This file is empty.' };

  const looksLikeHeader =
    matchesHeader(table[0]?.[0], COMPOSITE_CODE_HEADER_NAMES) && matchesHeader(table[0]?.[1], COMPOSITE_DESC_HEADER_NAMES);
  const dataRows = looksLikeHeader ? table.slice(1) : table;
  if (dataRows.length === 0) return { error: 'No data rows found in this file.' };

  const missingDescription: string[] = [];
  const tooLong: string[] = [];
  dataRows.forEach((row, i) => {
    const code = (row[0] ?? '').trim();
    const description = (row[1] ?? '').trim();
    if (code !== '' && description === '') missingDescription.push(rowLabel(row, i));
    if (code.length > MAX_COLUMN1_CODE_LENGTH) tooLong.push(`${rowLabel(row, i)} ("${code}", ${code.length} characters)`);
  });
  if (missingDescription.length > 0) {
    return {
      error:
        `${missingDescription.length} row(s) have a code but no description: ${joinIssueList(missingDescription)}. ` +
        `This format expects exactly two columns per row -- a code, then its description.`,
    };
  }
  if (tooLong.length > 0) {
    return {
      error:
        `${tooLong.length} row(s) have a code longer than this tool supports (${MAX_COLUMN1_CODE_LENGTH} characters): ` +
        `${joinIssueList(tooLong)}. Shorten these codes and re-import.`,
    };
  }

  const numCols = Math.max(...dataRows.map((r) => r.length));
  const suffixValueCols = Array.from({ length: Math.max(0, numCols - 2) }, (_, i) => i + 2);
  return buildResult(dataRows, 1, [0], [1], [], '-', suffixValueCols, suffixValueCols.map(() => '-'));
}

// James's report: a real export (built in an older Windows tool) wasn't UTF-8 at all --
// FileReader.readAsText defaults to UTF-8 and silently replaces every byte it can't decode with
// "?" rather than failing, so special characters (en dashes, accented letters) throughout the
// file's descriptions and notes came through corrupted with no error or warning at all. A strict
// UTF-8 decode (TextDecoder's fatal option, unlike FileReader, actually throws on invalid bytes)
// detects this; Windows-1252 is the near-universal fallback for a non-UTF-8 CSV from Windows
// software, and every byte value is a valid character in it, so it never fails a file outright.
export async function readFileAsText(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder('windows-1252').decode(buffer);
  }
}
