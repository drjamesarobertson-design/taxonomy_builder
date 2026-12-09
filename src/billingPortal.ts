// Calls the create-portal-session Edge Function and redirects the browser to the returned Stripe
// Billing Portal URL -- the Stripe-hosted page where an already-paying subscriber can switch
// plans, update their card, or cancel, entirely on Stripe's own infrastructure (see that
// function's own header comment for why this is a separate call from startCheckout).
//
// `targetPlanKey`, when given, is a specific tier the caller already recommended (e.g. a
// size-limit message's "Upgrade to Enterprise") -- passed through so the Edge Function can ask
// Stripe for that tier's own confirm screen directly instead of the plain switch-plan picker.
import { supabase } from './supabaseClient';
import type { PaidPlanKey } from './checkout';

export async function openBillingPortal(targetPlanKey?: PaidPlanKey): Promise<{ error: string | null }> {
  const { data, error } = await supabase.functions.invoke<{ url?: string; error?: string }>(
    'create-portal-session',
    { body: { plan_key: targetPlanKey ?? null } },
  );
  if (error) return { error: error.message };
  if (data?.error) return { error: data.error };
  if (!data?.url) return { error: 'No portal URL was returned.' };
  window.location.href = data.url;
  return { error: null };
}
