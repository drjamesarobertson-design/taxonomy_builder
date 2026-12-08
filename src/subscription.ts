// Stage D1: the signed-in user's current plan and the live numeric/feature limits that plan
// carries (supabase/0010_create_subscription_plans.sql + 0011_create_subscriptions.sql) --
// fetched once per sign-in by App.tsx, so every later piece of tier enforcement (caps, workflow-
// type gates, the expired-subscription block) can just read the result rather than each querying
// Supabase itself.
//
// A null limit means unlimited; 0 means not allowed at all -- see 0010's own header comment.
import { supabase } from './supabaseClient';
import { MAX_LEVELS } from './types';
import type { WorkflowLevel } from './types';

export type PlanKey = 'free' | 'basic' | 'advanced' | 'enterprise' | 'beta';

export interface PlanLimits {
  planKey: PlanKey;
  displayName: string;
  status: string;
  currentPeriodEnd: string | null;
  maxCodeColumns: number | null;
  maxRows: number | null;
  maxLibraryEntries: number | null;
  maxLockedTaxonomies: number | null;
  /** Stage D5b: running count of this account's currently-locked taxonomies (supabase/0014),
   * kept in step by the app calling adjustLockedTaxonomyCount() on every real Lock/Unlock. */
  lockedTaxonomyCount: number;
  auditAllowed: boolean;
  chartOfAccountsWizardAllowed: boolean;
  functionMasterAllowed: boolean;
  locationMasterAllowed: boolean;
  divisionMasterAllowed: boolean;
  foldersLocalDriveAllowed: boolean;
  foldersOutlookAllowed: boolean;
  glAnalyserImportAllowed: boolean;
  glBuilderExportAllowed: boolean;
}

interface SubscriptionRow {
  plan_key: PlanKey;
  status: string;
  current_period_end: string | null;
  locked_taxonomy_count: number;
}

interface PlanRow {
  plan_key: PlanKey;
  display_name: string;
  max_code_columns: number | null;
  max_rows: number | null;
  max_library_entries: number | null;
  max_locked_taxonomies: number | null;
  audit_allowed: boolean;
  chart_of_accounts_wizard_allowed: boolean;
  function_master_allowed: boolean;
  location_master_allowed: boolean;
  division_master_allowed: boolean;
  folders_local_drive_allowed: boolean;
  folders_outlook_allowed: boolean;
  gl_analyser_import_allowed: boolean;
  gl_builder_export_allowed: boolean;
}

/** Returns null if signed out, or if either row can't be read (logged, not thrown -- a plan-
 * limits fetch failing should never itself block someone from using the app; callers treat a
 * null result the same as "no limits known yet", i.e. don't gate anything until this resolves). */
export async function fetchPlanLimits(): Promise<PlanLimits | null> {
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();
  if (userError || !user) return null;

  const { data: subscription, error: subError } = await supabase
    .from('subscriptions')
    .select('plan_key, status, current_period_end, locked_taxonomy_count')
    .eq('user_id', user.id)
    .single();
  if (subError || !subscription) {
    console.error('fetchPlanLimits: failed to read subscriptions row', subError);
    return null;
  }
  const sub = subscription as SubscriptionRow;

  const { data: plan, error: planError } = await supabase
    .from('subscription_plans')
    .select('*')
    .eq('plan_key', sub.plan_key)
    .single();
  if (planError || !plan) {
    console.error('fetchPlanLimits: failed to read subscription_plans row', planError);
    return null;
  }
  const row = plan as PlanRow;

  return {
    planKey: sub.plan_key,
    displayName: row.display_name,
    status: sub.status,
    currentPeriodEnd: sub.current_period_end,
    maxCodeColumns: row.max_code_columns,
    maxRows: row.max_rows,
    maxLibraryEntries: row.max_library_entries,
    maxLockedTaxonomies: row.max_locked_taxonomies,
    lockedTaxonomyCount: sub.locked_taxonomy_count,
    auditAllowed: row.audit_allowed,
    chartOfAccountsWizardAllowed: row.chart_of_accounts_wizard_allowed,
    functionMasterAllowed: row.function_master_allowed,
    locationMasterAllowed: row.location_master_allowed,
    divisionMasterAllowed: row.division_master_allowed,
    foldersLocalDriveAllowed: row.folders_local_drive_allowed,
    foldersOutlookAllowed: row.folders_outlook_allowed,
    glAnalyserImportAllowed: row.gl_analyser_import_allowed,
    glBuilderExportAllowed: row.gl_builder_export_allowed,
  };
}

export interface PlanSizeLimits {
  planKey: PlanKey;
  displayName: string;
  maxCodeColumns: number | null;
  maxRows: number | null;
}

// Every paid-or-free tier's column/row ceiling, cheapest first -- not the signed-in user's own
// plan (fetchPlanLimits above), every tier that exists, so a size-blocked CSV import (App.tsx)
// can name the specific tier that would actually fit the file instead of a vague "upgrade your
// plan". 'beta' is excluded: not a real purchasable tier, nothing to recommend upgrading to.
// James's ask: a size-based block (an over-cap CSV import, or an oversized Library sample) should
// say exactly which plan would cover it, not force the user to go compare the pricing page
// themselves -- fetched once at sign-in (App.tsx) since this data changes rarely, alongside the
// user's own fetchPlanLimits call.
const UPGRADEABLE_TIER_ORDER: PlanKey[] = ['free', 'basic', 'advanced', 'enterprise'];

export async function fetchAllPlanTierLimits(): Promise<PlanSizeLimits[] | null> {
  const { data, error } = await supabase.from('subscription_plans').select('plan_key, display_name, max_code_columns, max_rows');
  if (error || !data) {
    console.error('fetchAllPlanTierLimits failed:', error);
    return null;
  }
  const rows = data as Pick<PlanRow, 'plan_key' | 'display_name' | 'max_code_columns' | 'max_rows'>[];
  return UPGRADEABLE_TIER_ORDER.map((key) => rows.find((r) => r.plan_key === key))
    .filter((r): r is NonNullable<typeof r> => r !== undefined)
    .map((r) => ({
      planKey: r.plan_key,
      displayName: r.display_name,
      maxCodeColumns: r.max_code_columns,
      maxRows: r.max_rows,
    }));
}

// The cheapest tier (in UPGRADEABLE_TIER_ORDER) whose own column/row ceiling actually fits this
// many levels/rows -- null maxRows means unlimited (same convention as PlanLimits.maxRows
// throughout this file). Returns null only if no listed tier fits (fetch failed, or -- in
// practice never, since every CSV this is even checked against has already passed the app's own
// absolute MAX_LEVELS ceiling, which Enterprise's own max_code_columns always meets or exceeds).
export function cheapestTierFor(tiers: PlanSizeLimits[] | null, numLevels: number, numRows: number): PlanSizeLimits | null {
  if (!tiers) return null;
  return tiers.find((t) => (t.maxCodeColumns == null || numLevels <= t.maxCodeColumns) && (t.maxRows == null || numRows <= t.maxRows)) ?? null;
}

/** Stage D5b: adjusts the signed-in user's own locked_taxonomy_count by delta (+1 on a real Lock,
 * -1 on Unlock -- never on Lock Taxonomy's own "Lock updates" re-sweep, and never on Stage D5a's
 * unrelated read-only-over-limit Library samples). Calls the narrow supabase/0014 RPC rather than
 * writing the subscriptions row directly -- ordinary accounts still have zero UPDATE grant on
 * that table. Returns the new count on success, or null if the call failed (logged, not thrown --
 * a failed count update should never itself block the Lock/Unlock the user actually asked for). */
export async function adjustLockedTaxonomyCount(delta: number): Promise<number | null> {
  const { data, error } = await supabase.rpc('adjust_locked_taxonomy_count', { delta });
  if (error) {
    console.error('adjustLockedTaxonomyCount failed:', error);
    return null;
  }
  return data as number;
}

/** A paid plan (status 'active') whose current_period_end has passed with no renewal recorded
 * yet -- James's "no grace-period access" rule (MASTER_BRIEFING.md §4): this is checked against
 * wall-clock time directly, independent of whatever Stripe's own retry/dunning process is doing,
 * so the block takes effect the moment the period ends rather than waiting on a webhook that may
 * lag by hours or days. Free/beta accounts have no current_period_end and can never be expired. */
export function isExpired(limits: PlanLimits | null): boolean {
  if (!limits || !limits.currentPeriodEnd) return false;
  if (limits.planKey === 'free' || limits.planKey === 'beta') return false;
  return new Date(limits.currentPeriodEnd).getTime() <= Date.now();
}

/** Stage D3: the real column/level ceiling for the signed-in user right now -- the smaller of
 * the app's own absolute MAX_LEVELS and their plan's max_code_columns (null/not-yet-loaded both
 * mean "no plan limit known," so this falls back to the app's own ceiling exactly as it worked
 * before Stage D existed, never a stricter default no one asked for). */
export function effectiveMaxLevels(limits: PlanLimits | null): number {
  if (!limits || limits.maxCodeColumns == null) return MAX_LEVELS;
  return Math.min(MAX_LEVELS, limits.maxCodeColumns);
}

/** Stage D3: the real row ceiling for the signed-in user right now, or null for unlimited (no
 * app-wide absolute row cap exists, unlike MAX_LEVELS, so a missing/unloaded plan limit means
 * genuinely no cap -- matching how this app behaved before Stage D existed). */
export function effectiveMaxRows(limits: PlanLimits | null): number | null {
  if (!limits) return null;
  return limits.maxRows;
}

/** Stage D4: whether the signed-in user's plan allows starting a new taxonomy at this
 * WorkflowLevel -- the pricing table's "Chart of Accounts Wizard" / "Function Master" /
 * "Location Master / Division Master" rows, each gating the matching Cubic Business Model
 * starting point in WorkflowMenu. Every other level (Simple Taxonomy, Advanced Complexity, Item /
 * Product Master, etc.) is a generic complexity starting point, not a specific business-object
 * type, and stays available to every tier -- nothing in the pricing table gates those. Limits not
 * yet loaded means "don't know yet," never a premature block -- same rule as every other gate
 * here. */
export function workflowLevelAllowed(level: WorkflowLevel, limits: PlanLimits | null): boolean {
  if (!limits) return true;
  switch (level) {
    case 'Chart of Accounts':
      return limits.chartOfAccountsWizardAllowed;
    case 'Function':
      return limits.functionMasterAllowed;
    case 'Location':
      return limits.locationMasterAllowed;
    case 'Division':
      return limits.divisionMasterAllowed;
    default:
      return true;
  }
}
