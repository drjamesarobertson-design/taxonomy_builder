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
//
// James's report (2026-12-08): with the portal turned on, its Dashboard page gave him no way to
// find or edit the "customers can switch plans" setting (no edit control next to the "Default"
// configuration, just Create/Rename) -- apparently moved or hidden in the current Dashboard UI.
// Rather than keep hunting for a click-path that may not be there, ensureSubscriptionSwitching
// below sets it directly through the Stripe API every time someone opens the portal: it looks up
// which paid plans actually have a Stripe Price configured (subscription_plans table, same source
// create-checkout-session reads), resolves each Price's Product, and updates the account's default
// portal configuration so a subscriber can switch to any of them from the portal. Self-healing by
// design -- if James later adds a new tier's Price ID, or Stripe resets the configuration, the next
// person to open the portal fixes it again with no further dashboard hunting needed. Failures here
// are logged and swallowed, never block opening the portal -- cancelling and updating the card on
// file still matter even if the switch-plans list couldn't be refreshed this time.
//
// James's follow-up, once the above was confirmed working: the switch-plan option only showed up
// after an extra click through from the portal's own Overview page into the subscription's own
// detail view ("very obscure") -- our "Manage Subscription" button should land there directly.
// Stripe's flow_data lets a portal session open straight onto a specific flow instead of Overview;
// passed below whenever this account's own Stripe subscription ID is on file (every paid account
// should have one, via the webhook -- see supabase/0011_create_subscriptions.sql), falling back to
// the plain Overview-first behaviour on the (should-never-happen) chance it's missing.
//
// James's next follow-up (2026-12-09): "Is it possible to access that screen with the appropriate
// upgrade panel in focus?" -- i.e. when the caller already named one specific recommended tier
// (a size-limit message's own "Upgrade to Enterprise..."), land straight on THAT tier's own confirm
// screen, not the plain 3-way picker the subscriber then has to read again themselves. The request
// body may carry an optional plan_key (src/billingPortal.ts -> src/AccountPage.tsx's own
// targetPlanKey, set only when App.tsx's upgradeLink was given a specific recommended tier);
// buildFlowData resolves it to Stripe's `subscription_update_confirm` flow, which needs the
// *current* subscription item's ID (fetched fresh from Stripe, not stored anywhere of ours) paired
// with the *target* Price ID. Falls back to the plain switch-plan picker (subscription_update) on
// any failure to resolve that, or when no plan_key was given at all -- same as before this change.

import { createClient } from 'npm:@supabase/supabase-js@2';
import Stripe from 'npm:stripe@17.5.0';

const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY')!, {
  httpClient: Stripe.createFetchHttpClient(),
});

const PAID_PLAN_KEYS = ['basic', 'advanced', 'enterprise'];

async function buildFlowData(
  adminClient: ReturnType<typeof createClient>,
  subscriptionId: string,
  requestedPlanKey: string | null,
) {
  if (requestedPlanKey && PAID_PLAN_KEYS.includes(requestedPlanKey)) {
    try {
      const { data: plan } = await adminClient
        .from('subscription_plans')
        .select('stripe_price_id_monthly')
        .eq('plan_key', requestedPlanKey)
        .single();
      const targetPriceId = plan?.stripe_price_id_monthly as string | undefined;
      if (targetPriceId) {
        const sub = await stripe.subscriptions.retrieve(subscriptionId);
        const currentItem = sub.items.data[0];
        if (currentItem && currentItem.price.id !== targetPriceId) {
          return {
            type: 'subscription_update_confirm',
            subscription_update_confirm: {
              subscription: subscriptionId,
              items: [{ id: currentItem.id, price: targetPriceId, quantity: currentItem.quantity ?? 1 }],
            },
          };
        }
      }
    } catch (err) {
      console.error('buildFlowData subscription_update_confirm error:', err);
    }
  }
  return {
    type: 'subscription_update',
    subscription_update: { subscription: subscriptionId },
  };
}

async function ensureSubscriptionSwitchingEnabled(
  adminClient: ReturnType<typeof createClient>,
): Promise<void> {
  const { data: plans, error } = await adminClient
    .from('subscription_plans')
    .select('plan_key, stripe_price_id_monthly')
    .in('plan_key', PAID_PLAN_KEYS);
  if (error || !plans) return;

  const priceIds = plans.map((p) => p.stripe_price_id_monthly as string | null).filter((id): id is string => !!id);
  if (priceIds.length === 0) return;

  const products: { product: string; prices: string[] }[] = [];
  for (const priceId of priceIds) {
    const price = await stripe.prices.retrieve(priceId);
    const productId = typeof price.product === 'string' ? price.product : price.product.id;
    products.push({ product: productId, prices: [priceId] });
  }

  const configs = await stripe.billingPortal.configurations.list({ limit: 100 });
  const defaultConfig = configs.data.find((c) => c.is_default) ?? configs.data[0];
  if (!defaultConfig) return;

  await stripe.billingPortal.configurations.update(defaultConfig.id, {
    features: {
      subscription_update: {
        enabled: true,
        default_allowed_updates: ['price'],
        proration_behavior: 'create_prorations',
        products,
      },
    },
  });
}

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
    const body = await req.json().catch(() => ({}));
    const requestedPlanKey = typeof body?.plan_key === 'string' ? body.plan_key : null;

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
      .select('stripe_customer_id, stripe_subscription_id')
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
    const subscriptionId = subscription.stripe_subscription_id as string | null;

    try {
      await ensureSubscriptionSwitchingEnabled(adminClient);
    } catch (ensureErr) {
      console.error('ensureSubscriptionSwitchingEnabled error:', ensureErr);
    }

    const flowData = subscriptionId ? await buildFlowData(adminClient, subscriptionId, requestedPlanKey) : undefined;

    const portalSession = await stripe.billingPortal.sessions.create({
      customer: customerId,
      return_url: APP_URL,
      ...(flowData ? { flow_data: flowData } : {}),
    });

    return jsonResponse({ url: portalSession.url });
  } catch (err) {
    console.error('create-portal-session error:', err);
    return jsonResponse({ error: 'Something went wrong opening the subscription manager. Please try again.' }, 500);
  }
});
