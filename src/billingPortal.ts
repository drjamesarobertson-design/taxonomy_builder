// Calls the create-portal-session Edge Function and redirects the browser to the returned Stripe
// Billing Portal URL -- the Stripe-hosted page where an already-paying subscriber can switch
// plans, update their card, or cancel, entirely on Stripe's own infrastructure (see that
// function's own header comment for why this is a separate call from startCheckout).
import { supabase } from './supabaseClient';

export async function openBillingPortal(): Promise<{ error: string | null }> {
  const { data, error } = await supabase.functions.invoke<{ url?: string; error?: string }>(
    'create-portal-session',
  );
  if (error) return { error: error.message };
  if (data?.error) return { error: data.error };
  if (!data?.url) return { error: 'No portal URL was returned.' };
  window.location.href = data.url;
  return { error: null };
}
