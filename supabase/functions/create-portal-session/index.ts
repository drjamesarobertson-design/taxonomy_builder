// Supabase Edge Function: create-portal-session
//
// Called by the app's "Manage Subscription" button (the new Account page, see src/AccountPage.tsx)
// for a signed-in user who is already on a paid plan. Creates a Stripe Billing Portal session for
// their existing Stripe Customer and returns its URL for the frontend to redirect the browser to --
// the portal itself is entirely Stripe-hosted: switching between plans, updating the card on file,
// and cancelling all happen there, not in this app. Deliberately separate from
// create-checkout-session: that one starts a brand new subscription (right for a Free-tier user's
// first purchase), whereas creating a second Checkout Session for a customer who already has an
// active subscription would create a SECOND, separate subscription in Stripe rather than modifying
// the existing one -- exactly the kind of thing the Portal exists to do correctly instead.
//
// Deploy: Supabase Dashboard -> Edge Functions -> deploy a new function named
// "create-portal-session" -> paste this file's contents -> deploy.
//
// Needs no new secrets -- reuses the same STRIPE_SECRET_KEY already configured for
// create-checkout-session, and the same SUPABASE_URL/SUPABASE_SERVICE_ROLE_KEY/SUPABASE_ANON_KEY
// auto-injected into every Edge Function.
//
// Also needs the Customer Portal itself turned on in Stripe (Settings -> Billing -> Customer
// portal) -- this call fails with a clear Stripe error until that's configured there at least
// once; it's a one-time dashboard setup step, not something this function can do for you.

import { createClient } from 'npm:@supabase/supabase-js@2';
import Stripe from 'npm:stripe@17.5.0';

const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY')!, {
  httpClient: Stripe.createFetchHttpClient(),
});

const APP_URL = 'https://drjamesarobertson-design.github.io/taxonomy_builder/';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return jsonResponse({ error: 'Not signed in.' }, 401);

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? Deno.env.get('SUPABASE_PUBLISHABLE_KEY')!;
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const {
      data: { user },
      error: userError,
    } = await userClient.auth.getUser();
    if (userError || !user) return jsonResponse({ error: 'Not signed in.' }, 401);

    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    const { data: subscription, error: subError } = await adminClient
      .from('subscriptions')
      .select('stripe_customer_id')
      .eq('user_id', user.id)
      .single();
    if (subError || !subscription) {
      return jsonResponse({ error: 'No subscription record for this account.' }, 500);
    }

    const customerId = subscription.stripe_customer_id as string | null;
    if (!customerId) {
      return jsonResponse(
        { error: 'No billing account yet -- upgrade to a paid plan first, then Manage Subscription will work.' },
        400,
      );
    }

    const portalSession = await stripe.billingPortal.sessions.create({
      customer: customerId,
      return_url: APP_URL,
    });

    return jsonResponse({ url: portalSession.url });
  } catch (err) {
    console.error('create-portal-session error:', err);
    return jsonResponse({ error: 'Something went wrong opening the subscription manager. Please try again.' }, 500);
  }
});
