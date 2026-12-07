// The landing menu shown once signed in with no taxonomy open (Section 5-adjacent facilitation
// entry point): pick a starting complexity level for a new taxonomy, or go work on one that
// already exists. Every level (Simple Taxonomy aside, which has its own guided wizard) is wired
// to today's same taxonomy setup screen for now — per-level guided workflows (hiding/revealing
// columns, step-by-step prompts) are the next piece of work, tracked separately; this screen
// exists so the choice itself has a home before that logic is built, and so choosing a level in
// the meantime isn't a dead end. Division/Location/Function/Chart of Accounts are grouped under
// a plain "Cubic Business Model" label (James's ask) — that label is not itself a button.

import { CUBIC_BUSINESS_MODEL_WORKFLOW_LEVELS, WORKFLOW_LEVELS } from './types';
import type { WorkflowLevel } from './types';
import Tooltip from './Tooltip';
import type { HelpTextMap } from './helpText';
import { workflowLevelAllowed, type PlanLimits } from './subscription';

interface WorkflowMenuProps {
  onChooseNew: (level: WorkflowLevel) => void;
  onChooseExisting: () => void;
  /** Stage D4: gates the Cubic Business Model starting points (Division/Location/Function/Chart
   * of Accounts) per the signed-in user's plan -- null (not yet loaded) allows everything, same
   * as every other Stage D gate. */
  planLimits: PlanLimits | null;
  /** The title of whatever's sitting in the session autosave slot, if anything — shown as a
   * "Resume Work in Progress" option so signing out, reloading, or navigating back here never
   * strands an open taxonomy with no way back to it. */
  resumeTitle?: string | null;
  onResume?: () => void;
  /** James's report: no way to dismiss this if it's not actually wanted (e.g. already dealt
   * with some other way) — it just sat there indefinitely. Clears the autosave slot itself,
   * not just this one render, so it stays gone rather than reappearing next visit. */
  onDismissResume?: () => void;
  /** James's ask: two more entries under "Work on an Existing Taxonomy" pointing at future,
   * separate pieces of software — GL Analyser (not built yet, this button just explains that)
   * and GL Builder (the four-CSV Cubic Business Model export James asked for now, a placeholder
   * for the eventual full software). */
  onLoadGLAnalyser: () => void;
  onOpenGLBuilder: () => void;
  helpText: HelpTextMap;
}

// James's decision (2026-12-03): the in-app Pricing panel never matched the real, live
// Stripe-backed prices, so it's retired -- "View Pricing" now links straight to the real
// pricing page on the marketing site instead of opening an in-app overlay.
const PRICING_URL = 'https://the-erp-doctor.com/taxonomy-builder-pricing/';

// One tooltip field per fixed WORKFLOW_LEVELS entry — "workflowLevelSimpleTaxonomy",
// "workflowLevelAdvancedComplexityTaxonomy", etc.
function workflowLevelField(level: WorkflowLevel): string {
  return `workflowLevel${level.replace(/[^a-zA-Z0-9]/g, '')}`;
}

// James's ask (2026-10-22): the "Simple Taxonomy" button should read "Create Taxonomy
// Wizard" — display-only. `level` itself stays the literal 'Simple Taxonomy' value
// everywhere else (WorkflowLevel, the tooltip field key, the stored taxonomy's own guided-
// wizard branching in App.tsx/Grid.tsx/guidance.ts) — renaming that would mean touching
// every place that compares against it, for a change that's only ever about the label shown
// here.
function workflowLevelDisplayLabel(level: WorkflowLevel): string {
  return level === 'Simple Taxonomy' ? 'Create Taxonomy Wizard' : level;
}

export default function WorkflowMenu({
  onChooseNew,
  onChooseExisting,
  planLimits,
  resumeTitle,
  onResume,
  onDismissResume,
  onLoadGLAnalyser,
  onOpenGLBuilder,
  helpText,
}: WorkflowMenuProps) {
  return (
    <section className="workflow-menu">
      <h2>What would you like to do?</h2>
      <p className="workflow-menu-hint-dark">
        <a href={PRICING_URL} target="_blank" rel="noopener noreferrer">
          View Pricing
        </a>
      </p>
      {resumeTitle && onResume && (
        <div className="workflow-resume-row">
          <Tooltip field="btnResumeWorkInProgress" helpText={helpText}>
            <button type="button" className="workflow-resume-btn" onClick={onResume}>
              ▶ Resume Work in Progress — "{resumeTitle}"
            </button>
          </Tooltip>
          {onDismissResume && (
            <Tooltip field="btnDismissResume" helpText={helpText}>
              <button
                type="button"
                className="workflow-resume-dismiss"
                onClick={onDismissResume}
                aria-label="Dismiss"
              >
                ✕
              </button>
            </Tooltip>
          )}
        </div>
      )}
      <div className="workflow-menu-columns">
        <div className="workflow-menu-column">
          <h3>Create a New Taxonomy</h3>
          <p className="workflow-menu-hint">
            Step-by-step guidance tailored to each level below is coming soon — for now every
            option opens the same taxonomy setup screen.
          </p>
          <div className="workflow-level-buttons">
            {WORKFLOW_LEVELS.map((level, index) => {
              // The heading sits directly above the first Cubic Business Model item wherever
              // that falls in WORKFLOW_LEVELS — keeps the four grouped together without this
              // component needing to know (or care) which position that group is currently in.
              const isFirstCubicLevel =
                CUBIC_BUSINESS_MODEL_WORKFLOW_LEVELS.includes(level) &&
                WORKFLOW_LEVELS.slice(0, index).every((l) => !CUBIC_BUSINESS_MODEL_WORKFLOW_LEVELS.includes(l));
              const allowed = workflowLevelAllowed(level, planLimits);
              return (
                <div key={level} className="workflow-level-item">
                  {isFirstCubicLevel && <span className="workflow-level-group-heading">Cubic Business Model</span>}
                  {allowed ? (
                    <Tooltip field={workflowLevelField(level)} helpText={helpText}>
                      <button type="button" onClick={() => onChooseNew(level)}>
                        {workflowLevelDisplayLabel(level)}
                      </button>
                    </Tooltip>
                  ) : (
                    // Stage D4: a gated level shows this message in place of its normal help text
                    // (a native title="" attribute alongside the Tooltip component stacked two
                    // separate tooltips on top of each other -- James's report) -- the reason it's
                    // unavailable is more useful here than the ordinary "what does this do" text.
                    <Tooltip text="Not available on your current plan — upgrade to unlock">
                      <button type="button" onClick={() => onChooseNew(level)} disabled>
                        {workflowLevelDisplayLabel(level)}
                      </button>
                    </Tooltip>
                  )}
                </div>
              );
            })}
          </div>
        </div>
        <div className="workflow-menu-column">
          <h3>Work on an Existing Taxonomy</h3>
          <p className="workflow-menu-hint">
            Load a saved project file, import a CSV, or open one already saved in your Library
            on the left.
          </p>
          <Tooltip field="btnWorkOnExisting" helpText={helpText}>
            <button type="button" className="workflow-existing-btn" onClick={onChooseExisting}>
              Work on an Existing Taxonomy
            </button>
          </Tooltip>

          <div className="workflow-level-item">
            <h3>Load GL Analyser</h3>
            <p className="workflow-menu-hint">
              Analyse existing Trial Balance and other files to create first draft precision
              Divisions, Locations, Functions and Chart of Accounts Tables from existing data
              tables
            </p>
            <Tooltip field="btnLoadGLAnalyser" helpText={helpText}>
              <button type="button" className="workflow-existing-btn" onClick={onLoadGLAnalyser}>
                Load GL Analyser
              </button>
            </Tooltip>
          </div>

          <div className="workflow-level-item">
            <h3>GL Builder</h3>
            <p className="workflow-menu-hint">
              Build Cubic Business Model Chart of Accounts – being upgraded -- facility pending --
              contact us if interested
            </p>
            <Tooltip field="btnOpenGLBuilder" helpText={helpText}>
              <button type="button" className="workflow-existing-btn" onClick={onOpenGLBuilder}>
                GL Builder
              </button>
            </Tooltip>
          </div>
        </div>
      </div>
      <div className="workflow-menu-books">
        <p>
          To learn more about taxonomies please read the ERP Doctor{' '}
          <a href="https://www.amazon.com/dp/B0HFXF7BZQ" target="_blank" rel="noopener noreferrer">
            "ERP Taxonomy Handbook"
          </a>{' '}
          available on Amazon (Paperback / Hardcover / Kindle).
        </p>
        <p>
          For business context please read the ERP Doctor book{' '}
          <a href="https://www.amazon.com/dp/B0HG78SGHW" target="_blank" rel="noopener noreferrer">
            "Unlocking the Full Potential of ERP"
          </a>{' '}
          available on Amazon (Paperback / Hardcover / Kindle).
        </p>
        <p>
          For broader context please read the ERP Doctor book{' '}
          <a href="https://www.amazon.com/dp/B0HFTL6LD5" target="_blank" rel="noopener noreferrer">
            "The Critical Factors for Information Technology (ERP) Investment Success"
          </a>{' '}
          available on Amazon (Paperback / Hardcover / Kindle).
        </p>
      </div>
    </section>
  );
}
