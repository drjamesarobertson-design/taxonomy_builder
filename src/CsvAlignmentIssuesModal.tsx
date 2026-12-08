import { useState } from 'react';
import type { CsvAlignmentIssue, CsvAlignmentResolution } from './csvImport';
import Tooltip from './Tooltip';
import type { HelpTextMap } from './helpText';

interface CsvAlignmentIssuesModalProps {
  issues: CsvAlignmentIssue[];
  onResolve: (resolution: CsvAlignmentResolution) => void;
  onCancel: () => void;
  helpText: HelpTextMap;
}

// James's report: the old single-paragraph error message (every issue squashed onto one line,
// separated by semicolons) was "good but not easy to digest" on a file with 18 of these scattered
// among 1800+ otherwise-fine rows -- and it was a dead end regardless, since the whole import was
// refused. This replaces it with a proper step-through list (one issue at a time, or jump straight
// to any one of them) plus a choice of how to resolve every flagged row at once, so the import can
// actually proceed.
export default function CsvAlignmentIssuesModal({ issues, onResolve, onCancel, helpText }: CsvAlignmentIssuesModalProps) {
  const [current, setCurrent] = useState(0);

  return (
    <div className="validation-overlay" onClick={onCancel}>
      <div className="validation-dialog settings-modal csv-alignment-modal" tabIndex={-1} onClick={(e) => e.stopPropagation()}>
        <h2>Errors Found</h2>
        <p className="csv-import-summary">
          {issues.length} row{issues.length === 1 ? '' : 's'} have a code and description that don&rsquo;t line up at
          the same level. Each row&rsquo;s description should sit in the column matching how deep its own code goes
          for that row.
        </p>

        <div className="csv-alignment-stepper">
          <button type="button" onClick={() => setCurrent((i) => Math.max(0, i - 1))} disabled={current === 0}>
            ◀ Previous
          </button>
          <span className="csv-alignment-counter">
            Issue {current + 1} of {issues.length}
          </span>
          <button
            type="button"
            onClick={() => setCurrent((i) => Math.min(issues.length - 1, i + 1))}
            disabled={current === issues.length - 1}
          >
            Next ▶
          </button>
        </div>
        <p className="csv-alignment-current">{issues[current].message}</p>

        <ul className="csv-alignment-list">
          {issues.map((issue, i) => (
            <li key={issue.rowIndex}>
              <button type="button" className={i === current ? 'csv-alignment-list-active' : ''} onClick={() => setCurrent(i)}>
                {issue.message}
              </button>
            </li>
          ))}
        </ul>

        <p className="csv-alignment-choose">Step through the errors above, then choose how to bring these rows in:</p>
        <div className="csv-alignment-options">
          <Tooltip field="btnCsvAlignmentKeepDescription" helpText={helpText}>
            <button type="button" onClick={() => onResolve('keepDescriptionLevel')}>
              Keep the description&rsquo;s level, blank the code
            </button>
          </Tooltip>
          <Tooltip field="btnCsvAlignmentKeepCode" helpText={helpText}>
            <button type="button" onClick={() => onResolve('keepCodeLevel')}>
              Keep the code&rsquo;s level, move the description to match
            </button>
          </Tooltip>
          <Tooltip field="btnCsvAlignmentAsIs" helpText={helpText}>
            <button type="button" onClick={() => onResolve('asIs')}>
              Import exactly as-is, mismatch and all
            </button>
          </Tooltip>
        </div>

        <div className="confirm-dialog-actions">
          <Tooltip field="btnCsvAlignmentCancel" helpText={helpText}>
            <button type="button" onClick={onCancel}>
              Cancel Import
            </button>
          </Tooltip>
        </div>
      </div>
    </div>
  );
}
