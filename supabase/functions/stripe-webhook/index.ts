// Supabase Edge Function: stripe-webhook
//
// The only thing allowed to ever change subscriptions.plan_key, status or
// current_period_end -- verifies every call genuinely came from Stripe (via
// the signing secret below) before touching anything.
//
// Handles three event types:
// - checkout.session.completed (Stage C3 piece (e)) -- the initial purchase:
//   grants the purchased plan_key for the first time.
// - customer.subscription.updated (Stage C4) -- fires on every renewal
//   (successful or failed) and on any other change to the subscription
//   (e.g. a future upgrade/downgrade via Stripe's Billing Portal). Keeps
//   current_period_end and status in step with Stripe's own record, which
//   checkout.session.completed alone cannot do -- that event only ever
//   fires once, at the very first payment, never on later renewals.
// - customer.subscription.deleted (Stage C4) -- the subscription has fully
//   ended (cancelled, or Stripe gave up retrying a failed payment). Drops
//   the account back to the free plan.
//
// No Supabase auth on this endpoint at all -- Stripe calls it directly, with
// no Supabase session to present. "Verify JWT with legacy secret" MUST be
// turned off for this function: a Stripe call carries no Supabase JWT, so
// leaving verification on would make Supabase reject every delivery before
// this code ever runs.
//
// Needs one new secret beyond STRIPE_SECRET_KEY: STRIPE_WEBHOOK_SECRET (the
// "Signing secret" Stripe shows once, the moment the endpoint is registered
// in its dashboard).

import Stripe from 'npm:stripe@17.5.0';
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY')!, {
  httpClient: Stripe.createFetchHttpClient(),
});

const webhookSecret = Deno.env.get('STRIPE_WEBHOOK_SECRET')!;

function adminClient(): SupabaseClient {
  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  return createClient(supabaseUrl, serviceRoleKey);
}

// James's report (2026-12-09), tracked down via Stripe's own webhook delivery log (the actual
// failed event payload): every customer.subscription.updated delivery was returning 500 and
// never actually updating plan_key -- a plan switch via the Billing Portal looked like it worked
// on Stripe's own side (and in create-portal-session's live-Stripe-API checks, e.g.
// buildFlowData/ensureSubscriptionSwitchingEnabled), but this app kept showing the OLD plan
// indefinitely. Root cause: Stripe moved current_period_end off the Subscription object itself
// and onto each of its items (subscription.items.data[0].current_period_end) in a newer API
// version than whatever this Stripe account's webhook events are being serialized with -- this
// account's actual webhook payload has no top-level current_period_end at all. `undefined * 1000`
// is NaN, and `new Date(NaN).toISOString()` throws -- an uncaught exception, hence the 500 and
// Stripe's retries all failing the same way forever. Falls back to the item-level field first,
// then the (possibly still present, depending on API version) subscription-level one, and returns
// null rather than throwing if genuinely neither is present -- callers then skip writing
// current_period_end at all rather than overwriting a known-good value with nonsense.
function resolveCurrentPeriodEnd(subscription: Stripe.Subscription): string | null {
  const loose = subscription as unknown as {
    current_period_end?: number;
    items: { data: Array<{ current_period_end?: number }> };
  };
  const raw = loose.items.data[0]?.current_period_end ?? loose.current_period_end ?? null;
  return raw != null ? new Date(raw * 1000).toISOString() : null;
}

async function handleCheckoutSessionCompleted(session: Stripe.Checkout.Session) {
  const userId = session.metadata?.supabase_user_id;
  const planKey = session.metadata?.plan_key;
  const subscriptionId =
    typeof session.subscription === 'string' ? session.subscription : session.subscription?.id ?? null;
  const customerId = typeof session.customer === 'string' ? session.customer : session.customer?.id ?? null;

  if (!userId || !planKey) {
    // This is a malformed/unexpected session, not a delivery failure -- logged, not thrown, so
    // Stripe doesn't retry the same thing forever.
    console.error('stripe-webhook: checkout.session.completed missing metadata', session.id);
    return;
  }

  let currentPeriodEnd: string | null = null;
  // James found this live (2026-12-03): hardcoding 'active' here left a trialling subscriber
  // briefly (or, if the next event were ever delayed, indefinitely) shown as a renewing
  // customer rather than on a free trial. Stripe's own real, current status is already sitting
  // right here in the same API call that fetches current_period_end -- read it directly rather
  // than guessing, so a trial shows correctly from this very first webhook event, with no
  // reliance on customer.subscription.updated arriving to correct it afterwards.
  let status = 'active';
  if (subscriptionId) {
    const subscription = await stripe.subscriptions.retrieve(subscriptionId);
    currentPeriodEnd = resolveCurrentPeriodEnd(subscription);
    status = subscription.status;
  }

  const { error } = await adminClient()
    .from('subscriptions')
    .update({
      plan_key: planKey,
      stripe_subscription_id: subscriptionId,
      stripe_customer_id: customerId,
      current_period_end: currentPeriodEnd,
      status,
      last_reminder_stage: null,
    })
    .eq('user_id', userId);

  if (error) throw new Error(`Failed to update subscriptions row: ${error.message}`);
}

// James found this live (2026-12-03): switching plans through the Stripe Billing Portal
// modifies the existing subscription in place but does NOT update its custom `metadata` --
// so `subscription.metadata.plan_key` keeps reading whatever plan it was first purchased as,
// even after the Portal moves it to a different price. Deriving the plan from the
// subscription's actual current Stripe Price instead is correct regardless of how the
// subscription got there (our own Checkout, the Portal, or a dashboard edit).
async function resolvePlanKeyFromPrice(client: SupabaseClient, subscription: Stripe.Subscription): Promise<string | null> {
  const priceId = subscription.items.data[0]?.price?.id ?? null;
  if (!priceId) return null;
  const { data } = await client
    .from('subscription_plans')
    .select('plan_key')
    .or(`stripe_price_id_monthly.eq.${priceId},stripe_price_id_annual.eq.${priceId}`)
    .maybeSingle();
  return (data?.plan_key as string | undefined) ?? null;
}

// James found this live (2026-12-03, sandbox): while testing, several stale duplicate
// subscriptions existed for one account at once (since fixed at the source -- see
// create-checkout-session's own guard against starting a second Checkout while one is already
// live). Cancelling those old duplicates fired this same event for each of them, and because
// the row was matched only by user_id, the LAST deletion to arrive reset the account's plan
// back to Free even though a different, still-live subscription was the real current one.
//
// Only an ENDING subscription (already cancelled/unpaid) can be "stale" relative to a
// different one already on record -- a LIVE incoming subscription (active/trialing/past_due)
// is always trusted as the account's current one, even if it doesn't match what's on record
// yet. That's the normal case for a brand new subscription, and it's also how an account
// recovers if an earlier event was ever missed or misapplied (e.g. replaying this account's
// own Advanced-trial event after this fix was deployed, to correct the Free/Advanced mixup
// the bug above caused): the live event simply becomes the new, correctly-recorded current one.
const ENDING_STATUSES = new Set(['canceled', 'incomplete_expired', 'unpaid']);

async function isStaleEvent(
  client: SupabaseClient,
  matchColumn: string,
  matchValue: string,
  subscription: Stripe.Subscription,
): Promise<boolean> {
  if (!ENDING_STATUSES.has(subscription.status)) return false;
  const { data: existing } = await client
    .from('subscriptions')
    .select('stripe_subscription_id')
    .eq(matchColumn, matchValue)
    .maybeSingle();
  return Boolean(existing?.stripe_subscription_id) && existing!.stripe_subscription_id !== subscription.id;
}

async function handleSubscriptionUpdated(subscription: Stripe.Subscription) {
  const userId = subscription.metadata?.supabase_user_id;
  const currentPeriodEnd = resolveCurrentPeriodEnd(subscription);

  const client = adminClient();

  // Match by user_id from metadata when present (the normal case -- every subscription this
  // app creates carries it, set in create-checkout-session's subscription_data.metadata).
  // Falls back to matching by stripe_subscription_id for the rare case metadata is missing
  // (e.g. a subscription created directly in Stripe's dashboard, bypassing our Checkout flow).
  const matchColumn = userId ? 'user_id' : 'stripe_subscription_id';
  const matchValue = userId ?? subscription.id;
  if (!userId) {
    console.error('stripe-webhook: customer.subscription.updated missing supabase_user_id metadata', subscription.id);
  }

  if (await isStaleEvent(client, matchColumn, matchValue, subscription)) {
    console.log(`stripe-webhook: ignoring stale subscription.updated for ${subscription.id}`);
    return;
  }

  const { data: existing } = await client
    .from('subscriptions')
    .select('current_period_end')
    .eq(matchColumn, matchValue)
    .maybeSingle();

  // A later period end than what's already on record means a renewal payment just succeeded --
  // reset the reminder trail so the next cycle's reminders start fresh. Any other change (a
  // failed-payment status flip, a dashboard edit) leaves the trail as-is. currentPeriodEnd can be
  // null if this event's Subscription genuinely carried neither field (see resolveCurrentPeriodEnd)
  // -- never treated as a renewal in that case, and never written over a known-good value below.
  const isRenewal =
    currentPeriodEnd != null && (!existing?.current_period_end || new Date(currentPeriodEnd) > new Date(existing.current_period_end));

  const planKey = await resolvePlanKeyFromPrice(client, subscription);

  const update: Record<string, unknown> = {
    status: subscription.status,
    stripe_subscription_id: subscription.id,
  };
  if (currentPeriodEnd != null) update.current_period_end = currentPeriodEnd;
  if (planKey) update.plan_key = planKey;
  if (isRenewal) update.last_reminder_stage = null;

  const { error } = await client.from('subscriptions').update(update).eq(matchColumn, matchValue);
  if (error) throw new Error(`Failed to update subscriptions row: ${error.message}`);
}

async function handleSubscriptionDeleted(subscription: Stripe.Subscription) {
  const userId = subscription.metadata?.supabase_user_id;
  const client = adminClient();

  const matchColumn = userId ? 'user_id' : 'stripe_subscription_id';
  const matchValue = userId ?? subscription.id;
  if (!userId) {
    console.error('stripe-webhook: customer.subscription.deleted missing supabase_user_id metadata', subscription.id);
  }

  if (await isStaleEvent(client, matchColumn, matchValue, subscription)) {
    console.log(`stripe-webhook: ignoring stale subscription.deleted for ${subscription.id}`);
    return;
  }

  const { error } = await client
    .from('subscriptions')
    .update({
      plan_key: 'free',
      status: 'canceled',
      current_period_end: null,
      last_reminder_stage: null,
    })
    .eq(matchColumn, matchValue);

  if (error) throw new Error(`Failed to update subscriptions row: ${error.message}`);
}

Deno.serve(async (req) => {
  const signature = req.headers.get('Stripe-Signature');
  const body = await req.text();

  let event: Stripe.Event;
  try {
    if (!signature) throw new Error('Missing Stripe-Signature header.');
    // constructEventAsync (not constructEvent) -- Deno has no Node-style sync crypto,
    // and Stripe's SDK provides this async form specifically for edge runtimes.
    event = await stripe.webhooks.constructEventAsync(body, signature, webhookSecret);
  } catch (err) {
    console.error('stripe-webhook signature verification failed:', err);
    const message = err instanceof Error ? err.message : String(err);
    return new Response(`Webhook signature verification failed: ${message}`, { status: 400 });
  }

  try {
    switch (event.type) {
      case 'checkout.session.completed':
        await handleCheckoutSessionCompleted(event.data.object as Stripe.Checkout.Session);
        break;
      case 'customer.subscription.updated':
        await handleSubscriptionUpdated(event.data.object as Stripe.Subscription);
        break;
      case 'customer.subscription.deleted':
        await handleSubscriptionDeleted(event.data.object as Stripe.Subscription);
        break;
    }
    return new Response('ok', { status: 200 });
  } catch (err) {
    console.error('stripe-webhook error:', err);
    return new Response('Internal error', { status: 500 });
  }
});
