import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { CsvAlignmentIssue, CsvAlignmentResolution } from './csvImport';

interface ImportIssuesPanelProps {
  /** How many rows still carry TaxonomyRow.importIssue, across the whole taxonomy. */
  remaining: number;
  /** The live, re-detected issue for whichever row the panel is currently showing -- null means
   * that row is still flagged but is no longer genuinely misaligned (already resolved, or fixed
   * by hand since), so there's nothing left to resolve, only to review and clear. */
  issue: CsvAlignmentIssue | null;
  anchor: { top: number; left: number } | null;
  onResolve: (resolution: CsvAlignmentResolution, applyToAll: boolean) => void;
  onPrevious: () => void;
  onSkip: () => void;
  onClearFlag: () => void;
  onClose: () => void;
  /** Set right after "Apply this choice to every row with the same issue" fixes a batch -- how
   * many rows it fixed, so this can prompt to clear their flags too. Null the rest of the time. */
  bulkClearCount: number | null;
  onBulkClearFlags: () => void;
  onDismissBulkClear: () => void;
}

const DEFAULT_POSITION = { top: 88, left: 900 };

// James's ask, after reviewing the first version of CSV alignment-issue handling (a single
// blocking popup, one blanket choice for the whole file, shown before the taxonomy even existed):
// a floating, draggable panel instead -- same pattern as AuditPanel -- that sits over the real,
// live grid so the flagged row is actually visible (pink highlight, Grid.tsx's .row-import-issue)
// underneath it, with Previous/Next (here: Alt+Up/Down, App.tsx) to jump row to row across however
// many thousand rows apart they are, and a per-row choice of how to resolve -- or one click to
// apply that same choice to every row still flagged.
export default function ImportIssuesPanel({
  remaining,
  issue,
  anchor,
  onResolve,
  onPrevious,
  onSkip,
  onClearFlag,
  onClose,
  bulkClearCount,
  onBulkClearFlags,
  onDismissBulkClear,
}: ImportIssuesPanelProps) {
  const [position, setPosition] = useState(DEFAULT_POSITION);
  const [applyToAll, setApplyToAll] = useState(false);
  const dragState = useRef<{ startX: number; startY: number; startTop: number; startLeft: number } | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  // Re-anchors near the newly-jumped-to row every time App.tsx reports one, same reasoning as
  // AuditPanel's own identical effect -- the user's own drag always wins until the next jump.
  useEffect(() => {
    if (anchor) setPosition(anchor);
  }, [anchor]);

  function handleDragStart(e: ReactPointerEvent<HTMLDivElement>) {
    const rect = panelRef.current?.getBoundingClientRect();
    if (!rect) return;
    dragState.current = { startX: e.clientX, startY: e.clientY, startTop: rect.top, startLeft: rect.left };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  }

  function handleDragMove(e: ReactPointerEvent<HTMLDivElement>) {
    const start = dragState.current;
    if (!start) return;
    const dx = e.clientX - start.startX;
    const dy = e.clientY - start.startY;
    setPosition({ top: Math.max(4, start.startTop + dy), left: Math.max(4, start.startLeft + dx) });
  }

  function handleDragEnd() {
    dragState.current = null;
  }

  // Resolvable only when there's exactly one populated description column to resolve against --
  // zero (no description at all) or more than one has no single position either option could use,
  // same reasoning as resolveAlignmentIssueRow (csvImport.ts) itself.
  const resolvable = issue !== null && issue.descLevels.length === 1;

  return (
    <div className="audit-panel import-issues-panel" style={{ top: position.top, left: position.left }} ref={panelRef}>
      <div
        className="audit-panel-handle"
        onPointerDown={handleDragStart}
        onPointerMove={handleDragMove}
        onPointerUp={handleDragEnd}
        onPointerCancel={handleDragEnd}
        title="Drag to move"
      >
        <span className="audit-panel-drag-dots" aria-hidden="true">⠿</span> Import Issues
      </div>
      <div className="audit-panel-body">
        {remaining === 0 ? (
          // James's report: reaching zero still showed the per-row "review it, then Clear Flag"
          // message and its Previous/Next/Clear Flag buttons, as if there were still something
          // left to act on -- once every flag is cleared (stepping through one by one, or via
          // "Apply to every row" + the bulk-clear prompt above), there's nothing left to do here
          // but acknowledge it and close.
          <>
            <p className="audit-panel-count">Processing complete</p>
            <div className="audit-panel-actions">
              <button type="button" onClick={onClose}>
                OK
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="audit-panel-count">{remaining} row{remaining === 1 ? '' : 's'} still flagged</p>

            {bulkClearCount !== null && (
              <div className="import-issues-bulk-clear">
                <p>
                  Fixed {bulkClearCount} row{bulkClearCount === 1 ? '' : 's'}. Clear their flag
                  {bulkClearCount === 1 ? '' : 's'} too?
                </p>
                <div className="audit-panel-actions">
                  <button type="button" onClick={onBulkClearFlags}>
                    Clear {bulkClearCount === 1 ? 'Its' : 'Their'} Flags
                  </button>
                  <button type="button" onClick={onDismissBulkClear}>
                    Not Yet
                  </button>
                </div>
              </div>
            )}

            <p>
              {issue
                ? issue.message
                : // James's report: shown both right after a resolve button fixes this exact row, and
                  // when stepping onto a row someone already fixed by hand -- the old wording ("isn't
                  // structurally misaligned right now") read as if nothing had ever been wrong here,
                  // not as a prompt to actually do something about the flag still showing.
                  "This row's code and description now line up — review it, then Clear Flag, or keep editing it yourself."}
            </p>

            {resolvable && (
              <>
                <div className="import-issues-options">
                  <button type="button" onClick={() => onResolve('keepDescriptionLevel', applyToAll)}>
                    Keep the description&rsquo;s level, fix the code
                  </button>
                  <button type="button" onClick={() => onResolve('keepCodeLevel', applyToAll)}>
                    Keep the code&rsquo;s level, move the description to match
                  </button>
                  <button type="button" onClick={() => onResolve('asIs', applyToAll)}>
                    Leave as-is
                  </button>
                </div>
                <label className="import-issues-apply-all">
                  <input type="checkbox" checked={applyToAll} onChange={(e) => setApplyToAll(e.target.checked)} />
                  Apply this choice to every row with the same issue, not just this one
                </label>
              </>
            )}

            <div className="audit-panel-actions">
              <button type="button" onClick={onClose}>
                Close
              </button>
              <button type="button" onClick={onClearFlag}>
                Clear Flag
              </button>
              <button type="button" onClick={onPrevious}>
                ◀ Previous
              </button>
              <button type="button" onClick={onSkip}>
                Next ▶
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
