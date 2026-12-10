import { Fragment, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { TaxonomyProject, TaxonomyRow, TaxonomySettings, SuffixField, CodeRestriction, WorkflowLevel } from './types';
import { createEmptyRow, createProject, growRowsToLevels, CODE_RESTRICTIONS } from './types';
import { saveProjectToFile, loadProjectFromFile, saveAutosave, loadAutosave, clearAutosave } from './storage';
import {
  exportDiscreteCsv,
  exportDiscreteXlsx,
  exportConcatenatedCsv,
  exportConcatenatedXlsx,
  exportSingleColumnCsv,
  exportLockedXlsx,
  exportIncrementCsv,
  isChangedSinceLock,
  exportDiscreteCsvAs,
} from './gridExport';
import { exportBlock } from './blockTransfer';
import { chooseExportFolder, peekExportFolderName, supportsFileSystemAccess, saveExportFile } from './exportFolder';
import { supportsHddFolders, buildHddFolderPlan, createHddFolders } from './hddFolders';
import { buildOutlookFolderPathList, OUTLOOK_MACRO_VBA } from './outlookFolders';
import { hasBlankCodeGaps, findAuditIssues } from './codeValidation';
import { padTrailingCodes } from './guidance';
import { toggleCase } from './caseUtils';
import type { AuditIssue } from './codeValidation';
import { codeInputId, descInputId } from './domIds';
import { nudgeBelowStickyObstructions } from './scrollHelpers';
import AuditPanel from './AuditPanel';
import type { AuditOrigin } from './AuditPanel';
import {
  AUTO_CODE_TYPES,
  IMPLEMENTED_AUTO_CODE_TYPES,
  autoCodeAlphaNumeric,
  fillRestOfGroup,
  findNumericOverflowGroups,
  gapExampleParts,
  practicalGapOptionsForAutoCode,
} from './autoCode';
import type { NumericOverflowGroup } from './autoCode';
import type { AutoCodeType } from './autoCode';
import { FORMAT_MODES, applyFormatDescriptions, collectUnknownAbbreviationWords } from './formatDescriptions';
import type { FormatMode } from './formatDescriptions';
import { loadHelpText } from './helpText';
import type { HelpTextMap } from './helpText';
import { getActiveHelpField, setActiveHelpField } from './activeHelpField';
import TooltipQuickEdit from './TooltipQuickEdit';
import Tooltip from './Tooltip';
import HelpIcon from './HelpIcon';
import HelpPage from './HelpPage';
import AccountPage from './AccountPage';
import { useMenuTooltip, MenuTooltipPortal } from './menuTooltip';
import NewTaxonomyForm from './NewTaxonomyForm';
import SimpleTaxonomySetup from './SimpleTaxonomySetup';
import FlatListSetup from './FlatListSetup';
import GuidanceBanner from './GuidanceBanner';
import SettingsModal from './SettingsModal';
import { parseDiscreteCsv, parseCompositeCodeCsv, parseMultiColumnDescriptionCsv, parseFlatCodeDescriptionCsv, buildSeparatedCsv, readFileAsText, findCodeDescriptionAlignmentIssues, resolveAlignmentIssueRow } from './csvImport';
import type { ParsedCompositeCsv, CsvAlignmentResolution } from './csvImport';
import SeparateCodeElementsSetup from './SeparateCodeElementsSetup';
import type { ParsedDiscreteCsv } from './csvImport';
import CsvImportConfirm from './CsvImportConfirm';
import type { CsvImportFields } from './CsvImportConfirm';
import ImportIssuesPanel from './ImportIssuesPanel';
import type { SettingsFields } from './SettingsModal';
import Grid from './Grid';
import Logo from './Logo';
import LibrarySidebar from './LibrarySidebar';
import WorkflowMenu from './WorkflowMenu';
import NewSignupsBanner from './NewSignupsBanner';
import { listRecentSignups } from './signups';
import type { SignupRecord } from './signups';
import NewPaidSubscribersBanner from './NewPaidSubscribersBanner';
import PaidSubscribersPanel from './PaidSubscribersPanel';
import { listPaidSubscribers } from './paidSubscribers';
import type { PaidSubscriberRecord } from './paidSubscribers';
import Login from './Login';
import ResetPassword from './ResetPassword';
import { getSession, onAuthStateChange, signOut } from './auth';
import {
  LIBRARY_CATEGORIES,
  CUBIC_BUSINESS_MODEL_LIBRARY_CATEGORIES,
  listLibraryEntries,
  addLibraryEntry,
  updateLibraryEntryProject,
  renameLibraryEntry,
  setLibraryCategoryOrder,
  deleteLibraryEntry,
  importLibraryBundle,
  migrateLegacyLocalLibrary,
  seedStarterSamplesForNewAccount,
  setStarterSample,
  listNewStarterSamples,
  importSelectedStarterSamples,
  listStarterSampleUpdates,
  applyStarterSampleUpdate,
  listOrphanedStarterCopies,
  keepOrphanedStarterCopy,
  notifyStarterSampleUpdate,
} from './library';
import type { LibraryCategory, LibraryEntry, LibraryExportBundle } from './library';
import { bumpFileVersion } from './fileVersion';
import { fetchDeployedVersion } from './versionCheck';
import { isSupervisor } from './supervisor';
import { startCheckout, type PaidPlanKey } from './checkout';
import { downloadDatabaseBackup } from './databaseBackup';
import {
  fetchPlanLimits,
  fetchAllPlanTierLimits,
  cheapestTierFor,
  isExpired,
  effectiveMaxLevels,
  effectiveMaxRows,
  adjustLockedTaxonomyCount,
  type PlanLimits,
  type PlanSizeLimits,
} from './subscription';
import ExpiredSubscriptionScreen from './ExpiredSubscriptionScreen';
import { AlertDialog, ConfirmMessageDialog } from './MessageDialog';
import './App.css';

// James's report: a plain alert() can land visually wherever the browser happens to put it
// (observed landing at the top of the window, away from wherever the user's attention actually
// was -- the Library sidebar, in this case) -- easy to miss entirely, and he'd noticed the same
// thing before with other pop-ups without raising it until now. A short beep alongside every
// alert() in this file means it's never silently missed regardless of where it lands on screen.
// A plain Web Audio beep (no audio file needed) -- generated and played synchronously inside the
// same click handler that triggers the alert(), so it's always within a real user gesture and
// never blocked by browser autoplay policy.
function playAlertBeep() {
  try {
    const AudioContextClass = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return;
    const ctx = new AudioContextClass();
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.connect(gain);
    gain.connect(ctx.destination);
    oscillator.frequency.value = 880;
    gain.gain.setValueAtTime(0.2, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
    oscillator.start();
    oscillator.stop(ctx.currentTime + 0.25);
    oscillator.onended = () => ctx.close();
  } catch {
    // Audio unavailable for some reason -- the alert() itself still shows regardless.
  }
}

export default function App() {
  // James's ask (2026-12-01): a native alert()/confirm() always carries the browser's own
  // "<domain> says" attribution line, which can't be overridden -- replacing both with the app's
  // own MessageDialog (centered, branded "Taxonomy Builder says") fixes that AND the "pops up in
  // a random corner" complaint these had already drawn, since a centered overlay can't land
  // anywhere else. alertWithBeep keeps its old name/signature (a drop-in replacement for every
  // existing alert() call site in this file); confirmWithBeep can no longer return a boolean the
  // way window.confirm() did -- a React dialog's answer only ever arrives later, on its own
  // click -- so every call site that used to read `if (!confirmWithBeep(...)) return;` now passes
  // its "proceed" logic in as onConfirm instead.
  const [appAlertMessage, setAppAlertMessage] = useState<ReactNode | null>(null);
  const [appConfirmState, setAppConfirmState] = useState<{
    message: string;
    onConfirm: () => void;
    confirmLabel?: string;
    cancelLabel?: string;
  } | null>(null);

  function alertWithBeep(message: ReactNode) {
    playAlertBeep();
    setAppAlertMessage(message);
  }

  // James's ask: every plan-limit message (a size-blocked CSV import, an oversized Library
  // sample, the Library-entries cap, the locked-taxonomies cap) should offer a direct way to
  // upgrade, not just say "upgrade for more" and leave the user to go find My Account themselves.
  // `onBeforeNavigate` closes whatever dialog/alert is currently showing this link -- different at
  // each call site -- before My Account opens on top of it, rather than stacking two overlays.
  //
  // James's follow-up, once a Billing Portal switch-plan screen was working at all (2026-12-09):
  // land on the specific tier the message already recommended, not a plain 3-way picker the
  // subscriber then has to read again themselves. `recommendedTier` is only ever the one some
  // call sites already compute from the file/taxonomy's actual size (cheapestTierFor) -- narrowed
  // to a PaidPlanKey since 'free'/'beta' are never a real upgrade target; call sites with no size
  // in play (the Library-entries cap, the locked-taxonomies cap) simply omit it, same picker as
  // before. AccountPage reads it back off accountPageTargetPlan to ask the portal for that specific
  // plan's confirm screen (create-portal-session's own subscription_update_confirm flow).
  function recommendedPlanKey(tier: PlanSizeLimits | null): PaidPlanKey | null {
    if (!tier) return null;
    return tier.planKey === 'basic' || tier.planKey === 'advanced' || tier.planKey === 'enterprise'
      ? tier.planKey
      : null;
  }

  function upgradeLink(onBeforeNavigate: () => void, recommendedTier: PlanSizeLimits | null = null) {
    return (
      <button
        type="button"
        className="inline-upgrade-link"
        onClick={() => {
          onBeforeNavigate();
          setAccountPageTargetPlan(recommendedPlanKey(recommendedTier));
          setShowAccountPage(true);
        }}
      >
        Go to My Account to upgrade
      </button>
    );
  }

  // James's feedback: the plan-limit messages built from several sentences (readOnlyOverLimitReason
  // / csvImportOverLimitReason) were reading as one dense paragraph -- break each sentence onto its
  // own line instead.
  function sentenceLines(text: string): ReactNode {
    // James's ask: also break on a semicolon (not just end-of-sentence punctuation followed by a
    // capital letter) -- csvImport.ts's own list-style errors ("row 2 (...) has "_"; row 70 (...)
    // has "_"; ...") read as one dense paragraph otherwise. A semicolon split doesn't require a
    // following capital (list items here start lower-case, "row N ..."), but the period/!/? split
    // still does, so a mid-sentence abbreviation or a literal "." quoted as a padding character
    // (csvImport.ts's own error text has exactly this: `or "." is allowed`) isn't mistaken for a
    // sentence boundary.
    const sentences = text.split(/(?:(?<=[.!?])\s+(?=[A-Z])|(?<=;)\s+)/);
    return sentences.map((sentence, i) => (
      <Fragment key={i}>
        {i > 0 && <br />}
        {sentence}
      </Fragment>
    ));
  }

  function confirmWithBeep(
    message: string,
    onConfirm: () => void,
    options?: { confirmLabel?: string; cancelLabel?: string },
  ) {
    playAlertBeep();
    setAppConfirmState({ message, onConfirm, ...options });
  }

  // James's ask: a small, always-visible "PR #nnn" tag so he can confirm — from inside the app
  // itself, without ever touching GitHub — that a refresh actually picked up the fix he was told
  // to expect. VITE_PR_NUMBER is set at build time by the GitHub Pages deploy workflow, parsed
  // straight from the merged commit's own message (deploy-pages.yml); it's genuinely absent in
  // an ordinary local `npm run dev`, which is the only time "Local build" shows instead.
  const buildInfoTag = (
    <div className="build-info-tag" aria-hidden="true">
      {import.meta.env.VITE_PR_NUMBER ? `PR #${import.meta.env.VITE_PR_NUMBER}` : 'Local build'}
    </div>
  );

  // James's ask: maximise the work area — .app-sticky-top now holds only the app's own heading
  // and toolbar, and .grid-wrapper itself (App.css) becomes the sticky element below it, pinned
  // to fill the rest of the screen once scrolled into place. Its sticky `top` and `max-height`
  // both need this bar's real rendered height, which can still vary (window width wrapping the
  // toolbar onto a second line, for example), so it's kept live in a CSS variable here rather
  // than hard-coded.
  // A plain useRef here would risk measuring too early: this component's first real commit can
  // render without the header yet (an auth/loading gate upstream), and a `useEffect(..., [])`
  // keyed off a ref's `.current` only ever runs once, against whatever that was at the time —
  // null, if the header wasn't mounted yet, with no later re-run once it actually appears. A
  // callback ref re-fires this effect (via the state it sets) exactly when the node really
  // attaches, so it keeps working regardless of what else is still loading first.
  const [stickyTopEl, setStickyTopEl] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!stickyTopEl) return;
    const updateOffset = () => {
      document.documentElement.style.setProperty('--grid-sticky-offset', `${stickyTopEl.getBoundingClientRect().height}px`);
    };
    updateOffset();
    const observer = new ResizeObserver(updateOffset);
    observer.observe(stickyTopEl);
    return () => observer.disconnect();
  }, [stickyTopEl]);

  // James's ask: a tab left open across a deploy is still running the OLD build indefinitely —
  // nothing short of a genuine reload ever picks up a newer one. Polls version.json (a fixed,
  // non-hashed path written alongside the hashed JS bundle — see deploy-pages.yml) every few
  // minutes and compares its PR number against this build's own VITE_PR_NUMBER; a mismatch means
  // a newer version has shipped since this tab loaded. Skipped entirely for a local dev build
  // (no VITE_PR_NUMBER, and no version.json to poll either) — there's nothing to compare against.
  // dismissedUpdatePr remembers which newer PR the user already dismissed, so closing the banner
  // doesn't just reopen it on the very next poll — only a DIFFERENT (even newer) PR will re-show it.
  const [updateAvailablePr, setUpdateAvailablePr] = useState<string | null>(null);
  const [dismissedUpdatePr, setDismissedUpdatePr] = useState<string | null>(null);
  useEffect(() => {
    const currentPr = import.meta.env.VITE_PR_NUMBER;
    if (!currentPr) return;
    let cancelled = false;
    function check() {
      fetchDeployedVersion().then((marker) => {
        if (cancelled || !marker) return;
        if (marker.pr !== currentPr) setUpdateAvailablePr(marker.pr);
      });
    }
    check();
    const interval = setInterval(check, 10 * 60 * 1000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, []);
  const updateBanner = updateAvailablePr && updateAvailablePr !== dismissedUpdatePr && (
    <div className="update-available-banner">
      <span>A new version of Taxonomy Builder is available.</span>
      <button type="button" onClick={() => window.location.reload()}>
        Refresh Now
      </button>
      <button
        type="button"
        className="update-available-dismiss"
        aria-label="Dismiss"
        onClick={() => setDismissedUpdatePr(updateAvailablePr)}
      >
        ✕
      </button>
    </div>
  );

  // Sign-on gate — real accounts via Supabase (auth.ts), which persists its own session in
  // this browser (survives reloads; only Log Out or clearing site data forgets it). The
  // initial session check is async, so `authChecked` gates rendering Login vs. the app itself
  // to avoid flashing the login screen for a split second on every reload before the existing
  // session is confirmed. `passwordRecovery` is set when the auth listener sees a
  // PASSWORD_RECOVERY event — the user just clicked a "reset your password" email link — and
  // shows the Set New Password screen instead of either Login or the ordinary app.
  const [authedEmail, setAuthedEmail] = useState<string | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [passwordRecovery, setPasswordRecovery] = useState(false);
  // James's ask: a small set of admin-only capabilities (starring Library entries, editing Help
  // content in-app) restricted to his own account — see supervisor.ts for the full reasoning.
  const supervisor = isSupervisor(authedEmail);
  // Stage D1: the signed-in user's current plan + its live numeric/feature limits (null until
  // the fetch below resolves, or if it fails -- see subscription.ts's own doc comment on why a
  // failure here is logged rather than thrown). Deliberately NOT bypassed for the supervisor
  // account -- its existing admin-only capabilities (Edit Help, starring Library entries, Export
  // Full Backup) are already gated separately, directly on `supervisor`, so this stays the
  // account's own real plan_key throughout -- letting James exercise every Stage D gate for real
  // against his own account via the existing "Test Checkout" dropdown, the same way Stage C was
  // tested, rather than a hardcoded bypass nothing could ever actually verify.
  const [planLimits, setPlanLimits] = useState<PlanLimits | null>(null);
  // James's ask: a size-blocked CSV import should name the specific tier that would actually fit
  // the file, not a vague "upgrade your plan" -- every tier's own column/row ceiling, fetched once
  // at sign-in alongside planLimits above (this data is the same regardless of who's asking, so
  // it doesn't need the re-fetch-on-every-authedEmail-change planLimits itself needs, but still
  // needs a session to query Supabase at all).
  const [allPlanTiers, setAllPlanTiers] = useState<PlanSizeLimits[] | null>(null);
  // Automated testing hook, dev builds only: Supabase now owns real sign-on, but the sandboxed
  // environment this is developed in has no network path to Supabase's own domain (a hard
  // gateway policy, confirmed via the proxy's own status endpoint) — so every Playwright test
  // of the REST of the app (Grid, exports, etc.) would otherwise be unable to get past the
  // login screen at all. `import.meta.env.DEV` is always false in a production build (`vite
  // build`), so this can never activate on the deployed site regardless of URL — it also
  // requires the explicit query param, so an ordinary `npm run dev` session still goes through
  // real Supabase login unless a test script deliberately asks to skip it.
  const devAuthBypass =
    import.meta.env.DEV && new URLSearchParams(window.location.search).get('test-bypass-auth') === '1';
  useEffect(() => {
    if (devAuthBypass) {
      setAuthedEmail('dev-test@local');
      setAuthChecked(true);
      return;
    }
    getSession().then((session) => {
      setAuthedEmail(session?.user.email ?? null);
      setAuthChecked(true);
    });
    const {
      data: { subscription },
    } = onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') {
        setPasswordRecovery(true);
        return;
      }
      setAuthedEmail(session?.user.email ?? null);
    });
    return () => subscription.unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [project, setProject] = useState<TaxonomyProject | null>(null);
  // The sign-on landing menu (WorkflowMenu) shows first with no taxonomy open; picking either
  // path reveals today's existing screens underneath. `chosenWorkflowLevel` is purely a label
  // shown above the setup form for now — the six levels don't yet drive different behaviour,
  // so it isn't persisted into the project itself (that's the next piece of work).
  const [signOnStage, setSignOnStage] = useState<'menu' | 'new' | 'existing'>('menu');
  const [chosenWorkflowLevel, setChosenWorkflowLevel] = useState<WorkflowLevel | null>(null);
  // Session autosave (storage.ts): whatever's currently open is written there on every change,
  // independent of signing in/out, so "Resume Work in Progress" on the landing menu can bring
  // it back after a reload, a browser restart, or a log-out/log-in cycle — none of which
  // otherwise leave anything to return to, since `project` itself is plain in-memory state.
  useEffect(() => {
    if (project && authedEmail) saveAutosave(project, authedEmail);
  }, [project, authedEmail]);
  // James's report: "Resume Work in Progress" had no way to dismiss it, and kept reappearing
  // even after it had already been acted on. Tracked as real state rather than reading
  // loadAutosave() fresh on every render, so an explicit dismiss (the ✕) and a genuine save can
  // both make it actually go away. Refreshed every time the landing menu comes into view — the
  // one place this banner is ever shown — rather than only on mount, so logging back in or
  // returning from a taxonomy still picks up whatever's actually in the autosave slot right now.
  const [resumeAutosaveTitle, setResumeAutosaveTitle] = useState<string | null>(null);
  useEffect(() => {
    if (!project && signOnStage === 'menu' && authedEmail) {
      setResumeAutosaveTitle(loadAutosave(authedEmail)?.title ?? null);
    }
  }, [project, signOnStage, authedEmail]);
  function handleDismissResume() {
    if (authedEmail) clearAutosave(authedEmail);
    setResumeAutosaveTitle(null);
  }

  // James's ask: every popup/dialog in the app (there are dozens, scattered across this file,
  // Grid.tsx, GuidanceBanner.tsx, SettingsModal.tsx, NewTaxonomyForm.tsx, CsvImportConfirm.tsx
  // and LibrarySidebar.tsx) should accept Enter for its own default response, not just a mouse
  // click. Rather than wiring an onKeyDown into each one individually, this single listener
  // covers all of them at once: every such dialog shares the "validation-dialog" class and lists
  // its buttons with the primary/forward action last (Cancel-then-Confirm, No-then-Yes,
  // Keep-then-Fix, or a single OK/Continue), so Enter activates whichever button is last.
  //
  // Led by "is a dialog open" rather than "what currently has focus": several of these dialogs
  // (the simpler one-off notices especially) never explicitly move focus into themselves when
  // they appear, so focus can easily still be sitting on whatever grid cell or button was active
  // just before — checking the target's own ancestry for a dialog would miss those entirely.
  // Once a dialog is open, Enter is only left alone for a text INPUT/TEXTAREA that's genuinely
  // INSIDE that dialog (the Find box, the note editor) — those already do the right thing with
  // Enter on their own, whether that's a newline or their own form submission. A dialog that
  // calls stopPropagation on its own keydown (Add Columns' picker, deliberately, to stop Enter
  // doing anything while choosing) never reaches this handler at all, same as it never reaches
  // any other ancestor listener.
  useEffect(() => {
    function handleGlobalEnterKey(e: KeyboardEvent) {
      if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
      const dialog = document.querySelector('.validation-dialog');
      if (!dialog) return;
      const target = e.target as HTMLElement | null;
      if (target && dialog.contains(target) && (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT')) return;
      const buttons = dialog.querySelectorAll<HTMLButtonElement>('button:not(:disabled)');
      const defaultButton = buttons[buttons.length - 1];
      if (defaultButton) {
        e.preventDefault();
        defaultButton.click();
      }
    }
    document.addEventListener('keydown', handleGlobalEnterKey);
    return () => document.removeEventListener('keydown', handleGlobalEnterKey);
  }, []);

  const [loadError, setLoadError] = useState<ReactNode | null>(null);
  const [dirty, setDirty] = useState(false);
  const [autoFocusFirstRow, setAutoFocusFirstRow] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  // Item 2: importing an existing taxonomy already in the same code-columns/description-
  // columns shape this app's own Discrete Columns CSV export uses (csvImport.ts infers the
  // structure; the file itself carries no title/table name/purpose, so those are collected
  // in a small confirm step once parsing succeeds).
  const csvImportFileInputRef = useRef<HTMLInputElement>(null);
  const [pendingCsvImport, setPendingCsvImport] = useState<{
    parsed: ParsedDiscreteCsv;
    defaultTitle: string;
    /** True only for a codeless import (Multi-Column Description Table Without Code) -- the
     * resulting project starts with its code columns hidden (settings.codeColumnsHidden),
     * since there's nothing in them yet and a full set of empty code columns is just noise
     * until the user is ready to code the taxonomy. */
    hideCodeColumns?: boolean;
    /** Set only for the Flat Code and Description List import -- column 1 holds a multi-
     * character mnemonic rather than this app's usual single-character code, so the created
     * project needs settings.column1CodeLength widened to fit it (the widest code the file
     * actually has) and settings.singleCodeColumn turned on -- the same settings the Simple
     * Taxonomy wizard's own "Limit to Single Code Column" checkbox sets, and for the same
     * reason: a flat list has no headings, so every entry is a leaf (also turns on
     * properCaseOnly). */
    column1CodeLength?: number;
  } | null>(null);
  // James's report (2026-12-09): a CSV too big for the current plan used to go straight into the
  // read-only treatment below with no other option -- and worse, if he'd actually just upgraded in
  // another tab, the plan-limit check here could still be looking at stale data (Stripe's webhook
  // updating `subscriptions` lags a few seconds behind the browser returning from Checkout/the
  // Billing Portal), so a genuinely-good-enough account still got told to upgrade. Decided: no
  // automatic retry/polling (he asked for the simpler of two options) -- instead, a fresh plan-limit
  // check right at this decision point (handleCsvImportConfirm re-fetches before deciding, rather
  // than trusting whatever was loaded at sign-in), and if it's STILL over the limit, this dialog
  // offers an explicit choice instead of silently picking one outcome: clear the grid now and come
  // back to re-import once the upgrade's actually taken effect, or go ahead and look at it read-only
  // today, diagnostics skipped, clearly labelled as such either way.
  const [pendingCsvOverLimitChoice, setPendingCsvOverLimitChoice] = useState<{
    readOnlyProject: TaxonomyProject;
    blankProject: TaxonomyProject;
    tier: PlanSizeLimits | null;
  } | null>(null);
  // James's ask: "Separate Out Code Elements" — a variant CSV import for files carrying one
  // composite/concatenated code per row instead of this app's own one-char-per-column layout.
  // Its own file picker and its own delimiter-setup step (SeparateCodeElementsSetup.tsx) feed
  // into `pendingCsvImport` above once the user's chosen delimiter positions turn the parsed
  // composite codes into an ordinary ParsedDiscreteCsv, so everything downstream of that point
  // (CsvImportConfirm, handleCsvImportConfirm) is shared, unmodified, with the plain CSV import.
  const separateCodeFileInputRef = useRef<HTMLInputElement>(null);
  const [pendingSeparateCodeImport, setPendingSeparateCodeImport] = useState<{
    parsed: ParsedCompositeCsv;
    defaultTitle: string;
  } | null>(null);
  // James's ask: a third CSV import shape -- "Multi-Column Description Table Without Code" --
  // for a file like his HDD folder-structure export: no header, no code columns, one description
  // column per level, exactly one populated cell per row at the position matching its level.
  // Goes straight into the same pendingCsvImport/CsvImportConfirm flow as the plain import (no
  // delimiter-setup step needed, since there are no codes to place delimiters around).
  const multiColumnDescFileInputRef = useRef<HTMLInputElement>(null);
  // James's ask: a fourth CSV import shape -- a flat, single-level list where the code column is
  // a multi-character mnemonic (e.g. Incoterms: "CFR,Cost and Freight") rather than this app's
  // own one-character-per-level code. Same pendingCsvImport flow as the other three; the code
  // goes straight into the real level-1 code cell (csvImport.ts's parseFlatCodeDescriptionCsv),
  // which is safe here because a flat, single-level list is the one place this app already lets
  // column 1 hold more than one character (settings.column1CodeLength / singleCodeColumn).
  const flatCodeDescFileInputRef = useRef<HTMLInputElement>(null);
  const [hddFoldersBusy, setHddFoldersBusy] = useState(false);
  // James's ask: "Folders" branches to where the mirrored structure should be created --
  // "Local Hard Drive" (built), "Outlook Client" / "Outlook 365" (acknowledged as buildable,
  // but a separate, bigger piece of work he's asked to tackle once Local Hard Drive is settled --
  // see outlookNotice below). Same small-dropdown pattern as Import CSV / Lock Taxonomy.
  const [showFoldersMenu, setShowFoldersMenu] = useState(false);
  const foldersMenuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!showFoldersMenu) return;
    const close = (e: MouseEvent) => {
      if (!foldersMenuRef.current?.contains(e.target as Node)) setShowFoldersMenu(false);
    };
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [showFoldersMenu]);
  const [outlookNotice, setOutlookNotice] = useState<'client' | '365' | null>(null);
  // James's ask: once a destination root is picked, offer a top-level folder to keep this
  // taxonomy's folders separate from whatever else is already in that root -- "Data" by
  // default, though some prefer "000" so it sorts to the very top. Left blank, folders are
  // created directly inside the picked root.
  const [hddSubfolderPrompt, setHddSubfolderPrompt] = useState<{
    root: FileSystemDirectoryHandle;
    plan: ReturnType<typeof buildHddFolderPlan>;
  } | null>(null);
  const [hddSubfolderName, setHddSubfolderName] = useState('Data');

  // James's ask: fold both CSV import entry points under one "Import CSV" button, which opens a
  // small dropdown to choose the file's actual shape — "ERP Doctor Delimited Format" (this app's
  // own one-character-per-column layout, handleImportCsvClick) or "Third Party Concatenated
  // Codes" (one combined code per row, handleSeparateCodeCsvClick) — rather than two separate,
  // similarly-labelled toolbar buttons.
  const [showImportCsvMenu, setShowImportCsvMenu] = useState(false);
  const importCsvMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!showImportCsvMenu) return;
    const close = (e: MouseEvent) => {
      if (!importCsvMenuRef.current?.contains(e.target as Node)) setShowImportCsvMenu(false);
    };
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [showImportCsvMenu]);

  // Stage C3 (MASTER_BRIEFING.md §4) -- a supervisor-only way to actually exercise the real
  // Checkout flow end to end before any of this is wired into the real, customer-facing Pricing
  // page (a later, separate piece). Never shown to an ordinary subscriber.
  const [showTestCheckoutMenu, setShowTestCheckoutMenu] = useState(false);
  const testCheckoutMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!showTestCheckoutMenu) return;
    const close = (e: MouseEvent) => {
      if (!testCheckoutMenuRef.current?.contains(e.target as Node)) setShowTestCheckoutMenu(false);
    };
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [showTestCheckoutMenu]);

  async function handleTestCheckout(planKey: PaidPlanKey) {
    setShowTestCheckoutMenu(false);
    const { error } = await startCheckout(planKey);
    if (error) setLoadError(`Checkout failed: ${error}`);
  }

  // James's ask (2026-11-25): a "periodic manual export" of the whole live database, as a
  // disaster-recovery stopgap while the Supabase project stays on the Free plan (no automated
  // backups included there). Supervisor-only, enforced server-side in the Edge Function itself,
  // not just by hiding this button.
  const [exportingBackup, setExportingBackup] = useState(false);
  async function handleExportBackup() {
    setExportingBackup(true);
    const { error } = await downloadDatabaseBackup();
    setExportingBackup(false);
    if (error) setLoadError(`Backup export failed: ${error}`);
  }

  // Bumped every time a genuinely new or freshly-loaded project replaces the current one (never
  // on an ordinary edit) — passed to Grid as its React key, so Grid remounts cleanly instead of
  // carrying over stale internal state (selection, the one-time capitalization notice, etc.)
  // from whatever taxonomy was open before.
  const [projectGeneration, setProjectGeneration] = useState(0);

  // Undo/redo (Section 6.8) over the grid's rows. Consecutive edits to the same field (the
  // same code or description cell, identified by Grid's coalesceKey) merge into one undo
  // step rather than one step per keystroke; every other kind of change — promote/demote,
  // insert/delete, sort, case toggle, move — always gets its own step.
  const [undoStack, setUndoStack] = useState<TaxonomyRow[][]>([]);
  const [redoStack, setRedoStack] = useState<TaxonomyRow[][]>([]);
  const lastEditKeyRef = useRef<string | null>(null);

  // Export (Section 7 / Section 9): choosing "Export to CSV" or "Export to Excel" opens a
  // small dialog to pick Discrete Columns (Section 7, matches the on-screen grid) or
  // Concatenated (Section 9, one combined code/description per row for ERP import).
  const [exportChoice, setExportChoice] = useState<{ format: 'csv' | 'xlsx' } | null>(null);
  const exportDialogRef = useRef<HTMLDivElement>(null);

  // Padding is always typed as "." now (Settings/New Taxonomy no longer offer "0" — some ERPs
  // still can't accept "." in a code field, so that's handled as a one-off substitution on the
  // way out, per export, rather than a taxonomy-wide setting that risks getting left on by
  // habit). Only offered when the taxonomy's own padding character is still ".": an older
  // project already configured with "0" has nothing to substitute.
  const [paddingSubstituteChoice, setPaddingSubstituteChoice] = useState<{
    mode: 'discrete' | 'concatenated';
    excludeDelimiters?: boolean;
    suffixMode?: 'concatenate' | 'rightAlign';
  } | null>(null);
  const paddingSubstituteDialogRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (paddingSubstituteChoice) paddingSubstituteDialogRef.current?.focus();
  }, [paddingSubstituteChoice]);

  // Item 4: only asked when the taxonomy actually has suffix columns configured — meaningless
  // otherwise. "Concatenate" folds every suffix's value (with its own delimiter) onto the end
  // of the row's description text and drops the separate suffix column(s) from the export;
  // "Right Align" is today's existing behaviour — suffixes stay in their own column(s)
  // (Concatenated mode has no suffix columns at all, so there "Right Align" just means suffixes
  // are left out of that export, same as before this option existed).
  const [suffixModeChoice, setSuffixModeChoice] = useState<{
    mode: 'discrete' | 'concatenated';
    excludeDelimiters?: boolean;
  } | null>(null);
  const suffixModeDialogRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (suffixModeChoice) suffixModeDialogRef.current?.focus();
  }, [suffixModeChoice]);

  // James's ask: "Single Column" export — one combined "Code_Description" (or "Code-Description")
  // value per posting-level row, for pasting into another tool. A separate, self-contained flow
  // from the discrete/concatenated one above (its own joiner choice, no suffix-mode step — this
  // format never has suffix columns to begin with) rather than folded into that existing mode
  // union, to avoid touching its already-intricate threading. Padding substitution is still
  // offered, same trigger (project.settings.paddingChar === '.') as every other CSV export.
  const [showSingleColumnJoinerDialog, setShowSingleColumnJoinerDialog] = useState(false);
  const [singleColumnPaddingChoice, setSingleColumnPaddingChoice] = useState<{ joiner: '_' | '-' } | null>(null);

  // Item 3: "Export Block" from the grid's own right-click menu, scoped to a selected row
  // range rather than the whole table (the toolbar's "Create Block" button).
  const [exportBlockRangeChoice, setExportBlockRangeChoice] = useState<{ rows: TaxonomyRow[] } | null>(null);
  const exportBlockRangeDialogRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (exportBlockRangeChoice) exportBlockRangeDialogRef.current?.focus();
  }, [exportBlockRangeChoice]);

  // Save/Export both check for a code cell left blank within a row's own valid range first —
  // easy to overlook mid-entry, and worth a nudge before the file goes out the door. "Accept"
  // proceeds with whichever save/export action was actually requested; "Cancel" backs out
  // entirely so the user can go fix it.
  const [blankCodeWarning, setBlankCodeWarning] = useState<{ action: () => void } | null>(null);
  const blankCodeDialogRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (blankCodeWarning) blankCodeDialogRef.current?.focus();
  }, [blankCodeWarning]);

  // A save gave no visible sign it had happened — the button looked identical before and
  // after. Flash its label to confirm the click actually registered and the file was written.
  const [justSaved, setJustSaved] = useState(false);
  const savedFlashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Item 14: a way back to the taxonomy's own settings from the working screen, since it's
  // easy to forget to adjust something (e.g. the description length limit) before the grid
  // fills up with rows built against it.
  const [showSettings, setShowSettings] = useState(false);
  // James's ask: a dedicated, searchable Help page — reachable from the toolbar at any time,
  // project open or not — reusing the exact same help-text.csv data as every tooltip (Tooltip.tsx,
  // menuTooltip.tsx) and the setup screens' own "?" HelpIcon.
  const [showHelpPage, setShowHelpPage] = useState(false);
  const [showAccountPage, setShowAccountPage] = useState(false);
  // Set only by upgradeLink's own recommended-tier argument -- null for the plain "My Account"
  // toolbar button, so that one always shows the ordinary 3-way picker.
  const [accountPageTargetPlan, setAccountPageTargetPlan] = useState<PaidPlanKey | null>(null);

  // Lock Taxonomy menu (James's ask): the plain "Lock Taxonomy" button becomes a small dropdown
  // once a taxonomy exists — item (a) is the original lock action unchanged; items (b)-(f) only
  // make sense once actually locked (there's nothing "since the last Lock" before the first
  // one), so they're only shown then.
  const [showLockMenu, setShowLockMenu] = useState(false);
  const lockMenuRef = useRef<HTMLDivElement>(null);
  // Same custom-tooltip mechanism as Grid.tsx's and LibrarySidebar.tsx's right-click menus --
  // covers this app's own two small dropdown menus (Import CSV ▾, Lock Taxonomy ▾).
  const { tooltip: appMenuTooltip, showTooltip: showAppMenuTooltip, hideTooltip: hideAppMenuTooltip } = useMenuTooltip();
  useEffect(() => {
    if (!showImportCsvMenu && !showLockMenu && !showFoldersMenu) hideAppMenuTooltip();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showImportCsvMenu, showLockMenu, showFoldersMenu]);

  useEffect(() => {
    if (!showLockMenu) return;
    const close = (e: MouseEvent) => {
      if (!lockMenuRef.current?.contains(e.target as Node)) setShowLockMenu(false);
    };
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [showLockMenu]);

  // A React-rendered confirm for Lock/Lock updates, in place of window.confirm() — see
  // handleLockTaxonomy's own comment for why: a native confirm() dialog can consume the click's
  // user activation before the save afterward gets to call the native Save-As picker.
  const [lockConfirm, setLockConfirm] = useState<'lock' | 'lockUpdates' | null>(null);
  // James's ask: Lock needs real friction, not a single click -- it's meant to be hard to do by
  // accident. No password: this is a client-side-only app with no server to check one against,
  // so a "password" here would just be a string compared in the browser, easily bypassed and
  // giving false confidence rather than real protection -- the genuine auth boundary is already
  // the signed-in account itself. Typing the word LOCK, in caps, is the same "type to confirm"
  // pattern used elsewhere for hard-to-reverse actions, and actually requires a deliberate,
  // considered action rather than a reflexive click.
  const [lockConfirmTyped, setLockConfirmTyped] = useState('');
  // James's ask (2026-10-14): record, on every Lock or Lock Updates, who locked it (the signed-in
  // email, already shown above), why, and who authorised it -- captured here in the same dialog,
  // saved into settings.lockedBy/lockReason/lockAuthorisedBy by performLockTaxonomy/
  // performLockUpdates. Reflects only the most recent lock event, not a full history of every one
  // -- a real multi-user activity log is a separate, bigger ask, explicitly parked for now.
  const [lockReasonInput, setLockReasonInput] = useState('');
  const [lockAuthorisedByInput, setLockAuthorisedByInput] = useState('');
  useEffect(() => {
    if (lockConfirm) {
      setLockConfirmTyped('');
      setLockReasonInput('');
      setLockAuthorisedByInput('');
      setLibraryCategoryPrompt(LIBRARY_CATEGORIES[0]);
    }
  }, [lockConfirm]);
  // James's report: nothing confirmed the Lock actually went through afterwards — the only
  // visible sign was the toolbar button's own icon flipping from 🔒 to 🔓, easy to miss. Shown
  // once performLockTaxonomy/performLockUpdates finish.
  const [lockSuccessMessage, setLockSuccessMessage] = useState<string | null>(null);
  // James's ask: Unlock deserves the same real friction as Lock (signed-in email shown, type
  // the word to confirm) rather than a plain window.confirm() — same reasoning as lockConfirm
  // above, just for the opposite direction.
  const [unlockConfirm, setUnlockConfirm] = useState(false);
  const [unlockConfirmTyped, setUnlockConfirmTyped] = useState('');
  useEffect(() => {
    if (unlockConfirm) setUnlockConfirmTyped('');
  }, [unlockConfirm]);

  // Audit Taxonomy (James's spec, considerably elaborated in review): Lock Taxonomy no longer
  // runs its own separate integrity check — it launches this walkthrough instead, and can't
  // proceed until it comes back clean (mandatory, no bypass — James: "should not be able to
  // lock an incomplete taxonomy"). Also reachable standalone from its own toolbar button, and
  // offered (default yes) before Export to CSV, since that export feeds other software where
  // completeness matters — Export to Excel, being for review/inspection, isn't gated by it.
  //
  // `originalIssues` is the fixed list found when this run started; `cursor` walks through it.
  // The "N" in "Issue X of N" stays fixed at that original count for the whole run, even though
  // an already-cleared entry is silently skipped over (advanceAudit) rather than lowering N —
  // matching James's own worked example ("Fixed. Issue 3 of 5").
  // Walks row-by-row (`originalRowIds`, distinct rows carrying >=1 issue, in row order,
  // captured when this run started — that's the fixed "N" in "Issue X of N") rather than a
  // frozen list of individual issues. That distinction matters: fixing one problem on a row can
  // reveal a genuinely different one on the SAME row that wasn't checkable before (a blank
  // description also masks whatever's wrong with that row's code, since the code check only
  // runs once a level exists) — tracking issue *instances* missed that case entirely (a first
  // cut of this did, and silently reported "clean" with a still-blank code left behind).
  // `currentIssue` is always the latest fresh check's result for `originalRowIds[cursor]`, so a
  // row with two problems in sequence is shown correctly both times without advancing cursor
  // between them.
  const [audit, setAudit] = useState<{
    origin: AuditOrigin;
    originalRowIds: string[];
    cursor: number;
    currentIssue: AuditIssue | null;
    status: 'checking' | 'clean' | 'issue' | 'resuming';
    // Tranche 2's soft, override-able checks (otherNotLast/oversized/outlier — Section 6.7:
    // "inform, never block") are "Accept"-ed rather than fixed. Keys are `${rowId}:${kind}`,
    // scoped to this one audit run — a fresh run re-surfaces anything still true, since
    // accepting one is a judgement call for right now, not a standing suppression.
    accepted: ReadonlySet<string>;
  } | null>(null);
  // The "Audit — Y/N" prompt (default Yes) shown before Export to CSV specifically.
  const [csvAuditPrompt, setCsvAuditPrompt] = useState(false);
  // James's report: on a long walkthrough (his real file's 19-20 issues), an accidental or
  // exploratory click on "Exit Audit" dropped straight out of the whole thing with no way back
  // to exactly where he was — "really need a pop-up 'Exit Audit? Please Confirm'". Gates the
  // actual exit (performAuditExit) behind one extra confirm, same validation-overlay/-dialog
  // pattern as every other confirm in this app.
  const [auditExitConfirm, setAuditExitConfirm] = useState(false);
  // Where the panel should re-anchor to (near the cell App.tsx just jumped to) — null while
  // there's no cell for the current state (checking/clean/auto-fixable). Set only by
  // jumpToAuditIssue below.
  const [auditAnchor, setAuditAnchor] = useState<{ top: number; left: number } | null>(null);
  // CSV import (James's ask): the row ImportIssuesPanel is currently showing -- null while the
  // panel is closed (it can always be reopened from the toolbar/Alt+Up/Down as long as any row
  // still has importIssue set). Tracking just the row id, not a frozen issue snapshot, means every
  // render re-derives the current issue (if any) straight from `project`, so a row fixed since the
  // panel last opened simply stops showing resolution controls, with nothing to keep in sync.
  const [importReviewRowId, setImportReviewRowId] = useState<string | null>(null);
  const [importReviewAnchor, setImportReviewAnchor] = useState<{ top: number; left: number } | null>(null);
  // James's ask: after "Apply to every row with the same issue" fixes a batch, offer to clear
  // their flags too, rather than leaving them all pink with no way to bulk-clear. Holds the row
  // ids that bulk resolve just fixed, until the user says yes/no.
  const [importBulkClearRowIds, setImportBulkClearRowIds] = useState<string[] | null>(null);
  // The one DOM id currently wearing the audit-target-cell highlight, so the NEXT jump (or
  // Exit) can clean up the PREVIOUS one before applying a new one — a plain ref rather than
  // state, since it's a direct DOM side effect, not something that drives a render.
  const highlightedCellIdRef = useRef<string | null>(null);
  // The id of whatever grid cell most recently received a genuine pointer mousedown — the audit
  // blur-recheck effect (below) uses this to tell "the user just deliberately clicked into a
  // different cell" apart from a blur caused by Tab/keyboard navigation or jumpToAuditIssue's own
  // programmatic focus, neither of which fires mousedown at all. Checking the blur event's own
  // relatedTarget isn't enough on its own — for an ordinary Tab-driven transition it reports
  // whatever the browser's native tab order lands on next (often some unrelated intervening
  // row), which looks identical to a deliberate click from relatedTarget alone.
  const lastMouseDownIdRef = useRef<string | null>(null);
  useEffect(() => {
    function handleMouseDown(e: MouseEvent) {
      lastMouseDownIdRef.current = (e.target as HTMLElement | null)?.id ?? null;
    }
    document.addEventListener('mousedown', handleMouseDown, true);
    return () => document.removeEventListener('mousedown', handleMouseDown, true);
  }, []);

  // Auto Code (James's ask): a general-purpose numeric-first gap-coding action, independent of
  // the Simple Taxonomy wizard's own mnemonic Suggest Codes — usable any time, on any taxonomy,
  // most useful for one imported with no codes at all (like Import CSV's description-only path).
  // The dropdown names every code type up front, per James's own ask, so it doesn't need
  // rebuilding later — only one is actually implemented so far (autoCode.ts).
  const [showAutoCode, setShowAutoCode] = useState(false);
  const [autoCodeType, setAutoCodeType] = useState<AutoCodeType>(AUTO_CODE_TYPES[0]);
  // James's ask (2026-11-23): "Numeric Only" only has nine digits (1-9) to spread a group across
  // — a group with more ordinary members than that genuinely cannot be numeric-coded at all, and
  // the engine used to spill into letters to cope without ever saying so. Auto Code now checks
  // the whole taxonomy for this BEFORE writing anything, and stops at the first group it finds to
  // ask how to handle it — `numericOverflowPrompt` holds that one group plus every overflow
  // already approved so far this run (so a "just this group" choice can move on to check for the
  // next one, and "for the rest of this run" can skip asking again without re-deriving which were
  // already seen). Cleared on cancel, on "stop to fix", and once Auto Code actually runs.
  const [numericOverflowPrompt, setNumericOverflowPrompt] = useState<{
    group: NumericOverflowGroup;
    approvedKeys: Set<string>;
  } | null>(null);
  // James's ask (2026-11-23): Auto Code's dialog should show, and let him override, the gap it's
  // about to use for this run — the same thing Fill Missing Codes already offers — rather than
  // silently applying whatever Settings' own Auto Code Gap Increment happens to hold with no way
  // to see or change it from here. Defaults to that Settings value (or the largest gap that
  // actually fits, if the Settings value doesn't), re-derived whenever the chosen code type
  // changes (below) — a one-off choice for this run, same as Fill Missing Codes', never written
  // back to Settings itself.
  const [autoCodeGapChoice, setAutoCodeGapChoice] = useState<number>(2);
  useEffect(() => {
    if (!showAutoCode || !project) return;
    const options = practicalGapOptionsForAutoCode(project.rows, autoCodeType);
    if (options.length === 0) return;
    setAutoCodeGapChoice(
      options.includes(project.settings.autoCodeGapIncrement) ? project.settings.autoCodeGapIncrement : options[0],
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showAutoCode, autoCodeType]);

  // Format Descriptions (James's ask): bulk ALL CAPS / Proper Case cleanup for scrappy input,
  // scoped by `formatMode`, with an interactive "keep this in caps?" queue for any ALL-CAPS
  // word Format Descriptions doesn't already recognise as an abbreviation — mirrors
  // GuidanceBanner's own bandSuggestions queue: one prompt at a time, `queue` shrinks by one
  // per answer, `accepted` collects the words to add to this taxonomy's own custom
  // abbreviation library once the whole queue is resolved.
  const [showFormatDescriptions, setShowFormatDescriptions] = useState(false);
  const [formatMode, setFormatMode] = useState<FormatMode>(FORMAT_MODES[2]);
  const [abbreviationPrompt, setAbbreviationPrompt] = useState<{
    mode: FormatMode;
    scopeRowIds: ReadonlySet<string> | undefined;
    queue: string[];
    accepted: string[];
  } | null>(null);
  // James's ask: Format Descriptions should default to formatting just whatever's currently
  // selected in the grid, offering the whole taxonomy as a separate, explicitly confirmed
  // action rather than the only option — Grid.tsx reports its own internal selection up via
  // onSelectionChange since App.tsx doesn't otherwise have visibility into it. undefined
  // scopeRowIds (passed to formatDescriptions.ts) means "every row" throughout.
  const [gridSelectionRowIds, setGridSelectionRowIds] = useState<ReadonlySet<string> | null>(null);
  // "Format Entire Worksheet" needs its own confirmation step (James's ask) — holds the mode to
  // run once confirmed; null means that confirmation isn't currently showing.
  const [formatEntireConfirm, setFormatEntireConfirm] = useState<FormatMode | null>(null);

  // Export folder (Section 8-adjacent convenience James asked for): on Chromium browsers,
  // Save/Export can write straight into a folder picked once via the File System Access API,
  // remembered across reloads, instead of prompting a fresh "Save As" dialog every time.
  const [exportFolderName, setExportFolderName] = useState<string | null>(null);
  useEffect(() => {
    peekExportFolderName().then(setExportFolderName);
  }, []);

  // Field-level help text (item: help icons on the setup screens): loaded once from
  // public/help-text.csv, a plain file meant to be edited directly and pushed to the repo —
  // no code change or rebuild step of its own needed for new help text to go live.
  const [helpText, setHelpText] = useState<HelpTextMap>({});
  useEffect(() => {
    loadHelpText().then(setHelpText);
  }, []);

  // James's ask (2026-10-14): edit a specific tooltip/"?" popup's help text right where it's
  // shown, rather than hunting for it in the full Help Editor's flat list. F1, while any
  // Tooltip/menuTooltip/HelpIcon is showing, opens TooltipQuickEdit prefilled with that one
  // field's text (activeHelpField.ts tracks which field that is, since there's no single React
  // owner of "which tooltip is currently hovered" across the whole app). Supervisor-only, like
  // every other Help-editing capability -- a plain client-side check is enough here, unlike
  // Library starring, because nothing this writes is shared, multi-user data: it only ever
  // changes this browser's own in-memory copy of help text, and still requires a manual CSV
  // download + push (same as before) to actually go live for anyone else.
  const [f1EditField, setF1EditField] = useState<string | null>(null);
  useEffect(() => {
    if (!supervisor) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key !== 'F1') return;
      const field = getActiveHelpField();
      if (!field) return;
      e.preventDefault();
      setF1EditField(field);
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [supervisor]);

  // James's ask (2026-10-14): see new sign-ups right in the app, on the landing menu, rather
  // than relying on the outbound Resend email (0008) -- which proved hard to confirm/debug.
  // lastSeenSignupAt is a plain localStorage marker (there's only ever one supervisor account,
  // so no per-account scoping is needed the way autosave's was) -- "everything created after
  // this timestamp is new".
  //
  // James's report (2026-10-14): requiring an explicit dismiss click left the panel reappearing
  // on every refresh or re-login if he'd just glanced at it (or downloaded the CSV) without
  // clicking the X -- the marker is now advanced the moment the panel is actually fetched/shown,
  // not only on dismiss, so a plain refresh or a log-out/log-in on its own clears it. The X
  // button still hides it instantly within the current view.
  const [newSignups, setNewSignups] = useState<SignupRecord[]>([]);
  useEffect(() => {
    if (!supervisor) return;
    const lastSeenAt = localStorage.getItem('taxonomy-builder-last-seen-signup-at');
    listRecentSignups()
      .then((all) => {
        const fresh = lastSeenAt ? all.filter((s) => s.createdAt > lastSeenAt) : all;
        setNewSignups(fresh);
        if (fresh.length > 0) {
          const newest = fresh.reduce((max, s) => (s.createdAt > max ? s.createdAt : max), fresh[0].createdAt);
          localStorage.setItem('taxonomy-builder-last-seen-signup-at', newest);
        }
      })
      .catch((err) => console.error('Failed to load recent sign-ups:', err));
  }, [supervisor]);
  function handleDismissNewSignups() {
    setNewSignups([]);
  }

  // Stage E (James's ask): the same "new since you last checked" banner as newSignups above,
  // for anyone who's become a paid subscriber -- "fresh" here means the subscriptions row's own
  // updated_at advanced past the marker, which is the best available stand-in for "upgraded"
  // (see paidSubscribers.ts's own comment on why there's no separate "became paid at" field).
  const [newPaidSubscribers, setNewPaidSubscribers] = useState<PaidSubscriberRecord[]>([]);
  useEffect(() => {
    if (!supervisor) return;
    const lastSeenAt = localStorage.getItem('taxonomy-builder-last-seen-paid-subscriber-at');
    listPaidSubscribers()
      .then((all) => {
        const fresh = lastSeenAt ? all.filter((s) => s.updatedAt > lastSeenAt) : all;
        setNewPaidSubscribers(fresh);
        if (fresh.length > 0) {
          const newest = fresh.reduce((max, s) => (s.updatedAt > max ? s.updatedAt : max), fresh[0].updatedAt);
          localStorage.setItem('taxonomy-builder-last-seen-paid-subscriber-at', newest);
        }
      })
      .catch((err) => console.error('Failed to load paid subscribers:', err));
  }, [supervisor]);
  function handleDismissNewPaidSubscribers() {
    setNewPaidSubscribers([]);
  }
  // On-demand full report (Stage E) -- independent of the "what's new" banner above.
  const [showPaidSubscribersPanel, setShowPaidSubscribersPanel] = useState(false);

  // Worksheet Guidance (process/convention guidance for building this taxonomy, as opposed to
  // the per-field help icons): collapsed to a short preview by default since it's expected to
  // hold a fair amount of text, with a click to expand to the full thing.
  const [guidanceExpanded, setGuidanceExpanded] = useState(false);

  // James's ask: it wasn't obvious a user could scroll past the guidance banner/taxonomy heading/
  // Code Restrictions row to reach more of the grid, so give that an explicit button instead — the
  // "Full Screen" toggle hides all three at once (shown by default on entering a taxonomy), with
  // the button itself relabelling to offer bringing them back.
  const [showWorksheetChrome, setShowWorksheetChrome] = useState(true);

  // The Library (left-hand sidebar): a place to keep multiple built taxonomies for quick
  // reference/further work, per taxonomy heading. Entries persist in this browser's own
  // IndexedDB (see library.ts) — a separate, additional place to park a copy, not a
  // replacement for Save to File. currentLibraryEntryId tracks whether the taxonomy
  // currently open in the work area is tied to one particular Library entry — set whenever
  // a taxonomy is brought in via "Move to Work Area" or freshly added, cleared whenever a
  // genuinely different project replaces it (New Taxonomy, Load from File) — so "Add to
  // Library" knows whether to update that same entry in place or prompt for a new one.
  const [libraryEntries, setLibraryEntries] = useState<LibraryEntry[]>([]);
  const [currentLibraryEntryId, setCurrentLibraryEntryId] = useState<string | null>(null);
  // "Refresh Library" (James's ask): null means the dialog is closed; a (possibly empty) array
  // is the result of the most recent listNewStarterSamples() call, shown as a checklist in
  // LibrarySidebar. Kept here rather than inside the sidebar itself since fetching it is a
  // network call through library.ts, same as every other Library mutation/query in this file.
  const [newSampleCandidates, setNewSampleCandidates] = useState<LibraryEntry[] | null>(null);
  // Stage E part 2 (James's ask): the already-held counterpart to newSampleCandidates above --
  // starter samples the subscriber already has a copy of, but which James has since edited.
  // Fetched in the same "Check for New Samples" round trip; null while that check hasn't run yet
  // or the dialog is closed, same convention as newSampleCandidates.
  const [sampleUpdates, setSampleUpdates] = useState<{ sample: LibraryEntry; myEntry: LibraryEntry }[] | null>(null);
  // Disables just the one row's own "Replace My Copy" button while that single replacement is in
  // flight -- unlike importNewSamplesProgress's batch counter below, each update is applied one
  // at a time, by its own deliberate click, never as a multi-select batch (James's ask: this
  // should never look like a routine bulk action the way adding new samples is).
  const [applyingUpdateEntryId, setApplyingUpdateEntryId] = useState<string | null>(null);
  // James's ask: a subscriber's own copy of a starter sample that's since been un-starred or
  // deleted should be asked whether to keep it (as an ordinary, fully independent entry from then
  // on) or remove it -- never left silently as-is, never silently deleted either. Same fetch/
  // dialog round trip as sampleUpdates above.
  const [orphanedCopies, setOrphanedCopies] = useState<LibraryEntry[] | null>(null);
  const [orphanActionEntryId, setOrphanActionEntryId] = useState<string | null>(null);
  // James's report: "Check for New Samples" gave no sign it was running at all with ~25 samples
  // to check against — looking like nothing had happened, a repeated click (there was nothing to
  // stop it) left him with everything copied in four times over. checkingNewSamples disables/
  // labels the button itself while the check is in flight; importNewSamplesProgress does the same
  // for "Add Samples" (also disabling Cancel — the import is already running by then regardless
  // of whether the dialog stays open), plus shows a live "Adding N of M" count via
  // importSelectedStarterSamples's own onProgress callback.
  const [checkingNewSamples, setCheckingNewSamples] = useState(false);
  const [importNewSamplesProgress, setImportNewSamplesProgress] = useState<{ done: number; total: number } | null>(
    null,
  );
  // James's report (2026-10-14): a brand-new account's automatic first-sign-in seeding (below)
  // gave no sign it was running either — the same silent-wait problem as "Add Samples" above,
  // just with nothing to click a second time. He assumed nothing was happening and refreshed the
  // browser partway through. Same shape as importNewSamplesProgress, shown in the Library pane
  // itself since there's no dialog open yet to show it in.
  const [seedingStarterSamples, setSeedingStarterSamples] = useState<{ done: number; total: number } | null>(null);
  const [libraryCategoryPrompt, setLibraryCategoryPrompt] = useState<LibraryCategory>(LIBRARY_CATEGORIES[0]);
  const [showLibraryCategoryPrompt, setShowLibraryCategoryPrompt] = useState(false);
  // Stage D3 fix: James's report -- the Library-entries cap message appeared as the generic
  // load-error banner elsewhere on the page while his attention was on this dialog, so it went
  // unnoticed. Shown inline in the dialog itself instead, same as a field-error in Settings.
  // Also carries the duplicate-title error below (same dialog, same slot -- never both at once).
  const [libraryFormError, setLibraryFormError] = useState<ReactNode | null>(null);
  // James's ask: let the taxonomy's name be adjusted right here, before it's saved to the
  // Library, rather than only after the fact via a separate rename — initialised from the
  // taxonomy's own current title each time the dialog opens.
  const [libraryNamePrompt, setLibraryNamePrompt] = useState('');
  const [libraryRemoveTarget, setLibraryRemoveTarget] = useState<LibraryEntry | null>(null);
  // James's report: with the Library sidebar sitting off to the side, picking a taxonomy from
  // it wasn't obvious from "Work on an Existing Taxonomy" — right-click "Move to Work Area" got
  // it done, but nothing here pointed at that. This dialog is a direct, discoverable way in.
  const [showLoadFromLibrary, setShowLoadFromLibrary] = useState(false);
  const [showLibraryOverwritePrompt, setShowLibraryOverwritePrompt] = useState(false);
  const [justAddedToLibrary, setJustAddedToLibrary] = useState(false);
  // James's report: an entry added to the Library while scrolled away from its category was
  // genuinely invisible with nothing suggesting it had actually happened -- set to the newly
  // added entry's id so LibrarySidebar can scroll it into view.
  const [scrollToLibraryEntryId, setScrollToLibraryEntryId] = useState<string | null>(null);
  const libraryAddedFlashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // James's ask: two more entries under "Work on an Existing Taxonomy". GL Analyser doesn't
  // exist yet — this is purely a placeholder notice. GL Builder points at a 15-year-old client
  // product being converted for Taxonomy Builder; in the meantime it offers the one piece of
  // that workflow that's genuinely useful now — exporting the four Cubic Business Model tables
  // (Division/Location/Function/Chart of Accounts) as a matched set of standard CSVs, each
  // picked from the Library and named for direct hand-off to GL Builder once it exists.
  const [showGLAnalyserNotice, setShowGLAnalyserNotice] = useState(false);
  const [showGLBuilder, setShowGLBuilder] = useState(false);
  const [glBuilderSuffix, setGlBuilderSuffix] = useState('');
  const GL_BUILDER_CATEGORIES: { category: LibraryCategory; prefix: string; label: string }[] = [
    { category: 'Division', prefix: '1_Division', label: 'Division' },
    { category: 'Location', prefix: '2_Location', label: 'Location' },
    { category: 'Function', prefix: '3_Function', label: 'Function' },
    { category: 'Chart of Accounts', prefix: '4_Accounts', label: 'Chart of Accounts' },
  ];
  const [glBuilderSelection, setGlBuilderSelection] = useState<Record<string, string>>({});
  const [glBuilderExporting, setGlBuilderExporting] = useState(false);

  function openGLBuilder() {
    setGlBuilderSuffix('');
    setGlBuilderSelection({});
    setShowGLBuilder(true);
  }

  async function handleGLBuilderExport() {
    const suffix = glBuilderSuffix.trim();
    if (!suffix) return;
    setGlBuilderExporting(true);
    for (const { category, prefix } of GL_BUILDER_CATEGORIES) {
      const entryId = glBuilderSelection[category];
      if (!entryId) continue;
      const entry = libraryEntries.find((e) => e.id === entryId);
      if (!entry) continue;
      const { cancelled } = await exportDiscreteCsvAs(entry.project, `${prefix} ${suffix}.csv`);
      if (cancelled) break; // user backed out of the Save dialog — stop rather than firing the rest unattended
    }
    setGlBuilderExporting(false);
    setShowGLBuilder(false);
  }

  function refreshLibrary() {
    return listLibraryEntries()
      .then(setLibraryEntries)
      .catch((err) => {
        console.error('Failed to load Library:', err);
        setLibraryEntries([]);
      });
  }

  // Every Library write now goes over the network (Supabase) rather than local IndexedDB, so a
  // genuine failure (offline, session expired) is more likely than it used to be — surfaced here
  // rather than left as a silent console-only rejection, so it's visible in the app itself.
  function reportLibraryError(err: unknown) {
    console.error('Library operation failed:', err);
    setLoadError(err instanceof Error ? err.message : 'Something went wrong saving to the Library.');
  }

  // James's ask: move the Library from browser-local storage to per-account cloud storage, so
  // each signed-in user's Library is their own and follows them to any device. Once signed in,
  // before the first refreshLibrary() below, offer this browser's old local Library (if any) a
  // one-time ride across — migrateLegacyLocalLibrary itself no-ops once the cloud Library already
  // has anything in it, so this is safe to run on every sign-in, not just the first.
  //
  // James's report: a brand-new account's starter samples weren't copying across. Root cause —
  // this used to run once on mount (`[]` deps), but every Library call here needs a real signed-
  // in Supabase session, and `authedEmail` above is only set asynchronously (getSession()'s own
  // promise, or the auth-state-change listener) — so on an actual fresh sign-in this fired before
  // that session existed yet, failed outright with "you need to be signed in", and — since it
  // never re-ran — never got a second chance once the session actually was ready. Gating on
  // `authedEmail` itself means it now runs exactly when a session first becomes available
  // (initial load with an existing session, or completing sign-in with none), and again on a
  // later sign-in as a different user.
  useEffect(() => {
    if (!authedEmail) return;
    // Chained, not parallel: seedStarterSamplesForNewAccount only acts while the cloud Library is
    // still empty, so it has to run AFTER migrateLegacyLocalLibrary has had its own chance to
    // fill it from this browser's old local copy — an existing subscriber's local data always
    // wins over the starter samples, never the other way round.
    migrateLegacyLocalLibrary()
      .catch((err) => console.error('Legacy Library migration failed:', err))
      .then(() =>
        seedStarterSamplesForNewAccount((done, total) => setSeedingStarterSamples({ done, total })),
      )
      .catch((err) => console.error('Starter sample seeding failed:', err))
      .finally(() => {
        setSeedingStarterSamples(null);
        refreshLibrary();
      });
  }, [authedEmail]);

  // Stage D1: same authedEmail-gated pattern as the Library fetch above, for the same reason --
  // needs a real signed-in session, which becomes available asynchronously. Re-fetches on every
  // sign-in (including switching accounts), so Test Checkout's effect on the supervisor account's
  // own plan_key is picked up the next time they sign in, without needing a page reload.
  useEffect(() => {
    if (!authedEmail) {
      setPlanLimits(null);
      return;
    }
    fetchPlanLimits()
      .then(setPlanLimits)
      .catch((err) => console.error('fetchPlanLimits failed:', err));
    fetchAllPlanTierLimits()
      .then(setAllPlanTiers)
      .catch((err) => console.error('fetchAllPlanTierLimits failed:', err));
  }, [authedEmail]);

  // James's ask (2026-12-07): clicking a specific tier's "Start Free Trial" button on the public
  // pricing page must land that subscriber on EXACTLY that tier's Stripe Checkout, not a generic
  // free account they'd then have to separately upgrade from inside the app -- the access level
  // granted must match the button that was actually clicked. The pricing page passes which tier
  // was clicked as a `?plan=` query param on the app's own URL; it survives the email-
  // confirmation round trip too, since signUp's own emailRedirectTo now preserves the full query
  // string (auth.ts). This fires at most once per sign-in, the first time real plan data loads,
  // and only for an account still on Free/beta -- never for one already on a paid plan (e.g. a
  // stale bookmarked link, or returning to this tab after the Stripe redirect already happened).
  const autoCheckoutTriggered = useRef(false);
  useEffect(() => {
    if (!planLimits || autoCheckoutTriggered.current) return;
    const requestedPlan = new URLSearchParams(window.location.search).get('plan');
    if (!requestedPlan || !(['basic', 'advanced', 'enterprise'] as const).includes(requestedPlan as PaidPlanKey)) return;
    if (planLimits.planKey !== 'free' && planLimits.planKey !== 'beta') return;
    autoCheckoutTriggered.current = true;
    startCheckout(requestedPlan as PaidPlanKey).then(({ error }) => {
      if (error) setLoadError(`Checkout failed: ${error}`);
    });
  }, [planLimits]);

  function flashAddedToLibrary() {
    if (libraryAddedFlashTimer.current) clearTimeout(libraryAddedFlashTimer.current);
    setJustAddedToLibrary(true);
    libraryAddedFlashTimer.current = setTimeout(() => setJustAddedToLibrary(false), 1600);
  }

  function handleAddToLibraryClick() {
    if (!project) return;
    if (currentLibraryEntryId) {
      // Already linked to a Library entry — never overwrite silently (James's report):
      // ask whether to update that same entry or park this as a new, separately-numbered
      // version alongside it.
      setLibraryFormError(null);
      setShowLibraryOverwritePrompt(true);
    } else {
      setLibraryCategoryPrompt(LIBRARY_CATEGORIES[0]);
      setLibraryNamePrompt(project.title || '');
      setLibraryFormError(null);
      setShowLibraryCategoryPrompt(true);
    }
  }

  // Stage D3: James's spec counts only a subscriber's own entries against their plan's Library
  // cap -- every tier always sees the FULL starter-sample Library regardless of its own size
  // ("not a cut-down one"), so a starter sample can never itself count toward, or be blocked by,
  // this limit; only entries the subscriber has added themselves do.
  function libraryEntriesCapReached(): boolean {
    const max = planLimits?.maxLibraryEntries;
    if (max == null) return false;
    const ownEntries = libraryEntries.filter((e) => !e.isStarterSample).length;
    return ownEntries >= max;
  }

  // James's ask: block adding or renaming a Library entry to a title that collides with one of
  // the subscriber's own entries already under the same heading (case/whitespace-insensitive --
  // "Chart of Accounts" and " chart of accounts " are the same collision). Scoped to the same
  // category, same as the one-time 0006 dedupe cleanup's own (user_id, category, title) scoping.
  // James's report (2026-12-03): a starred/starter-sample entry was slipping past this check --
  // the original exclusion of starter samples here copied the cap check's own reasoning (D3:
  // every tier sees the full starter-sample Library regardless of size), but that reasoning is
  // about COUNTING entries toward a plan limit, which has nothing to do with whether two entries
  // confusingly share the same visible name -- a starred entry is still a real, named entry that
  // a second one of the same name would genuinely collide with. Dropped here; the cap check's own
  // exclusion is untouched. `excludeId` lets a rename check against every OTHER entry without
  // tripping over its own unchanged title.
  function findLibraryTitleCollision(title: string, category: LibraryCategory, excludeId?: string): LibraryEntry | undefined {
    const normalized = title.trim().toLowerCase();
    if (!normalized) return undefined;
    return libraryEntries.find(
      (e) => e.id !== excludeId && e.category === category && e.project.title.trim().toLowerCase() === normalized,
    );
  }

  // James's report: the plain "choose a different name" message read as if an ordinary entry of
  // his own happened to share this name -- when the collision is actually a starred Starter
  // Sample (⭐, LibrarySidebar's own icon/terminology), the real reason is that it can't be
  // overwritten at all, which is worth saying outright rather than leaving him to guess why
  // renaming is the only way forward.
  function libraryTitleCollisionMessage(entry: LibraryEntry, title: string, category: LibraryCategory): string {
    if (entry.isStarterSample) {
      return `"${title}" under ${category} is a starred Starter Sample — it can't be overwritten with this name. Please give another name.`;
    }
    return `You already have a Library entry named "${title}" under ${category}. Choose a different name.`;
  }

  function closeLibraryCapDialogs() {
    setShowLibraryCategoryPrompt(false);
    setShowLibraryOverwritePrompt(false);
    setLibraryFormError(null);
  }

  function confirmAddToLibrary() {
    if (!project) return;
    if (libraryEntriesCapReached()) {
      setLibraryFormError(
        <>
          Your {planLimits?.displayName ?? 'current'} plan allows up to {planLimits?.maxLibraryEntries} Library entries of
          your own. Remove one first, or {upgradeLink(closeLibraryCapDialogs)}.
        </>,
      );
      return;
    }
    const title = libraryNamePrompt.trim() || project.title;
    const collision = findLibraryTitleCollision(title, libraryCategoryPrompt);
    if (collision) {
      setLibraryFormError(libraryTitleCollisionMessage(collision, title, libraryCategoryPrompt));
      return;
    }
    const namedProject = { ...project, title };
    addLibraryEntry(namedProject, libraryCategoryPrompt)
      .then((entry) => {
        setProject(namedProject);
        setCurrentLibraryEntryId(entry.id);
        setShowLibraryCategoryPrompt(false);
        flashAddedToLibrary();
        // Chained, not fire-and-forget: scrollToLibraryEntryId has to land in the SAME render as
        // the refreshed entries list (refreshLibrary's own fetch, not yet resolved at this
        // point), or the sidebar's own effect fires before the new entry's DOM node exists at
        // all and never gets a second chance to scroll to it.
        refreshLibrary().then(() => setScrollToLibraryEntryId(entry.id));
      })
      .catch(reportLibraryError);
  }

  function confirmOverwriteLibraryEntry() {
    if (!project || !currentLibraryEntryId) return;
    updateLibraryEntryProject(currentLibraryEntryId, project)
      .then(() => {
        setShowLibraryOverwritePrompt(false);
        refreshLibrary();
        flashAddedToLibrary();
      })
      .catch(reportLibraryError);
  }

  // A prior "New Version" leaves an " v1.NN" suffix on the title (mirroring the existing
  // Save-to-File filename convention) — stripped before appending the next one, so repeated
  // versioning reads "Title v1.03", never "Title v1.02 v1.03".
  function stripLibraryVersionSuffix(title: string): string {
    return title.replace(/ v1\.\d{2,}$/, '');
  }

  function confirmNewLibraryVersion() {
    if (!project || !currentLibraryEntryId) return;
    if (libraryEntriesCapReached()) {
      setLibraryFormError(
        <>
          Your {planLimits?.displayName ?? 'current'} plan allows up to {planLimits?.maxLibraryEntries} Library entries of
          your own. Remove one first, or {upgradeLink(closeLibraryCapDialogs)}.
        </>,
      );
      return;
    }
    const linkedEntry = libraryEntries.find((e) => e.id === currentLibraryEntryId);
    const category = linkedEntry?.category ?? LIBRARY_CATEGORIES[0];
    const { project: versioned, versionLabel } = bumpFileVersion(project, 'library');
    const newTitle = `${stripLibraryVersionSuffix(versioned.title)}${versionLabel}`;
    const versionCollision = findLibraryTitleCollision(newTitle, category, currentLibraryEntryId);
    if (versionCollision) {
      setLibraryFormError(
        versionCollision.isStarterSample
          ? `"${newTitle}" under ${category} is a starred Starter Sample — it can't be overwritten with this name. Please give another name.`
          : `You already have a Library entry named "${newTitle}" under ${category}. Rename that entry first, then try New Version again.`,
      );
      return;
    }
    const newProject = { ...versioned, title: newTitle };
    addLibraryEntry(newProject, category)
      .then((entry) => {
        setProject(newProject);
        setCurrentLibraryEntryId(entry.id);
        setShowLibraryOverwritePrompt(false);
        flashAddedToLibrary();
        // See confirmAddToLibrary's own comment on why this is chained, not fire-and-forget.
        refreshLibrary().then(() => setScrollToLibraryEntryId(entry.id));
      })
      .catch(reportLibraryError);
  }

  // Stage D5: James's spec -- every tier always sees the FULL starter-sample Library, never a
  // cut-down one, but any Library entry whose own size exceeds the signed-in user's CURRENT plan
  // limits opens read-only rather than being hidden or blocked. Reuses the exact row-protection
  // sweep Lock Taxonomy itself uses (performLockTaxonomy, below) -- applied only to this opened,
  // in-memory copy, never written back to the Library entry itself, which stays exactly as its
  // owner authored it.
  //
  // James's report (2026-11-25): this was originally scoped to starter samples only, leaving a
  // subscriber's own oversized Library entries (e.g. a personal copy seeded at signup, or one
  // built on a higher tier then downgraded) fully editable with no warning at all -- which, once
  // actually tested live, is not what James wants: ANY taxonomy over the current plan's size cap
  // should get the same pop-up and read-only treatment, whoever owns it. So this now applies to
  // every entry opened from the Library, not just ones flagged isStarterSample.
  //
  // James's report: states both the sample's actual size AND the plan's allowed size -- the
  // first version only gave the actual numbers, leaving him to go and look up his own plan's
  // limit separately.
  function readOnlyOverLimitReason(project: TaxonomyProject, maxLevels: number, maxRows: number | null): string {
    const allowed = maxRows != null ? `${maxLevels} columns and ${maxRows} rows` : `${maxLevels} columns`;
    return (
      `This taxonomy has ${project.settings.numLevels} columns and ${project.rows.length} rows, exceeding your ` +
      `current plan's limit of ${allowed}. Read-only for study purposes.`
    );
  }

  // James's report: importing an over-plan-limit CSV that ALSO had code/description alignment
  // issues (findCodeDescriptionAlignmentIssues) showed only the plain size message above, with no
  // mention of the errors at all -- ImportIssuesPanel is skipped entirely on a read-only import
  // (nothing for its resolution buttons to do on a protected row), so those rows' own problems
  // went completely unmentioned. James: rather than try to make the panel work against a blocked
  // account, just say so plainly, and name the specific tier that would actually fit this file --
  // not a blanket "Advanced or Enterprise", since a file this size may need Enterprise specifically
  // (e.g. row count alone can exceed Advanced's cap by an order of magnitude or more).
  function csvImportOverLimitReason(
    project: TaxonomyProject,
    maxLevels: number,
    maxRows: number | null,
    alignmentIssueCount: number,
    tiers: PlanSizeLimits[] | null,
  ): string {
    const base = readOnlyOverLimitReason(project, maxLevels, maxRows);
    const tier = cheapestTierFor(tiers, project.settings.numLevels, project.rows.length);
    const upgradeClause = tier ? ` Upgrade to ${tier.displayName} to edit it${alignmentIssueCount > 0 ? ' and fix them' : ''}.` : '';
    if (alignmentIssueCount === 0) return base + upgradeClause;
    return (
      `${base} Errors have also been found in ${alignmentIssueCount} row${alignmentIssueCount === 1 ? '' : 's'} ` +
      `(code and description not lining up at the same level), but your account doesn't provide for editing ` +
      `them.${upgradeClause}`
    );
  }

  // James's report, testing this live: Read Only (this) and Locked (a real, user-initiated Lock
  // Taxonomy) are two entirely separate attributes, never the same thing -- a sample can be
  // read-only for size, genuinely locked, both, or neither. The first version wrongly reused
  // `locked`/`lockReason` for this, which (a) showed the "🔒 Locked" badge/wording even for a
  // sample that was never actually locked, and (b) silently clobbered a genuinely-locked sample's
  // own real lockReason. Fixed to use its own, independent settings.readOnlyDueToPlanLimit /
  // settings.readOnlyReason -- `locked` is left completely untouched here either way.
  function applyReadOnlyOverLimit(entry: LibraryEntry): TaxonomyProject {
    const maxLevels = effectiveMaxLevels(planLimits);
    const maxRows = effectiveMaxRows(planLimits);
    const overLimit =
      entry.project.settings.numLevels > maxLevels || (maxRows != null && entry.project.rows.length > maxRows);
    if (!overLimit) {
      // Clears a stale flag from a previous open under a smaller plan -- e.g. upgraded since.
      if (!entry.project.settings.readOnlyDueToPlanLimit) return entry.project;
      return {
        ...entry.project,
        settings: { ...entry.project.settings, readOnlyDueToPlanLimit: false, readOnlyReason: undefined },
      };
    }
    return {
      ...entry.project,
      settings: {
        ...entry.project.settings,
        readOnlyDueToPlanLimit: true,
        readOnlyReason: readOnlyOverLimitReason(entry.project, maxLevels, maxRows),
      },
      rows: entry.project.rows.map((row) => (row.protected ? row : { ...row, protected: true })),
    };
  }

  function handleMoveToWorkArea(entry: LibraryEntry) {
    if (dirty) {
      confirmWithBeep('Discard unsaved changes to the current taxonomy and open this one from the Library?', () =>
        proceedMoveToWorkArea(entry),
      );
      return;
    }
    proceedMoveToWorkArea(entry);
  }

  function proceedMoveToWorkArea(entry: LibraryEntry) {
    const opened = applyReadOnlyOverLimit(entry);
    // James's ask: an explicit pop-up the moment an oversized sample is opened, not just a
    // banner/tooltip easy to miss while attention is on the Library sidebar that was just
    // clicked. Falls back to a generic message rather than requiring readOnlyReason too --
    // James's report (2026-11-25): a sample whose readOnlyDueToPlanLimit was true but whose
    // readOnlyReason happened to be missing silently skipped this pop-up entirely while still
    // showing the "📖 Read Only" badge (whose own tooltip already has this same fallback) --
    // the two must never disagree about whether this taxonomy is read-only.
    if (opened.settings.readOnlyDueToPlanLimit) {
      alertWithBeep(
        <>
          {sentenceLines(
            opened.settings.readOnlyReason ?? 'This sample exceeds your current plan’s limit. Read-only for study purposes.',
          )}
          <br />
          {upgradeLink(
            () => setAppAlertMessage(null),
            cheapestTierFor(allPlanTiers, opened.settings.numLevels, opened.rows.length),
          )}
        </>,
      );
    }
    setProject(opened);
    setCurrentLibraryEntryId(entry.id);
    setDirty(false);
    setAutoFocusFirstRow(false);
    setLoadError(null);
    setUndoStack([]);
    setRedoStack([]);
    lastEditKeyRef.current = null;
    setProjectGeneration((g) => g + 1);
  }

  function handleRenameLibraryEntry(id: string, title: string) {
    renameLibraryEntry(id, title).then(refreshLibrary).catch(reportLibraryError);
  }

  function handleReorderLibrary(category: LibraryCategory, orderedIds: string[]) {
    setLibraryCategoryOrder(category, orderedIds).then(refreshLibrary).catch(reportLibraryError);
  }

  function handleImportLibrary(bundle: LibraryExportBundle) {
    importLibraryBundle(bundle).then(refreshLibrary).catch(reportLibraryError);
  }

  function handleSetStarterSample(id: string, isStarterSample: boolean) {
    setStarterSample(id, isStarterSample).then(refreshLibrary).catch(reportLibraryError);
  }

  function handleCheckForNewSamples() {
    if (checkingNewSamples) return;
    setCheckingNewSamples(true);
    Promise.all([listNewStarterSamples(), listStarterSampleUpdates(), listOrphanedStarterCopies()])
      .then(([newSamples, updates, orphaned]) => {
        setNewSampleCandidates(newSamples);
        setSampleUpdates(updates);
        setOrphanedCopies(orphaned);
      })
      .catch(reportLibraryError)
      .finally(() => setCheckingNewSamples(false));
  }

  function handleApplyStarterSampleUpdate(myEntryId: string, sample: LibraryEntry) {
    if (applyingUpdateEntryId) return;
    setApplyingUpdateEntryId(myEntryId);
    applyStarterSampleUpdate(myEntryId, sample)
      .then(() => {
        setSampleUpdates((prev) => (prev ? prev.filter((u) => u.myEntry.id !== myEntryId) : prev));
        refreshLibrary();
      })
      .catch(reportLibraryError)
      .finally(() => setApplyingUpdateEntryId(null));
  }

  function handleKeepOrphanedCopy(id: string) {
    if (orphanActionEntryId) return;
    setOrphanActionEntryId(id);
    keepOrphanedStarterCopy(id)
      .then(() => {
        setOrphanedCopies((prev) => (prev ? prev.filter((e) => e.id !== id) : prev));
        refreshLibrary();
      })
      .catch(reportLibraryError)
      .finally(() => setOrphanActionEntryId(null));
  }

  function handleRemoveOrphanedCopy(id: string) {
    if (orphanActionEntryId) return;
    setOrphanActionEntryId(id);
    deleteLibraryEntry(id)
      .then(() => {
        setOrphanedCopies((prev) => (prev ? prev.filter((e) => e.id !== id) : prev));
        if (id === currentLibraryEntryId) setCurrentLibraryEntryId(null);
        refreshLibrary();
      })
      .catch(reportLibraryError)
      .finally(() => setOrphanActionEntryId(null));
  }

  // Stage E part 2b (James's ask): the supervisor-only "Notify Subscribers of Update" context
  // menu item -- emails everyone holding a copy of this starter sample, via the Resend/pg_net
  // Postgres function (supabase/0016). Confirmed first since it emails real subscribers; the
  // result (how many were actually notified) is reported back the same way, not left silent.
  function handleNotifyStarterSampleUpdate(entry: LibraryEntry) {
    confirmWithBeep(
      `Email everyone who holds a copy of "${entry.project.title || '(untitled)'}" to let them know it's been updated?`,
      () => {
        notifyStarterSampleUpdate(entry.id)
          .then((count) => {
            alertWithBeep(
              count === 0
                ? 'No subscribers currently hold a copy of this sample — nothing to notify.'
                : `Notified ${count} subscriber${count === 1 ? '' : 's'} who hold${count === 1 ? 's' : ''} a copy of this sample.`,
            );
          })
          .catch(reportLibraryError);
      },
      { confirmLabel: 'Notify Subscribers' },
    );
  }

  function handleImportNewSamples(ids: string[]) {
    if (importNewSamplesProgress) return;
    setImportNewSamplesProgress({ done: 0, total: ids.length });
    importSelectedStarterSamples(ids, (done, total) => setImportNewSamplesProgress({ done, total }))
      .then(() => {
        setNewSampleCandidates(null);
        refreshLibrary();
      })
      .catch(reportLibraryError)
      .finally(() => setImportNewSamplesProgress(null));
  }

  function handleRemoveLibraryEntry() {
    if (!libraryRemoveTarget) return;
    const { id } = libraryRemoveTarget;
    deleteLibraryEntry(id)
      .then(() => {
        if (id === currentLibraryEntryId) setCurrentLibraryEntryId(null);
        setLibraryRemoveTarget(null);
        refreshLibrary();
      })
      .catch(reportLibraryError);
  }

  async function handleChooseFolder() {
    const folder = await chooseExportFolder();
    if (folder) setExportFolderName(folder.name);
  }

  // The whole app (sign-on screen and the working grid screen alike) uses the dark blue /
  // white sans-serif chrome; only the grid table itself stays white (styled directly, not
  // via this theme). Applied on the body so it covers the full page, not just the
  // width-constrained .app box.
  useEffect(() => {
    document.body.classList.add('app-dark-theme');
    return () => document.body.classList.remove('app-dark-theme');
  }, []);

  useEffect(() => {
    if (exportChoice) exportDialogRef.current?.focus();
  }, [exportChoice]);

  // Ctrl/Cmd+Z (undo) and Ctrl/Cmd+Shift+Z or Ctrl+Y (redo) work anywhere in the grid,
  // including while a cell is focused — our own row-level undo takes priority over the
  // browser's native per-field undo, so it stays consistent with the toolbar buttons.
  useEffect(() => {
    if (!project) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z') return;
      if (e.altKey) return;
      e.preventDefault();
      if (e.shiftKey) handleRedo();
      else handleUndo();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });

  function handleCreate(
    title: string,
    tableName: string,
    purpose: string,
    maxDescriptionLength: number,
    delimiterPositions: number[],
    indentChar: string,
    numLevels: number,
    suffixes: SuffixField[],
    paddingChar: string,
    codeDelimiterChar: string,
  ) {
    const newProject = createProject(
      title,
      tableName,
      purpose,
      maxDescriptionLength,
      delimiterPositions,
      indentChar,
      numLevels,
      suffixes,
      paddingChar,
      codeDelimiterChar,
    );
    // Start the user off with a row already in place, cursor ready, rather than an empty grid.
    newProject.rows = [createEmptyRow(newProject.settings.numLevels, suffixes)];
    setProject(newProject);
    setDirty(true);
    setAutoFocusFirstRow(true);
    setUndoStack([]);
    setRedoStack([]);
    lastEditKeyRef.current = null;
    setCurrentLibraryEntryId(null);
    setProjectGeneration((g) => g + 1);
  }

  // Simple Taxonomy's trimmed setup screen (SimpleTaxonomySetup) only asks for the four fields
  // Section 5 step 1 actually needs up front, plus Column 1 Code Length — everything else
  // structural (delimiters, suffixes, code restriction) stays at its default until the wizard's
  // coding stage needs it. Starts at a single description level with no code columns yet;
  // GuidanceBanner drives it from there.
  function handleCreateSimpleTaxonomy(
    title: string,
    tableName: string,
    purpose: string,
    maxDescriptionLength: number,
    column1CodeLength: number,
    properCaseOnly: boolean,
    singleCodeColumn: boolean,
  ) {
    const newProject = createProject(title, tableName, purpose, maxDescriptionLength, [], ' ', 1);
    newProject.settings.guidance = { level: 'Simple Taxonomy', stage: 'headings' };
    newProject.settings.column1CodeLength = column1CodeLength;
    newProject.settings.properCaseOnly = properCaseOnly;
    newProject.settings.singleCodeColumn = singleCodeColumn;
    // James's report: the wizard's own Code Restriction prompt (GuidanceBanner) preselects
    // whatever the taxonomy already has, which was silently the global default "Alpha Numeric
    // with All Alpha" — not the sensible starting point for auto-suggested mnemonic codes drawn
    // from ALL CAPS/Proper Case English text. Simple Taxonomy taxonomies start from the
    // upper-case-alpha restriction instead; still fully changeable in that same prompt.
    newProject.settings.codeRestriction = 'Alpha Numeric with Upper Case Alpha Only';
    newProject.rows = [createEmptyRow(1)];
    setProject(newProject);
    setDirty(true);
    setAutoFocusFirstRow(true);
    setUndoStack([]);
    setRedoStack([]);
    lastEditKeyRef.current = null;
    setCurrentLibraryEntryId(null);
    setProjectGeneration((g) => g + 1);
  }

  // "One Column List with Multiple Character Codes" (James's ask, split out from Simple
  // Taxonomy's own "Limit to Single Code Column" checkbox into its own dedicated menu entry) —
  // no guidance wizard at all (no settings.guidance set): a flat list has no headings/sub-items
  // staging to walk through, so it goes straight to the ordinary working grid, same as
  // Experienced User and the other non-wizard levels.
  function handleCreateFlatList(
    title: string,
    tableName: string,
    purpose: string,
    maxDescriptionLength: number,
    column1CodeLength: number,
    properCaseOnly: boolean,
  ) {
    const newProject = createProject(title, tableName, purpose, maxDescriptionLength, [], ' ', 1);
    newProject.settings.column1CodeLength = column1CodeLength;
    newProject.settings.properCaseOnly = properCaseOnly;
    newProject.settings.singleCodeColumn = true;
    newProject.rows = [createEmptyRow(1)];
    setProject(newProject);
    setDirty(true);
    setAutoFocusFirstRow(true);
    setUndoStack([]);
    setRedoStack([]);
    lastEditKeyRef.current = null;
    setCurrentLibraryEntryId(null);
    setProjectGeneration((g) => g + 1);
  }

  function handleExitGuidance() {
    if (!project) return;
    handleSettingsAndRowsChange({ ...project.settings, guidance: undefined }, project.rows);
  }

  function handleRowsChange(rows: TaxonomyRow[], coalesceKey?: string) {
    if (!project) return;
    const shouldCoalesce = coalesceKey !== undefined && coalesceKey === lastEditKeyRef.current;
    if (!shouldCoalesce) {
      setUndoStack((stack) => [...stack, project.rows]);
      setRedoStack([]);
    }
    lastEditKeyRef.current = coalesceKey ?? null;
    setProject({ ...project, rows });
    setDirty(true);
  }

  function handleUndo() {
    if (undoStack.length === 0 || !project) return;
    const previous = undoStack[undoStack.length - 1];
    setUndoStack((stack) => stack.slice(0, -1));
    setRedoStack((stack) => [...stack, project.rows]);
    lastEditKeyRef.current = null;
    setProject({ ...project, rows: previous });
    setDirty(true);
  }

  function handleRedo() {
    if (redoStack.length === 0 || !project) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((stack) => stack.slice(0, -1));
    setUndoStack((stack) => [...stack, project.rows]);
    lastEditKeyRef.current = null;
    setProject({ ...project, rows: next });
    setDirty(true);
  }

  // `projectOverride` (Lock Taxonomy): saves a freshly-built project object directly rather
  // than whatever's currently in `project` state — needed because setProject() followed
  // immediately by performSave() would still see the OLD project through this render's
  // closure, saving the taxonomy un-locked.
  async function performSave(projectOverride?: TaxonomyProject) {
    const toSave = projectOverride ?? project;
    if (!toSave) return;
    // saveProjectToFile bumps and returns the project's own "save" version counter (used to
    // build its " v1.NN" filename) — persisted back into state, bypassing undo/redo, since
    // it's bookkeeping metadata, not a user edit. It also reports whether the file actually
    // landed in the remembered folder or fell back to a plain download (e.g. permission
    // lapsed) — if it fell back, the "Folder: X" button is no longer telling the truth, so
    // clear it back to "Choose Export Folder" rather than leave a stale, inoperative label.
    const { project: versioned, usedFolder, cancelled } = await saveProjectToFile(toSave);
    if (cancelled) return; // backed out of the Save As dialog — nothing happened
    setProject(versioned);
    setDirty(false);
    if (usedFolder) peekExportFolderName().then(setExportFolderName);
    else setExportFolderName(null);
    if (savedFlashTimer.current) clearTimeout(savedFlashTimer.current);
    setJustSaved(true);
    savedFlashTimer.current = setTimeout(() => setJustSaved(false), 1600);
  }

  function handleSave() {
    if (!project) return;
    if (hasBlankCodeGaps(project.rows)) {
      setBlankCodeWarning({ action: performSave });
      return;
    }
    performSave();
  }

  // Lock Taxonomy: once a taxonomy has gone live and carries real transactions against its
  // codes, every row currently in the table gets marked `protected` (Grid.tsx then refuses to
  // edit or delete them, and only allows inserting new rows where a real code gap exists) and
  // the file is saved immediately, so the locked state is captured on disk, not just in memory.
  //
  // James's report: the native window.confirm() this used to go through opened the Save dialog
  // with no prompt for a location — it just fell straight through to a plain download. A native
  // confirm() dialog can consume the click's own "user activation" before performSave ever gets
  // to call the File System Access API's showSaveFilePicker(), which silently falls back to a
  // plain download the moment it's called without one (saveExportFile's own catch-all). Every
  // other Save/Export button in this app calls performSave/its export function directly from a
  // React onClick with nothing native in between, which is exactly why only Lock had this bug.
  // Fixed by asking through the app's own React-rendered confirm dialog instead (lockConfirm
  // below) — its "Continue" button's own onClick is a fresh, valid user gesture in its own
  // right, so the picker opens normally from there.
  // Stage D5b: James's report -- "Unlock one first, or upgrade for more" read as nonsense when
  // maxLocked is 0 (Basic), since there's nothing to unlock and locking isn't available at all on
  // that plan -- that case needed its own wording, not the same sentence with "0" substituted in.
  function lockCapMessage(maxLocked: number): string {
    const plan = planLimits?.displayName ?? 'current';
    if (maxLocked === 0) {
      return `Locking taxonomies isn't included in your ${plan} plan — upgrade to Advanced or Enterprise to use Lock Taxonomy.`;
    }
    return `Your ${plan} plan allows up to ${maxLocked} locked taxonomies, and you're at that limit — unlock one first, or upgrade for more room.`;
  }

  function handleLockTaxonomy() {
    if (!project) return;
    // Stage D5b: checked before Audit even starts -- no point walking someone through a full
    // Audit only to then tell them they're capped. Never applies to Lock updates (re-sweeping an
    // already-locked taxonomy isn't a new lock) or to Stage D5a's unrelated read-only Library
    // samples, which never call this function at all.
    const maxLocked = planLimits?.maxLockedTaxonomies;
    if (maxLocked != null && (planLimits?.lockedTaxonomyCount ?? 0) >= maxLocked) {
      setLoadError(
        <>
          {lockCapMessage(maxLocked)} {upgradeLink(() => setLoadError(null))}
        </>,
      );
      return;
    }
    // James's report: Lock allowed locking a taxonomy with no codes at all. This is a hard
    // gate, not a dismissible warning — Lock exists specifically to guarantee integrity for
    // data an ERP may already be posting against, so letting an incomplete taxonomy through
    // (even with an explicit "yes I know") would undermine the one thing Lock is for. Now
    // routed entirely through Audit Taxonomy (below) rather than a separate check of its own.
    runAudit('lock');
  }

  /** Identifies one issue for the Accept set — a row can only ever carry one issue of a given
   * kind at a time, so rowId+kind is a stable, sufficient key across repeated fresh checks. */
  function auditIssueKey(issue: AuditIssue): string {
    return `${issue.rowId}:${issue.kind}`;
  }

  /** Every distinct rowId carrying >=1 issue, in row order — the fixed "N" denominator for
   * "Issue X of N", and the list `advanceAudit` walks. */
  function rowsWithIssues(issues: AuditIssue[]): string[] {
    const seen = new Set<string>();
    const ids: string[] = [];
    for (const issue of issues) {
      if (!seen.has(issue.rowId)) {
        seen.add(issue.rowId);
        ids.push(issue.rowId);
      }
    }
    return ids;
  }

  function clearAuditHighlight() {
    if (highlightedCellIdRef.current) {
      document.getElementById(highlightedCellIdRef.current)?.classList.remove('audit-target-cell');
      highlightedCellIdRef.current = null;
    }
  }

  // James's ask, carrying over the Import Issues panel's own fix for the identical problem
  // (jumpToImportIssueRow): anchoring next to the flagged cell's own bounding rect could land
  // the panel at a screen edge, covering whatever was there, on a long taxonomy or a row near
  // either edge of the viewport. Centering over the worksheet instead sidesteps all of that —
  // the panel's position no longer depends on any one cell's measured rect.
  function centeredAuditAnchor(): { top: number; left: number } {
    const panelWidth = 360; // matches .audit-panel's own width (22rem) plus a small margin
    // Reserve enough height for the tallest realistic panel content (a two/three-line message
    // plus its button row) — 200px wasn't enough headroom and let a longer message push the
    // panel's own buttons below the viewport, unclickable, on a short page (James's report
    // reproduced this exact way on a one-row taxonomy).
    const panelMaxHeight = 300;
    return {
      top: Math.max(8, (window.innerHeight - panelMaxHeight) / 2),
      left: Math.max(8, (window.innerWidth - panelWidth) / 2),
    };
  }

  /** James's report: the panel's text advanced on Resume Audit/Skip, but nothing about the
   * cursor or the grid followed — the cell that had been jumped to (Clear Error) was left
   * behind, stranded on whatever row that was, while the message went on to describe a
   * different row entirely. The fix is to make every transition onto a new current issue —
   * not just an explicit Clear Error click — scroll/focus/highlight that cell and re-anchor the
   * panel near it itself, so the panel, the highlight and the message always agree about where
   * the problem actually is.
   *
   * `fallbackRowId` (James's ask, "Previous" below): when Previous steps back onto a row whose
   * issue has since been resolved, there's no AuditIssue left to jump to, but the row itself is
   * still worth scrolling into view and highlighting — found the same way the 'auto' kind
   * below already finds a row's own cell with no issue.level to anchor on: its last non-blank
   * description column. */
  function jumpToAuditIssue(issue: AuditIssue | null, fallbackRowId?: string | null) {
    clearAuditHighlight();
    if (!issue) {
      if (!fallbackRowId) {
        setAuditAnchor(null);
        return;
      }
      const row = project?.rows.find((r) => r.id === fallbackRowId);
      let ownLevel = -1;
      if (row) {
        for (let i = row.descriptions.length - 1; i >= 0; i--) {
          if ((row.descriptions[i] ?? '').trim()) {
            ownLevel = i;
            break;
          }
        }
      }
      if (ownLevel === -1) {
        setAuditAnchor(null);
        return;
      }
      const id = descInputId(ownLevel, fallbackRowId);
      requestAnimationFrame(() => {
        const input = document.getElementById(id) as HTMLInputElement | null;
        if (!input) return;
        input.scrollIntoView({ block: 'center' });
        nudgeBelowStickyObstructions(input);
        input.classList.add('audit-target-cell');
        highlightedCellIdRef.current = id;
        setAuditAnchor(centeredAuditAnchor());
      });
      return;
    }
    // 'auto' (padding-symmetry): no single cell to fix by hand — the grid refuses to let a code
    // character be typed past a row's own level — so `issue.level` here is the first OFFENDING
    // trailing column, not a cell to focus. James's report (twice): with no highlight at all for
    // this kind, there was no way to tell which row a padding message was even about. Still
    // highlights (scroll + outline only, no focus/select — there's genuinely nothing to type
    // into) the row's OWN description cell, found by scanning for its last non-blank column,
    // same logic as codeValidation.ts's own (unexported) levelOf.
    let level = issue.level;
    if (issue.kind === 'auto') {
      const row = project?.rows.find((r) => r.id === issue.rowId);
      let ownLevel = -1;
      if (row) {
        for (let i = row.descriptions.length - 1; i >= 0; i--) {
          if ((row.descriptions[i] ?? '').trim()) {
            ownLevel = i;
            break;
          }
        }
      }
      if (ownLevel === -1) {
        setAuditAnchor(null);
        return;
      }
      level = ownLevel;
    }
    const id = issue.kind === 'code' ? codeInputId(level, issue.rowId) : descInputId(level, issue.rowId);
    requestAnimationFrame(() => {
      const input = document.getElementById(id) as HTMLInputElement | null;
      if (!input) return;
      input.scrollIntoView({ block: 'center' });
      nudgeBelowStickyObstructions(input);
      if (issue.kind !== 'auto') {
        input.focus();
        input.select();
      }
      input.classList.add('audit-target-cell');
      highlightedCellIdRef.current = id;
      setAuditAnchor(centeredAuditAnchor());
    });
  }

  // CSV import (James's ask): scrolls the flagged row's first code cell into view, and anchors
  // ImportIssuesPanel centered over the worksheet -- stable and predictable regardless of which
  // column actually holds the problem, or how far down the sheet the row sits. No focus/outline
  // on the cell itself: the row's own pink background (Grid.tsx's .row-import-issue) is the
  // highlight here, so nothing needs to be added or cleaned up on the cell the way
  // audit-target-cell is.
  //
  // James's report: anchoring next to the row's own cell (its bounding rect) sometimes landed the
  // panel at the bottom-left corner, covering whatever was there -- in a file running to
  // thousands of rows, a row near either edge of the viewport, or whose cell briefly isn't where
  // scrollIntoView expects mid-scroll, is routine, not an edge case. Centering over the worksheet
  // instead sidesteps all of that: the panel's position no longer depends on any one cell's
  // measured rect at all.
  function jumpToImportIssueRow(rowId: string | null) {
    if (!rowId) {
      setImportReviewAnchor(null);
      return;
    }
    requestAnimationFrame(() => {
      const input = document.getElementById(codeInputId(0, rowId)) as HTMLInputElement | null;
      if (input) {
        input.scrollIntoView({ block: 'center' });
        nudgeBelowStickyObstructions(input);
      }
      const panelWidth = 360;
      const panelMaxHeight = 260;
      setImportReviewAnchor({
        top: Math.max(8, (window.innerHeight - panelMaxHeight) / 2),
        left: Math.max(8, (window.innerWidth - panelWidth) / 2),
      });
    });
  }

  // The current ordered list of still-flagged rows, and the live (re-detected) alignment issue
  // for whichever one importReviewRowId points at, if it's still genuinely misaligned -- derived
  // fresh from `project` on every render rather than kept in state, so a row fixed since the panel
  // last opened (by editing it directly, Grid.tsx clearing its flag) simply drops out of both.
  //
  // James's report: Grid.tsx clears a row's own importIssue flag the moment any of its cells is
  // edited -- useful elsewhere, but here it meant the panel vanished mid-correction, the instant
  // his FIRST keystroke fixed one cell, even with other cells on that same row still needing a
  // fix. The panel's own render below no longer requires the current row to still be flagged --
  // only importReviewRowId being set -- so editing the row just drops its resolution buttons
  // (findCodeDescriptionAlignmentIssues has nothing left to say about it) while Previous/Next/
  // Clear Flag/Close stay available, and he moves on only when he actually clicks Next.
  const importFlaggedRows = project?.rows.filter((r) => r.importIssue) ?? [];
  const importLiveIssues = project ? findCodeDescriptionAlignmentIssues(project.rows) : [];
  const importCurrentIssue = importReviewRowId
    ? importLiveIssues.find((iss) => project?.rows[iss.rowIndex]?.id === importReviewRowId)
    : undefined;

  function closeImportIssuesPanel() {
    setImportReviewRowId(null);
    setImportReviewAnchor(null);
    setImportBulkClearRowIds(null);
  }

  function stepImportIssueRow(direction: 1 | -1) {
    if (importFlaggedRows.length === 0) return;
    const currentIdx = importFlaggedRows.findIndex((r) => r.id === importReviewRowId);
    const nextIdx = currentIdx === -1 ? 0 : (currentIdx + direction + importFlaggedRows.length) % importFlaggedRows.length;
    const next = importFlaggedRows[nextIdx];
    setImportReviewRowId(next.id);
    jumpToImportIssueRow(next.id);
  }

  // ImportIssuesPanel's own resolution buttons -- applyToAll mirrors the same choice across every
  // row still genuinely misaligned (skipping ones with no single position to resolve against,
  // same as resolveAlignmentIssueRow itself does per row); either way the flag stays (see
  // TaxonomyRow.importIssue's own doc comment).
  //
  // James's report: a single-row resolve used to jump straight to the next flagged row, giving no
  // chance to actually see the result before moving on. Now it stays put -- importReviewRowId
  // untouched -- so the panel re-renders the SAME row, which the live re-check (importCurrentIssue)
  // now finds genuinely fixed; its own "no longer misaligned" message (ImportIssuesPanel) becomes
  // the prompt to confirm (Clear Flag) or keep editing by hand, and James moves on only by
  // clicking Next himself.
  //
  // applyToAll used to close the panel outright -- James's report: that both lost his place in a
  // thousands-of-rows file AND stranded every row it had just fixed still pink (resolving a row
  // doesn't clear importIssue -- only Clear Flag / hand-editing does), with no panel left open to
  // clear them. Now it stays on the same row and instead records which rows the batch actually
  // fixed, for the panel to offer a one-click bulk clear.
  function handleImportIssueResolve(resolution: CsvAlignmentResolution, applyToAll: boolean) {
    if (!project) return;
    const issuesToApply = applyToAll ? importLiveIssues : importCurrentIssue ? [importCurrentIssue] : [];
    if (issuesToApply.length === 0) return;
    const issueByRowId = new Map(issuesToApply.map((iss) => [project.rows[iss.rowIndex]?.id, iss]));
    const updatedRows = project.rows.map((row) => {
      const issue = issueByRowId.get(row.id);
      return issue ? resolveAlignmentIssueRow(row, issue, resolution, project.settings.paddingChar) : row;
    });
    setProject({ ...project, rows: updatedRows });
    setDirty(true);
    if (applyToAll) {
      // Same "is there a single position to resolve against" test ImportIssuesPanel uses to show
      // the buttons in the first place (resolveAlignmentIssueRow is a no-op otherwise).
      const resolvedRowIds = issuesToApply
        .filter((iss) => iss.descLevels.length === 1)
        .map((iss) => project.rows[iss.rowIndex]?.id)
        .filter((id): id is string => !!id);
      setImportBulkClearRowIds(resolvedRowIds.length > 0 ? resolvedRowIds : null);
    } else {
      setImportBulkClearRowIds(null);
    }
  }

  function handleImportIssueClearFlag() {
    if (!project || !importReviewRowId) return;
    const rowId = importReviewRowId;
    setProject({ ...project, rows: project.rows.map((r) => (r.id === rowId ? { ...r, importIssue: false } : r)) });
    setDirty(true);
    stepImportIssueRow(1);
  }

  // The bulk-clear prompt's own two actions: actually clear every row the last applyToAll resolve
  // just fixed, or dismiss the prompt and leave those flags for individual review later.
  function handleBulkClearFlags() {
    if (!project || !importBulkClearRowIds) return;
    const idsToClear = new Set(importBulkClearRowIds);
    setProject({ ...project, rows: project.rows.map((r) => (idsToClear.has(r.id) ? { ...r, importIssue: false } : r)) });
    setDirty(true);
    setImportBulkClearRowIds(null);
  }

  function handleDismissBulkClear() {
    setImportBulkClearRowIds(null);
  }

  // James's ask: a way to jump row to row without the panel open, given a file can have flagged
  // rows thousands of rows apart. Alt+Up/Down rather than Ctrl+Up/Down, which Grid.tsx's own
  // per-cell handler already uses (Excel-style "next non-blank cell in this column"); re-subscribes
  // on every `project` OR `importReviewRowId` change so the closed-over stepImportIssueRow/
  // importFlaggedRows are never stale -- James's report (caught in testing): with `project` alone,
  // closing the panel (which only changes importReviewRowId, not project) left the listener's
  // closure still holding the row it had been showing when the effect was last created, so the
  // very next jump moved from THAT stale position instead of from "panel closed" / wherever the
  // user actually last was.
  useEffect(() => {
    function handleImportIssueShortcut(e: KeyboardEvent) {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      if (importFlaggedRows.length === 0) return;
      e.preventDefault();
      stepImportIssueRow(e.key === 'ArrowDown' ? 1 : -1);
    }
    document.addEventListener('keydown', handleImportIssueShortcut);
    return () => document.removeEventListener('keydown', handleImportIssueShortcut);
  }, [project, importReviewRowId]);

  /** Starts (or restarts) an audit run. The issue list is computed synchronously right here —
   * fast enough that no genuine async gap exists — with only the "Conducting Taxonomy Health
   * Check…" -> next-status transition deliberately delayed (James approved this wording; a
   * near-instant flash would read as if nothing happened for a check this is meant to feel
   * thorough). The setTimeout re-checks `current.origin` against a closed-over `origin` so a
   * fast Exit-then-rerun in that window can't resurrect a stale run. */
  function runAudit(origin: AuditOrigin) {
    if (!project) return;
    clearAuditHighlight();
    const issues = findAuditIssues(project.rows, project.settings.properCaseOnly, project.settings.paddingChar);
    const originalRowIds = rowsWithIssues(issues);
    const firstIssue = issues[0] ?? null;
    setAudit({ origin, originalRowIds, cursor: 0, currentIssue: firstIssue, status: 'checking', accepted: new Set() });
    setTimeout(() => {
      setAudit((current) => {
        if (!current || current.origin !== origin) return current;
        return { ...current, status: current.originalRowIds.length === 0 ? 'clean' : 'issue' };
      });
      if (originalRowIds.length > 0) jumpToAuditIssue(firstIssue);
    }, 400);
  }

  /** Re-checks the taxonomy fresh and walks `originalRowIds` forward from `fromIndex`, looking
   * for the next row that still has ANY current issue — not necessarily the same problem it had
   * before (fixing one thing on a row can genuinely reveal a different, previously-unchecked
   * problem on that same row, e.g. a blank description also hides whatever's wrong with that
   * row's code) — skipping any row that's now fully clean, including as a side effect of fixing
   * a different one (Fill Codes / Pad Codes can clear several rows in one action). Every caller
   * passes `fromIndex = audit.cursor` (the row just fixed or accepted) — there's no Skip to move
   * `fromIndex` past a still-unresolved row (James's report: repeated Skips left row 54's
   * incomplete code unresolved while the panel had moved on to row 61, hiding an earlier hard
   * issue behind a later one — Tranche 1's hard checks aren't dismissible, per Section 6.7, so
   * the walk can now only ever advance past a row once it's actually fixed). Takes `rows`
   * explicitly rather than reading `project.rows` from closure — a caller that just applied a
   * fix via setProject/handleSettingsAndRowsChange can't rely on `project` reflecting it yet in
   * that same tick (React batches the state update), so it passes the just-computed rows
   * straight through instead of reading the still-stale `project`. Always jumps to (or clears,
   * on reaching clean) wherever it lands — see jumpToAuditIssue. */
  function advanceAudit(
    fromIndex: number,
    rows: TaxonomyRow[] = project?.rows ?? [],
    accepted: ReadonlySet<string> = audit?.accepted ?? new Set<string>(),
    /** The rowId focus is actually headed to, straight from the triggering blur event's own
     * relatedTarget — not read back from document.activeElement, whose value at the moment a
     * blur handler runs is inconsistent across browsers (sometimes still the old element,
     * sometimes already document.body, before settling on the new one). Only the blur-triggered
     * recheck below ever has a real answer for this; every other caller (Clear Error's own
     * auto-fixes, Accept, Resume) leaves it undefined, so they keep unconditionally jumping to
     * wherever the walk lands next, exactly as before. */
    focusHeadingToRowId?: string | null,
  ) {
    if (!project || !audit) return;
    const rawFresh = findAuditIssues(rows, project.settings.properCaseOnly, project.settings.paddingChar);
    // Tranche 2's soft checks are dismissed via Accept rather than fixed — an accepted issue is
    // filtered out here so it neither reappears in the walk nor counts against reaching "clean".
    const fresh = rawFresh.filter((issue) => !accepted.has(auditIssueKey(issue)));

    // James's report (and a real, serious bug): Skip on the LAST issue in the walk-through was
    // reporting "clean" — including routing a Lock-origin run straight to "Confirm Lock" — even
    // though that skipped issue was never actually fixed, just passed over. Reaching the end of
    // `originalRowIds` only means "nothing left to walk forward to," not "nothing wrong" — a
    // full fresh check across the whole taxonomy, independent of where the cursor happens to be,
    // is the only thing allowed to report clean. Never let Lock through on anything less.
    if (fresh.length === 0) {
      setAudit({ ...audit, accepted, cursor: audit.originalRowIds.length, currentIssue: null, status: 'clean' });
      jumpToAuditIssue(null);
      return;
    }

    const firstIssueByRow = new Map<string, AuditIssue>();
    for (const issue of fresh) {
      if (!firstIssueByRow.has(issue.rowId)) firstIssueByRow.set(issue.rowId, issue);
    }

    // Walk forward from fromIndex to the end of the original list first...
    let next = fromIndex;
    while (next < audit.originalRowIds.length && !firstIssueByRow.has(audit.originalRowIds[next])) {
      next++;
    }
    // ...and if that runs out without finding one, wrap around and check from the start back up
    // to fromIndex — covers exactly the Skip-past-the-last-issue case: the row(s) skipped
    // earlier in this same walk are still broken and need revisiting, not a false "clean".
    if (next >= audit.originalRowIds.length) {
      next = 0;
      while (next < fromIndex && !firstIssueByRow.has(audit.originalRowIds[next])) {
        next++;
      }
    }

    if (next < audit.originalRowIds.length && firstIssueByRow.has(audit.originalRowIds[next])) {
      const nextIssue = firstIssueByRow.get(audit.originalRowIds[next]) ?? null;
      // James's report: stuck on a row the hard-duplicate block had just rejected a fix for,
      // wanting to blank out OTHER rows by hand instead — but the moment he clicked into one,
      // blurring the still-broken flagged cell, this re-check found the exact same issue still
      // current and (unconditionally, before this check) re-jumped to it anyway, snapping focus
      // straight back before he could type anything, making every other cell look uneditable
      // while Audit was open, not just the flagged one. But a flat "same issue as before, so
      // never re-jump" check went too far the other way: a real transition to a genuinely new
      // row's issue can still land focus one column off (e.g. a stray browser/Grid tab-navigation
      // target briefly winning the race against jumpToAuditIssue's own focus) — skipping the
      // correction there left the walkthrough visibly on the wrong cell of the RIGHT row. The
      // distinction that actually matters is which row focus is actually HEADED to (the
      // triggering blur event's own relatedTarget, threaded through as focusHeadingToRowId —
      // reading document.activeElement here instead is unreliable, since its value at the exact
      // moment a blur handler runs varies by browser): only treat it as a deliberate manual edit
      // elsewhere — and leave it alone — when focus is headed to a DIFFERENT row's cell than the
      // one this issue is about; anything else (no hint at all, or focus staying within this
      // same row) still gets jumpToAuditIssue's usual correction.
      const focusIsOnADifferentRow =
        !!focusHeadingToRowId && !!nextIssue && focusHeadingToRowId !== nextIssue.rowId;
      setAudit({ ...audit, accepted, cursor: next, currentIssue: nextIssue, status: 'issue' });
      if (!focusIsOnADifferentRow) jumpToAuditIssue(nextIssue);
      return;
    }

    // Nothing in the ORIGINAL walk list is broken anymore, yet fresh.length > 0 — a genuinely
    // new problem appeared on a row that had none when this run started (a manual edit
    // elsewhere, or Undo). Extend the walk to include it rather than declaring victory.
    const newIssue = fresh[0];
    setAudit({
      ...audit,
      accepted,
      originalRowIds: [...audit.originalRowIds, newIssue.rowId],
      cursor: audit.originalRowIds.length,
      currentIssue: newIssue,
      status: 'issue',
    });
    jumpToAuditIssue(newIssue);
  }

  // Clear Error: re-jumps to (in case the user scrolled away) and focuses the exact cell the
  // current issue is about — the same "drop the cursor there" pattern GuidanceBanner.tsx
  // already uses for its own duplicate-code and manual-code notices — then switches the panel
  // to Resume Audit for when the fix is done. The initial jump already happened automatically
  // (jumpToAuditIssue, above) the moment this became the current issue.
  function handleAuditClearError() {
    if (!audit || !audit.currentIssue || !project) return;
    const issue = audit.currentIssue;
    if (issue.kind === 'auto') {
      // Padding-symmetry: the grid itself refuses to let a code character be typed into a
      // column beyond a row's own level, so there's no cell to TYPE into and no manual fix —
      // apply padTrailingCodes (guidance.ts) to fill in trailing padding only, then immediately
      // re-check and advance rather than waiting on a Resume Audit click. Deliberately NOT the
      // broader padCodes Fill Codes/Pad Codes use elsewhere — that one also pads an ancestor
      // column with nothing to inherit, which is only safe there because it always runs right
      // after fillCodesDown. Called standalone here, it would silently paper over a genuinely
      // incomplete code (the SEPARATE issue codeCompletion already catches) instead of leaving
      // it for the user to actually fill in — exactly what made "Fix Automatically" look stuck
      // on James's real file, which still had plenty of headings never coded at all.
      const paddedRows = padTrailingCodes(project.rows, project.settings.paddingChar);
      handleSettingsAndRowsChange(project.settings, paddedRows);
      advanceAudit(audit.cursor, paddedRows);
      return;
    }
    if (issue.kind === 'toggleCase') {
      // James's report: repeatedly clicking Resume Audit without first doing this by hand
      // (right-click -> Toggle Case) understandably read as "the fix isn't registering" — one
      // button now does both, same toggleCase() Grid.tsx's own right-click menu uses.
      const toggledRows = project.rows.map((row) =>
        row.id === issue.rowId
          ? {
              ...row,
              descriptions: row.descriptions.map((d, i) =>
                i === issue.level ? toggleCase(d, project.settings.customAbbreviations) : d,
              ),
            }
          : row,
      );
      handleSettingsAndRowsChange(project.settings, toggledRows);
      advanceAudit(audit.cursor, toggledRows);
      return;
    }
    jumpToAuditIssue(issue);
    setAudit({ ...audit, status: 'resuming' });
  }

  // Accept (Tranche 2's soft, override-able checks only — Section 6.7: "inform, never block"):
  // dismisses this one warning for the rest of the current audit run without requiring an actual
  // fix, then re-checks from the same position in case this row has another issue underneath it.
  function handleAuditAccept() {
    if (!audit || !audit.currentIssue || !project) return;
    const nextAccepted = new Set(audit.accepted);
    nextAccepted.add(auditIssueKey(audit.currentIssue));
    advanceAudit(audit.cursor, project.rows, nextAccepted);
  }

  function handleAuditResume() {
    if (!audit) return;
    advanceAudit(audit.cursor);
  }

  // James's ask, carrying over the Import Issues panel's own Previous/Next navigation: a way
  // to step back and look at an earlier row in this run, purely to review it — never a way to
  // bypass Tranche 1's hard, non-dismissible checks (Section 6.7). It only ever moves the
  // cursor BACKWARD to a row already walked past; continuing forward from there still goes
  // through Clear Error/Accept/Resume Audit exactly as normal, so a row with a genuine
  // unresolved hard issue is never silently skipped the way repeated Skips once were (see
  // advanceAudit's own wrap-around comment). Re-derives the row's live issue fresh rather than
  // replaying whatever it was when the walk first reached it — if it's since been fixed (by
  // this same walk, or a manual edit elsewhere), that's shown instead, with Resume Audit
  // continuing the walk from here.
  function handleAuditPrevious() {
    if (!audit || !project || audit.cursor <= 0) return;
    const prevIndex = audit.cursor - 1;
    const rowId = audit.originalRowIds[prevIndex];
    const fresh = findAuditIssues(project.rows, project.settings.properCaseOnly, project.settings.paddingChar).filter(
      (issue) => !audit.accepted.has(auditIssueKey(issue)),
    );
    const rowIssue = fresh.find((issue) => issue.rowId === rowId) ?? null;
    setAudit({ ...audit, cursor: prevIndex, currentIssue: rowIssue, status: rowIssue ? 'issue' : 'resuming' });
    jumpToAuditIssue(rowIssue, rowId);
  }

  // Exit Audit click: confirm first (James's ask) rather than dropping straight out — see
  // auditExitConfirm above. performAuditExit (below) is the actual exit, run once confirmed.
  // Also doubles as the clean state's own "Close" button (AuditPanel), which skips the confirm
  // — nothing's left outstanding to lose at that point, so asking would just be friction.
  function handleAuditExit() {
    if (!audit) return;
    if (audit.status === 'clean') {
      performAuditExit();
      return;
    }
    setAuditExitConfirm(true);
  }

  // The actual exit, gated behind auditExitConfirm. For Lock/Lock updates it's genuinely a dead
  // end — "mandatory, no bypass" (James) — locking simply doesn't happen. For Export to CSV,
  // Audit was only ever advisory (the Y/N prompt before it), so exiting mid-walkthrough still
  // lets the export proceed rather than losing the work of getting there.
  function performAuditExit() {
    if (!audit) return;
    const origin = audit.origin;
    setAudit(null);
    clearAuditHighlight();
    setAuditAnchor(null);
    if (origin === 'export-csv') setExportChoice({ format: 'csv' });
  }

  // Standalone "Audit Taxonomy" toolbar button — usable any time, whether or not locking or
  // exporting is on the user's mind at all (James: "one can use Audit even if NO lock
  // intended — to check before exporting").
  function handleAuditTaxonomyClick() {
    runAudit('standalone');
  }

  // "Folders → Local Hard Drive" (James's ask): create real folders on the user's hard drive
  // mirroring the current taxonomy's structure -- every row, not just the leaves, since a
  // heading is a real folder too. File System Access API only (Chromium browsers); degrades to
  // a clear message rather than a silent no-op on Firefox/Safari, same as "Choose Export
  // Folder" already does. Picking the root just opens hddSubfolderPrompt below -- the actual
  // creation happens once that's confirmed.
  async function handleLocalHardDriveClick() {
    if (!project) return;
    if (!supportsHddFolders()) {
      alertWithBeep(
        'Local Hard Drive needs a Chromium-based browser (Chrome or Edge) to create folders on your computer — it isn\'t available in this browser.',
      );
      return;
    }
    const plan = buildHddFolderPlan(project.rows);
    if (plan.length === 0) {
      alertWithBeep('There are no entries in this taxonomy yet to create folders for.');
      return;
    }
    let root: FileSystemDirectoryHandle;
    try {
      // 'documents' is the closest available default to James's ask ("might default to
      // Documents or the OneDrive folder") -- the File System Access API has no way to target
      // a specific cloud-sync folder like OneDrive by name, only these fixed well-known
      // locations, and Windows already points "Documents" at OneDrive's own copy once OneDrive
      // sync is set up to redirect it, which covers that case without any extra code here.
      root = await window.showDirectoryPicker!({ id: 'taxonomy-builder-hdd-folders', mode: 'readwrite', startIn: 'documents' });
    } catch {
      return; // user cancelled the picker
    }
    setHddSubfolderName('Data');
    setHddSubfolderPrompt({ root, plan });
  }

  async function handleHddSubfolderConfirm() {
    if (!hddSubfolderPrompt) return;
    const { root, plan } = hddSubfolderPrompt;
    const subfolderName = hddSubfolderName.trim();
    setHddSubfolderPrompt(null);
    setHddFoldersBusy(true);
    setLoadError(null);
    try {
      const target = subfolderName ? await root.getDirectoryHandle(subfolderName, { create: true }) : root;
      const result = await createHddFolders(target, plan);
      alertWithBeep(`Created ${result.created} folder${result.created === 1 ? '' : 's'} inside "${target.name}".`);
    } catch (err) {
      setLoadError(err instanceof Error ? `Could not finish creating folders: ${err.message}` : 'Could not finish creating folders.');
    } finally {
      setHddFoldersBusy(false);
    }
  }

  // "Outlook Client" / "Outlook 365" (James's ask, after re-reading an earlier explanation of
  // this project's scope, and his follow-up: make it "really easy for someone who licenses the
  // software to action"). Outlook 365 is genuinely one-click for a licensee once set up --
  // "Sign in with Microsoft" via a Microsoft Graph API app registration done ONCE by the ERP
  // Doctor, not per licensee -- but that registration itself is still outstanding, so it's held
  // as a placeholder notice for now. Outlook Client (desktop) has no such shortcut -- a browser
  // page has no way to reach a locally-running Outlook process at all -- so the closest thing to
  // "really easy" without shipping a full signed Outlook Add-in (a bigger future project) is a
  // one-time VBA macro import (outlookFolders.ts) plus the two files it needs, both downloadable
  // right here.
  function handleOutlookClick(kind: 'client' | '365') {
    setShowFoldersMenu(false);
    setOutlookNotice(kind);
  }

  async function handleDownloadOutlookFolderList() {
    if (!project) return;
    const plan = buildHddFolderPlan(project.rows);
    if (plan.length === 0) {
      alertWithBeep('There are no entries in this taxonomy yet to create folders for.');
      return;
    }
    const blob = new Blob([buildOutlookFolderPathList(plan)], { type: 'text/plain;charset=utf-8' });
    await saveExportFile(blob, 'taxonomy-outlook-folders.txt');
  }

  async function handleDownloadOutlookMacro() {
    const blob = new Blob([OUTLOOK_MACRO_VBA], { type: 'text/plain;charset=utf-8' });
    await saveExportFile(blob, 'CreateTaxonomyFolders.bas');
  }

  // The "Audit — Y/N" prompt before Export to CSV (default Yes). Export to Excel is deliberately
  // not gated by this at all — James: CSV feeds other software (needs to be complete), Excel is
  // for review/inspection (doesn't).
  function handleExportCsvClick() {
    setCsvAuditPrompt(true);
  }

  // Effect (rather than inline in runAudit's setTimeout) so it covers every path into a clean
  // result — the initial check, and every Resume/Skip that lands on "nothing left" via
  // advanceAudit. Lock and Export-to-CSV each have their own "what next" step once clean;
  // standalone Audit shows its own clean-state buttons (AuditPanel) and just waits.
  useEffect(() => {
    if (!audit || audit.status !== 'clean') return;
    if (audit.origin === 'lock') {
      setAudit(null);
      setLockConfirm('lock');
    } else if (audit.origin === 'lockUpdates') {
      setAudit(null);
      setLockConfirm('lockUpdates');
    } else if (audit.origin === 'export-csv') {
      setAudit(null);
      setExportChoice({ format: 'csv' });
    }
  }, [audit]);

  // James's repeated report, across several rounds of real-file testing: after Clear Error
  // jumps to the flagged cell (status 'resuming'), nothing re-checks the fix until "Resume
  // Audit" is clicked by hand — type the correction, tab/click on to the next thing (a very
  // natural next move), and the panel just sits there still describing the now-fixed cell as
  // broken. Read as "the fix isn't registering" / "doubling up" / "this error does not exist"
  // each time, even though the fix genuinely landed. Auto-rechecks the moment the SPECIFIC cell
  // this issue is about loses focus — not on every keystroke (which would fight typing in a
  // multi-character description by re-selecting it after each character via jumpToAuditIssue's
  // own focus/select) — so a click on "Resume Audit" itself still works exactly as before
  // (mousedown blurs the cell first either way), just no longer the ONLY way forward.
  //
  // Also covers status 'issue', not just 'resuming': jumpToAuditIssue ALREADY auto-focuses and
  // selects the target cell the moment a NEW issue becomes current — advanceAudit calls it
  // directly, before the user has clicked anything. So a user can reasonably just start typing
  // straight into that already-focused cell without ever clicking "Clear Error" first (there's
  // nothing left to click for — it's already active). James's own report traced to exactly
  // this: this effect originally only armed once status reached 'resuming' (i.e. only after an
  // explicit Clear Error click), so typing directly into an auto-focused cell and tabbing away
  // never triggered a recheck at all — the panel stayed on the original message forever, not
  // because the fix didn't land, but because nothing was ever listening for that blur.
  //
  // Re-registered on every `project` change (i.e. every keystroke) specifically so the listener
  // always closes over the LATEST rows — advanceAudit's default `rows` param reads `project`
  // from this closure, and a stale one here would re-check against what the cell held before
  // the very edit this effect exists to catch.
  useEffect(() => {
    if (!audit || (audit.status !== 'resuming' && audit.status !== 'issue') || !audit.currentIssue) return;
    const issue = audit.currentIssue;
    if (issue.kind !== 'code' && issue.kind !== 'desc') return;
    const targetId = issue.kind === 'code' ? codeInputId(issue.level, issue.rowId) : descInputId(issue.level, issue.rowId);
    function handleFocusOut(e: FocusEvent) {
      if ((e.target as HTMLElement | null)?.id !== targetId || !project) return;
      // James's ask, straight from the walkthrough: a whole run of siblings sharing the exact
      // same blank code column ("a series") shouldn't mean one Audit trip per row — the value
      // just typed for THIS row is enough to gap-code the rest of its own immediate sibling
      // group right away, same rule Auto Code/Fill Missing Codes already use. Scoped to only
      // THIS row's group (fillRestOfGroup), never the whole column, and a no-op (same rows
      // reference back) for the ordinary case of one isolated blank code elsewhere. Gated on the
      // row Audit was actually pointing at having a REAL value now, not merely "this cell lost
      // focus" — jumpToAuditIssue's own focus+select of the NEXT issue's cell, immediately after
      // this one, is itself a focus change that can end up re-entering this handler for a row
      // nobody has typed into yet; without this check that spilled a full group-fill onto an
      // entirely unrelated, still-blank sibling group elsewhere in the same column.
      let rows = project.rows;
      const editedRow = issue.kind === 'code' ? rows.find((r) => r.id === issue.rowId) : undefined;
      if (issue.kind === 'code' && editedRow?.codes[issue.level]) {
        const filled = fillRestOfGroup(
          rows,
          issue.rowId,
          issue.level,
          project.settings.paddingChar,
          project.settings.codeRestriction,
          project.settings.autoCodeGapIncrement,
        );
        if (filled !== rows) {
          rows = filled;
          handleSettingsAndRowsChange(project.settings, rows);
        }
      }
      // Only trust relatedTarget as "the user deliberately went here" when it's ALSO the most
      // recent genuine mousedown target — see lastMouseDownIdRef's own comment for why
      // relatedTarget alone can't tell a real click apart from an ordinary Tab landing somewhere
      // incidental.
      const relatedId = (e.relatedTarget as HTMLElement | null)?.id ?? '';
      const wasDeliberateClick = relatedId !== '' && relatedId === lastMouseDownIdRef.current;
      const focusHeadingToRowId = wasDeliberateClick ? (relatedId.match(/^(?:code|desc)-\d+-(.+)$/)?.[1] ?? null) : null;
      advanceAudit(audit!.cursor, rows, undefined, focusHeadingToRowId);
    }
    document.addEventListener('focusout', handleFocusOut);
    return () => document.removeEventListener('focusout', handleFocusOut);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audit?.status, audit?.currentIssue, project]);

  // James's ask: Lock should also make sure the taxonomy ends up in the Library — not already
  // there is the one case this needs the dialog's own category choice (lockConfirm's JSX asks
  // for it right alongside "type LOCK"); already linked, this just keeps that existing entry's
  // content in step with the newly-locked state rather than leaving it showing a stale,
  // pre-lock copy.
  function syncLockedProjectToLibrary(lockedProject: TaxonomyProject) {
    if (currentLibraryEntryId) {
      updateLibraryEntryProject(currentLibraryEntryId, lockedProject).then(refreshLibrary).catch(reportLibraryError);
    } else {
      addLibraryEntry(lockedProject, libraryCategoryPrompt)
        .then((entry) => {
          setCurrentLibraryEntryId(entry.id);
          refreshLibrary();
        })
        .catch(reportLibraryError);
    }
  }

  function performLockTaxonomy(reason: string, authorisedBy: string) {
    if (!project) return;
    const lockedProject: TaxonomyProject = {
      ...project,
      settings: {
        ...project.settings,
        locked: true,
        lockedBy: authedEmail ?? '',
        lockReason: reason,
        lockAuthorisedBy: authorisedBy,
        lockCounted: true,
      },
      rows: project.rows.map((row) => ({ ...row, protected: true })),
    };
    setProject(lockedProject);
    setDirty(false);
    performSave(lockedProject);
    syncLockedProjectToLibrary(lockedProject);
    setLockSuccessMessage('Table Locked');
    // Stage D5b: fire-and-forget -- a failed count update (logged in adjustLockedTaxonomyCount
    // itself) should never block or undo a lock the user just confirmed.
    adjustLockedTaxonomyCount(1).then((newCount) => {
      if (newCount != null) setPlanLimits((prev) => (prev ? { ...prev, lockedTaxonomyCount: newCount } : prev));
    });
  }

  // Unlock: lifts the enforcement only — every row's `protected` flag from the last Lock is
  // left exactly as it is (Grid.tsx keeps greying those rows out), so a later re-lock still
  // knows what was already historical, and nothing here is silently forgotten. No file is saved
  // here, so the native-confirm/Save-picker interaction concern that ruled out window.confirm()
  // for Lock doesn't apply here either way — switched over regardless, for the same real-friction
  // reason (James's ask): type UNLOCK, not just click a dialog button.
  function handleUnlockTaxonomy() {
    if (!project) return;
    setUnlockConfirm(true);
  }

  function performUnlockTaxonomy() {
    if (!project) return;
    const wasCounted = project.settings.lockCounted;
    setProject({ ...project, settings: { ...project.settings, locked: false, lockCounted: false } });
    setDirty(true);
    // Stage D5b: only ever decrement a lock this same session actually incremented -- never for
    // Stage D5a's unrelated read-only-over-limit Library samples (lockCounted stays falsy for
    // those), which would otherwise wrongly decrement another, genuinely-locked taxonomy's count.
    if (wasCounted) {
      adjustLockedTaxonomyCount(-1).then((newCount) => {
        if (newCount != null) setPlanLimits((prev) => (prev ? { ...prev, lockedTaxonomyCount: newCount } : prev));
      });
    }
  }

  // Lock Taxonomy menu item (f) — "Lock updates": re-runs the exact same sweep as the initial
  // Lock (every row currently in the table, including whatever's been added or marked deleted
  // since, becomes protected), just with wording that matches what's actually being locked this
  // time — the taxonomy's own history plus everything added since the last Lock, as one list.
  function handleLockUpdates() {
    if (!project) return;
    // Same mandatory Audit gate as the initial Lock — the new rows being locked in this time
    // need to be just as complete as the ones the first Lock already protected.
    runAudit('lockUpdates');
  }

  function performLockUpdates(reason: string, authorisedBy: string) {
    if (!project) return;
    const lockedProject: TaxonomyProject = {
      ...project,
      settings: {
        ...project.settings,
        lockedBy: authedEmail ?? '',
        lockReason: reason,
        lockAuthorisedBy: authorisedBy,
      },
      rows: project.rows.map((row) => ({ ...row, protected: true })),
    };
    setProject(lockedProject);
    setDirty(false);
    performSave(lockedProject);
    syncLockedProjectToLibrary(lockedProject);
    setLockSuccessMessage('Updates Locked');
  }

  async function performExportLockedXlsx() {
    if (!project) return;
    const { project: versioned, usedFolder, cancelled } = await exportLockedXlsx(project);
    if (cancelled) return;
    setProject(versioned);
    if (usedFolder) peekExportFolderName().then(setExportFolderName);
    else setExportFolderName(null);
  }

  // Lock Taxonomy menu item (b).
  function handleExportLockedXlsx() {
    if (!project) return;
    if (hasBlankCodeGaps(project.rows)) {
      setBlankCodeWarning({ action: performExportLockedXlsx });
      return;
    }
    performExportLockedXlsx();
  }

  // Lock Taxonomy menu item (c).
  function handleExportIncrementCsv() {
    if (!project) return;
    if (!project.rows.some(isChangedSinceLock)) {
      setLoadError('Nothing to export — every row is already locked, there is no increment yet.');
      return;
    }
    exportIncrementCsv(project).then(({ project: versioned, usedFolder, cancelled }) => {
      if (cancelled) return;
      setProject(versioned);
      if (usedFolder) peekExportFolderName().then(setExportFolderName);
      else setExportFolderName(null);
    });
  }

  // Lock Taxonomy menu item (d) — the entire taxonomy (locked history plus any increment),
  // exactly what "Export to CSV" already produces; this is the same action under a label
  // that makes sense from the Lock Taxonomy menu specifically.
  function handleExportEntireLockedCsv() {
    if (!project) return;
    exportDiscreteCsv(project).then(({ project: versioned, usedFolder, cancelled }) => {
      if (cancelled) return;
      setProject(versioned);
      if (usedFolder) peekExportFolderName().then(setExportFolderName);
      else setExportFolderName(null);
    });
  }

  function handleLoadClick() {
    fileInputRef.current?.click();
  }

  async function performExport(
    mode: 'discrete' | 'concatenated',
    paddingOverride?: string,
    excludeDelimiters?: boolean,
    suffixMode?: 'concatenate' | 'rightAlign',
  ) {
    if (!project || !exportChoice) return;
    const { format } = exportChoice;
    const options = {
      ...(paddingOverride ? { paddingOverride } : {}),
      ...(excludeDelimiters ? { excludeDelimiters } : {}),
      ...(suffixMode === 'concatenate' ? { suffixMode } : {}),
    };
    let versioned: TaxonomyProject;
    let usedFolder: boolean;
    let cancelled: boolean;
    if (format === 'csv') {
      ({ project: versioned, usedFolder, cancelled } =
        mode === 'discrete' ? await exportDiscreteCsv(project, options) : await exportConcatenatedCsv(project, options));
    } else {
      ({ project: versioned, usedFolder, cancelled } =
        mode === 'discrete' ? await exportDiscreteXlsx(project, options) : await exportConcatenatedXlsx(project, options));
    }
    setExportChoice(null);
    if (cancelled) return; // backed out of the Save As dialog — nothing happened
    setProject(versioned);
    if (usedFolder) peekExportFolderName().then(setExportFolderName);
    else setExportFolderName(null);
  }

  // Last step before actually exporting: if the taxonomy's codes are still padded with "."
  // (the only option Settings/New Taxonomy offer now), ask whether to substitute "0" in this
  // one export's output — a one-off, per-file choice rather than a standing setting, since
  // it's meant only for the rare ERP that genuinely can't accept ".".
  function proceedToExport(mode: 'discrete' | 'concatenated', excludeDelimiters?: boolean, suffixMode?: 'concatenate' | 'rightAlign') {
    if (!project) return;
    if (project.settings.paddingChar === '.') {
      setPaddingSubstituteChoice({ mode, excludeDelimiters, suffixMode });
    } else {
      performExport(mode, undefined, excludeDelimiters, suffixMode);
    }
  }

  // Item 4: only asked when suffix columns actually exist — otherwise straight through to the
  // padding-substitution step above.
  function proceedPastSuffixChoice(mode: 'discrete' | 'concatenated', excludeDelimiters?: boolean) {
    if (!project) return;
    if (project.settings.suffixes.length > 0) {
      setSuffixModeChoice({ mode, excludeDelimiters });
    } else {
      proceedToExport(mode, excludeDelimiters);
    }
  }

  function runExport(mode: 'discrete' | 'concatenated', excludeDelimiters?: boolean) {
    if (!project) return;
    if (hasBlankCodeGaps(project.rows)) {
      setBlankCodeWarning({ action: () => proceedPastSuffixChoice(mode, excludeDelimiters) });
      return;
    }
    proceedPastSuffixChoice(mode, excludeDelimiters);
  }

  async function performSingleColumnExport(joiner: '_' | '-', paddingOverride?: string) {
    if (!project) return;
    const { project: versioned, usedFolder, cancelled } = await exportSingleColumnCsv(
      project,
      joiner,
      paddingOverride ? { paddingOverride } : undefined,
    );
    setSingleColumnPaddingChoice(null);
    if (cancelled) return; // backed out of the Save As dialog — nothing happened
    setProject(versioned);
    if (usedFolder) peekExportFolderName().then(setExportFolderName);
    else setExportFolderName(null);
  }

  function proceedSingleColumnExport(joiner: '_' | '-') {
    if (!project) return;
    setShowSingleColumnJoinerDialog(false);
    if (project.settings.paddingChar === '.') {
      setSingleColumnPaddingChoice({ joiner });
    } else {
      performSingleColumnExport(joiner);
    }
  }

  function runSingleColumnExport() {
    if (!project) return;
    setExportChoice(null);
    if (hasBlankCodeGaps(project.rows)) {
      setBlankCodeWarning({ action: () => setShowSingleColumnJoinerDialog(true) });
      return;
    }
    setShowSingleColumnJoinerDialog(true);
  }

  async function performCreateBlock() {
    if (!project) return;
    const { project: versioned, usedFolder, cancelled } = await exportBlock(project);
    if (cancelled) return; // backed out of the Save As dialog — nothing happened
    setProject(versioned);
    if (usedFolder) peekExportFolderName().then(setExportFolderName);
    else setExportFolderName(null);
  }

  function handleCreateBlock() {
    if (!project) return;
    if (hasBlankCodeGaps(project.rows)) {
      setBlankCodeWarning({ action: performCreateBlock });
      return;
    }
    performCreateBlock();
  }

  // Item 3: the grid's own right-click "Export Block", scoped to whatever row range was
  // selected rather than the whole table. "Include Suffix?" is asked every time, since a
  // block meant for a target with a different suffix setup might deliberately want to leave
  // suffix values out.
  function handleExportBlockRange(rowsSubset: TaxonomyRow[]) {
    if (!project || rowsSubset.length === 0) return;
    if (hasBlankCodeGaps(rowsSubset)) {
      setBlankCodeWarning({ action: () => setExportBlockRangeChoice({ rows: rowsSubset }) });
      return;
    }
    setExportBlockRangeChoice({ rows: rowsSubset });
  }

  async function performExportBlockRange(includeSuffixes: boolean) {
    if (!project || !exportBlockRangeChoice) return;
    const { rows: rowsSubset } = exportBlockRangeChoice;
    setExportBlockRangeChoice(null);
    const { project: versioned, usedFolder, cancelled } = await exportBlock(project, { rowsOverride: rowsSubset, includeSuffixes });
    if (cancelled) return; // backed out of the Save As dialog — nothing happened
    setProject(versioned);
    if (usedFolder) peekExportFolderName().then(setExportFolderName);
    else setExportFolderName(null);
  }

  // For Grid actions that touch settings and rows together — Import Block's anchor/level-growth
  // flow, and the grid's own right-click "Add Column" — Grid works out the details itself and
  // hands back the final settings + rows in one shot, folded into undo history exactly like any
  // other row edit, since these are grid actions, not a separate Settings-screen change.
  function handleSettingsAndRowsChange(settings: TaxonomySettings, rows: TaxonomyRow[]) {
    if (!project) return;
    // Backstop for James's gap: column 1 of a flat, single-level taxonomy may hold a multi-
    // character code (singleCodeColumn / column1CodeLength). The two paths that normally grow
    // numLevels past 1 (Grid's "Add Column", Settings' "Number of Code Columns") already handle
    // this themselves (confirm-and-truncate, or block); this is just the backstop for any other
    // path (e.g. the Simple Taxonomy wizard advancing a stage) that might grow numLevels without
    // going through either -- silently normalises rather than leaving column 1 permanently stuck
    // wide with no way back (that right-click option only shows for numLevels === 1). A no-op
    // when the caller already reset these themselves, since the condition below is then false.
    let nextSettings = settings;
    let nextRows = rows;
    if (
      settings.numLevels > 1 &&
      project.settings.numLevels === 1 &&
      (settings.singleCodeColumn || settings.column1CodeLength > 1)
    ) {
      nextSettings = { ...settings, column1CodeLength: 1, singleCodeColumn: false };
      nextRows = rows.map((row) =>
        (row.codes[0] ?? '').length > 1 ? { ...row, codes: [row.codes[0].slice(0, 1), ...row.codes.slice(1)] } : row,
      );
    }
    setUndoStack((stack) => [...stack, project.rows]);
    setRedoStack([]);
    lastEditKeyRef.current = null;
    setProject({ ...project, settings: nextSettings, rows: nextRows });
    setDirty(true);
  }

  async function handleFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const loaded = await loadProjectFromFile(file);
      setProject(loaded);
      setDirty(false);
      setAutoFocusFirstRow(false);
      setLoadError(null);
      setUndoStack([]);
      setRedoStack([]);
      lastEditKeyRef.current = null;
      setCurrentLibraryEntryId(null);
      setProjectGeneration((g) => g + 1);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Could not load this file.');
    }
  }

  // Importing a CSV always replaces the whole working project — worth a clear warning first
  // if there's any real content already in place (an empty just-created taxonomy needs no
  // warning; a taxonomy someone's actually been building does).
  function hasAnyContent(rows: TaxonomyRow[]): boolean {
    return rows.some((row) => row.codes.some((c) => c.trim()) || row.descriptions.some((d) => d.trim()));
  }

  function handleImportCsvClick() {
    // Lock Taxonomy: CSV Import replaces the whole table wholesale — it doesn't go through
    // Grid.tsx's per-cell protected-row guards at all, so it's the one path that could
    // silently wipe out a locked taxonomy's protected rows if it weren't blocked here.
    if (project?.settings.locked) {
      alertWithBeep('This taxonomy is locked and cannot be replaced by a CSV import.');
      return;
    }
    if (project && hasAnyContent(project.rows)) {
      confirmWithBeep('This will clear the existing table content — proceed?', () =>
        csvImportFileInputRef.current?.click(),
      );
      return;
    }
    csvImportFileInputRef.current?.click();
  }

  async function handleCsvFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await readFileAsText(file);
      const parsed = parseDiscreteCsv(text);
      if ('error' in parsed) {
        setLoadError(sentenceLines(parsed.error));
        return;
      }
      setLoadError(null);
      const defaultTitle = file.name.replace(/\.csv$/i, '');
      setPendingCsvImport({ parsed, defaultTitle });
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Could not read this file.');
    }
  }

  // Shared tail end of a successful CSV import commit -- the normal (not-over-limit) path below,
  // and both of pendingCsvOverLimitChoice's own resolutions, all land here.
  function commitCsvImport(finalProject: TaxonomyProject) {
    setProject(finalProject);
    setDirty(true);
    setAutoFocusFirstRow(false);
    setLoadError(null);
    setUndoStack([]);
    setRedoStack([]);
    lastEditKeyRef.current = null;
    setCurrentLibraryEntryId(null);
    setProjectGeneration((g) => g + 1);
    // Opens straight onto ImportIssuesPanel (rather than via openImportIssuesPanel, which reads
    // last render's `project` -- still the old one here, before this setProject takes effect)
    // whenever this import actually flagged something; never for a read-only project (every row
    // is protected there, nothing for the panel's resolution buttons to do).
    const firstFlagged = finalProject.rows.find((r) => r.importIssue);
    if (!finalProject.settings.readOnlyDueToPlanLimit && firstFlagged) {
      setImportReviewRowId(firstFlagged.id);
      jumpToImportIssueRow(firstFlagged.id);
    }
  }

  function resolveCsvOverLimitAsReadOnly() {
    if (!pendingCsvOverLimitChoice) return;
    const { readOnlyProject, tier } = pendingCsvOverLimitChoice;
    setPendingCsvOverLimitChoice(null);
    commitCsvImport(readOnlyProject);
    alertWithBeep(
      <>
        {sentenceLines(readOnlyProject.settings.readOnlyReason!)}
        <br />
        {upgradeLink(() => setAppAlertMessage(null), tier)}
      </>,
    );
  }

  function resolveCsvOverLimitAsBlank() {
    if (!pendingCsvOverLimitChoice) return;
    const { blankProject, tier } = pendingCsvOverLimitChoice;
    setPendingCsvOverLimitChoice(null);
    commitCsvImport(blankProject);
    const shown = tier ? `${tier.displayName} or higher` : 'an upgrade';
    alertWithBeep(
      <>
        {sentenceLines(
          `The taxonomy has been cleared. Once your account shows ${shown}, choose Import CSV again to bring this file in with full editing and diagnostics.`,
        )}
        <br />
        {upgradeLink(() => setAppAlertMessage(null), tier)}
      </>,
    );
  }

  async function handleCsvImportConfirm(fields: CsvImportFields) {
    if (!pendingCsvImport) return;
    const { parsed, hideCodeColumns, column1CodeLength } = pendingCsvImport;
    const newProject = createProject(
      fields.title,
      fields.tableName,
      fields.purpose,
      fields.maxDescriptionLength,
      parsed.delimiterPositions,
      ' ',
      parsed.numLevels,
      parsed.suffixes,
      '.',
      parsed.codeDelimiterChar,
    );
    if (hideCodeColumns) newProject.settings.codeColumnsHidden = true;
    if (column1CodeLength !== undefined && !fields.dropCodes) {
      newProject.settings.column1CodeLength = column1CodeLength;
      newProject.settings.singleCodeColumn = true;
      newProject.settings.properCaseOnly = true;
    }
    newProject.rows = fields.dropCodes
      ? parsed.rows.map((row) => ({ ...row, codes: row.codes.map(() => '') }))
      : parsed.rows;

    // James's report: a file whose code/description columns don't line up at the same level on
    // some rows used to refuse the whole import outright. Every such row is flagged instead (never
    // dropped), by its own stable row id rather than its index -- dropCodes above maps rows in
    // place without reordering, so parsed.alignmentIssues' rowIndex values still line up with
    // newProject.rows at this point, but the flag itself needs to survive any later Sort/Promote/
    // Demote, which only a per-row flag (not a remembered index) can do.
    const flaggedRowIds = new Set((parsed.alignmentIssues ?? []).map((issue) => parsed.rows[issue.rowIndex]?.id));
    if (flaggedRowIds.size > 0) {
      newProject.rows = newProject.rows.map((row) => (flaggedRowIds.has(row.id) ? { ...row, importIssue: true } : row));
    }

    // James's report: a file whose shape is otherwise perfectly valid but exceeds the current
    // plan's column/row cap used to be hard-blocked right after picking the file, with no way to
    // even look at it -- and the block landed silently enough (after the user had already clicked
    // through the overwrite-existing-content confirm) that it looked like nothing had happened at
    // all. Imported read-only instead, exactly like an oversized Library sample
    // (applyReadOnlyOverLimit above): every row protected, same settings fields, same explicit
    // pop-up explaining why.
    //
    // James's follow-up (2026-12-09): re-fetches plan limits fresh right here, rather than trusting
    // whatever planLimits/allPlanTiers this session loaded at sign-in -- Stripe's webhook updating
    // `subscriptions` lags a little behind the browser returning from Checkout/the Billing Portal,
    // so a same-session retry straight after a genuinely-completed upgrade could otherwise still see
    // stale, too-small numbers here.
    const [freshLimits, freshTiers] = await Promise.all([
      fetchPlanLimits().catch(() => null),
      fetchAllPlanTierLimits().catch(() => null),
    ]);
    if (freshLimits) setPlanLimits(freshLimits);
    if (freshTiers) setAllPlanTiers(freshTiers);
    const limitsForCheck = freshLimits ?? planLimits;
    const tiersForCheck = freshTiers ?? allPlanTiers;

    const maxLevels = effectiveMaxLevels(limitsForCheck);
    const maxRows = effectiveMaxRows(limitsForCheck);
    const overLimit = newProject.settings.numLevels > maxLevels || (maxRows != null && newProject.rows.length > maxRows);

    setPendingCsvImport(null);

    if (!overLimit) {
      commitCsvImport(newProject);
      return;
    }

    // Still over limit even after the fresh check above -- rather than silently picking one
    // outcome, let James choose: clear the grid now and come back once the upgrade's actually
    // taken effect, or go ahead and look at it today, read-only, diagnostics skipped (never
    // automatic -- he asked for the simpler of two options here, no background polling).
    const readOnlyProject: TaxonomyProject = {
      ...newProject,
      settings: {
        ...newProject.settings,
        readOnlyDueToPlanLimit: true,
        readOnlyReason: csvImportOverLimitReason(
          newProject,
          maxLevels,
          maxRows,
          parsed.alignmentIssues?.length ?? 0,
          tiersForCheck,
        ),
      },
      rows: newProject.rows.map((row) => (row.protected ? row : { ...row, protected: true })),
    };
    const blankProject: TaxonomyProject = { ...newProject, rows: [] };
    setPendingCsvOverLimitChoice({
      readOnlyProject,
      blankProject,
      tier: cheapestTierFor(tiersForCheck, newProject.settings.numLevels, newProject.rows.length),
    });
  }

  function handleSeparateCodeCsvClick() {
    // Same Lock Taxonomy / existing-content guards as the plain CSV import above — this also
    // replaces the whole working project wholesale.
    if (project?.settings.locked) {
      alertWithBeep('This taxonomy is locked and cannot be replaced by a CSV import.');
      return;
    }
    if (project && hasAnyContent(project.rows)) {
      confirmWithBeep('This will clear the existing table content — proceed?', () =>
        separateCodeFileInputRef.current?.click(),
      );
      return;
    }
    separateCodeFileInputRef.current?.click();
  }

  async function handleSeparateCodeFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await readFileAsText(file);
      const parsed = parseCompositeCodeCsv(text);
      if ('error' in parsed) {
        setLoadError(sentenceLines(parsed.error));
        return;
      }
      setLoadError(null);
      const defaultTitle = file.name.replace(/\.csv$/i, '');
      setPendingSeparateCodeImport({ parsed, defaultTitle });
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Could not read this file.');
    }
  }

  // SeparateCodeElementsSetup's own "Continue" — turns the composite-code parse plus the user's
  // chosen delimiter positions/character into an ordinary ParsedDiscreteCsv, then hands off into
  // the exact same pendingCsvImport / CsvImportConfirm / handleCsvImportConfirm flow the plain
  // CSV import already uses, rather than duplicating that title/table-name/purpose step.
  function handleSeparateCodeSetupConfirm(delimiterPositions: number[], codeDelimiterChar: string) {
    if (!pendingSeparateCodeImport) return;
    const { parsed, defaultTitle } = pendingSeparateCodeImport;
    const discrete = buildSeparatedCsv(parsed, delimiterPositions, codeDelimiterChar);
    setPendingSeparateCodeImport(null);
    setPendingCsvImport({ parsed: discrete, defaultTitle });
  }

  function handleMultiColumnDescCsvClick() {
    // Same Lock Taxonomy / existing-content guards as the other two CSV import paths above.
    if (project?.settings.locked) {
      alertWithBeep('This taxonomy is locked and cannot be replaced by a CSV import.');
      return;
    }
    if (project && hasAnyContent(project.rows)) {
      confirmWithBeep('This will clear the existing table content — proceed?', () =>
        multiColumnDescFileInputRef.current?.click(),
      );
      return;
    }
    multiColumnDescFileInputRef.current?.click();
  }

  async function handleMultiColumnDescFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await readFileAsText(file);
      const parsed = parseMultiColumnDescriptionCsv(text);
      if ('error' in parsed) {
        setLoadError(sentenceLines(parsed.error));
        return;
      }
      setLoadError(null);
      const defaultTitle = file.name.replace(/\.csv$/i, '');
      setPendingCsvImport({ parsed, defaultTitle, hideCodeColumns: true });
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Could not read this file.');
    }
  }

  function handleFlatCodeDescCsvClick() {
    // Same Lock Taxonomy / existing-content guards as the other three CSV import paths above.
    if (project?.settings.locked) {
      alertWithBeep('This taxonomy is locked and cannot be replaced by a CSV import.');
      return;
    }
    if (project && hasAnyContent(project.rows)) {
      confirmWithBeep('This will clear the existing table content — proceed?', () =>
        flatCodeDescFileInputRef.current?.click(),
      );
      return;
    }
    flatCodeDescFileInputRef.current?.click();
  }

  async function handleFlatCodeDescFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await readFileAsText(file);
      const parsed = parseFlatCodeDescriptionCsv(text);
      if ('error' in parsed) {
        setLoadError(sentenceLines(parsed.error));
        return;
      }
      setLoadError(null);
      const defaultTitle = file.name.replace(/\.csv$/i, '');
      const column1CodeLength = Math.max(1, ...parsed.rows.map((row) => (row.codes[0] ?? '').length));
      setPendingCsvImport({ parsed, defaultTitle, column1CodeLength });
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Could not read this file.');
    }
  }

  function handleSaveSettings(fields: SettingsFields) {
    if (!project) return;
    // Number of code columns can move either way here — SettingsModal only ever submits a
    // decrease once it's confirmed no row actually has content beyond the new limit, so
    // trimming is as safe as growing. Not folded into undo history, matching every other
    // Settings field — this is a setup correction, not a row edit to step back through.
    const newNumLevels = fields.numLevels;
    const oldNumLevels = project.settings.numLevels;
    let rows = project.rows;
    let column1CodeLength = project.settings.column1CodeLength;
    let singleCodeColumn = project.settings.singleCodeColumn;
    if (newNumLevels > oldNumLevels) {
      // James's gap: column 1 of a flat, single-level taxonomy may hold a multi-character code
      // (singleCodeColumn / column1CodeLength -- the grid's "Width of Col 1…", and the Flat
      // Code and Description List CSV import). Adding a level here stops it being a flat list,
      // so column 1 needs to go back to one character like every other column -- blocked
      // outright (rather than silently truncating a real code) when that would actually cut
      // something off; otherwise reset quietly, since nothing is lost. Same reasoning as the
      // grid's own "Add Column" right-click, which handles the same gap with a confirm dialog
      // instead of this modal's existing alert()-and-block pattern for unsafe structural changes.
      if (oldNumLevels === 1 && (singleCodeColumn || column1CodeLength > 1)) {
        const overflowing = project.rows.filter((row) => (row.codes[0] ?? '').length > 1);
        if (overflowing.length > 0) {
          alertWithBeep(
            `Column 1 holds a multi-character code on ${overflowing.length} row${overflowing.length === 1 ? '' : 's'} (e.g. "${overflowing[0].codes[0]}") — narrow it to 1 character first (right-click Column 1 → "Width of Col 1…") before adding another level.`,
          );
          return;
        }
        column1CodeLength = 1;
        singleCodeColumn = false;
      }
      rows = growRowsToLevels(rows, newNumLevels);
    } else if (newNumLevels < oldNumLevels) {
      rows = rows.map((row) => ({
        ...row,
        codes: row.codes.slice(0, newNumLevels),
        descriptions: row.descriptions.slice(0, newNumLevels),
      }));
    }
    setProject({
      ...project,
      title: fields.title,
      tableName: fields.tableName,
      purpose: fields.purpose,
      rows,
      settings: {
        ...project.settings,
        maxDescriptionLength: fields.maxDescriptionLength,
        codeDelimiterChar: fields.codeDelimiterChar,
        indentChar: fields.indentChar,
        numLevels: newNumLevels,
        delimiterPositions: fields.delimiterPositions,
        autoCodeGapIncrement: fields.autoCodeGapIncrement,
        codeColumnsHidden: fields.codeColumnsHidden,
        column1CodeLength,
        singleCodeColumn,
      },
    });
    setDirty(true);
    setShowSettings(false);
  }

  // Item 1: a dropdown at the top of the work area, separate from the Settings screen, since
  // this is the kind of thing worth switching often while coding a taxonomy. Not folded into
  // undo history, matching every other Settings-style field — this narrows future entry, it
  // doesn't touch any row already there.
  function handleCodeRestrictionChange(codeRestriction: CodeRestriction) {
    if (!project) return;
    setProject({ ...project, settings: { ...project.settings, codeRestriction } });
    setDirty(true);
  }

  function handleAutoCodeClick() {
    if (!project) return;
    // Bulk, whole-table structural operation — same precedent as CSV Import, blocked outright
    // while locked rather than trying to thread protected-row guards through it.
    if (project.settings.locked) {
      alertWithBeep('This taxonomy is locked and cannot be auto-coded.');
      return;
    }
    setAutoCodeType(AUTO_CODE_TYPES[0]);
    setShowAutoCode(true);
  }

  // James's ask (2026-12-03): choosing "Numeric Only" in the Simple Taxonomy wizard's own Step 3
  // used to leave every code blank -- that step's only existing auto-fill (Suggest Codes) is
  // mnemonic/first-letter, which doesn't apply to pure numbers, so it was deliberately skipped for
  // Numeric Only with nothing standing in for it. Reuses the exact same Auto Code dialog (gap
  // choice, numeric-overflow handling) the toolbar button already opens, pre-set to Numeric Only,
  // rather than silently gap-coding without asking -- a brand-new wizard taxonomy is never locked,
  // so no lock check is needed the way handleAutoCodeClick has one.
  function openAutoCodeForWizard(type: AutoCodeType) {
    setAutoCodeType(type);
    setShowAutoCode(true);
  }

  // James's ask (2026-11-23): check for a Numeric-Only group Auto Code can't actually represent
  // (findNumericOverflowGroups — more ordinary members than nine digits allow) before writing
  // anything, rather than letting it silently spill into letters. `approvedKeys` carries forward
  // across repeat calls from the overflow dialog's own buttons (see its JSX below) so checking for
  // the NEXT overflow never re-asks about one already resolved this run; `alwaysApprove` skips the
  // prompt entirely once James has said "for the rest of this run". Once nothing outstanding
  // remains, this runs the real fill exactly as before — the engine already handles an approved
  // overflow correctly, this function only ever decides whether to ask first.
  // James's ask (2026-11-23): drop the cursor onto the group's own first row and scroll it to the
  // top of the work area the moment an issue is found — BEFORE the warning dialog shows — rather
  // than leaving him to go hunting through the grid for whichever group the message is actually
  // about. Lands on the DESCRIPTION cell specifically, not the (blank, still-uncoded) code cell —
  // James's own report: a focused blank code cell shows no readable text at all, giving no way to
  // visually confirm this is really the right row; the description cell shows the actual heading
  // text right where the cursor lands. Same plain DOM approach GuidanceBanner.tsx already uses for
  // its own "drop the cursor there" warnings (descInputId is shared for exactly this).
  function focusDescriptionCell(level: number, rowId: string) {
    // James's report: scrolling the row to the top of the grid still left it hidden behind the
    // app's own sticky header bar and the grid's own frozen column-number header rows, which
    // occupy that same top strip without taking up room in the page's scroll flow — scrollIntoView
    // has no way to know about either. Scrolls there first, same as before, then — once this has
    // settled (nested rAF: one for React's commit, one for layout) — nudges the row down clear of
    // whichever of those is lowest, via the same check Find's own jump uses (scrollHelpers.ts).
    // Deliberately does NOT also clear the dialog this call is about to open: James's follow-up
    // report was that doing so pushed the row almost to the bottom of the (fairly short) work area
    // when the dialog was tall — he'd rather it sit at the top, right below the header, even if the
    // dialog ends up overlapping it, since the dialog's own text already names the row unambiguously.
    requestAnimationFrame(() => {
      const input = document.getElementById(descInputId(level, rowId)) as HTMLInputElement | null;
      if (!input) return;
      input.scrollIntoView({ block: 'start' });
      requestAnimationFrame(() => {
        nudgeBelowStickyObstructions(input);
        input.focus();
        input.select();
      });
    });
  }

  function runAutoCode(approvedKeys: Set<string>, alwaysApprove: boolean) {
    if (!project) return;
    if (autoCodeType === 'Numeric Only' && !alwaysApprove) {
      const overflow = findNumericOverflowGroups(project.rows).find((g) => !approvedKeys.has(g.key));
      if (overflow) {
        focusDescriptionCell(overflow.level, overflow.firstRowId);
        setNumericOverflowPrompt({ group: overflow, approvedKeys });
        return;
      }
    }
    const newRows = autoCodeAlphaNumeric(project.rows, project.settings.paddingChar, autoCodeType, autoCodeGapChoice);
    handleSettingsAndRowsChange({ ...project.settings, codeRestriction: autoCodeType }, newRows);
    setShowAutoCode(false);
    setNumericOverflowPrompt(null);
  }

  function handleAutoCodeGenerate() {
    if (!project) return;
    if (!IMPLEMENTED_AUTO_CODE_TYPES.includes(autoCodeType)) {
      setLoadError(`Auto Code for "${autoCodeType}" isn't built yet — only "${IMPLEMENTED_AUTO_CODE_TYPES[0]}" is available right now.`);
      return;
    }
    runAutoCode(new Set(), false);
  }

  function handleFormatDescriptionsClick() {
    if (!project) return;
    // Bulk, whole-table content operation — same precedent as Auto Code / CSV Import: blocked
    // outright while locked rather than threading protected-row guards through a bulk rewrite.
    if (project.settings.locked) {
      alertWithBeep('This taxonomy is locked and descriptions cannot be bulk-formatted.');
      return;
    }
    setFormatMode(FORMAT_MODES[2]);
    setShowFormatDescriptions(true);
  }

  // Runs the actual rewrite and persists any newly-accepted abbreviations into this taxonomy's
  // settings, so the next Format Descriptions run (and Format Descriptions itself, mid-queue)
  // already knows them. `scopeRowIds` undefined means every row; otherwise only rows in that
  // set are eligible for rewriting (James's "Format Selected Range").
  function runFormatDescriptions(mode: FormatMode, customAbbreviations: string[], scopeRowIds: ReadonlySet<string> | undefined) {
    if (!project) return;
    const newRows = applyFormatDescriptions(project.rows, mode, customAbbreviations, scopeRowIds);
    handleSettingsAndRowsChange({ ...project.settings, customAbbreviations }, newRows);
  }

  // Shared by both "Format Selected Range" and (after its own confirmation) "Format Entire
  // Worksheet" — collects any not-yet-recognised ALL-CAPS words within scope first, prompting
  // for each before the actual rewrite runs.
  function beginFormatDescriptions(mode: FormatMode, scopeRowIds: ReadonlySet<string> | undefined) {
    if (!project) return;
    const unknown = collectUnknownAbbreviationWords(project.rows, mode, project.settings.customAbbreviations, scopeRowIds);
    if (unknown.length === 0) {
      runFormatDescriptions(mode, project.settings.customAbbreviations, scopeRowIds);
      return;
    }
    setAbbreviationPrompt({ mode, scopeRowIds, queue: unknown, accepted: [] });
  }

  // "Format Selected Range" (the dialog's default action) — the currently selected rows only.
  function handleFormatSelectedRange() {
    if (!gridSelectionRowIds || gridSelectionRowIds.size === 0) return;
    setShowFormatDescriptions(false);
    beginFormatDescriptions(formatMode, gridSelectionRowIds);
  }

  // "Format Entire Worksheet" — James's ask: this sweeping, less-common action always gets its
  // own confirmation step, separate from (and after) the mode-picker dialog.
  function handleFormatEntireWorksheetClick() {
    setShowFormatDescriptions(false);
    setFormatEntireConfirm(formatMode);
  }

  function handleFormatEntireWorksheetConfirm() {
    if (!formatEntireConfirm) return;
    const mode = formatEntireConfirm;
    setFormatEntireConfirm(null);
    beginFormatDescriptions(mode, undefined);
  }

  // Answers one "Keep 'XYZ' in caps?" prompt at a time; once the queue is empty, runs the
  // formatter with the seed list plus this taxonomy's existing custom abbreviations plus
  // whichever words were accepted this round.
  function resolveAbbreviationPrompt(accept: boolean) {
    if (!abbreviationPrompt || !project) return;
    const [word, ...rest] = abbreviationPrompt.queue;
    const accepted = accept ? [...abbreviationPrompt.accepted, word] : abbreviationPrompt.accepted;
    if (rest.length === 0) {
      setAbbreviationPrompt(null);
      runFormatDescriptions(abbreviationPrompt.mode, [...project.settings.customAbbreviations, ...accepted], abbreviationPrompt.scopeRowIds);
    } else {
      setAbbreviationPrompt({ ...abbreviationPrompt, queue: rest, accepted });
    }
  }

  function handleNewTaxonomy() {
    if (project && dirty) {
      confirmWithBeep('Discard the current taxonomy and start a new one?', proceedWithNewTaxonomy);
      return;
    }
    proceedWithNewTaxonomy();
  }

  function proceedWithNewTaxonomy() {
    setProject(null);
    setLoadError(null);
    setCurrentLibraryEntryId(null);
    setSignOnStage('menu');
    setChosenWorkflowLevel(null);
  }

  function handleChooseWorkflowLevel(level: WorkflowLevel) {
    setChosenWorkflowLevel(level);
    setSignOnStage('new');
  }

  // Back to Menu: returns to the landing menu without discarding the open taxonomy — it's
  // still sitting in the autosave slot (written on every change), so "Resume Work in Progress"
  // brings it straight back. This is what James asked for after finding no way back to the
  // workflow picker once a taxonomy was open.
  function handleBackToMenu() {
    setProject(null);
    setLoadError(null);
    setCurrentLibraryEntryId(null);
    setSignOnStage('menu');
    setChosenWorkflowLevel(null);
  }

  function handleResumeWorkInProgress() {
    if (!authedEmail) return;
    const saved = loadAutosave(authedEmail);
    if (!saved) return;
    setProject(saved);
    setDirty(false);
    setUndoStack([]);
    setRedoStack([]);
    lastEditKeyRef.current = null;
    setCurrentLibraryEntryId(null);
    setProjectGeneration((g) => g + 1);
  }

  // Logging out always lands back on the landing menu on the next sign-in — never straight
  // back into whatever was open (that was the bug: `project` is plain React state, untouched
  // by signing out, so a same-tab log-out/log-in used to drop straight back into the grid).
  // The menu is the one consistent landing point after any sign-in; nothing is actually lost
  // either way, since the autosave slot (written on every change, independent of sign-in
  // state) already has the latest state, and "Resume Work in Progress" brings it back.
  function handleLogOut() {
    handleBackToMenu();
    signOut();
    setAuthedEmail(null);
  }

  if (!authChecked) return null;
  if (passwordRecovery) {
    return (
      <>
        <ResetPassword onDone={() => setPasswordRecovery(false)} />
        {buildInfoTag}
        {updateBanner}
      </>
    );
  }
  if (!authedEmail) {
    return (
      <>
        <Login onSuccess={setAuthedEmail} />
        {buildInfoTag}
        {updateBanner}
      </>
    );
  }
  if (planLimits && isExpired(planLimits)) {
    return (
      <>
        <ExpiredSubscriptionScreen limits={planLimits} onLogOut={handleLogOut} />
        {buildInfoTag}
        {updateBanner}
      </>
    );
  }

  return (
    <>
    <div className="app-shell">
      <LibrarySidebar
        entries={libraryEntries}
        helpText={helpText}
        isSupervisor={supervisor}
        onRename={handleRenameLibraryEntry}
        onReorder={handleReorderLibrary}
        onMoveToWorkArea={handleMoveToWorkArea}
        onRemove={setLibraryRemoveTarget}
        onImport={handleImportLibrary}
        onSetStarterSample={handleSetStarterSample}
        onNotifyStarterSampleUpdate={handleNotifyStarterSampleUpdate}
        newSampleCandidates={newSampleCandidates}
        sampleUpdates={sampleUpdates}
        onApplyStarterSampleUpdate={handleApplyStarterSampleUpdate}
        applyingUpdateEntryId={applyingUpdateEntryId}
        orphanedCopies={orphanedCopies}
        onKeepOrphanedCopy={handleKeepOrphanedCopy}
        onRemoveOrphanedCopy={handleRemoveOrphanedCopy}
        orphanActionEntryId={orphanActionEntryId}
        checkingNewSamples={checkingNewSamples}
        onCheckForNewSamples={handleCheckForNewSamples}
        onImportNewSamples={handleImportNewSamples}
        importNewSamplesProgress={importNewSamplesProgress}
        onCloseNewSamples={() => {
          if (importNewSamplesProgress) return;
          setNewSampleCandidates(null);
          setSampleUpdates(null);
          setOrphanedCopies(null);
        }}
        seedingStarterSamples={seedingStarterSamples}
        onBulkReplaceComplete={refreshLibrary}
        scrollToEntryId={scrollToLibraryEntryId}
        onAlert={alertWithBeep}
      />
      <div className="app">
      <div className="app-sticky-top" ref={setStickyTopEl}>
      <header className="app-header">
        <div className="app-heading-block">
          {project ? (
            <h1 className="app-heading">
              The ERP Doctor Taxonomy Builder -- Copyright © James A Robertson and Associates Limited
            </h1>
          ) : (
            <>
              <h1 className="app-heading-large">Taxonomy Builder</h1>
              <p className="app-heading-copyright">Copyright © James A Robertson and Associates Limited</p>
            </>
          )}
        </div>
        <div className="header-right">
          {/* Sequence, grouping and colour treatment per James's "Taxonomy Builder Button
              Sequence" spreadsheet (v1.22) — 8 groups, alternating between the existing button
              blue and a second, restrained blue tone (Option C of the mock-up: colour rhythm
              plus a vertical divider bar between every group, rather than a distinct shade per
              group, which stopped being reliably tellable apart on its own past 5-6 groups).
              Log Out stays ungated by `project` (always available, including from the landing
              menu with no taxonomy open) but now sits inside .toolbar, styled like the rest of
              its group, rather than as a separately-styled button off to the side. */}
          <div className="toolbar">
            {project && (
              <Tooltip field="btnUndo" helpText={helpText}>
                <button type="button" onClick={handleUndo} disabled={undoStack.length === 0}>
                  Undo
                </button>
              </Tooltip>
            )}
            {project && (
              <Tooltip field="btnRedo" helpText={helpText}>
                <button type="button" onClick={handleRedo} disabled={redoStack.length === 0}>
                  Redo
                </button>
              </Tooltip>
            )}
            {project && <span className="toolbar-divider" />}
            {project && (
              <Tooltip field="btnSettings" helpText={helpText}>
                <button type="button" className="toolbar-alt" onClick={() => setShowSettings(true)}>
                  Settings
                </button>
              </Tooltip>
            )}
            {project && <span className="toolbar-divider" />}
            {project && supportsFileSystemAccess() && (
              <Tooltip field="btnChooseFolder" helpText={helpText}>
                <button type="button" onClick={handleChooseFolder}>
                  {exportFolderName ? `Folder: ${exportFolderName}` : 'Choose Export Folder'}
                </button>
              </Tooltip>
            )}
            {project && (
              <Tooltip field="btnSaveToFile" helpText={helpText}>
                <button type="button" className={justSaved ? 'save-flash' : undefined} onClick={handleSave}>
                  {justSaved ? 'Saved ✓' : 'Save to File'}
                </button>
              </Tooltip>
            )}
            {project && (
              <Tooltip field="btnExportCsv" helpText={helpText}>
                <button type="button" onClick={handleExportCsvClick}>
                  Export to CSV
                </button>
              </Tooltip>
            )}
            {project && (
              <Tooltip field="btnExportExcel" helpText={helpText}>
                <button type="button" onClick={() => setExportChoice({ format: 'xlsx' })}>
                  Export to Excel
                </button>
              </Tooltip>
            )}
            {project && (
              <Tooltip field="btnCreateBlock" helpText={helpText}>
                <button type="button" onClick={handleCreateBlock}>
                  Create Block
                </button>
              </Tooltip>
            )}
            {project && (
              <Tooltip field="btnAddToLibrary" helpText={helpText}>
                <button
                  type="button"
                  className={justAddedToLibrary ? 'save-flash' : undefined}
                  onClick={handleAddToLibraryClick}
                >
                  {justAddedToLibrary ? 'Added ✓' : 'Add to Library'}
                </button>
              </Tooltip>
            )}
            {project && <span className="toolbar-divider" />}
            {project && (
              <Tooltip field="btnLoadFromFile" helpText={helpText}>
                <button type="button" className="toolbar-alt" onClick={handleLoadClick}>
                  Load from File
                </button>
              </Tooltip>
            )}
            {project && (
              <div className="lock-menu-wrapper" ref={importCsvMenuRef}>
                <Tooltip field="btnImportCsv" helpText={helpText}>
                  <button
                    type="button"
                    className="toolbar-alt"
                    onClick={() => setShowImportCsvMenu((v) => !v)}
                  >
                    Import CSV ▾
                  </button>
                </Tooltip>
                {showImportCsvMenu && (
                  <ul className="context-menu lock-menu">
                    <li
                      onClick={() => {
                        setShowImportCsvMenu(false);
                        handleImportCsvClick();
                      }}
                      onMouseEnter={showAppMenuTooltip('menuImportErpDoctor')}
                      onMouseLeave={hideAppMenuTooltip}
                    >
                      ERP Doctor Delimited Format
                    </li>
                    <li
                      onClick={() => {
                        setShowImportCsvMenu(false);
                        handleSeparateCodeCsvClick();
                      }}
                      onMouseEnter={showAppMenuTooltip('menuImportThirdParty')}
                      onMouseLeave={hideAppMenuTooltip}
                    >
                      Third Party Concatenated Codes
                    </li>
                    <li
                      onClick={() => {
                        setShowImportCsvMenu(false);
                        handleMultiColumnDescCsvClick();
                      }}
                      onMouseEnter={showAppMenuTooltip('menuImportMultiColumnDesc')}
                      onMouseLeave={hideAppMenuTooltip}
                    >
                      Multi-Column Description Table Without Code
                    </li>
                    <li
                      onClick={() => {
                        setShowImportCsvMenu(false);
                        handleFlatCodeDescCsvClick();
                      }}
                      onMouseEnter={showAppMenuTooltip('menuImportFlatCodeDesc')}
                      onMouseLeave={hideAppMenuTooltip}
                    >
                      Flat Code and Description List
                    </li>
                  </ul>
                )}
              </div>
            )}
            {project && <span className="toolbar-divider" />}
            {project && (() => {
              // Stage D5b fix: James's report -- the cap check inside handleLockTaxonomy only
              // ever showed a plain text message (easy to miss, and only after already opening
              // the dropdown and clicking through to "Lock Taxonomy"). Disabling the trigger
              // itself up front, with a tooltip, matches the landing menu's own gated-button
              // style and makes the limit visible without having to click anything first. Only
              // applies to a NOT-YET-locked taxonomy -- once locked, this same button reveals a
              // different menu (export/update/Lock-updates options) that the lock cap has no
              // business blocking.
              const maxLocked = planLimits?.maxLockedTaxonomies;
              const lockCapReached =
                !project.settings.locked &&
                maxLocked != null &&
                (planLimits?.lockedTaxonomyCount ?? 0) >= maxLocked;
              return (
              <div className="lock-menu-wrapper" ref={lockMenuRef}>
                {lockCapReached ? (
                  <Tooltip text={lockCapMessage(maxLocked ?? 0)}>
                    <button type="button" className="lock-btn" disabled>
                      🔒 Lock Taxonomy ▾
                    </button>
                  </Tooltip>
                ) : (
                <Tooltip field="btnLockTaxonomy" helpText={helpText}>
                  <button type="button" className="lock-btn" onClick={() => setShowLockMenu((v) => !v)}>
                    🔒 Lock Taxonomy ▾
                  </button>
                </Tooltip>
                )}
                {showLockMenu && (
                  <ul className="context-menu lock-menu">
                    {!project.settings.locked && (
                      <li
                        onClick={() => {
                          setShowLockMenu(false);
                          handleLockTaxonomy();
                        }}
                        onMouseEnter={showAppMenuTooltip('menuLockTaxonomy')}
                        onMouseLeave={hideAppMenuTooltip}
                      >
                        Lock Taxonomy
                      </li>
                    )}
                    {project.settings.locked && (
                      <>
                        <li
                          onClick={() => {
                            setShowLockMenu(false);
                            handleExportLockedXlsx();
                          }}
                          onMouseEnter={showAppMenuTooltip('menuExportLockedXlsx')}
                          onMouseLeave={hideAppMenuTooltip}
                        >
                          Export Locked Taxonomy to Excel
                        </li>
                        <li
                          onClick={() => {
                            setShowLockMenu(false);
                            handleExportIncrementCsv();
                          }}
                          onMouseEnter={showAppMenuTooltip('menuExportIncrementCsv')}
                          onMouseLeave={hideAppMenuTooltip}
                        >
                          Export increment to CSV
                        </li>
                        <li
                          onClick={() => {
                            setShowLockMenu(false);
                            handleExportEntireLockedCsv();
                          }}
                          onMouseEnter={showAppMenuTooltip('menuExportEntireLockedCsv')}
                          onMouseLeave={hideAppMenuTooltip}
                        >
                          Export entire locked Taxonomy as CSV
                        </li>
                        <li
                          onClick={() => {
                            setShowLockMenu(false);
                            handleAddToLibraryClick();
                          }}
                          onMouseEnter={showAppMenuTooltip('menuUpdateLockedInLibrary')}
                          onMouseLeave={hideAppMenuTooltip}
                        >
                          Update locked Taxonomy in Library
                        </li>
                        <li
                          onClick={() => {
                            setShowLockMenu(false);
                            handleLockUpdates();
                          }}
                          onMouseEnter={showAppMenuTooltip('menuLockUpdates')}
                          onMouseLeave={hideAppMenuTooltip}
                        >
                          Lock updates
                        </li>
                        {/* James's ask (2026-10-14): Unlock shouldn't sit as its own permanently
                            visible toolbar button -- moved here, a click inside the same Lock
                            Taxonomy menu a standalone button already was, rather than
                            permanently on display. Still goes through the exact same
                            type-UNLOCK confirm dialog as before (handleUnlockTaxonomy). */}
                        <li
                          className="context-menu-separator"
                          onClick={() => {
                            setShowLockMenu(false);
                            handleUnlockTaxonomy();
                          }}
                          onMouseEnter={showAppMenuTooltip('menuUnlockTaxonomy')}
                          onMouseLeave={hideAppMenuTooltip}
                        >
                          🔓 Unlock Taxonomy
                        </li>
                      </>
                    )}
                  </ul>
                )}
              </div>
              );
            })()}
            {project && <span className="toolbar-divider" />}
            {project && (
              <Tooltip field="btnAutoCode" helpText={helpText}>
                <button type="button" className="toolbar-alt" onClick={handleAutoCodeClick}>
                  Auto Code
                </button>
              </Tooltip>
            )}
            {project && (
              <Tooltip field="btnFormatDescriptions" helpText={helpText}>
                <button type="button" className="toolbar-alt" onClick={handleFormatDescriptionsClick}>
                  Format Descriptions
                </button>
              </Tooltip>
            )}
            {project && <span className="toolbar-divider" />}
            {project && (
              <Tooltip field="btnAuditTaxonomy" helpText={helpText}>
                <button type="button" onClick={handleAuditTaxonomyClick}>
                  Audit Taxonomy
                </button>
              </Tooltip>
            )}
            {project && <span className="toolbar-divider" />}
            {project && (
              <div className="lock-menu-wrapper" ref={foldersMenuRef}>
                <Tooltip field="btnFolders" helpText={helpText}>
                  <button
                    type="button"
                    onClick={() => setShowFoldersMenu((v) => !v)}
                    disabled={hddFoldersBusy}
                  >
                    {hddFoldersBusy ? 'Creating Folders…' : 'Folders ▾'}
                  </button>
                </Tooltip>
                {showFoldersMenu && (
                  <ul className="context-menu lock-menu">
                    <li
                      onClick={() => {
                        setShowFoldersMenu(false);
                        handleLocalHardDriveClick();
                      }}
                      onMouseEnter={showAppMenuTooltip('menuFoldersLocalHardDrive')}
                      onMouseLeave={hideAppMenuTooltip}
                    >
                      Local Hard Drive
                    </li>
                    <li
                      onClick={() => handleOutlookClick('client')}
                      onMouseEnter={showAppMenuTooltip('menuFoldersOutlookClient')}
                      onMouseLeave={hideAppMenuTooltip}
                    >
                      Outlook Client
                    </li>
                    <li
                      onClick={() => handleOutlookClick('365')}
                      onMouseEnter={showAppMenuTooltip('menuFoldersOutlook365')}
                      onMouseLeave={hideAppMenuTooltip}
                    >
                      Outlook 365
                    </li>
                  </ul>
                )}
              </div>
            )}
            {project && <span className="toolbar-divider" />}
            {project && (
              <Tooltip field="btnBackToMenu" helpText={helpText}>
                <button type="button" onClick={handleBackToMenu}>
                  Back to Menu
                </button>
              </Tooltip>
            )}
            {project && (
              <Tooltip field="btnNewTaxonomy" helpText={helpText}>
                <button type="button" onClick={handleNewTaxonomy}>
                  New Taxonomy
                </button>
              </Tooltip>
            )}
            {planLimits && (
              // James's ask (2026-12-09): a standing "what plan am I actually on" display, so an
              // upgrade (or downgrade) taking effect is visible without opening My Account first --
              // especially useful mid-test, switching plans in Stripe in another tab/window.
              // Re-fetches on click (same fetchPlanLimits() the sign-in effect above already uses)
              // so the badge, and the My Account page it opens, both show the latest plan rather
              // than whatever was loaded at sign-in -- deliberately just a manual refresh-on-click,
              // not a background poll (same "simpler, no polling" choice made for CSV import).
              <button
                type="button"
                className="toolbar-alt account-level-badge"
                onClick={() => {
                  fetchPlanLimits()
                    .then(setPlanLimits)
                    .catch((err) => console.error('fetchPlanLimits failed:', err));
                  setAccountPageTargetPlan(null);
                  setShowAccountPage(true);
                }}
              >
                Plan: {planLimits.displayName}
              </button>
            )}
            <Tooltip field="btnMyAccount" helpText={helpText}>
              <button
                type="button"
                className="toolbar-alt"
                onClick={() => {
                  setAccountPageTargetPlan(null);
                  setShowAccountPage(true);
                }}
              >
                My Account
              </button>
            </Tooltip>
            {project && (
              <Tooltip field="btnFullScreen" helpText={helpText}>
                <button type="button" className="toolbar-alt" onClick={() => setShowWorksheetChrome((v) => !v)}>
                  {showWorksheetChrome ? 'Full Screen' : 'Display Details'}
                </button>
              </Tooltip>
            )}
            {supervisor && (
              <div className="lock-menu-wrapper" ref={testCheckoutMenuRef}>
                <button type="button" className="toolbar-alt" onClick={() => setShowTestCheckoutMenu((v) => !v)}>
                  Test Checkout ▾
                </button>
                {showTestCheckoutMenu && (
                  <ul className="context-menu lock-menu">
                    <li onClick={() => handleTestCheckout('basic')}>Upgrade to Basic (£19.99/mo)</li>
                    <li onClick={() => handleTestCheckout('advanced')}>Upgrade to Advanced (£39.99/mo)</li>
                    <li onClick={() => handleTestCheckout('enterprise')}>Upgrade to Enterprise (£99.99/mo)</li>
                  </ul>
                )}
              </div>
            )}
            {supervisor && (
              <Tooltip field="btnExportBackup" helpText={helpText}>
                <button type="button" className="toolbar-alt" onClick={handleExportBackup} disabled={exportingBackup}>
                  {exportingBackup ? 'Exporting Backup…' : 'Export Full Backup'}
                </button>
              </Tooltip>
            )}
            {supervisor && (
              <Tooltip field="btnPaidSubscribers" helpText={helpText}>
                <button type="button" className="toolbar-alt" onClick={() => setShowPaidSubscribersPanel(true)}>
                  Paid Subscribers
                </button>
              </Tooltip>
            )}
            <Tooltip field="btnHelp" helpText={helpText}>
              <button type="button" className="toolbar-alt" onClick={() => setShowHelpPage(true)}>
                Help
              </button>
            </Tooltip>
            {/* James's ask (2026-12-09): Log Out stays the very last toolbar item, after Help --
                moved here (was right after My Account) so it stays last regardless of whatever
                else gets added to the toolbar in between. */}
            <Tooltip field="btnLogOut" helpText={helpText}>
              <button type="button" className="toolbar-alt" onClick={handleLogOut} title={`Signed in as ${authedEmail}`}>
                Log Out
              </button>
            </Tooltip>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json"
              style={{ display: 'none' }}
              onChange={handleFileSelected}
            />
            <input
              ref={csvImportFileInputRef}
              type="file"
              // James's report: Windows' native file-picker defaulted to a "Custom Files" type
              // filter with no separate "CSV" option, forcing a manual switch to "All Files".
              // Mixing an extension with a MIME type (".csv,text/csv") is what usually causes
              // that — Chromium/Edge can't always resolve "text/csv" to a friendly OS-registered
              // label, so it falls back to a generic "Custom Files" bucket. Extension-only is the
              // standard fix, though the exact label/behaviour is entirely the OS/browser's own
              // and can't be tested from here — worth confirming after the next deploy.
              accept=".csv"
              style={{ display: 'none' }}
              onChange={handleCsvFileSelected}
            />
            <input
              ref={separateCodeFileInputRef}
              type="file"
              accept=".csv"
              style={{ display: 'none' }}
              onChange={handleSeparateCodeFileSelected}
            />
            <input
              ref={multiColumnDescFileInputRef}
              type="file"
              accept=".csv"
              style={{ display: 'none' }}
              onChange={handleMultiColumnDescFileSelected}
            />
            <input
              ref={flatCodeDescFileInputRef}
              type="file"
              accept=".csv"
              style={{ display: 'none' }}
              onChange={handleFlatCodeDescFileSelected}
            />
          </div>
          <Logo className="app-logo" />
        </div>
      </header>
      </div>

      {loadError && <p className="load-error">{loadError}</p>}

      {!project && signOnStage === 'menu' && (
        <>
          {supervisor && <NewSignupsBanner signups={newSignups} onDismiss={handleDismissNewSignups} />}
          {supervisor && (
            <NewPaidSubscribersBanner subscribers={newPaidSubscribers} onDismiss={handleDismissNewPaidSubscribers} />
          )}
          <WorkflowMenu
            onChooseNew={handleChooseWorkflowLevel}
            onChooseExisting={() => setSignOnStage('existing')}
            planLimits={planLimits}
            resumeTitle={resumeAutosaveTitle}
            onResume={handleResumeWorkInProgress}
            onDismissResume={handleDismissResume}
            onLoadGLAnalyser={() => setShowGLAnalyserNotice(true)}
            onOpenGLBuilder={openGLBuilder}
            helpText={helpText}
          />
        </>
      )}

      {!project && signOnStage === 'existing' && (
        <>
          <Tooltip field="btnSignOnBack" helpText={helpText}>
            <button type="button" className="sign-on-back-btn" onClick={() => setSignOnStage('menu')}>
              ← Back
            </button>
          </Tooltip>
          <section className="load-from-file-section">
            <Tooltip field="btnLoadFromFile" helpText={helpText}>
              <button type="button" onClick={handleLoadClick}>
                Load from File
              </button>
            </Tooltip>
            <div className="lock-menu-wrapper" ref={importCsvMenuRef}>
              <Tooltip field="btnImportCsv" helpText={helpText}>
                <button type="button" onClick={() => setShowImportCsvMenu((v) => !v)}>
                  Import CSV ▾
                </button>
              </Tooltip>
              {showImportCsvMenu && (
                <ul className="context-menu lock-menu">
                  <li
                    onClick={() => {
                      setShowImportCsvMenu(false);
                      handleImportCsvClick();
                    }}
                    onMouseEnter={showAppMenuTooltip('menuImportErpDoctor')}
                    onMouseLeave={hideAppMenuTooltip}
                  >
                    ERP Doctor Delimited Format
                  </li>
                  <li
                    onClick={() => {
                      setShowImportCsvMenu(false);
                      handleSeparateCodeCsvClick();
                    }}
                    onMouseEnter={showAppMenuTooltip('menuImportThirdParty')}
                    onMouseLeave={hideAppMenuTooltip}
                  >
                    Third Party Concatenated Codes
                  </li>
                  <li
                    onClick={() => {
                      setShowImportCsvMenu(false);
                      handleMultiColumnDescCsvClick();
                    }}
                    onMouseEnter={showAppMenuTooltip('menuImportMultiColumnDesc')}
                    onMouseLeave={hideAppMenuTooltip}
                  >
                    Multi-Column Description Table Without Code
                  </li>
                  <li
                    onClick={() => {
                      setShowImportCsvMenu(false);
                      handleFlatCodeDescCsvClick();
                    }}
                    onMouseEnter={showAppMenuTooltip('menuImportFlatCodeDesc')}
                    onMouseLeave={hideAppMenuTooltip}
                  >
                    Flat Code and Description List
                  </li>
                </ul>
              )}
            </div>
            <Tooltip field="btnLoadFromLibrary" helpText={helpText}>
              <button
                type="button"
                onClick={() => setShowLoadFromLibrary(true)}
                disabled={libraryEntries.length === 0}
                title={libraryEntries.length === 0 ? 'Your Library is empty' : undefined}
              >
                Load from Library
              </button>
            </Tooltip>
          </section>
        </>
      )}

      {!project && signOnStage === 'new' && (
        <>
          <Tooltip field="btnSignOnBack" helpText={helpText}>
            <button type="button" className="sign-on-back-btn" onClick={() => setSignOnStage('menu')}>
              ← Back
            </button>
          </Tooltip>
          {chosenWorkflowLevel &&
            chosenWorkflowLevel !== 'Simple Taxonomy' &&
            chosenWorkflowLevel !== 'One Column List with Multiple Character Codes' && (
              <p className="chosen-workflow-level">Creating a {chosenWorkflowLevel}</p>
            )}
          {chosenWorkflowLevel === 'Simple Taxonomy' ? (
            <SimpleTaxonomySetup onCreate={handleCreateSimpleTaxonomy} helpText={helpText} />
          ) : chosenWorkflowLevel === 'One Column List with Multiple Character Codes' ? (
            <FlatListSetup onCreate={handleCreateFlatList} helpText={helpText} />
          ) : (
            <NewTaxonomyForm onCreate={handleCreate} helpText={helpText} maxLevels={effectiveMaxLevels(planLimits)} />
          )}
        </>
      )}

      {project && (
        <>
          {showWorksheetChrome && (
            <>
              {project.settings.guidance && (
                <GuidanceBanner
                  project={project}
                  onSettingsAndRowsChange={handleSettingsAndRowsChange}
                  onExitGuidance={handleExitGuidance}
                  helpText={helpText}
                  maxLevels={effectiveMaxLevels(planLimits)}
                  onOpenAutoCode={openAutoCodeForWizard}
                />
              )}
              {!project.settings.guidance && (
                <section
                  className={`worksheet-guidance ${guidanceExpanded ? 'expanded' : 'collapsed'}`}
                  // James's report (2026-10-22): F1 (supervisor-only quick-edit) had nothing to act on
                  // here — unlike every toolbar button/menu item, this panel shows its helpText.csv text
                  // directly rather than through a Tooltip/menuTooltip/HelpIcon, so nothing ever reported
                  // it as the "active" field. Reporting it the same way Tooltip.tsx does (hover/focus)
                  // is all F1 needs, since TooltipQuickEdit already knows how to edit any field by key.
                  onMouseEnter={() => setActiveHelpField('worksheetGuidance')}
                  onMouseLeave={() => setActiveHelpField(null)}
                >
                  <div className="worksheet-guidance-text">
                    {helpText.worksheetGuidance?.helpText?.trim() || 'No worksheet guidance has been added yet.'}
                  </div>
                  <button type="button" className="worksheet-guidance-toggle" onClick={() => setGuidanceExpanded((e) => !e)}>
                    {guidanceExpanded ? 'Show less ▴' : 'Show more ▾'}
                  </button>
                </section>
              )}
              <section className="taxonomy-meta">
                <h2>
                  {project.title}
                  {project.settings.locked &&
                    (project.settings.lockedBy || project.settings.lockReason ? (
                      <Tooltip
                        text={[
                          project.settings.lockedBy && `Locked by ${project.settings.lockedBy}`,
                          project.settings.lockReason && `Reason: ${project.settings.lockReason}`,
                          project.settings.lockAuthorisedBy && `Authorised by: ${project.settings.lockAuthorisedBy}`,
                        ]
                          .filter(Boolean)
                          .join('\n')}
                      >
                        <span className="locked-badge">🔒 Locked</span>
                      </Tooltip>
                    ) : (
                      <span className="locked-badge">🔒 Locked</span>
                    ))}
                  {/* Stage D5a fix: James's report -- Read Only (exceeds this plan's size limit)
                      and Locked (a real, user-initiated Lock Taxonomy) are two separate
                      attributes, never the same thing -- this never reuses the Locked badge/
                      wording, and shows alongside it (not instead of it) when a sample happens
                      to be both. */}
                  {project.settings.readOnlyDueToPlanLimit && (
                    <Tooltip text={project.settings.readOnlyReason ?? 'Read-only: exceeds your current plan’s limit.'}>
                      <span className="read-only-badge">📖 Read Only</span>
                    </Tooltip>
                  )}
                </h2>
                {project.purpose && <p className="purpose">{project.purpose}</p>}
              </section>
              {!project.settings.guidance && (
                <section className="code-restriction-bar">
                  <label>
                    Code Restrictions
                    <select
                      value={project.settings.codeRestriction}
                      onChange={(e) => handleCodeRestrictionChange(e.target.value as CodeRestriction)}
                    >
                      {CODE_RESTRICTIONS.map((option) => (
                        <option key={option} value={option}>
                          {option}
                        </option>
                      ))}
                    </select>
                  </label>
                </section>
              )}
            </>
          )}
          <Grid
            key={projectGeneration}
            settings={project.settings}
            rows={project.rows}
            onChange={handleRowsChange}
            onSettingsAndRowsChange={handleSettingsAndRowsChange}
            helpText={helpText}
            autoFocusFirstRow={autoFocusFirstRow}
            onExportBlock={handleExportBlockRange}
            onSelectionChange={setGridSelectionRowIds}
            auditActive={!!audit}
            autoCodeOverflowActive={showAutoCode || !!numericOverflowPrompt}
            signedInEmail={authedEmail ?? ''}
            maxLevels={effectiveMaxLevels(planLimits)}
            maxRows={effectiveMaxRows(planLimits)}
          />
        </>
      )}

      {showSettings && project && (
        <SettingsModal
          project={project}
          onSave={handleSaveSettings}
          onClose={() => setShowSettings(false)}
          helpText={helpText}
          maxLevels={effectiveMaxLevels(planLimits)}
        />
      )}

      {showHelpPage && (
        <HelpPage helpText={helpText} isSupervisor={supervisor} onClose={() => setShowHelpPage(false)} />
      )}

      {f1EditField && (
        <TooltipQuickEdit
          field={f1EditField}
          entry={helpText[f1EditField]}
          onSave={(field, entry) => setHelpText((prev) => ({ ...prev, [field]: entry }))}
          onClose={() => setF1EditField(null)}
        />
      )}
      {showAccountPage && authedEmail && (
        <AccountPage
          onClose={() => {
            setShowAccountPage(false);
            setAccountPageTargetPlan(null);
          }}
          email={authedEmail}
          limits={planLimits}
          targetPlanKey={accountPageTargetPlan}
        />
      )}

      {hddSubfolderPrompt && (
        <div className="validation-overlay" onClick={() => setHddSubfolderPrompt(null)}>
          <div className="validation-dialog" tabIndex={-1} onClick={(e) => e.stopPropagation()}>
            <p>
              This will create {hddSubfolderPrompt.plan.length} folder{hddSubfolderPrompt.plan.length === 1 ? '' : 's'} mirroring the
              current taxonomy structure. Existing folders with the same names are reused, not overwritten.
            </p>
            <label>
              Top-level folder inside "{hddSubfolderPrompt.root.name}" (optional)
              <input
                type="text"
                value={hddSubfolderName}
                onChange={(e) => setHddSubfolderName(e.target.value)}
                placeholder="Data"
                autoFocus
              />
            </label>
            <p className="field-warning">
              Keeps this taxonomy's folders separate from other files already in "{hddSubfolderPrompt.root.name}". Some prefer
              "000" so it sorts to the very top of the folder listing. Leave blank to create directly inside "
              {hddSubfolderPrompt.root.name}".
            </p>
            <div className="confirm-dialog-actions">
              <button type="button" onClick={() => setHddSubfolderPrompt(null)}>
                Cancel
              </button>
              <button type="button" onClick={handleHddSubfolderConfirm}>
                Create Folders
              </button>
            </div>
          </div>
        </div>
      )}

      {outlookNotice === 'client' && (
        <div className="validation-overlay" onClick={() => setOutlookNotice(null)}>
          <div className="validation-dialog outlook-client-dialog" tabIndex={-1} onClick={(e) => e.stopPropagation()}>
            <h3>Outlook Client — one-time setup</h3>
            <p>
              Desktop Outlook has no way for a web page to reach it directly, so this needs a small macro installed once in
              Outlook itself:
            </p>
            <ol className="outlook-client-steps">
              <li>Download both files below.</li>
              <li>In Outlook: Developer tab → Visual Basic → File → Import File… → choose the downloaded .bas file.</li>
              <li>Click the folder in Outlook's own folder pane where you want the structure created.</li>
              <li>
                Developer tab → Macros → run "CreateTaxonomyFolders" → choose the downloaded folder list .txt file.
              </li>
            </ol>
            <p className="field-warning">
              Don't see the Developer tab? File → Options → Customize Ribbon → tick "Developer".
            </p>
            <div className="confirm-dialog-actions">
              <button type="button" onClick={handleDownloadOutlookFolderList}>
                Download Folder List
              </button>
              <button type="button" onClick={handleDownloadOutlookMacro}>
                Download Setup Macro
              </button>
            </div>
            <div className="confirm-dialog-actions">
              <button type="button" onClick={() => setOutlookNotice(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {outlookNotice === '365' && (
        <div className="validation-overlay" onClick={() => setOutlookNotice(null)}>
          <div className="validation-dialog" tabIndex={-1} onClick={(e) => e.stopPropagation()}>
            <p>
              Not built yet — the plan is a one-click "Sign in with Microsoft" button, so anyone who licenses this
              software can connect their own Outlook 365 account with no technical setup at all. That needs a one-time
              Microsoft 365 app registration done once by the ERP Doctor (not per licensee) before it can go live.
            </p>
            <button type="button" onClick={() => setOutlookNotice(null)}>
              OK
            </button>
          </div>
        </div>
      )}
      <MenuTooltipPortal tooltip={appMenuTooltip} helpText={helpText} />

      {showAutoCode && (() => {
        // James's ask (2026-11-23): show (and let him override) the gap Auto Code is about to
        // use, the same as Fill Missing Codes already does — only when there's actually something
        // in this taxonomy for a gap to apply to. Numeric Only's own everyday, in-range case still
        // has no fixed gap at all (its own adaptive full-stretch rule instead) — but it now shows
        // this too whenever the taxonomy has a group that will genuinely overflow into letters,
        // since that overflow respects a configured gap the same as every other restriction's own
        // overflow does (2026-11-24) — an empty option list means nothing here needs one either way.
        const autoCodeGapOptions = project ? practicalGapOptionsForAutoCode(project.rows, autoCodeType) : [];
        const gapLabel = (gapIncrement: number) => {
          const { numeric, alpha } = gapExampleParts(autoCodeType, gapIncrement);
          const example = numeric ? `${numeric}, … or ${alpha}, …` : `${alpha}, …`;
          return gapIncrement === 1 ? `Sequential — ${example}` : `Skip ${gapIncrement - 1} — ${example}`;
        };
        return (
          <div className="validation-overlay" onClick={() => setShowAutoCode(false)}>
            <div className="validation-dialog" onClick={(e) => e.stopPropagation()}>
              <p>Choose the type of code to generate:</p>
              <select value={autoCodeType} onChange={(e) => setAutoCodeType(e.target.value as AutoCodeType)}>
                {AUTO_CODE_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
              {autoCodeGapOptions.length > 0 && (
                <>
                  <p>How do you want me to space the codes?</p>
                  <select
                    value={autoCodeGapChoice}
                    onChange={(e) => setAutoCodeGapChoice(Number(e.target.value))}
                  >
                    {autoCodeGapOptions.map((g) => (
                      <option key={g} value={g}>
                        {gapLabel(g)}
                      </option>
                    ))}
                  </select>
                </>
              )}
              <div className="confirm-dialog-actions">
                <button type="button" onClick={() => setShowAutoCode(false)}>
                  Cancel
                </button>
                <Tooltip field="btnAutoCodeGenerate" helpText={helpText}>
                  <button type="button" onClick={handleAutoCodeGenerate}>
                    Generate Codes
                  </button>
                </Tooltip>
              </div>
            </div>
          </div>
        );
      })()}

      {numericOverflowPrompt && (
        <div className="validation-overlay" onClick={() => setNumericOverflowPrompt(null)}>
          <div className="validation-dialog" onClick={(e) => e.stopPropagation()}>
            <p>
              Row {numericOverflowPrompt.group.rowNumber} ("{numericOverflowPrompt.group.firstRowDescription}"),
              Column {numericOverflowPrompt.group.level + 1}: this is the first of a group of sibling entries that
              together has too many to fit under Numeric Only.
            </p>
            <p>
              {numericOverflowPrompt.group.hasOther
                ? `This group ends with an Other/Miscellaneous entry, which is coded "9" by default — leaving only ${numericOverflowPrompt.group.maxAllowed} further codes for its other ${numericOverflowPrompt.group.ordinaryCount} entries.`
                : `This group has ${numericOverflowPrompt.group.ordinaryCount} entries, but Numeric Only can only represent ${numericOverflowPrompt.group.maxAllowed} at this level.`}
            </p>
            <p className="csv-import-summary">
              Overflow into letters for this group
              {numericOverflowPrompt.group.hasOther
                ? ' — its Other/Miscellaneous entry will move to the very end of the alphanumeric range ("Z") —'
                : ''}{' '}
              or stop here so it can be fixed by hand (split it into two headings, or switch this
              taxonomy to a code restriction that allows letters) before running Auto Code again?
            </p>
            <div className="confirm-dialog-actions">
              <button
                type="button"
                onClick={() => {
                  const { group } = numericOverflowPrompt;
                  setNumericOverflowPrompt(null);
                  setShowAutoCode(false);
                  setLoadError(
                    `Auto Code stopped — nothing was changed. Fix the group of sibling entries starting at Row ${group.rowNumber} ("${group.firstRowDescription}", Column ${group.level + 1}, ${group.ordinaryCount} entries) manually, then run Auto Code again.`,
                  );
                  // James's ask: the highlighted row is really important to keep — dismissing this
                  // dialog (a button click, like any other) blurs the description cell that was
                  // only ever focused to show him where the problem is, same as clicking anywhere
                  // else would; re-focusing it right after is what actually keeps it highlighted.
                  focusDescriptionCell(group.level, group.firstRowId);
                }}
              >
                Stop to Fix
              </button>
              <button
                type="button"
                onClick={() =>
                  runAutoCode(
                    new Set([...numericOverflowPrompt.approvedKeys, numericOverflowPrompt.group.key]),
                    false,
                  )
                }
              >
                Overflow — Just This Group
              </button>
              <button type="button" onClick={() => runAutoCode(numericOverflowPrompt.approvedKeys, true)}>
                Overflow — Rest of This Run
              </button>
            </div>
          </div>
        </div>
      )}

      {showFormatDescriptions && (
        <div className="validation-overlay" onClick={() => setShowFormatDescriptions(false)}>
          <div className="validation-dialog" onClick={(e) => e.stopPropagation()}>
            <p>Choose what Format Descriptions should clean up:</p>
            <select value={formatMode} onChange={(e) => setFormatMode(e.target.value as FormatMode)}>
              {FORMAT_MODES.map((mode) => (
                <option key={mode} value={mode}>
                  {mode}
                </option>
              ))}
            </select>
            <p className="csv-import-summary">
              Recognised abbreviations (ERP, CoA, etc.) keep their own casing rather than being
              Proper-Cased. If an ALL-CAPS word isn't recognised, you'll be asked whether to keep
              it in caps.
            </p>
            <div className="confirm-dialog-actions">
              <button type="button" onClick={() => setShowFormatDescriptions(false)}>
                Cancel
              </button>
              <Tooltip field="btnFormatEntireWorksheet" helpText={helpText}>
                <button type="button" onClick={handleFormatEntireWorksheetClick}>
                  Format Entire Worksheet
                </button>
              </Tooltip>
              <Tooltip field="btnFormatSelectedRange" helpText={helpText}>
                <button
                  type="button"
                  onClick={handleFormatSelectedRange}
                  disabled={!gridSelectionRowIds || gridSelectionRowIds.size === 0}
                  title={
                    !gridSelectionRowIds || gridSelectionRowIds.size === 0
                      ? 'Select a row or range in the grid first'
                      : undefined
                  }
                >
                  Format Selected Range
                </button>
              </Tooltip>
            </div>
          </div>
        </div>
      )}

      {formatEntireConfirm && (
        <div className="validation-overlay" onClick={() => setFormatEntireConfirm(null)}>
          <div className="validation-dialog" onClick={(e) => e.stopPropagation()}>
            <p>
              This will reformat descriptions across the entire taxonomy, not just a selected
              range — continue?
            </p>
            <div className="confirm-dialog-actions">
              <button type="button" onClick={() => setFormatEntireConfirm(null)}>
                Cancel
              </button>
              <Tooltip field="btnFormatEntireWorksheet" helpText={helpText}>
                <button type="button" onClick={handleFormatEntireWorksheetConfirm}>
                  Format Entire Worksheet
                </button>
              </Tooltip>
            </div>
          </div>
        </div>
      )}

      {abbreviationPrompt && (
        <div className="validation-overlay">
          <div className="validation-dialog">
            <p>
              Keep "{abbreviationPrompt.queue[0]}" in capitals? It isn't in this taxonomy's list of
              recognised abbreviations yet.
            </p>
            <div className="confirm-dialog-actions">
              <button type="button" onClick={() => resolveAbbreviationPrompt(false)}>
                No — Proper Case It
              </button>
              <button type="button" onClick={() => resolveAbbreviationPrompt(true)}>
                Yes — Keep in Caps
              </button>
            </div>
          </div>
        </div>
      )}

      {pendingCsvImport && (
        <CsvImportConfirm
          parsed={pendingCsvImport.parsed}
          defaultTitle={pendingCsvImport.defaultTitle}
          onConfirm={handleCsvImportConfirm}
          onCancel={() => setPendingCsvImport(null)}
          helpText={helpText}
        />
      )}

      {pendingCsvOverLimitChoice && (
        <ConfirmMessageDialog
          message={
            <>
              {sentenceLines(pendingCsvOverLimitChoice.readOnlyProject.settings.readOnlyReason!)}
              <br />
              <br />
              You can clear the taxonomy now and come back to import it properly once your account's upgrade
              has taken effect, or go ahead and look at it today, read-only, with diagnostics skipped.
            </>
          }
          cancelLabel="Import Anyway (Read-Only)"
          onCancel={resolveCsvOverLimitAsReadOnly}
          confirmLabel="Clear & Wait for Upgrade"
          onConfirm={resolveCsvOverLimitAsBlank}
        />
      )}

      {pendingSeparateCodeImport && (
        <SeparateCodeElementsSetup
          parsed={pendingSeparateCodeImport.parsed}
          onConfirm={handleSeparateCodeSetupConfirm}
          onCancel={() => setPendingSeparateCodeImport(null)}
          helpText={helpText}
        />
      )}

      {exportChoice && !suffixModeChoice && !paddingSubstituteChoice && !blankCodeWarning && (
        <div className="validation-overlay" onClick={() => setExportChoice(null)}>
          <div
            ref={exportDialogRef}
            className="validation-dialog"
            tabIndex={-1}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
          >
            <p>
              Export to {exportChoice.format === 'csv' ? 'CSV' : 'Excel'} — Discrete Columns or
              Concatenated?
              <HelpIcon field="exportFormatChoiceDialog" helpText={helpText} />
            </p>
            <div className="confirm-dialog-actions">
              {/* James's ask: Discrete Columns — the grid exactly as it appears on screen
                  (Section 7) — is the everyday, expected export, not Concatenated (a later-phase
                  ERP-import format, Section 9). Last button = the default (Enter-activated,
                  styled blue — see App.css's own comment on this convention), so it goes last,
                  not whichever button happened to render last. Cancel sits immediately before
                  it, at the end of the row rather than its old spot up front, without taking the
                  one "last" slot the default itself needs. */}
              <Tooltip field="btnExportConcatenated" helpText={helpText}>
                <button type="button" onClick={() => runExport('concatenated')}>
                  Concatenated
                </button>
              </Tooltip>
              {exportChoice.format === 'csv' && (
                <>
                  <Tooltip field="btnExportConcatenatedNoDelimiter" helpText={helpText}>
                    <button type="button" onClick={() => runExport('concatenated', true)}>
                      Concatenated (No Delimiter)
                    </button>
                  </Tooltip>
                  <Tooltip field="btnExportDiscreteNoDelimiter" helpText={helpText}>
                    <button type="button" onClick={() => runExport('discrete', true)}>
                      Discrete Columns (No Delimiter)
                    </button>
                  </Tooltip>
                  <Tooltip field="btnExportSingleColumn" helpText={helpText}>
                    <button type="button" onClick={runSingleColumnExport}>
                      Single Column…
                    </button>
                  </Tooltip>
                </>
              )}
              <button type="button" onClick={() => setExportChoice(null)}>
                Cancel
              </button>
              <Tooltip field="btnExportDiscrete" helpText={helpText}>
                <button type="button" onClick={() => runExport('discrete')}>
                  Discrete Columns
                </button>
              </Tooltip>
            </div>
          </div>
        </div>
      )}

      {paddingSubstituteChoice && (
        <div className="validation-overlay" onClick={() => setPaddingSubstituteChoice(null)}>
          <div
            ref={paddingSubstituteDialogRef}
            className="validation-dialog"
            tabIndex={-1}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
          >
            <p>
              It is strongly recommended NOT to use "0" unless the target software absolutely
              blocks "." and after detailed technical assessment "." is simply not permissible.
              Note that "0" makes use of the taxonomy less effective in analysis and manipulation
              of the content.
            </p>
            <div className="confirm-dialog-actions">
              {/* Last button = the default (Enter-activated, styled blue — App.tsx's global
                  Enter handler and App.css both key off "last button in this row"), so the
                  recommended "Keep '.'" choice goes last, not "Replace with '0'" — James's
                  report: the dialog argued strongly against "0" but still defaulted to it. */}
              <button
                type="button"
                onClick={() => {
                  const { mode, excludeDelimiters, suffixMode } = paddingSubstituteChoice;
                  setPaddingSubstituteChoice(null);
                  performExport(mode, '0', excludeDelimiters, suffixMode);
                }}
              >
                Replace with "0"
              </button>
              <button
                type="button"
                onClick={() => {
                  const { mode, excludeDelimiters, suffixMode } = paddingSubstituteChoice;
                  setPaddingSubstituteChoice(null);
                  performExport(mode, undefined, excludeDelimiters, suffixMode);
                }}
              >
                Keep "."
              </button>
            </div>
          </div>
        </div>
      )}

      {showSingleColumnJoinerDialog && (
        <div className="validation-overlay" onClick={() => setShowSingleColumnJoinerDialog(false)}>
          <div className="validation-dialog" tabIndex={-1} onClick={(e) => e.stopPropagation()}>
            <p>Join the code to the description with an underscore or a dash?</p>
            <div className="confirm-dialog-actions">
              <button type="button" onClick={() => setShowSingleColumnJoinerDialog(false)}>
                Cancel
              </button>
              <button type="button" onClick={() => proceedSingleColumnExport('-')}>
                Dash (1234-Description)
              </button>
              <button type="button" onClick={() => proceedSingleColumnExport('_')}>
                Underscore (1234_Description)
              </button>
            </div>
          </div>
        </div>
      )}

      {singleColumnPaddingChoice && (
        <div className="validation-overlay" onClick={() => setSingleColumnPaddingChoice(null)}>
          <div className="validation-dialog" tabIndex={-1} onClick={(e) => e.stopPropagation()}>
            <p>
              It is strongly recommended NOT to use "0" unless the target software absolutely
              blocks "." and after detailed technical assessment "." is simply not permissible.
              Note that "0" makes use of the taxonomy less effective in analysis and manipulation
              of the content.
            </p>
            <div className="confirm-dialog-actions">
              <button
                type="button"
                onClick={() => {
                  const { joiner } = singleColumnPaddingChoice;
                  performSingleColumnExport(joiner, '0');
                }}
              >
                Replace with "0"
              </button>
              <button
                type="button"
                onClick={() => {
                  const { joiner } = singleColumnPaddingChoice;
                  performSingleColumnExport(joiner);
                }}
              >
                Keep "."
              </button>
            </div>
          </div>
        </div>
      )}

      {suffixModeChoice && (
        <div className="validation-overlay" onClick={() => setSuffixModeChoice(null)}>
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
            <p>Concatenate suffixes onto the description, or keep them right aligned in their own column(s)?</p>
            <div className="confirm-dialog-actions">
              <button
                type="button"
                onClick={() => {
                  const { mode, excludeDelimiters } = suffixModeChoice;
                  setSuffixModeChoice(null);
                  proceedToExport(mode, excludeDelimiters, 'concatenate');
                }}
              >
                Concatenate
              </button>
              <button
                type="button"
                onClick={() => {
                  const { mode, excludeDelimiters } = suffixModeChoice;
                  setSuffixModeChoice(null);
                  proceedToExport(mode, excludeDelimiters, 'rightAlign');
                }}
              >
                Right Align
              </button>
            </div>
          </div>
        </div>
      )}

      {blankCodeWarning && (
        <div className="validation-overlay" onClick={() => setBlankCodeWarning(null)}>
          <div
            ref={blankCodeDialogRef}
            className="validation-dialog"
            tabIndex={-1}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
          >
            <p>Blank cells in code range, all cells in code range must contain a character</p>
            {/* James's ask: Cancel goes last (default/blue/Enter-activated) rather than
                "Accept" — proceeding with blank codes isn't the recommended path. */}
            <div className="confirm-dialog-actions">
              <button
                type="button"
                onClick={() => {
                  const { action } = blankCodeWarning;
                  setBlankCodeWarning(null);
                  action();
                }}
              >
                Accept
              </button>
              <button type="button" onClick={() => setBlankCodeWarning(null)}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {exportBlockRangeChoice && (
        <div className="validation-overlay" onClick={() => setExportBlockRangeChoice(null)}>
          <div
            ref={exportBlockRangeDialogRef}
            className="validation-dialog"
            tabIndex={-1}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
          >
            <p>
              Export {exportBlockRangeChoice.rows.length} selected row{exportBlockRangeChoice.rows.length === 1 ? '' : 's'} as a
              block — Include Suffix?
            </p>
            <div className="confirm-dialog-actions">
              <button type="button" onClick={() => setExportBlockRangeChoice(null)}>
                Cancel
              </button>
              <button type="button" onClick={() => performExportBlockRange(false)}>
                No
              </button>
              <button type="button" onClick={() => performExportBlockRange(true)}>
                Yes
              </button>
            </div>
          </div>
        </div>
      )}

      {showLibraryCategoryPrompt && (
        <div className="validation-overlay" onClick={() => setShowLibraryCategoryPrompt(false)}>
          <div className="validation-dialog" tabIndex={-1} onClick={(e) => e.stopPropagation()}>
            <p>Save this taxonomy to the Library under which heading?</p>
            <label className="library-name-label">
              Name
              <input
                type="text"
                className="library-name-input"
                value={libraryNamePrompt}
                onChange={(e) => {
                  setLibraryNamePrompt(e.target.value);
                  setLibraryFormError(null);
                }}
              />
            </label>
            <select
              className="library-category-select"
              value={libraryCategoryPrompt}
              onChange={(e) => {
                setLibraryCategoryPrompt(e.target.value as LibraryCategory);
                setLibraryFormError(null);
              }}
            >
              {LIBRARY_CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {category}
                </option>
              ))}
            </select>
            {libraryFormError && <p className="field-error">{libraryFormError}</p>}
            <div className="confirm-dialog-actions">
              <button type="button" onClick={() => setShowLibraryCategoryPrompt(false)}>
                Cancel
              </button>
              <Tooltip field="btnConfirmAddToLibrary" helpText={helpText}>
                <button type="button" onClick={confirmAddToLibrary}>
                  Add to Library
                </button>
              </Tooltip>
            </div>
          </div>
        </div>
      )}

      {showLibraryOverwritePrompt && (
        <div className="validation-overlay" onClick={() => setShowLibraryOverwritePrompt(false)}>
          <div className="validation-dialog" tabIndex={-1} onClick={(e) => e.stopPropagation()}>
            <p>This taxonomy is already in the Library. Overwrite that entry, or keep it and save this as a new version?</p>
            {libraryFormError && <p className="field-error">{libraryFormError}</p>}
            <div className="confirm-dialog-actions">
              <button type="button" onClick={() => setShowLibraryOverwritePrompt(false)}>
                Cancel
              </button>
              <Tooltip field="btnLibraryOverwrite" helpText={helpText}>
                <button type="button" onClick={confirmOverwriteLibraryEntry}>
                  Overwrite
                </button>
              </Tooltip>
              <Tooltip field="btnLibraryNewVersion" helpText={helpText}>
                <button type="button" onClick={confirmNewLibraryVersion}>
                  New Version
                </button>
              </Tooltip>
            </div>
          </div>
        </div>
      )}

      {libraryRemoveTarget && (
        <div className="validation-overlay" onClick={() => setLibraryRemoveTarget(null)}>
          <div className="validation-dialog" tabIndex={-1} onClick={(e) => e.stopPropagation()}>
            <p>Remove "{libraryRemoveTarget.project.title || '(untitled)'}" from the Library? This does not affect the work area.</p>
            <div className="confirm-dialog-actions">
              <button type="button" onClick={() => setLibraryRemoveTarget(null)}>
                Cancel
              </button>
              <button type="button" onClick={handleRemoveLibraryEntry}>
                Remove
              </button>
            </div>
          </div>
        </div>
      )}

      {showLoadFromLibrary && (
        <div className="validation-overlay" onClick={() => setShowLoadFromLibrary(false)}>
          <div className="validation-dialog library-export-dialog" tabIndex={-1} onClick={(e) => e.stopPropagation()}>
            <p>Choose a taxonomy to open from your Library:</p>
            <div className="library-export-checklist">
              {LIBRARY_CATEGORIES.filter((category) => libraryEntries.some((e) => e.category === category)).map(
                (category, index, visibleCategories) => {
                  const isFirstCubicCategory =
                    CUBIC_BUSINESS_MODEL_LIBRARY_CATEGORIES.includes(category) &&
                    visibleCategories.slice(0, index).every((c) => !CUBIC_BUSINESS_MODEL_LIBRARY_CATEGORIES.includes(c));
                  return (
                    <div key={category} className="library-export-checklist-group">
                      {isFirstCubicCategory && <h4 className="library-load-picker-group-heading">Cubic Business Model</h4>}
                      <h4>{category}</h4>
                      {libraryEntries
                        .filter((e) => e.category === category)
                        .sort((a, b) => a.order - b.order)
                        .map((entry) => (
                          <button
                            type="button"
                            key={entry.id}
                            className="library-load-picker-item"
                            onClick={() => {
                              handleMoveToWorkArea(entry);
                              setShowLoadFromLibrary(false);
                            }}
                          >
                            {entry.project.title || '(untitled)'}
                          </button>
                        ))}
                    </div>
                  );
                },
              )}
            </div>
            <div className="confirm-dialog-actions">
              <button type="button" onClick={() => setShowLoadFromLibrary(false)}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {showGLAnalyserNotice && (
        <div className="validation-overlay" onClick={() => setShowGLAnalyserNotice(false)}>
          <div className="validation-dialog" tabIndex={-1} onClick={(e) => e.stopPropagation()}>
            <p>Under development – ERP Doctor Managed Version Available</p>
            <div className="confirm-dialog-actions">
              <button type="button" onClick={() => setShowGLAnalyserNotice(false)}>
                OK
              </button>
            </div>
          </div>
        </div>
      )}

      {showGLBuilder && (
        <div className="validation-overlay" onClick={() => !glBuilderExporting && setShowGLBuilder(false)}>
          <div className="validation-dialog gl-builder-dialog" tabIndex={-1} onClick={(e) => e.stopPropagation()}>
            <p>
              Build Cubic Business Model Chart of Accounts – being upgraded -- facility pending --
              contact us if interested.
            </p>
            <p>In the meantime, export the four Cubic Business Model tables as standard CSVs.</p>
            <p>Pick which Library entry each file comes from.</p>
            <p>Unique filename suffix to identify the corporate entity to be analysed in GL Builder.</p>
            <label>
              File name suffix
              <input
                type="text"
                value={glBuilderSuffix}
                onChange={(e) => setGlBuilderSuffix(e.target.value)}
                placeholder="e.g. Client ABC"
              />
            </label>
            {GL_BUILDER_CATEGORIES.map(({ category, prefix, label }) => {
              const entriesInCategory = libraryEntries.filter((e) => e.category === category);
              return (
                <label key={category}>
                  {prefix} — {label}
                  <select
                    value={glBuilderSelection[category] ?? ''}
                    onChange={(e) => setGlBuilderSelection({ ...glBuilderSelection, [category]: e.target.value })}
                    disabled={entriesInCategory.length === 0}
                  >
                    <option value="">
                      {entriesInCategory.length === 0 ? '(none in Library yet — skipped)' : '(skip this file)'}
                    </option>
                    {entriesInCategory.map((entry) => (
                      <option key={entry.id} value={entry.id}>
                        {entry.project.title || '(untitled)'}
                      </option>
                    ))}
                  </select>
                </label>
              );
            })}
            <div className="confirm-dialog-actions">
              <button type="button" onClick={() => setShowGLBuilder(false)} disabled={glBuilderExporting}>
                Cancel
              </button>
              <Tooltip field="btnGLBuilderExport" helpText={helpText}>
                <button
                  type="button"
                  onClick={handleGLBuilderExport}
                  disabled={
                    glBuilderExporting ||
                    !glBuilderSuffix.trim() ||
                    GL_BUILDER_CATEGORIES.every(({ category }) => !glBuilderSelection[category])
                  }
                >
                  {glBuilderExporting ? 'Exporting…' : 'Export'}
                </button>
              </Tooltip>
            </div>
          </div>
        </div>
      )}

      {csvAuditPrompt && (
        <div className="validation-overlay" onClick={() => setCsvAuditPrompt(false)}>
          <div className="validation-dialog" tabIndex={-1} onClick={(e) => e.stopPropagation()}>
            <p>Run Audit Taxonomy before exporting to CSV? Recommended — this export feeds other software, where a gap is much harder to spot after the fact than a quick check now.</p>
            <div className="confirm-dialog-actions">
              <button
                type="button"
                onClick={() => {
                  setCsvAuditPrompt(false);
                  setExportChoice({ format: 'csv' });
                }}
              >
                No
              </button>
              <button
                type="button"
                onClick={() => {
                  setCsvAuditPrompt(false);
                  runAudit('export-csv');
                }}
              >
                Yes, Audit
              </button>
            </div>
          </div>
        </div>
      )}

      {auditExitConfirm && (
        <div className="validation-overlay" onClick={() => setAuditExitConfirm(false)}>
          <div className="validation-dialog" tabIndex={-1} onClick={(e) => e.stopPropagation()}>
            <p>Exit Audit? Any issues not yet fixed will need a fresh Audit run to find again.</p>
            <div className="confirm-dialog-actions">
              <button
                type="button"
                onClick={() => {
                  setAuditExitConfirm(false);
                  performAuditExit();
                }}
              >
                Exit Audit
              </button>
              <button type="button" onClick={() => setAuditExitConfirm(false)}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {audit && (
        <AuditPanel
          status={audit.status}
          origin={audit.origin}
          currentIndex={Math.min(audit.cursor + 1, audit.originalRowIds.length)}
          originalTotal={audit.originalRowIds.length}
          message={
            audit.currentIssue?.message ??
            // James's ask (Previous, above): reached by stepping back onto a row whose issue
            // has since been resolved -- same "fixed, confirm or keep looking" reasoning as
            // ImportIssuesPanel's own fallback message for the identical situation.
            (audit.status === 'resuming' || audit.status === 'issue'
              ? "This row no longer has an outstanding issue — Previous to look at another, or Resume Audit to continue the walk."
              : '')
          }
          currentIssueKind={audit.currentIssue?.kind ?? null}
          anchor={auditAnchor}
          onClearError={handleAuditClearError}
          onAccept={handleAuditAccept}
          onExit={handleAuditExit}
          onResume={handleAuditResume}
          onPrevious={handleAuditPrevious}
          onLockFromClean={() => {
            setAudit(null);
            setLockConfirm('lock');
          }}
          onExportCsvFromClean={() => {
            setAudit(null);
            setExportChoice({ format: 'csv' });
          }}
          helpText={helpText}
        />
      )}

      {importReviewRowId && (
        <ImportIssuesPanel
          remaining={importFlaggedRows.length}
          issue={importCurrentIssue ?? null}
          anchor={importReviewAnchor}
          onResolve={handleImportIssueResolve}
          onPrevious={() => stepImportIssueRow(-1)}
          onSkip={() => stepImportIssueRow(1)}
          onClearFlag={handleImportIssueClearFlag}
          onClose={closeImportIssuesPanel}
          bulkClearCount={importBulkClearRowIds?.length ?? null}
          onBulkClearFlags={handleBulkClearFlags}
          onDismissBulkClear={handleDismissBulkClear}
        />
      )}

      {lockConfirm && (
        <div className="validation-overlay" onClick={() => setLockConfirm(null)}>
          <div className="validation-dialog" tabIndex={-1} onClick={(e) => e.stopPropagation()}>
            <p className="lock-confirm-signed-in-as">Signed in as {authedEmail}</p>
            <p>
              {lockConfirm === 'lock'
                ? 'Confirm Lock. Every row currently in the table becomes protected — its code and description can no longer be edited or deleted (Mark as Delete can still retire an entry), and new rows can only be inserted where a code gap already exists. The file will be saved. This should only ever be undone deliberately, through a separate Unlock action.'
                : 'Confirm Lock Updates. Every row currently in the table — including whatever has been added since the last Lock — becomes protected, and the taxonomy shows the original plus the updates as one locked list. The file will be saved. This should only ever be undone deliberately, through a separate Unlock action.'}
            </p>
            {currentLibraryEntryId ? (
              <p className="lock-confirm-library-note">This will update the Library entry this taxonomy is linked to.</p>
            ) : (
              <label className="library-category-label">
                Save to Library under
                <select
                  className="library-category-select"
                  value={libraryCategoryPrompt}
                  onChange={(e) => setLibraryCategoryPrompt(e.target.value as LibraryCategory)}
                >
                  {LIBRARY_CATEGORIES.map((category) => (
                    <option key={category} value={category}>
                      {category}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="lock-confirm-reason-label">
              Reason
              <textarea
                value={lockReasonInput}
                onChange={(e) => setLockReasonInput(e.target.value)}
                rows={2}
              />
            </label>
            <label className="lock-confirm-reason-label">
              Authorised by
              <input
                value={lockAuthorisedByInput}
                onChange={(e) => setLockAuthorisedByInput(e.target.value)}
                autoComplete="off"
              />
            </label>
            <label className="lock-confirm-type-label">
              Type LOCK to confirm
              <input
                value={lockConfirmTyped}
                onChange={(e) => setLockConfirmTyped(e.target.value)}
                autoFocus
                autoComplete="off"
                spellCheck={false}
              />
            </label>
            <div className="confirm-dialog-actions">
              <button type="button" onClick={() => setLockConfirm(null)}>
                Cancel
              </button>
              <button
                type="button"
                disabled={lockConfirmTyped !== 'LOCK' || !lockReasonInput.trim() || !lockAuthorisedByInput.trim()}
                onClick={() => {
                  const kind = lockConfirm;
                  const reason = lockReasonInput.trim();
                  const authorisedBy = lockAuthorisedByInput.trim();
                  setLockConfirm(null);
                  if (kind === 'lock') performLockTaxonomy(reason, authorisedBy);
                  else performLockUpdates(reason, authorisedBy);
                }}
              >
                {lockConfirm === 'lock' ? 'Continue and Lock' : 'Continue and Lock Updates'}
              </button>
            </div>
          </div>
        </div>
      )}

      {unlockConfirm && (
        <div className="validation-overlay" onClick={() => setUnlockConfirm(false)}>
          <div className="validation-dialog" tabIndex={-1} onClick={(e) => e.stopPropagation()}>
            <p className="lock-confirm-signed-in-as">Signed in as {authedEmail}</p>
            <p>
              Unlocking this taxonomy and changing existing codes or descriptions will potentially
              corrupt the existing historical data and lead to inexplicable errors and is strongly
              advised against. If you unlock please be very careful with what you do.
            </p>
            <label className="lock-confirm-type-label">
              Type UNLOCK to confirm
              <input
                value={unlockConfirmTyped}
                onChange={(e) => setUnlockConfirmTyped(e.target.value)}
                autoFocus
                autoComplete="off"
                spellCheck={false}
              />
            </label>
            <div className="confirm-dialog-actions">
              <button type="button" onClick={() => setUnlockConfirm(false)}>
                Cancel
              </button>
              <button
                type="button"
                disabled={unlockConfirmTyped !== 'UNLOCK'}
                onClick={() => {
                  setUnlockConfirm(false);
                  performUnlockTaxonomy();
                }}
              >
                Continue and Unlock
              </button>
            </div>
          </div>
        </div>
      )}

      {lockSuccessMessage && (
        <div className="validation-overlay" onClick={() => setLockSuccessMessage(null)}>
          <div className="validation-dialog" tabIndex={-1} onClick={(e) => e.stopPropagation()}>
            <p>
              🔒 {lockSuccessMessage}. Every row is now protected — its code and description can
              no longer be edited or deleted, and new rows can only go where a real code gap
              already exists.
            </p>
            <div className="confirm-dialog-actions">
              <button type="button" onClick={() => setLockSuccessMessage(null)}>
                OK
              </button>
            </div>
          </div>
        </div>
      )}
      </div>
    </div>
    {appAlertMessage && <AlertDialog message={appAlertMessage} onDismiss={() => setAppAlertMessage(null)} />}
    {appConfirmState && (
      <ConfirmMessageDialog
        message={appConfirmState.message}
        confirmLabel={appConfirmState.confirmLabel}
        cancelLabel={appConfirmState.cancelLabel}
        onConfirm={() => {
          const { onConfirm } = appConfirmState;
          setAppConfirmState(null);
          onConfirm();
        }}
        onCancel={() => setAppConfirmState(null)}
      />
    )}
    {showPaidSubscribersPanel && <PaidSubscribersPanel onClose={() => setShowPaidSubscribersPanel(false)} />}
    {buildInfoTag}
    {updateBanner}
    </>
  );
}
