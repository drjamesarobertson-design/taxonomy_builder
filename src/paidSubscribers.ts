// James's ask (Stage E, MASTER_BRIEFING.md §4): a supervisor-only view of every subscriber
// currently on a paid plan -- reuses signups.ts's exact list+CSV pattern, just joined against
// subscriptions/subscription_plans instead of profiles alone. "Paid" is read from the live
// subscription_plans data (monthly_price_gbp or annual_price_gbp > 0), never a hardcoded plan-key
// list -- Free and Beta Tester are both £0 and correctly fall out of this on their own, and a
// future tier needs no code change here to be included or excluded.
//
// Fetches subscriptions, subscription_plans and profiles as three separate queries and joins them
// client-side, same precedent as subscription.ts's own fetchPlanLimits (two queries, joined in
// JS) -- avoids relying on PostgREST's relationship-embedding working for tables that were never
// explicitly linked by a declared foreign key (profiles.id is a convention, not an FK to
// auth.users here).

import { supabase } from './supabaseClient';
import { saveExportFile } from './exportFolder';
import type { PlanKey } from './subscription';

export interface PaidSubscriberRecord {
  id: string;
  email: string | null;
  fullName: string | null;
  companyName: string | null;
  mobileNumber: string | null;
  planKey: PlanKey;
  planDisplayName: string;
  billingPeriod: string | null;
  status: string;
  currentPeriodEnd: string | null;
  /** subscriptions.updated_at -- the last time this row changed plan/status. There's no separate
   * "became paid at" timestamp, so this is the best available stand-in: for a currently-paid
   * account, it's almost always the moment the Stripe webhook applied the upgrade. */
  updatedAt: string;
}

interface SubscriptionRow {
  user_id: string;
  plan_key: PlanKey;
  billing_period: string | null;
  status: string;
  current_period_end: string | null;
  updated_at: string;
}

interface PlanRow {
  plan_key: PlanKey;
  display_name: string;
  monthly_price_gbp: number;
  annual_price_gbp: number;
}

interface ProfileRow {
  id: string;
  email: string | null;
  full_name: string | null;
  company_name: string | null;
  mobile_number: string | null;
}

export async function listPaidSubscribers(): Promise<PaidSubscriberRecord[]> {
  const [{ data: subRows, error: subError }, { data: planRows, error: planError }, { data: profileRows, error: profileError }] =
    await Promise.all([
      supabase.from('subscriptions').select('user_id, plan_key, billing_period, status, current_period_end, updated_at'),
      supabase.from('subscription_plans').select('plan_key, display_name, monthly_price_gbp, annual_price_gbp'),
      supabase.from('profiles').select('id, email, full_name, company_name, mobile_number'),
    ]);
  if (subError) throw new Error(subError.message);
  if (planError) throw new Error(planError.message);
  if (profileError) throw new Error(profileError.message);

  const plansByKey = new Map<string, PlanRow>((planRows ?? []).map((p) => [p.plan_key, p as PlanRow]));
  const profilesById = new Map<string, ProfileRow>((profileRows ?? []).map((p) => [p.id, p as ProfileRow]));

  const paid = (subRows ?? [])
    .map((row) => row as SubscriptionRow)
    .filter((row) => row.status === 'active')
    .filter((row) => {
      const plan = plansByKey.get(row.plan_key);
      return !!plan && (plan.monthly_price_gbp > 0 || plan.annual_price_gbp > 0);
    });

  return paid
    .map((row) => {
      const plan = plansByKey.get(row.plan_key);
      const profile = profilesById.get(row.user_id);
      return {
        id: row.user_id,
        email: profile?.email ?? null,
        fullName: profile?.full_name ?? null,
        companyName: profile?.company_name ?? null,
        mobileNumber: profile?.mobile_number ?? null,
        planKey: row.plan_key,
        planDisplayName: plan?.display_name ?? row.plan_key,
        billingPeriod: row.billing_period,
        status: row.status,
        currentPeriodEnd: row.current_period_end,
        updatedAt: row.updated_at,
      };
    })
    .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
}

function csvEscape(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export async function exportPaidSubscribersToCsv(subscribers: PaidSubscriberRecord[]): Promise<void> {
  const header = ['Name', 'Email', 'Company', 'Mobile', 'Plan', 'Billing Period', 'Status', 'Renews/Expires', 'Plan Updated'];
  const rows = subscribers.map((s) => [
    s.fullName ?? '',
    s.email ?? '',
    s.companyName ?? '',
    s.mobileNumber ?? '',
    s.planDisplayName,
    s.billingPeriod ?? '',
    s.status,
    s.currentPeriodEnd ? new Date(s.currentPeriodEnd).toLocaleString() : '',
    new Date(s.updatedAt).toLocaleString(),
  ]);
  const csv = [header, ...rows].map((r) => r.map((v) => csvEscape(v)).join(',')).join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv' });
  await saveExportFile(blob, `taxonomy-builder-paid-subscribers-${new Date().toISOString().slice(0, 10)}.csv`);
}
