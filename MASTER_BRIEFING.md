# Taxonomy Builder — Master Briefing

*Version: v 1.29*

*A one-stop orientation document: what this is, what it does today, where the
business stands, and what's still outstanding. Written for James (or anyone
he shares this with) rather than as an engineering log — for the detailed,
round-by-round build history, see `PROGRESS.md`; for the original functional
specification, see `CLAUDE.md`.*

*Last updated: 2026-12-10 — a long working session (2026-12-08 through
2026-12-10) covering a critical billing bug fix and a full CSV-import
overhaul, both driven directly against James's own real taxonomy files.*

**Critical fix: plan switches via the Stripe Billing Portal were silently
not taking effect.** Root-caused together with James from a real failed
webhook delivery payload he pulled from Stripe's own dashboard: Stripe's
account had moved `current_period_end` off the `Subscription` object onto
each subscription item, in a newer API version than the webhook code
expected — so every `customer.subscription.updated` event threw and
produced a silent 500, forever, with no visible symptom beyond "nothing
happens when I switch plans." Fixed with a defensive fallback that reads
the item-level field first, falls back to the subscription-level one, and
never throws. James redeployed the function by hand and confirmed live:
"The account level updates instantly, much better." Also shipped in this
stretch: a clickable "upgrade" link on every plan-limit message, the
Billing Portal opening straight onto a specific recommended tier's own
confirm screen when one plan size clearly fits, a standing "Plan: X"
toolbar badge, and "Log Out" moved to the very end of the toolbar.

**CSV import — a full working-through of real-world messiness, three of
James's own source files, many rounds of direct feedback.** The headline
items: a "fill to end" sentinel-row exemption for rows like "END OF
INCOME" (repeated filler-letter codes, e.g. `z,z,z,...`), refined twice
against real examples until it was keyed purely on the code's own shape
rather than the description's case/wording, which varied too much across
James's real files to rely on; a real whole-row-wipe bug fixed, and the
"keep the description's level" resolve choice now pads trailing codes
with the taxonomy's own padding character rather than blanking them; a
parser bug where one anomalous row (a single missing comma) threw off
column detection for the WHOLE file, fixed with a safer absolute-count
blank-spacer check; invalid code characters are now flagged per row and
auto-fixed when they're pure overhang, instead of hard-blocking the
entire import (an earlier hard-block attempt was explicitly rejected by
James once he saw it live: "I need the functionality that you had
working so well a few minutes ago"); the Import Issues step-through panel
now stays in place after a resolve, re-centers on the worksheet instead
of risking landing off-screen on a huge file, offers a one-click bulk
"clear these flags" prompt after "Apply to every row with the same
issue" (instead of closing outright and stranding fixed rows still
flagged), and shows a plain "Processing complete" once nothing is left
to review; "Delete Column" no longer refuses to delete a column that's
genuinely unused but padded with the configured padding character rather
than a literal blank, and now shows (and lets the user step through)
exactly which rows would lose real data if deleted anyway; Ctrl+Up/Down
in a completely empty description column now lands on the top/bottom row
instead of appearing to do nothing; the codeless "Multi-Column
Description Table Without Code" import now handles a trailing suffix
column, and the normal "ERP Doctor Delimited Format" import now ALSO
handles a file whose code columns were cleared in place, handing back
real blank code columns to recode rather than losing them; Auto Code now
codes any "END OF X" row (any taxonomy) as all "z"s, a fixed sentinel
rather than a real sibling to gap-code; and a Library name collision with
a starred Starter Sample now says so directly instead of reading as an
ordinary same-name clash. Every fix was verified live against James's own
real files (not just unit-level) before shipping. Full engineering detail
in `PROGRESS.md`'s new entry for PRs #339–#360.

**Also discussed, not yet actioned:** James asked, as a separate line of
thinking, whether an AI-led "software QA lead" audit of the whole
codebase against world-class commercial standards would be worthwhile —
agreed it would be, but as a *fresh, context-free* review (a new subagent
session with no memory of why any given decision was made, closer to a
genuine outside auditor's eyes) rather than this same session reviewing
its own work. James deliberately wants this run LATER, after a further
round of his own refinements and a detailed end-to-end manual test pass
of his own — specifically so the audit isn't immediately re-litigating
things already found and fixed. A ready-to-use prompt for that future
session was written and handed to James directly in chat (not committed
to the repo, since it's his to run whenever he's ready).

*Last updated (previous entry): 2026-12-07 (later the same day) — **The real Taxonomy
Builder landing page is live**, alongside the pricing page, at a URL on
`the-erp-doctor.com` (slug `taxonomy-builder-landing`) — a second
standalone, self-contained WordPress "Custom HTML" block page, same
pattern as the pricing page, built from the 7-panel-plus-feature-list
content James and Claude worked through together earlier in the day
(real screenshots of the actual app, real reused diagrams from James's
own published books, two real case-study quotes with attribution,
James's own tracked-change edits applied round by round). Images are
referenced from the WordPress Media Library (James uploaded 9 files)
rather than embedded as base64, since the embedded version was too
large (~2.2MB) to paste as text the way James needs to work with
HTML — this keeps the pattern consistent with the pricing page (small,
plain-text, paste-and-save).

**Also not yet reflected anywhere in this file until now** — five PRs
shipped earlier the same day, between the v1.27 entry below and the
landing-page work above: **PR #330**, mobile-number input now strips
every non-digit character except a leading `+` live on every keystroke
(`sanitizeMobileNumber()`), after James hit a literal "/" typo that the
old regex rejected with a cryptic error; **PR #331**, an expired
email-confirmation link (`#error=access_denied&error_code=otp_expired`)
is now detected and offered a "Resend confirmation email" button,
instead of leaving the user stuck on a bare "Email not confirmed"
error; **PR #332**, the most substantial of the five — James caught,
through his own live testing, that every pricing-page button granted
a plain Free account regardless of which tier's "Start Free Trial" was
clicked, and that a returning paid customer could trigger a second
30-day trial. Both are fixed: the pricing buttons now pass
`?plan=basic/advanced/enterprise` through signup, through the
email-confirmation round trip, and into an auto-checkout effect that
fires once per sign-in for that exact plan; and `create-checkout-session`
now checks Stripe's full subscription history and only grants
`trial_period_days: 30` to a customer who has never had one before —
this same PR also expanded the renewal-reminder cadence from 5 stages
to 9 (30d/7d/3d/1d/expired/+1d/+2d/+7d/+30d followups), per James's
direct instruction; **PR #333** and **#334**, the landing-menu
description text (illegible on white cards after an earlier fix meant
only for one dark-background link) was split into two separate CSS
classes for the two contexts, then darkened further to pure black at
James's follow-up request. All five are live and confirmed.

**One correction to the record**: the "21-day money-back guarantee"
that v1.27 (below) describes as live on the pricing page has been
**removed from both pages, with James's explicit confirmation** ("21
day money back can stay removed – the page is correct without it").
It turned out to be more complicated than a simple fabrication-vs-fact
question: Claude first caught and stripped it from a landing-page
content draft believing it had invented the figure without basis, then
later found it was in fact recorded in this very file (§4) as a genuine
decision from 2026-11-24 — so flagged the discrepancy back to James
directly rather than silently guessing either way. James's answer: it
can stay removed. §4's pricing table below is corrected to match. No
Stripe mechanism was ever built for it either way (it was always going
to be a manual, personally-issued refund, same as the "When available"
GL Analyser/Builder rows are marketing commitments rather than coded
features) — so removing it is a wording-only change, nothing to touch
in Stripe or the app.

**Two WordPress/theme findings worth recording**, both discovered live
by James, since they'll recur on any future page built this same way:
- Pasting raw HTML into a plain **Paragraph** block (rather than
  deliberately adding a **Custom HTML** block) makes WordPress escape
  the tags and display them as literal text instead of running them —
  easy to do by accident, since both look like "just paste code here"
  at a glance.
- The site's theme (**Financicity**) adds its own per-page "Page
  Options" meta box (Layout tab: Enable Header Area / Enable Page
  Title) below the normal editor, separate from both Elementor (present
  but unused for this page's banner) and the Customizer's site-wide
  "Page Title Style" settings. Turning off "Enable Page Title" alone
  broke the nav bar's positioning (it's pinned/overlaid on the banner
  area and has nothing to float over once the banner collapses) — James
  reverted this rather than chase it further, a reasonable call given
  the lateness of the hour and the lack of any theme documentation to
  hand. A same-page auto-scroll-past-the-banner script was also tried
  (twice, including a fixed-nav-aware version informed by a passing
  Chrome/Edge discrepancy) and ultimately abandoned the same way — not
  because it was unworkable in principle (a scripted test against a
  simulated fixed nav bar did work correctly), but because tuning it
  against the *real* site from a chat-only workflow, late at night,
  wasn't worth the risk of a further live break. **Both pages currently
  carry no further banner/title customisation beyond what's described
  here** — the pricing page's own heading was removed and its top
  padding set to zero at James's direct instruction, and the landing
  page's top heading was changed from a large centred title to a small
  left-aligned bold-italic line, both edited directly by James following
  exact find/replace instructions rather than a regenerated file, now
  that he's comfortable making small HTML edits himself in the "Edit
  HTML" view.

*Last updated (previous entry): 2026-12-07 — **Stage F is now complete.** The real
Taxonomy Builder pricing page is live at
`https://the-erp-doctor.com/taxonomy-builder-pricing/` — a standalone,
self-contained WordPress "Custom HTML" block page (no plugin, no
developer needed), built fresh against the current, confirmed 4-tier
structure (Free/Basic/Advanced/Enterprise, the 30-day free trial
called out at the top, the 25% Annual discount shown but labelled
"Coming soon", the 21-day money-back guarantee). James reviewed the
original pricing spreadsheet he'd supplied earlier and confirmed every
open question in it had already been resolved in prior rounds and
matches what's built — the only thing it didn't reflect was the free
trial, now on the page. Walked through live, step by step: creating the
WordPress page, pasting the Custom HTML, a real bug caught and fixed
(the theme's own site-wide link styling made the solid blue button text
illegible — fixed with explicit `!important` colour rules, including
`:visited`, a common WordPress gotcha), and — at James's own prompt,
pointing out there's no backend distinction at all between tiers —
Enterprise's CTA was simplified from "Contact Us" to "Start Free Trial"
to match the other three, since Stripe treats all three paid tiers
identically. The app's own "View Pricing" link (landing menu and the
pre-signup Login screen) now points straight at this real page instead
of opening the old in-app overlay, which has been deleted outright along
with its now-dead CSS. **With this, every item on the agreed Stage A–G
delivery plan is built and live except Stage G itself (go-live: Stripe
to live mode, banking details, one real test payment) — entirely
James's own call on timing, not blocked on any engineering.**

*Last updated (previous entry): 2026-12-03 — **Stage E is now fully built and tested
live, both halves**: the paid-subscriber report, the starred-Library-
update subscriber-facing mechanism (pull an update in, or Keep/Remove a
copy whose source was un-starred or deleted), and now also the
supervisor-facing **email notification** — a "Notify Subscribers of
Update" context-menu action on any starred entry, emailing everyone who
holds a copy via the same Resend/pg_net infrastructure already used for
sign-up and renewal-reminder emails. **Stage E is complete.** The
Library duplicate-name-detection "regression" flagged in Stage D
testing turned out to be no regression at all — no duplicate-title
check had ever existed anywhere in the codebase — a real one has been
built from scratch, and a genuine bug in it (a starred entry's own
exclusion, copied from an unrelated cap-check's reasoning, let it slip
past the collision check) has since been found live and fixed. Three
further live bugs found and fixed this session: the items-per-level
warning fired at exactly 7 entries (the ideal count itself, not past
it) and could require two Overrides for one edit, since two independent
check sites shared the same wrong threshold; the landing menu's "View
Pricing" link was effectively invisible against the dark background
(wrong text colour); and — on review — the in-app Pricing panel itself
was found to be a stale pre-Stripe mockup, never connected to the real,
live `subscription_plans` pricing data, so James decided to drop the
in-app prices entirely and point "View Pricing" at the website instead,
once that's updated (Stage F). Also fixed and confirmed live earlier in
the session: Fill Codes/Pad Codes silently doing nothing on a flat
taxonomy now show an explicit "nothing to do" notice instead; picking
"Numeric Only" in the wizard now opens the real Auto Code dialog instead
of leaving every code blank; a duplicate-name dialog opened from a
keyboard Enter press was self-dismissing within the same keystroke
(fixed); and alpha mnemonic "Suggest Codes" could strand a row with
literally no valid ascending code available (fixed) — the wizard's
coding prompt now also offers a "Systematic Gap-Coding" choice alongside
Mnemonic. Since then, a round of commercial decisions from James, all
now settled: the **30-day free trial is built and deployed** (PR #320,
2026-12-03) — every paid tier's Checkout Session now carries
`trial_period_days: 30`, card required upfront, Stripe's own simplest
default; the app's own access logic only ever compares the subscription's
`current_period_end` against now, never the Stripe status string, so a
trialling subscriber already gets full access through the trial with no
other code change needed. The 4 tiers' **dollar amounts are confirmed
final** ($0/$19.99/$39.99/$99.99) — James: "we can increase later once we
are getting customers." The **"missing director" Stripe compliance flag
is resolved as a non-issue** — dummy test data, not a block on the live
account. The **"Maintenance" tier and the Outlook 365 Microsoft Graph
app registration are both explicitly parked** — Maintenance until there
are real subscribers to learn from, Outlook 365 as unrelated to the
commercial/payment setup, both per James's own direct instruction, not
to be re-raised without a real reason.

Then, in the same session, James live-tested the whole subscription
flow end to end for the first time (a real Advanced-tier signup via
the free trial) and, working through it step by step, surfaced the
commercial build's first three genuinely new pieces plus three more
real bugs, all now fixed and confirmed working live:

- **"My Account" built from scratch** (PR #322, then moved per James's
  own UI-consistency feedback into the top-right toolbar alongside Log
  Out/Help, PR #324) — a subscriber can now see their own plan, status
  (including the free-trial end date), and live numeric/feature limits,
  anywhere in the app; previously there was nowhere to see this at all.
- **The Stripe Billing Portal wired up** (PR #322's `create-portal-
  session` Edge Function) — an already-paying subscriber's "Manage
  Subscription" button now hands off entirely to Stripe's own hosted
  page for switching tiers, updating the card on file, or cancelling,
  configured in Stripe (Cancellations, Upgrades/downgrades with the
  three paid Products added, Payment methods) walked through live,
  step by step, with James.
- **A real, previously-nonexistent gap closed**: before this, there was
  no self-service way for an ordinary Free-tier subscriber to upgrade
  at all — the only path into Checkout was the supervisor's own hidden
  Test Checkout dropdown. The Account page's "Upgrade to ..." buttons
  are the first real one.
- **Duplicate live Stripe subscriptions bug** (PR #323) — found live
  when repeated test upgrades left three separate, simultaneously-
  active subscriptions on one customer, all billing the same card;
  `create-checkout-session` now refuses to start a new Checkout Session
  while the customer already has a live one, pointing at Manage
  Subscription instead.
- **Webhook clobbering bug** (PR #325) — cleaning up those leftover
  duplicate subscriptions reset James's own account's plan back to
  Free, even though a different, still-live Advanced trial was the
  real current one; `handleSubscriptionUpdated`/`handleSubscriptionDeleted`
  matched only by `user_id` and applied unconditionally regardless of
  which of the account's (then multiple) subscriptions an event was
  actually about. Fixed by skipping an event about an already-ending
  subscription if it doesn't match what's on record, while always
  trusting a live one — which also doubles as the account's own
  self-healing mechanism (replaying a live event corrects a wrong row).
  Also fixed in the same PR: `plan_key` is now derived from the
  subscription's actual Stripe Price rather than its metadata, since
  switching plans through the Portal doesn't update metadata.
- **Hardcoded "active" status bug** (PR #326) — James asked directly
  whether a trialling subscriber briefly showing as "renewing" was a
  test-mode artifact; it wasn't — `handleCheckoutSessionCompleted`
  hardcoded `status: 'active'` on every first grant rather than reading
  the subscription's real status (already available in the same Stripe
  API call made for `current_period_end`), relying on a second webhook
  event to correct a trial's status shortly after, not guaranteed to
  arrive promptly or at all. Fixed to read the real status directly.

All of the above was confirmed working live, end to end, by James
himself walking through Stripe's dashboard and the app together:
Advanced-tier signup via the 30-day trial, the Billing Portal
correctly configured and opening for a real paying test account, the
duplicate-subscription guard, and "My Account" finally showing the
correct plan, status and trial end date. **Everything left on the
open-items list (§6) is now either a decision only James can make, or
blocked on an external party (Stripe Support) — there is no unstarted
engineering work waiting on its own right now.***

*Version history: v 1.01 — first version stamp applied to this file
(2026-10-14). v 1.02 — same evening, after PRs #230–#235 (see §0): Promote/
Demote warning simplified, the Unlock cursor fix, per-account autosave, the
Library "starter sample" star shown on a subscriber's own copy, visible
progress during first-sign-in Library seeding, and — the evening's main
piece — an in-app "new sign-ups" panel (with CSV download) as a more
reliable alternative to the outbound Resend email, which turned out to be
working all along (see §0). v 1.03 (2026-10-21) — recorded a heads-up from
Supabase (§3): from 30 October 2026, a newly created table no longer
automatically gets Data API access without an explicit grant; doesn't
affect anything already shipped, but is now a required step for any future
migration that creates a new table. v 1.04 (2026-11-24) — the subscription
pricing/tier structure went from a 3-tier draft to a fully worked-through
4-tier plan (Free/Basic/Advanced/Enterprise), with every open mechanic
James raised resolved to a concrete decision (see §0/§4) and a bite-sized
delivery plan agreed; also corrects the record to say plainly that Stripe
account creation has **not** actually been started yet, superseding the
earlier ambiguous "step 1 given, not confirmed done." v 1.05 (2026-11-24,
same day) — Stage B completed live: Stripe account created, Stripe Tax
enabled in the sandbox, all three paid-tier Products/Prices created in
GBP/Monthly/tax-exclusive, and the test-mode publishable key recorded
(§4). v 1.06 (2026-11-24, same day) — Stage C's first piece written:
`supabase/0010_create_subscription_plans.sql` creates the tier-config
tables (§3/§4), seeded with the agreed structure; a one-time manual step
James still needs to run, same as every migration before it. v 1.07
(2026-11-24, same day) — James ran `0010` successfully in Supabase's SQL
Editor; the tier-config tables exist for real now, ready for the app to
read from in a later Stage C/D piece. Also recorded, from the same stretch
of conversation: James's live Stripe account picked up an automated
compliance flag unrelated to anything built here (an unrecognised
"missing director" on the business verification check) — confirmed this
cannot affect the sandbox or anything in Stages B–F, only Stage G
(accepting real payments); Stripe Support couldn't resolve it on first
contact, left open for James to revisit before go-live. v 1.08
(2026-11-24, same day) — Stage C's second piece written:
`supabase/0011_create_subscriptions.sql` creates the per-account plan
record (§3/§4), defaulting every signup to Free; scope narrowed from the
original plan for a concrete reason (a real "choose a paid tier" flow
needs Stripe Checkout to exist first, so that moment moves into C3 — see
§0); run successfully by James, 2026-11-24. v 1.09 (2026-11-24, same day)
— both subscription tier-config migrations (`0010`, `0011`) confirmed run;
Stage C3 (the Stripe Edge Functions) broken into six sub-pieces. v 1.10
(2026-11-24, same day) — Stage C3 piece (a) done: the Stripe secret key is
in Supabase's Edge Function secrets; `supabase/0012_add_stripe_price_ids.
sql` written (two new columns on `subscription_plans` for each tier's
Stripe Price ID), not yet run. v 1.11 (2026-11-24, same day) — `0012` run
and all three paid tiers' Price IDs populated (Basic/Advanced/Enterprise);
Stage C3 piece (b) (the Checkout-Session function itself) is next. v 1.12
(2026-11-24, same day) — the Checkout-Session Edge Function is written,
not yet deployed; James's next step. v 1.13 (2026-11-24, same day) —
deployed successfully (caught and redone once, after the editor's own
placeholder name/code got deployed unmodified on the first attempt); JWT
verification turned off per Supabase's own recommendation. v 1.14
(2026-11-24, same day) — a minimal, supervisor-only "Test Checkout" entry
point built (`src/checkout.ts` + a toolbar dropdown); not yet clicked/
tested live. v 1.15 (2026-11-24, same day) — tested live, successfully,
including a full real test payment with Stripe's standard test card;
Checkout itself is now proven fully working end to end — only the
webhook (to actually grant the plan) remains. v 1.16 (2026-11-24, same
day) — James's explicit standing instruction: increment this version
number every time this file is shared with him, not only when its
content changes — this share is the first under that rule. v 1.17
(2026-11-25) — a disaster-recovery review (James's own initiative, after
reading an article on the topic) found a real gap: the live database has
no automated backups (Supabase Free plan). Built a supervisor-only
"Export Full Backup" button as a periodic manual stopgap (James's
preference over upgrading the Supabase plan) — written, not yet deployed;
also gave James a one-off Git-bundle backup of the code itself directly.
v 1.18 (2026-11-25, same day) — the "Export Full Backup" function was
deployed and tested successfully by James (a real backup download covering
all five tables). Fixed a regression from the heading-squeeze (PR #260):
the landing page's heading had shrunk along with the worksheet page's,
since both shared one CSS class — landing page now shows "Taxonomy
Builder" at its original large size with a "Copyright © James A Robertson
and Associates Limited" line beneath it in the current small font, and the
redundant tagline paragraph was removed (PR #277); worksheet page
unchanged. **Stage C3 is now fully complete**: the `stripe-webhook` Edge
Function (piece (e)) was written, deployed, registered as a Stripe event
destination (`checkout.session.completed`, Snapshot payload), and its
signing secret added to Supabase — then proven end to end with a real
test payment, confirmed in Supabase's Table Editor: the test account's
`subscriptions` row correctly updated `plan_key` from `free` to `basic`,
with `stripe_subscription_id`/`stripe_customer_id`/`current_period_end`
all populated (PR #278). v 1.19 (2026-11-25, same day) — **Stage C4 is
now also fully complete**: `stripe-webhook` extended to handle
`customer.subscription.updated` (keeps `current_period_end`/`status` in
step with every renewal, successful or failed) and
`customer.subscription.deleted` (drops a fully-lapsed/cancelled account
back to `free`) — until now the webhook only ever handled the one-time
initial purchase, so `current_period_end` would have gone stale after an
account's first billing period; `supabase/0013_add_renewal_reminders.sql`
added a daily `pg_cron` job sending the staged reminder emails (30/7/1
days before renewal, an expired notice, a follow-up nudge), reusing
`0008`'s proven `pg_net` + Vault + Resend pattern, no new Edge Function
needed (PR #280). **Tested live by James, successfully**: the new events
were added to the Stripe webhook destination; the reminder function was
run manually against a test row with its `current_period_end` adjusted to
today, then to 8 days out — correctly producing the "expired" email and
then the "30d" email respectively (8 days out correctly falling in the
30-day bucket, not the 7-day one, confirming the day-boundary logic).
**Stages C1 through C4 — the entire Stripe/Supabase subscription
backend — are now fully built and proven end to end.** v 1.20 (2026-11-25,
same day, built solo while James was away at a call) — **Stage D (app-
side tier enforcement) built in full**, broken into five sub-pieces:
(D1) `src/subscription.ts`'s `fetchPlanLimits()` reads the signed-in
user's plan + live numeric/feature limits once per sign-in, giving every
other piece one place to read from. (D2) the "your subscription has
expired — renew here" hard-block screen (`ExpiredSubscriptionScreen.tsx`),
checked against wall-clock time directly so it takes effect the moment a
paid period lapses, independent of Stripe's own dunning timing; "renew"
reuses the existing Checkout flow. (D3) numeric caps — code columns, rows
(a genuinely new concept), and Library entries (counting only a
subscriber's own entries, never starter samples, since every tier always
sees the full starter library) — wired into every growth path: Settings,
New Taxonomy, Add Column, the guided wizard, Insert Row, and all four CSV
import formats. (D4) the pricing table's Chart of Accounts Wizard/
Function Master/Location Master/Division Master rows now gate their
matching WorkflowMenu starting points — a gated button is disabled with
an explanatory tooltip, never hidden. (D5a) a starter sample whose own
size exceeds the signed-in user's current plan opens read-only, reusing
Lock Taxonomy's exact row-protection sweep — applied only to the opened
copy, never written back to the Library entry itself. (D5b) the Lock
Taxonomy count cap (Advanced 6, Enterprise unlimited), enforceable only via
a new running counter (`supabase/0014_add_locked_taxonomy_count.sql`,
not yet run) since taxonomy files are never stored centrally — a new
`settings.lockCounted` flag keeps this counter from being wrongly
decremented when an oversized starter sample (D5a) gets unlocked.
**Verified via `tsc`/`vite build`, Playwright checks against the existing
`test-bypass-auth` dev path (no new console errors), and direct logic
tests of the gating functions — not yet tested live by James.** One
manual step outstanding: run `supabase/0014_add_locked_taxonomy_count.sql`
in Supabase's SQL Editor. Stage E (paid-subscriber report, starred-Library
notifications) is next — see §6. v 1.21 (2026-11-25, same day) —
**Stage D tested live by James, round by round, every bug found along the
way fixed, redeployed and reconfirmed, with James's final "that is it,
well done" once the last round checked out:**
`supabase/0014_add_locked_taxonomy_count.sql` run successfully. (D4) the
gated workflow buttons weren't visibly greyed out (the button's own
explicit colours were overriding the browser's disabled-state dimming)
and showed two stacked tooltips (a native `title=""` attribute on top of
the `Tooltip` component) — both fixed (PR #286/#287-ish). (D5b) the Lock
Taxonomy cap gave no visible feedback when blocked — fixed by disabling
the toolbar's own "Lock Taxonomy ▾" button with an explanatory tooltip,
matching the landing page's own pattern; wording then also fixed for the
`maxLocked === 0` case, which read as nonsense ("unlock one first" when
there's nothing to unlock). Settings dialog: a failed Save gave no visible
sign anything had happened if the error text was scrolled out of view —
fixed with a `drawAttentionTo()` helper that scrolls/focuses/flashes the
offending field directly (James's own preference over an audible
warning, for this specific case). Library entries cap: the error showed
as a banner elsewhere on the page, easy to miss while attention was on
the dialog — moved inline into the dialog itself; separately, a newly
added entry wasn't scrolled into view in the Library sidebar — fixed via
a `scrollToEntryId` prop, with `refreshLibrary()` changed to return its
own promise so the scroll only fires once the new entry actually exists
in the refreshed list. **(D5a, the largest piece, went through several
more rounds after that:** every `alert()` in `App.tsx` now plays a short
synchronous Web Audio beep first (`alertWithBeep`) — James's report, after
missing a top-of-window pop-up while looking at the Library sidebar, that
this had been a recurring issue with other pop-ups too, never raised
until now. The over-limit message now states both the taxonomy's actual
size and the plan's allowed size, not just the actual numbers. Right-click
on a read-only-over-limit taxonomy is now blocked entirely (no menu opens
at all), not just individual actions after a menu item is chosen. "Locked"
(a real, user-initiated Lock Taxonomy) and "Read Only" (exceeds the
viewer's current plan size limit) are now two fully independent
attributes — separate settings fields (`readOnlyDueToPlanLimit`/
`readOnlyReason`, replacing an earlier version that wrongly reused
`locked`/`lockReason`), separate title-bar badges (a new blue "📖 Read
Only" shown *alongside*, never instead of, the existing yellow "🔒
Locked"), and separate wording everywhere. Two further rounds of live
feedback refined this further: a personal Library copy of an oversized
sample (seeded into every subscriber's own Library at signup, or saved
via "Add to Library") was found to inherit a stale `readOnlyDueToPlanLimit`
flag with no explanation text, so the badge showed but the pop-up silently
didn't — fixed to always recompute fresh, with the pop-up falling back to
a generic message exactly like the badge's own tooltip already did, so
the two can never disagree. That fix also exposed a genuine, separate bug
in `SettingsModal`: a taxonomy already over its plan's column cap could
not save ANY Settings change at all, even ones unrelated to column count,
because the save-block check fired on the unchanged value alone — fixed
to only block actually *increasing* the count past the cap. **Finally,
James made an explicit scope decision after seeing a personal copy load
with no warning at all**: the read-only-over-limit treatment, originally
scoped to starter samples only ("a subscriber's own, already-oversized
entries... are left exactly as they are"), now applies to **every**
Library entry regardless of ownership — any taxonomy over the current
plan's size cap gets the same pop-up, badge and full block, whoever owns
it. **With this, Stage D is confirmed fully working end to end**, bar one
piece James deliberately held over: **Test: Expired-subscription screen,
scheduled for tonight.** Separately noted, not yet investigated (James
called it out explicitly as "a separate issue," not something to action
immediately): a Library duplicate-name-detection regression — caught a
duplicate the first time it was tried, then let one through in a later,
separate session. v 1.22 (2026-12-02) — **Test: Expired-subscription
screen, tested live and confirmed working**: James set his own (already
paid-tier) account's `current_period_end` to a past date directly in
Supabase, hit the hard-block screen exactly as designed, renewed through
a real Stripe Checkout (test mode), and was logged back in cleanly once
the webhook processed it. **Stage D is now complete in full.** The same
evening produced a further round of real bugs, each found, fixed,
deployed and confirmed in turn: (1) Insert Row's gap-check only ever
compared the row immediately above/below, so a second blank row inserted
next to an already-blank one went through with no warning even though
the gap (e.g. between codes "3" and "5") only had room for one --
`scanForBoundingCode()` now walks past existing blanks to find the real
bounding codes on each side and counts them all against the gap. (2) An
empty, native-looking dark pop-up that auto-vanished after a few seconds,
traced via a screen recording to Chrome/Edge's own verification-code/
OTP-autofill heuristic (it only fired on a blank cell in columns 2+ on a
row that already had a real code in column 1 -- exactly the shape of a
partially-filled PIN entry) -- fixed with `autoComplete="off"` on every
code cell. (3) Typing a code that correctly repeats an ancestor's value
for a row whose description already places it deeper (a known child) was
wrongly flagged as a duplicate sibling -- fixed by exempting a genuine
ancestor column from the ascending-sibling check. (4) The same check on a
row with NO description anywhere yet (so its real level is unknowable)
is, per James's explicit answer, now blocked outright with a "type a
description in first" message rather than guessing sibling-vs-child
either way. (5) At James's request, after establishing a native
`alert()`/`confirm()` can never be re-titled or repositioned by a page --
a genuine browser security property, not a bug -- every one of the 10
real native-dialog call sites in the app (12 `alert()` sites behind one
shared helper, 1 `confirm()` site, 4 CSV-import confirms, 1 discard-and-
start-new confirm, 3 Library import/replace error alerts) was replaced
with a new shared `MessageDialog.tsx` (`AlertDialog`/
`ConfirmMessageDialog`), titled "Taxonomy Builder says" and centred,
deliberately left OUT of the ~70 pre-existing `.validation-dialog` forms
elsewhere (Settings, Login, Pricing, Help, etc.) that never had this
problem. Two new commercial decisions, not yet built: James had a Stripe
meeting on their standard 30-day free-trial support and wants it
incorporated into the tier design; separately, he's considering a
discounted long-term "Maintenance" tier (small new-taxonomy caps, full
Insert-Row/Mark-as-Delete on locked taxonomies) for subscribers who've
finished building and are just maintaining what's already live in their
ERP -- deliberately deferred until there are real subscribers to learn
from, needing no architecture work now since every plan's limits already
live as ordinary Supabase data, not hardcoded. v 1.23 (2026-12-03) —
**Stage E built and mostly tested live.** The Library duplicate-name
regression James flagged during Stage D testing was investigated first:
no duplicate-title check had ever existed anywhere in the codebase (the
one-time 0006 dedupe migration was a historical seeding-race cleanup,
unrelated) -- concluded this was new functionality, not a regression,
and built a real one from scratch (add-to-Library, New Version, and
Library-sidebar rename all now block a title collision under the same
heading). Two real bugs found and fixed while shipping it: a duplicate-
name dialog opened by a keyboard Enter press was self-dismissing within
the same keystroke, since the same keystroke also reached App.tsx's
global "Enter confirms the open dialog" handler after React had already
committed the new dialog to the DOM -- fixed by stopping that keystroke's
propagation (MessageDialog's overlay click-to-dismiss was also hardened
generally against the same class of race). Separately, Fill Codes/Pad
Codes in the wizard were silently doing nothing on a flat, single-level
taxonomy (correct -- there's no ancestor column to carry a code into --
but indistinguishable from broken); both now show an explicit "nothing
to do" notice when that's genuinely the case. Then, picking "Numeric
Only" in the wizard was found to leave every code blank with no
automatic fill offered at all (its only existing auto-fill is mnemonic/
first-letter, deliberately skipped for Numeric Only since it doesn't
apply to pure numbers, but nothing stood in for it) -- fixed by opening
the existing "Auto Code" dialog (gap choice, numeric-overflow handling),
pre-set to Numeric Only, instead. **Stage E's own two pieces then
shipped and were tested live, round by round:** (1) the paid-subscriber
report -- a supervisor-only "Paid Subscribers" toolbar button showing
every current paid subscriber (plan, billing period, status, renewal
date) with its own CSV download, plus a "N new paid subscribers since
you last checked" banner alongside the existing new-sign-ups one;
"paid" is read from the live subscription_plans pricing data, never a
hardcoded plan-key list. (2) The starred-Library-update mechanism --
`supabase/0015` added a `source_updated_at` column, stamped with the
source starter sample's own `updated_at` at copy time, letting the app
tell "my copy is now stale" apart from "I never had a copy" (the copy's
own `updated_at` can't be reused for this, since it changes on the
subscriber's own edits and says nothing about the original). "Check for
New Samples" now also shows an "already have it, but updated" section
(replace in place on explicit confirm, keeping the subscriber's own
title) and a third section for a copy whose source has since been
un-starred or deleted, asked (at James's explicit direction, after he
found the first version left this silent) to Keep (sever the link,
becomes an ordinary entry) or Remove (delete, behind its own confirm).
Live-testing this (via a two-account setup, since the supervisor account
owns the originals rather than copies) surfaced one more real bug: the
supervisor's own 26 starter-sample originals were themselves listing as
"new" in Check for New Samples, since the existing check only ever
excluded a sample already *copied*, never one already owned outright --
fixed. **Stage E's email-notification half (telling subscribers an
update exists, via the existing Resend/pg_net infrastructure used for
the sign-up and renewal-reminder emails) is the one piece not yet
built -- see §6.** Separately, two more real bugs surfaced testing the
wizard's alpha "Suggest Codes" with deliberately adversarial test data:
mnemonic coding could strand a row with literally no valid ascending
code available at all (e.g. codes "F", blank, "G" -- nothing sorts
between F and G, so the blank row's only options were already taken) --
fixed in `suggestMnemonicCodes` so a sibling-group failure now blocks
every later sibling in that group too, rather than risking the same
trap. At James's request, the wizard's coding-stage prompt also gained a
third choice, "Systematic Gap-Coding," alongside Mnemonic and manual
entry -- it opens the same Auto Code dialog, since Mnemonic can run dry
on short or repetitive wording but Systematic never does. v 1.24
(2026-12-03, same day) — **Stage E completed: the email-notification
half shipped and Library sidebar's own context menu now has a
supervisor-only "Notify Subscribers of Update" item** on any starred
entry -- confirms before sending (it emails real subscribers), then
reports back how many were actually notified. Built as
`supabase/0016_notify_starter_sample_update.sql`, reusing the exact
pg_net + Vault Resend pattern already used for the sign-up and
renewal-reminder emails (0008/0013) -- no new provider, no Edge
Function. Further live-testing then surfaced four more real, fixed
bugs: (1) the duplicate-title check James confirmed working the first
time round was found to still have its own gap -- it excluded any
starred/starter-sample entry from the collision check (copied from the
unrelated entries-cap check's own exclusion, which is about counting
toward a plan limit, not about name collisions), so editing a starred
entry via "Resume Work in Progress" (which always drops its Library
link) and re-saving it under its own unchanged name sailed straight
past the check -- the exclusion is now gone. (2) The items-per-level
soft warning (Section 6.7's "five to nine") fired the moment a segment
reached exactly 7 entries -- its own stated ideal, not past it -- and
could demand two separate Overrides for one single edit, since two
independent copies of the same check (one for typing a code, one for
finishing a description) shared the same wrong `>= 7` threshold; both
now read `> 7`. (3) The landing menu's "View Pricing" link was
essentially invisible, styled in a dark grey meant for a light
background while sitting on the same dark navy section as the
"Division/Location/..." heading list, which already uses a light
colour for exactly this reason -- fixed to match. (4) Looking at that
link together, James asked why the in-app Pricing panel shows pricing
at all, given it doesn't match what's actually configured in Stripe --
investigation found it's a static, pre-Stripe mockup (three
never-renamed tiers, "Professional $19/mo", "Enterprise $79/mo") that
was never connected to the real, live `subscription_plans` data driving
every other price-aware part of the app. **James's decision: drop the
in-app prices entirely** -- "View Pricing" will point at the website
instead, once that page itself is updated (Stage F) with final dollar
amounts; no further work on the in-app Pricing panel planned. With
this, **every item remaining on the open-items list (§6) is now either
a decision only James can make (free trial mechanics, Maintenance tier
numbers, Outlook 365 Graph) or blocked on an external party (Stripe
Support's "missing director" flag) -- there is no unstarted engineering
work waiting on its own right now.** v 1.25 (2026-12-03, same day) —
James resolved the remaining commercial items in one round: the
"missing director" Stripe compliance flag is dummy test data and not a
block on the live account; the free trial is simply 30 days on the same
pricing spreadsheet already supplied, "we can get more sophisticated
once we start getting customers"; the 4 tiers' dollar amounts
($0/$19.99/$39.99/$99.99) are final for now, "we can increase later once
we are getting customers"; and the Outlook 365 Graph app registration
and the Maintenance tier are both explicitly parked -- Outlook 365 as
unrelated to the commercial/payment setup, Maintenance until there are
real subscribers to learn from. Built and shipped the same session: the
30-day free trial itself (PR #320) -- `trial_period_days: 30` added to
every paid tier's Stripe Checkout Session, card required upfront. No
change was needed to the app's own access-gating logic: `isExpired()`
(`src/subscription.ts`) only ever compares the subscription's
`current_period_end` against now, never the Stripe `status` string, and
Stripe sets `current_period_end` to the trial's own end date while
`status` reads `'trialing'` -- so a trialling subscriber is already
granted full access through the trial automatically. James redeployed
the updated `create-checkout-session` Edge Function in Supabase the same
session. v 1.26 (2026-12-03, same day) -- James live-tested the full
subscription flow end to end for the first time (a real Advanced-tier
signup via the trial) and, working through it step by step, drove the
commercial build's first three genuinely new pieces plus three more
real bugs, all fixed and confirmed working live: a "My Account" page
built from scratch (PR #322, moved into the top-right toolbar per his
own UI-consistency feedback, PR #324) -- email, plan, status (including
the trial end date), and live numeric/feature limits, somewhere a
subscriber could see them for the first time; the Stripe Billing Portal
wired up (PR #322's `create-portal-session`) so an already-paying
subscriber's "Manage Subscription" hands off entirely to Stripe's own
hosted page, configured in Stripe (Cancellations, Upgrades/downgrades,
Payment methods) step by step together; and, closing a real gap, the
Account page's "Upgrade to ..." buttons are the first self-service way
an ordinary Free-tier subscriber has ever had to actually upgrade (the
only prior path was the supervisor's own hidden Test Checkout
dropdown). Then three real bugs, found live in that order: repeated
test upgrades left multiple simultaneously-live Stripe subscriptions on
one customer, all billing the same card -- `create-checkout-session`
now refuses a new Checkout Session while one is already live (PR #323);
cleaning up those duplicates then reset James's own account's plan back
to Free even though a different, still-live Advanced trial was the real
current one, since the webhook matched only by `user_id` and applied
unconditionally regardless of which subscription an event was actually
about -- fixed by skipping an event about an already-ending subscription
unless it matches what's on record, while always trusting a live one
(which doubles as how an account self-heals by replaying its own event),
and by deriving `plan_key` from the subscription's actual Stripe Price
rather than its metadata, since the Portal doesn't update metadata on a
plan switch (PR #325); and, when James asked directly whether a trial
subscriber briefly showing as "renewing" was a test-mode artifact, it
wasn't -- `handleCheckoutSessionCompleted` hardcoded `status: 'active'`
on every first grant rather than reading the subscription's real status,
already available in the same API call made for `current_period_end`
(PR #326). All of it confirmed working live by James himself walking
through Stripe's dashboard and the app together. v 1.27 (2026-12-07) --
**Stage F complete**: built and published a fresh WordPress pricing
page at `https://the-erp-doctor.com/taxonomy-builder-pricing/` against
the current 4-tier structure (James first asked for a review of his
original pricing spreadsheet -- confirmed every open question in it
was already resolved in prior rounds and matches what's built, bar the
free trial, now added to the page); a real bug found and fixed live
(the WordPress theme's own site-wide link colours made the solid blue
CTA buttons illegible -- fixed with explicit `!important` colour rules
including `:visited`); and, at James's own prompt, simplified
Enterprise's CTA from "Contact Us" to "Start Free Trial" to match the
other tiers, since Stripe treats all three paid tiers identically with
no backend distinction. The app's "View Pricing" link (landing menu and
the pre-signup Login screen) now points straight at the real page;
`PricingPage.tsx` (the old in-app overlay) is deleted outright, along
with its dead CSS. **Every item on the agreed Stage A-G delivery plan
is now built and live except Stage G itself (go-live) -- entirely
James's own call on timing, not blocked on any engineering.** v 1.28
(2026-12-07, later the same day) -- records five PRs shipped earlier
in the day but never written up (#330 mobile-number sanitisation,
#331 expired-confirmation-link resend, #332 tier-specific auto-checkout
+ no-second-trial-for-returners + 9-stage reminder cadence, #333/#334
landing-menu text legibility); the real landing page built and
published live alongside the pricing page, same self-contained
WordPress "Custom HTML" pattern, images served from the Media Library
rather than embedded; and a correction -- the 21-day money-back
guarantee §4 recorded as agreed 2026-11-24 has been dropped, confirmed
directly by James, after Claude first mistook it for its own
fabrication, caught the discrepancy against this file, and asked rather
than guessing either way. Two theme-specific WordPress findings
recorded for next time (raw HTML pasted into a Paragraph block renders
as literal escaped text, not markup; this site's "Financicity" theme's
per-page title toggle is entangled with its nav bar's positioning) --
an attempt to auto-scroll past the page-title banner and a per-page
toggle to hide it were both tried and reverted live after real, if
minor, breakage, James opting to stop experimenting rather than keep
pushing late at night -- a reasonable, low-cost call given neither page
is live/promoted yet.
**Increment this by one every time this file is next updated and/or
shared with him (whichever comes first), and add a line here whenever its
content actually changed** — see
`ONBOARDING_FOR_NEW_CLAUDE_INSTANCE.md` §5, item 10.*

---

## 0. Where things stand right now — read this first

**2026-12-10 — a critical billing bug fixed, and a full CSV-import
overhaul.** The Stripe Billing Portal's plan switches were silently not
taking effect at all — root-caused with James from a real failed webhook
payload (a Stripe API-version schema change moved `current_period_end`
off the `Subscription` object), fixed, redeployed, confirmed working
live ("The account level updates instantly, much better"). Separately,
a long multi-round working session against James's own real taxonomy
files (the Milling Master Chart and Locations exports) closed out a
long tail of CSV-import rough edges: sentinel "END OF X" rows, a
whole-row-wipe bug, a one-row parser miscount that threw off an entire
file, invalid-character auto-fixing, the Import Issues step-through
panel's positioning/staying-in-place/bulk-clear/"Processing complete"
behaviour, Delete Column's padding-character blindness, Ctrl+Up/Down in
a fully empty column, suffix-column handling for both codeless and
blanked-code imports, and Auto Code's new "END OF X" sentinel handling.
Full detail in `PROGRESS.md`'s entry for PRs #339–#360. Also: James is
planning a further round of his own refinements plus a detailed manual
end-to-end test pass, and THEN wants a fresh, context-free AI session to
run a skeptical "software QA lead" audit against world-class commercial
standards — a prompt for that was written and handed to him directly,
deliberately not run yet.

*(2026-11-25 addendum: the restored paragraphs below were found to have been
accidentally dropped by an earlier merge-conflict resolution in this same
session, caught and repaired the same day -- nothing else in this document
was affected.)*

**Disaster recovery, 2026-11-25 — a real gap found and a stopgap built,
now deployed and tested.** James asked what the DR arrangements are.
Code/config: solid (full Git history, auto-rebuilding static site). The
live database: no automated backups, since the Supabase project is on the
Free plan. Built `supabase/functions/export-database-backup/index.ts`
(supervisor-only, server-side-enforced, reads every table via the service
role) plus a new "Export Full Backup" toolbar button
(`src/databaseBackup.ts`) — a periodic, one-click, manual export, James's
preferred option over upgrading the Supabase plan. Full detail in §2/§4's
"Disaster recovery" section. **Deployed and tested successfully by James,
2026-11-25** — a real backup download covering all five tables. A one-off
Git-bundle backup of the code itself was also handed to him directly
earlier (not a recurring mechanism, just a point-in-time copy).

**Landing page heading fix, 2026-11-25.** The worksheet-page heading
squeeze (PR #260) had accidentally shrunk the landing page's heading too,
since both pages shared one CSS class. Fixed (PR #277): worksheet page
unchanged; landing page (no project open) now shows "Taxonomy Builder" at
its original large size, with "Copyright © James A Robertson and
Associates Limited" beneath it in the current small font, and the
redundant tagline paragraph removed.

**Stage D (app-side tier enforcement), 2026-11-25 — built in full, then
tested live by James round by round, with every bug found along the way
fixed, redeployed and reconfirmed. Now complete in full, 2026-12-02.**
See the version history entry above (v 1.20) for the original five-sub-
piece breakdown (D1–D5b), v 1.21 for the first round of live-testing
fixes (including the James-directed scope widening of the read-only-
over-limit mode to cover every Library entry, not just starter samples),
and v 1.22 for the Expired-subscription screen's own live confirmation
plus a further five bug fixes from that same evening (an Insert Row
gap-check gap, a browser autofill heuristic, two ascending-code edge
cases, and the full native-`alert()`/`confirm()`-to-custom-dialog
conversion). James's own words once Stage D's last round checked out:
"That is it, well done" — and, on the Expired-subscription screen
itself, "that works correctly." Also noted, separately and not yet
investigated: a Library duplicate-name detection regression (§6).

**Two new commercial decisions from James (2026-12-02), neither built
yet:** a 30-day free trial, going ahead ("let us incorporate this in our
design") — Stripe supports this natively (`trial_period_days`), and the
scenario James was worried about (a trial-tier taxonomy too big once the
trial ends) is already handled by the read-only-over-limit mode above.
Separately, a discounted "Maintenance" tier for subscribers who've
finished building and are just maintaining what's live in their ERP
(small new-taxonomy caps, full Insert Row/Mark as Delete on locked
taxonomies) — a real idea, but deliberately deferred until there are
actual subscribers to learn from; needs no architecture work now, since
every plan's limits already live as ordinary, James-editable Supabase
data (§4).

**Stripe Stage B walkthrough, 2026-11-24 (same day as the planning round
below) — done live, step by step:** account created; Stripe Tax enabled in
the sandbox; all three paid-tier Products/Prices created (GBP, Monthly,
**tax-exclusive** — James's confirmed choice: the advertised price is net,
local VAT/sales tax is added on top at checkout, the standard approach for
B2B software, versus "tax-inclusive" where the all-in price is fixed and
the business absorbs the jurisdiction variance); test-mode publishable key
obtained and recorded (§4 — safe to record, not secret). The secret key was
correctly never shared in chat. Full detail, including one live-UI
navigation note for next time, in §4's "Payment processing" subsection.

**Stage C, piece 1 of 4 (C1) — done.** `supabase/0010_create_subscription_
plans.sql` created `subscription_plans` and `subscription_settings` (see
§3), seeded with the agreed 4-tier structure plus the hidden `beta` row —
**run successfully by James in Supabase's SQL Editor, 2026-11-24.** This is
data only — no app code reads it yet (that's C3/Stage D) — but any
price/limit can now be tweaked directly in Supabase's Table Editor.

**Stage C, piece 2 of 4 (C2) — done.** Scope narrowed from the original
plan, for a concrete reason worth recording: a real "choose a paid tier at
signup" flow needs Stripe Checkout to exist first (C3) — otherwise nothing
stops a new signup from just claiming Enterprise for free, and the in-app
Pricing page still shows the old 3-tier draft with paid buttons disabled
("Coming Soon") for exactly that reason. So C2 was just the database
piece: `supabase/0011_create_subscriptions.sql` creates `subscriptions` —
one row per account, defaults to `plan_key = 'free'` the instant anyone
signs up (a trigger mirroring `profiles`' own, see §3), with
`stripe_customer_id`/`stripe_subscription_id`/`current_period_end` columns
sitting ready but unused until C3's webhook populates them — **run
successfully by James in Supabase's SQL Editor, 2026-11-24.**
**Deliberately no write access for ordinary users at all, not even to
their own row** — only the signup trigger and, later, the webhook function
(running as `service_role`) can ever change a row, so nothing in the
regular app can self-grant a paid tier. Wiring an actual "pick a tier and
sign up" UI is folded into C3 instead, once Checkout actually exists to
make that choice real.

**Stage C, piece 3 of 4 (C3) — fully complete, 2026-11-25**, broken down
into sub-pieces since it was genuinely new ground for this project
(nothing Edge-Function-shaped existed yet, unlike the now well-worn
SQL-migration pattern):
(a) add the Stripe secret key to Supabase's own Edge Function secrets —
**done, 2026-11-24** (as `STRIPE_SECRET_KEY`, Project Settings → Edge
Functions → Secrets — note this is a *different* area from Project
Settings → API Keys, which is Supabase's own keys, not Stripe's).
`supabase/0012_add_stripe_price_ids.sql` also **done, 2026-11-24**: two
nullable columns added to `subscription_plans` (same "live data, not
hardcoded" philosophy as the rest of that table), and the three paid
tiers' monthly Price IDs copied in by hand from Stripe's Product catalog
(found via Stripe's Workbench → Inspector, searching by Product ID — the
Price ID is the separate, distinct object Checkout actually needs).
(b) **done, 2026-11-24.** `supabase/functions/create-checkout-session/
index.ts` deployed successfully, under the correct name, via Supabase's
in-browser "Via Editor" deploy path (found at Edge Functions → Deploy a
new function → Via Editor — the editor pre-fills a random function name
and Supabase's own generic placeholder code, both of which must be
replaced before deploying, easy to miss — happened once, caught and
redone). **"Verify JWT with legacy secret" turned off** on the deployed
function's own Settings tab, per Supabase's own on-screen recommendation
("Recommended: OFF with JWT and custom auth logic in your function
code") — this function already does its own proper check in code (calls
`getUser()`, returns 401 if that fails), so the platform-level legacy
check was redundant and potentially a mismatch with this project's newer
key-naming scheme. Creates (or reuses) a Stripe Customer tied to the
signed-in account, creates a Stripe Checkout Session for the requested
paid tier's Monthly Price (rejects Annual with a clear error for now,
since no Annual Price objects exist in Stripe yet), and returns the
Checkout URL. Deliberately never writes `plan_key` on `subscriptions`
itself — only the webhook (piece (e), once Stripe actually confirms
payment) can do that, so starting a Checkout Session can never itself
grant paid access. Needed no new secret beyond `STRIPE_SECRET_KEY`
(already in place) — `SUPABASE_URL`/`SUPABASE_SERVICE_ROLE_KEY` are
auto-injected into every Edge Function by Supabase.
(c) **done, 2026-11-24.** `src/checkout.ts` (calls the Edge Function via
Supabase's own client, which attaches the signed-in session automatically,
then redirects the browser to the returned Checkout URL) plus a
supervisor-only "Test Checkout ▾" toolbar dropdown (App.tsx) — three
items, one per paid tier, visible only to James's own account
(`isSupervisor`), never shown to an ordinary subscriber. Deliberately
separate from the real, customer-facing Pricing page (`PricingPage.tsx`,
still showing the old 3-tier draft with its own "not purchasable yet"
disclaimer, untouched) — wiring real "Upgrade" buttons into that page is
its own later piece, once the visual overhaul to the real 4-tier
structure happens (Stage D/F). **Tested live by James, 2026-11-24,
successfully, including a full real test payment**: all three tier
buttons opened a real Stripe Checkout page; using Stripe's standard test
card (`4242 4242 4242 4242`, any future expiry/CVC) the payment was
accepted and Stripe redirected cleanly back to Taxonomy Builder
afterward, in the same browser tab — confirmed as expected/correct
behaviour (not a bug), since that's exactly how Stripe Checkout is meant
to be used (a full-page redirect out and back, not a popup — opening a
new tab instead would leave two copies of the app open, which is more
confusing, not less). **Nothing in the app visibly reacted to the
successful payment yet** — expected, since that only happens once the
webhook (piece (e)) existed yet; `subscriptions.plan_key` for that test
account stayed `free` until the webhook below was built. (d) **done,
2026-11-25.** Webhook registered in Stripe as an event destination
(Workbench → Webhooks → Add endpoint; scope "Your account", payload style
**Snapshot** — not Thin, since the webhook code reads full session detail
like `metadata` directly off the event), listening to just
`checkout.session.completed`, pointed at the deployed function's URL; its
signing secret added to Supabase as a second secret, `STRIPE_WEBHOOK_
SECRET`. (e) **done, 2026-11-25.** `supabase/functions/stripe-webhook/
index.ts` written and deployed (same "Via Editor" dance, **"Verify JWT
with legacy secret" turned off** — a hard requirement here, not just a
recommendation, since Stripe's calls carry no Supabase session at all).
Verifies the delivery's signature via `stripe.webhooks.constructEventAsync`
(the async form Stripe's SDK provides specifically for Deno/edge runtimes,
since there's no Node-style sync crypto available), then on
`checkout.session.completed` updates the paying account's `subscriptions`
row: `plan_key`, `stripe_subscription_id`, `stripe_customer_id`, and
`current_period_end` (fetched via one extra Stripe API call against the
session's subscription ID). (f) **done, 2026-11-25 — tested live by James,
successfully.** Ran a real test payment (Basic tier, Stripe's test card),
then confirmed directly in Supabase's Table Editor: the test account's
`subscriptions` row updated from `plan_key = 'free'` to `plan_key =
'basic'`, with `stripe_subscription_id`/`stripe_customer_id`/`current_
period_end` all correctly populated. **Checkout, webhook and database
update now all proven working end to end.**

**Stage C4 (renewal/expiry + reminder emails) — done, 2026-11-25.**
`stripe-webhook` extended to also handle `customer.subscription.updated`
(every renewal, successful or failed, plus any other change to the
subscription) and `customer.subscription.deleted` (fully ended) —
necessary because `checkout.session.completed` alone only ever fires once,
at the very first payment, so without this `current_period_end` would
have gone stale the moment an account renewed for a second period.
`supabase/0013_add_renewal_reminders.sql` added `subscriptions.last_
reminder_stage` (tracks the most advanced reminder already sent for the
current period, so a daily run never repeats one) and a daily `pg_cron`
job (08:00 UTC) calling a new SQL function that sends the staged reminder
emails James specified — 30/7/1 days before renewal, an expired notice,
then one follow-up nudge — via Resend, reusing `0008`'s exact `pg_net` +
Vault pattern (no new Edge Function, no new API key). **Tested live by
James, successfully**: redeployed `stripe-webhook`; added the two new
event types to the Stripe webhook destination; ran the reminder function
manually against a test row with `current_period_end` set to today (got
the "expired" email, correctly) and then to 8 days out (got the "30d"
email, correctly — 8 days falls in the 30-day bucket, not the 7-day one,
confirming the boundary logic). **With this, Stages C1 through C4 — the
entire Stripe/Supabase subscription backend — are fully built and proven
end to end.** Stage D (app-side tier enforcement, including the expired-
subscription block screen itself) is next — see §6.

**Side note from the same stretch of conversation, unrelated to any of the
above:** going through Stripe's live-account activation flow (confirming
email, adding business/bank details — which happened earlier than planned,
ahead of Stage G) surfaced an automated compliance flag: Stripe's "Know
Your Business" check listed an unrecognised "missing director" (a name
James has no association with) on the live account. Stripe Support
couldn't resolve this on first contact. Confirmed with James this cannot
affect the sandbox, which is a fully separate environment from live-account
verification — nothing in Stages B through F depends on it. It only
matters at Stage G (accepting real payments), which is weeks off at the
earliest; left open for James to revisit then, with no impact on anything
built in the meantime.

**Subscription/pricing planning round, 2026-11-24 — fully worked through,
nothing built yet.** James brought a refined subscription-structure
spreadsheet (two rounds, v1.1 then v1.2, resolving his own open questions
round by round) alongside the already-delivered WordPress pricing page
(§4), and asked for a full review plus a step-by-step delivery plan before
any work started. Outcome — full detail in §4, which replaces the old
3-tier draft entirely:

- **Tier structure is now 4-way**: Free / Basic / Advanced / Enterprise,
  replacing the earlier Free/Professional/Enterprise draft. Final dollar
  break-points are still under James's own consideration (he wants to
  think about them further) — everything else below is decided.
- **A real conflict was caught and resolved**: the original draft gated
  Lock Taxonomy to Basic but Audit Taxonomy (a hard prerequisite for Lock)
  to Advanced+. James's fix: Lock moved up to Advanced+ alongside Audit —
  no tier can be sold a feature it can't actually use.
- **Annual billing**: a flat discount off monthly (James's default: 25%,
  confirmed as "attractive enough" after discussing 30/40/50% as
  alternatives), entered as an exact, editable two-decimal amount per tier
  rather than computed at runtime (Stripe Prices are immutable per amount
  anyway, so each tier/period combination will be its own stored Price
  object). Shown at launch, not hidden — toggled alongside Monthly but
  labelled **"Coming soon"** rather than actually purchasable yet, so
  James can turn it on later without any UI work. Quarterly/Half-Yearly:
  explicitly dropped, not building either.
- **Category names and break-points must be user-configurable data, not
  hardcoded constants** — James's own explicit requirement, since he
  expects to adjust them as he gains real-world experience. Plan: a small
  Supabase table, editable the same way `help-text.csv`/the in-app Help
  editor already works for James's supervisor account.
- **A genuinely new piece of scope, agreed**: lower tiers will see the
  *full* starter-sample Library (not a cut-down one), but a sample whose
  column/row count exceeds that tier's own limits opens **read-only**
  rather than being hidden or blocked outright. Confirmed feasible at a
  moderate size by reusing the existing Lock Taxonomy "viewable, can't be
  destructively edited" mechanism rather than inventing a new one.
- **"Create Folder Structure on Local Drive" and "...in Outlook" in the
  pricing sheet need no new engineering** — both already exist and work
  today (§2); gating them per tier is just adding the same limit-check
  every other numeric cap needs. This is distinct from **Outlook 365**
  (one-click Microsoft Graph sign-in), which genuinely isn't built and
  remains its own separately-scheduled piece of work (§4) — no dependency
  forces an order between the two.
- **Beta tester override confirmed**: a hidden tier giving full
  tier-equivalent access at no charge, explicitly still excluded from the
  supervisor-only Edit Help capability regardless.
- **Two new, previously-unrecorded feature asks, both agreed**: a
  paid-subscriber report (reusing the existing "new sign-ups" panel's
  list+CSV-download pattern once a plan field exists), and an email
  notification to subscribers when a starred Library sample they hold a
  copy of is updated — pointing them at the existing "Check for New
  Samples" pull mechanism rather than silently overwriting their copy.
  James expects his starter-sample set to be largely complete at launch
  and updated only rarely, so this doesn't need to be a heavyweight
  automated pipeline.
- **Tax (EU/US VAT, thresholds)**: parked deliberately — Stripe Tax (a
  built-in Stripe feature) is the practical mechanism when Stripe setup
  is actually underway; anything with real compliance liability still
  wants a real accountant's sign-off, not Claude's.
- **WooCommerce**: reconfirmed, not revisited — the existing recommendation
  (§4, "Payment processing") stands as-is. It plays no role in any of this.
- **The record is corrected**: James confirmed directly (2026-11-24) that
  **Stripe account creation has not been done** — the prior "step 1 given,
  not yet confirmed" note in earlier revisions of this file should not be
  read as any progress having actually happened. The walkthrough starts
  from a genuine zero next session, one step at a time, exactly as he's
  asked for throughout.
- **Full delivery plan, agreed as bite-sized stages (A business decisions →
  B Stripe account/product setup → C Supabase plumbing (plan config table,
  Checkout/webhook Edge Functions, renewal/expiry + reminder emails) →
  D app-side enforcement (numeric caps, workflow-type gates, read-only-
  over-limit mode) → E reporting/notifications (the two new asks above) →
  F WordPress (update the HTML snippet, then walk James through
  publishing it) → G go live (Stripe to live mode, one real test payment))
  — see §4 for the full breakdown. **Next actual step, whenever James is
  ready to resume this thread: Stage B, step 1 — walk him through creating
  the Stripe account itself.**

**Evening round, 2026-10-14 (PRs #230–#235) — a sign-up-notification feature
built in stages, settling on an in-app panel:**
- Promote/Demote (PR #230's own auto-insert-heading mechanism) was tried,
  found more trouble than it was worth, and simplified per James's own
  direct correction: both directions now just warn *after* the move
  ("...requires changes to headings, please make changes as you require
  after Promote/Demote") rather than attempting to auto-insert a heading row.
- Fixed the "not-allowed" cursor visibly lingering on a protected row after
  Unlock, even though editing was already working correctly — a CSS rule
  had no awareness of lock state, only of the row's permanent `protected`
  flag; rescoped to require both.
- Session autosave ("Resume Work in Progress") is now scoped per signed-in
  account — a brand-new account signing into a browser previously used by a
  different account no longer sees that other account's in-progress work.
- The Library's starter-sample star indicator now also shows on a
  subscriber's own copy of a sample (not only on James's master flagged
  entry) — their copy correctly still carries `isStarterSample: false`
  underneath (that's what stops it being re-seeded to every other new
  subscriber), the star is just keyed off a separate "came from a sample"
  field for display purposes.
- First-sign-in Library seeding (new account, starter samples copying in)
  now shows a visible "Setting up your Library — adding sample N of M…"
  notice — it was previously silent while running (each sample is its own
  network round trip, visibly a few seconds for the full set), which read
  as "nothing is happening" and led to a mid-seed browser refresh.
- **New-signup email notification investigated at length, turned out to be
  working.** The Resend/pg_net trigger from PR #229 (`supabase/0008`) was
  suspected broken when a test signup produced no email — diagnosis (two
  read-only SQL checks James ran himself) showed Resend had actually
  accepted and queued the email (`status_code: 200`, an `{"id": ...}`
  response) — a deliverability/spam-folder question, not a sending bug.
  Confirmed working for a later signup. **Built regardless, as a more
  robust alternative James asked for directly**: a supervisor-only panel on
  the landing menu listing anyone who's signed up since last checked (name,
  email, company, mobile, date), reading straight from the existing
  `profiles` table rather than depending on outbound email at all —
  `supabase/0009_allow_supervisor_read_profiles.sql` is the one new
  one-time SQL step this needed (profiles was previously unreadable by the
  app under any account, by original design — see §2). Includes a
  "Download CSV" button (for sending welcome emails) and clears itself on a
  plain refresh or a fresh login, not only on an explicit dismiss.

**A documentation gap, found and fixed 2026-10-14:** this file was missing
real, already-shipped work — most importantly, Resend was already fully
configured as Supabase's custom SMTP provider (DNS verified, confirmed
working by James's own test) well before this file's previous "last
updated" date, and was never recorded here at all. Relying on this file
being current, an earlier reply in this same session wrongly told James
the email setup still needed doing from scratch. James supplied his own
complete record of the project conversation to correct this; §2–§6 below
have been reconciled against it. **The lesson driving this**: nothing said
in any one session persists to the next except what's written into this
file (or `PROGRESS.md`/`CLAUDE.md`) — a decision or a piece of completed
setup that only ever lived in chat is, from a future session's point of
view, exactly as if it never happened. Keep this file current as a matter
of course, not just at natural pauses.

**Engineering is fully caught up as of PR #235 (2026-10-14)** — every item
from James's last several rounds of live testing has been addressed and
deployed. PR #210 and earlier covered four showcase-recording bugs, a
dismissible "Resume Work in Progress" banner, Lock Taxonomy syncing to the
Library, a starter-sample seeding race fix, Audit's new case checks, and
Unlock gaining Lock's own confirm treatment (full detail in §2 and
`PROGRESS.md`). Since then: PR #211 brought this file's engineering summary
up to date (since superseded by this correction pass); PR #212 added a
dismissible "new version available" banner (polls a small `version.json`
marker written alongside each deploy) and three ERP Doctor book
recommendations on the landing menu; PR #213 fixed those book links being
illegible against the landing page's dark blue background; PR #214 added a
**supervisor role**, restricted to James's own account
(`jamesar@jar-and-a.com`) — starring Library entries as starter samples
(previously open to any subscriber) and an in-app Help editor are now
supervisor-only, and the groundwork is in place so that if/when tier limits
are ever built, his account is automatically exempt (see §2). PR #218 fixed
sign-up silently showing "check your email" for an already-registered
address; PR #219 root-caused and fixed the duplicate starter-sample Library
entries (see below).

**Both of the previously-open investigations below were root-caused and
resolved on 2026-10-14 (PRs #218, #219):**
- **Duplicate starter-sample entries — resolved.** Root cause: `Login.tsx`
  passed the signed-in email to `App.tsx` exactly as typed, while Supabase's
  own auth-state-change listener reports it lowercase-normalized moments
  later; any typed uppercase meant the app saw two distinct sign-in events
  for one login and ran starter-sample seeding twice, each pass's own "is my
  Library still empty?" check landing before the other's inserts had
  committed — confirmed via a brand-new test account that already showed 2
  copies of every sample on its very first sign-in, which ruled out stale
  session data as the cause. Fixed in three layers: `Login.tsx` now
  normalizes the email it reports; `library.ts` upserts seeded/imported
  copies on `(user_id, source_sample_id)` instead of always inserting a
  fresh row; and a new database constraint
  (`supabase/0007_prevent_duplicate_starter_sample_copies.sql`) makes a
  duplicate copy structurally impossible regardless of any future timing
  quirk — a real guarantee, not just a client-side check. All existing
  duplicates (3 affected accounts, 98 rows) were cleaned up via
  `supabase/0006_dedupe_existing_library_entries.sql`, and James confirmed
  all three accounts now show each sample once.
- **New-signup confirmation email not arriving — resolved, not a bug.** The
  test address (`james.a.robertson@the-erp-doctor.com`) had actually been
  used before; Supabase deliberately sends no email and gives no error when
  `signUp()` is called with an already-registered address (an
  anti-enumeration measure), which the app was silently treating the same
  as a genuine new signup. Fixed in `auth.ts` (PR #218): this case is now
  detected and reported honestly ("An account already exists for this
  email..."). Resend/SMTP itself was never broken — confirmed working again
  with a genuinely new test address.

**Commercial-setup status below (§4/§6) has been reconciled against
James's full record as of 2026-10-14**, but the Stripe account, the
WordPress pricing page publication, and the Outlook 365 registration are
all still exactly where the 2026-09-28 snapshot left them — nothing in
James's own record since then shows any of those three moving forward.
**Still worth confirming directly with James** rather than assuming,
since a gap exactly like this is what caused today's correction in the
first place.

<details>
<summary>Commercial-setup status as last recorded (2026-09-28) — click to expand</summary>

James was away from the project until **Friday 2026-10-02 at the earliest**
(moving house Wednesday 2026-09-30; packing takes up Tuesday). Nothing was
blocked on the engineering side — the app was fully shipped and deployed as
of PR #190. What was paused is the **commercial setup conversation**, which
was mid-flow when James stepped away. Here's exactly where that stood, so it
can pick up without re-deriving anything:

**Delivered to James, not yet actioned by him:**
- The WordPress-ready pricing page (a self-contained `<div>` + `<style>`
  snippet for a WordPress "Custom HTML" block — no plugin, no developer
  needed) was sent to him as a file. It's built and visually verified
  (desktop + mobile), but he has not yet pasted it into the-erp-doctor.com.
  It contains one placeholder he needs to fill in before publishing:
  `REPLACE_WITH_CONTACT` on the Enterprise tier's "Contact Us" link, currently
  pointing at `#`.
- That page's Free-tier button links to
  `https://drjamesarobertson-design.github.io/taxonomy_builder/?mode=register`
  — this works today because of PR #190 (`Login.tsx` now reads `?mode=register`
  from the URL and opens straight on the sign-up form).

**Conversation in progress — Stripe setup, one step at a time (James's
explicit instruction: "doing on a step-by-step one step at a time basis"):**
- **Step 1 was given**, not yet confirmed done by James: go to
  `https://dashboard.stripe.com/register`, create an account, verify email.
  No business/banking details needed yet — Stripe allows exploring the
  dashboard in **test mode** immediately; live/payout details can be added
  later, right before actually going live.
- **Do not jump ahead to step 2** (creating products/prices in the Stripe
  dashboard, or the Edge Functions work) until James confirms he's completed
  step 1 and is looking at the Stripe Dashboard. This pacing was his explicit,
  repeated request — respect it even after a multi-day gap.

**Answered, no action needed:** James asked whether there's a reason not to
do the Outlook 365 Azure app registration now, ahead of Stripe. Answer given:
no — it's free, independent of Stripe, and redirect URIs can be edited later.
He said he'd follow his own stated order (Stripe first) unless told
otherwise, so **do not start the Outlook 365 walkthrough unprompted** — wait
for him to ask for it, per §4 below.

**When James returns, the natural next questions to ask him (don't assume
the order — let him pick up wherever he wants):**
1. Did the Stripe account get created? If yes → give step 2 of the Stripe
   walkthrough (next: creating the Product/Price objects in test mode for
   the Professional and Enterprise tiers, ready for Checkout Session code).
2. Did the WordPress pricing page get published? If yes → confirm the
   `REPLACE_WITH_CONTACT` link was updated; if he wants help with the
   WordPress steps themselves (block editor vs. classic editor, etc.), that
   walkthrough hasn't been given yet — give it "one step at a time" per his
   standing preference.
3. Does he want to proceed with the Outlook 365 Azure app registration now,
   or hold it until Stripe is further along? Either is fine technically.
4. Sign-off still needed on the draft pricing numbers themselves (§4/§5
   below) before any tier-limit enforcement gets built into the app.

</details>

---

## 1. What this is

**Taxonomy Builder** (branded **The ERP Doctor Taxonomy Builder**) is a
facilitation tool for building structured hierarchical taxonomies — Chart of
Accounts, Product Class, Asset Class, Division, Location, Reason Codes, and
similar master-data lists — as master data for any downstream software
application (typically an ERP). It is not an automated generator: it guides a
user or small stakeholder group through the judgement calls of building a
clean, correctly-coded hierarchy, enforcing the structural conventions (5–9
items per level, ascending code order, ALL CAPS for structural entries,
Proper Case for posting-level entries, etc.) along the way.

**Live app:** https://drjamesarobertson-design.github.io/taxonomy_builder/
**Repository:** `drjamesarobertson-design/taxonomy_builder` (GitHub)
**Deploy:** automatic — every push to `main` rebuilds and redeploys via
GitHub Actions (`.github/workflows/deploy-pages.yml`), live within about a
minute.

---

## 2. What it can do today

### Account & sign-up
- Real accounts via Supabase Auth — Create Account, Log In, Forgot
  Password, all live.
- **Create Account collects Name, Company Name, and Mobile Number**
  (required, with an international dialling code, e.g. `+44 7700 900123`,
  validated client-side before submission) alongside the usual email/
  password. A "check your email to confirm your account" popup shows
  immediately after submitting.
- That contact data is stored two ways: in Supabase Auth's own user
  metadata (visible per-user under Authentication → Users → click a user →
  User Metadata), and copied automatically into a separate `profiles`
  table (`supabase/0001_create_profiles.sql`) — still pullable as a clean
  contact list straight out of Supabase's Table Editor as a CSV (Table
  Editor → `profiles` → export) if ever needed, but as of 2026-10-14 James
  doesn't need to go there day to day: see the in-app "new sign-ups" panel
  below. Originally this table had zero RLS policies at all (reachable only
  from inside the Supabase dashboard); `supabase/0009_allow_supervisor_read_
  profiles.sql` added one read-only policy scoped to James's own account,
  specifically so the app itself could show it to him.
- **New sign-ups panel** (James's ask, 2026-10-14, supervisor-only): a
  panel on the landing menu — same placement/shape as "Resume Work in
  Progress" — listing anyone who's signed up since James last saw it (name,
  email, company, mobile, sign-up date), with a "Download CSV" button for
  pulling the list to send welcome emails. Clears itself automatically on a
  plain browser refresh or a fresh log-in (not only on an explicit
  dismiss), so only genuinely new sign-ups since the last time he actually
  saw the panel ever show. Built as a more reliable, no-email-deliverability-
  question alternative to the Resend notification below, after James found
  the "did it even send" question hard to reason about from the email alone
  — see §0 for the full story (the email was in fact confirmed working).
- **Email delivery runs through Resend**, not Supabase's own default
  mailer (see §4 for the full setup record) — this is what makes
  confirmation/password-reset emails arrive reliably at any real inbox
  rather than hitting Supabase's test-only rate limit. A separate trigger
  (`supabase/0008_notify_supervisor_of_new_signup.sql`) also emails James
  directly on every new sign-up, confirmed working 2026-10-14 — the new
  sign-ups panel above is a second, independent way to see the same thing,
  not a replacement for this.
- **Supervisor role** (James's own account, `jamesar@jar-and-a.com`
  specifically, hardcoded — see `src/supervisor.ts`): capabilities
  restricted to this one account — marking/unmarking a Library entry as a
  starter sample (open to any subscriber until 2026-10-14; a database
  trigger now enforces this server-side, not just a hidden button), an
  in-app Help editor (edit any tooltip/help-page field directly, in place
  of downloading `help-text.csv` and editing it in Excel), a "Test
  Checkout" toolbar dropdown for exercising the real Stripe flow (§4), and
  (new, 2026-11-25) an **"Export Full Backup" toolbar button** — see
  below. Built as reusable infrastructure — no paywall exists yet to
  bypass most of this (see §4), but his account will be automatically
  exempt the moment one is.

### Disaster recovery (added 2026-11-25)
James asked directly what the disaster-recovery arrangements are, after
reading an article on the topic. Honest answer at the time: **code and
configuration are well covered** (this entire repository, full history,
in GitHub — the live site rebuilds from source automatically, so there's
no server to lose) — **the live database was not**. The Supabase project
is on the **Free plan**, which doesn't include automated backups; before
this, the only way to get data out was Supabase's own Table Editor,
table by table (as already used for `profiles` — see "Account &
sign-up" above).

Given the choice between upgrading the Supabase plan (for automated
backups) or a periodic manual export, James chose the latter. Built:
`supabase/functions/export-database-backup/index.ts`, a new Edge
Function — supervisor-only, **enforced server-side inside the function
itself** (checks the caller's own email, not just a hidden UI button,
same principle as every other supervisor-only capability in this
project) — which reads every row of every table (`profiles`,
`library_entries`, `subscription_plans`, `subscription_settings`,
`subscriptions`) using the service-role key, specifically because some
of these tables (`library_entries`) have no supervisor-read-all RLS
policy today — a backup needs everything, so this bypasses RLS entirely
for exactly this one purpose rather than weakening any table's existing
policies for everyday use. `src/databaseBackup.ts` calls it and saves
the result as one timestamped JSON file via the browser's save dialog
(the same `saveExportFile` mechanism every other export in this app
already uses). A new **"Export Full Backup"** toolbar button triggers
it, visible only to the supervisor account.

James was also given a full code-and-configuration backup directly (a
Git bundle — the standard format for a complete, restorable-elsewhere
repository copy — zipped with a README explaining what it does and
doesn't cover, and how to restore it). That covers the code side once;
it isn't a recurring mechanism — the "Export Full Backup" button above
is what's meant to be used periodically, for the data side, going
forward.

**Status: written, 2026-11-25, not yet deployed by James.** Same
deployment dance as `create-checkout-session` (§4): Supabase Dashboard →
Edge Functions → Deploy a new function → Via Editor → name it exactly
`export-database-backup` → paste the code → deploy → turn off "Verify
JWT with legacy secret" on its Settings tab, same reasoning as before
(this function does its own proper auth check in code).

### Core taxonomy editing
- The full coded-hierarchy grid: single-character code columns, configurable
  delimiter columns, description columns, per-level colour coding, ALL
  CAPS/Proper Case convention.
- Full row editing: type-ahead entry, case toggle, promote/demote (with
  children), alpha sort, manual drag reorder, insert/delete rows (including
  multi-row selections), copy/move blocks.
- Code validation: charset restrictions, ascending-order enforcement (hard
  rule, with an explicit Override), duplicate detection, soft warnings for
  item counts outside 5–9 and descriptions approaching their configured
  length limit.
- Deep undo/redo across every edit type.
- Notes on any entry, with a discreet on-row indicator.
- **Guided wizard** ("Simple Taxonomy"): a step-by-step build flow —
  headings, then sub-items, then coding — for a first-time or less technical
  user, with live Numeric/Alpha code-restriction prompts and mnemonic code
  suggestions. "One Column List with Multiple Character Codes" is its own
  separate menu entry for a genuinely flat list (no guided-wizard staging,
  since there's no hierarchy to build up through).
- **Audit Taxonomy**: a structured integrity walkthrough (missing codes,
  out-of-order codes, "Other" not last, oversized descriptions, outlier
  entries, a childless ALL CAPS heading, and — the other half of that same
  check — a heading with children left in the wrong case) that is required
  before Lock Taxonomy and offered before CSV export, or runnable standalone
  any other time. Most checks are hard (must be fixed or accepted before
  continuing); a deliberate ALL CAPS entry with no children (e.g. a section
  marker like "END OF LOCATIONS") can be explicitly accepted as correct
  rather than only fixed.
- **Lock Taxonomy**: freezes a taxonomy once it's live in an ERP — protects
  existing rows from destructive edits while still allowing controlled,
  audited additions ("Lock updates"). Both Lock and Unlock require typing
  the word (LOCK/UNLOCK) to confirm, with the signed-in account shown. Lock
  also adds the taxonomy to the Library if it isn't there already
  (prompting which category), and keeps that Library copy in sync on every
  later Lock/Lock Updates.
- **Format Descriptions**: a whole-taxonomy (or selected-range) bulk
  clean-up — "Capitalise and Proper Case All" brings every heading to ALL
  CAPS and every posting-level entry to Proper Case in one action, useful
  after importing scrappy or inconsistently-cased source data.

### Import
Four CSV import shapes, each recognised automatically from the file's own
structure and reachable from one "Import CSV ▾" toolbar menu:
1. **ERP Doctor Delimited Format** — this app's own one-character-per-column
   layout (also accepts the app's own Discrete Columns export).
2. **Third Party Concatenated Codes** — a file with one combined code per row
   (e.g. `"2111"`), split into per-level characters with a delimiter-position
   setup step.
3. **Multi-Column Description Table Without Code** — a file with no codes at
   all, one description column per level, exactly one populated cell per row
   at the position matching its level (the shape of a typical folder-
   structure export). Codes are left blank; the grid automatically hides its
   (empty) code columns until the user is ready to code it — toggleable
   anytime from Settings ("Hide Code Columns").
4. **Flat Code and Description List** — a plain two-column (code,
   description) file with no hierarchy at all.

Common import mistakes (wrong file type, unrecognised shape, structural
problems) are now flagged with a specific, fixable message rather than a
generic failure.

### Export
- **CSV**: Discrete Columns (matches the on-screen grid) or Concatenated
  (one padded, delimited value per posting-level row, for ERP import), each
  with a "no delimiter" variant.
- **Single Column CSV**: one combined `Code_Description` or `Code-Description`
  value per row, for pasting into another tool (e.g. a folder-naming scheme).
- **Excel (XLSX)**: full formatting parity with the on-screen grid (colours,
  ALL CAPS/Proper Case).
- **Export Block**: any selected row range, independent of a full export.

### Library (cloud, per-account)
- Every subscriber's Library is private, cloud-stored per account (Supabase),
  following them across devices.
- New subscribers are automatically seeded with a curated set of starter
  sample taxonomies on first sign-in; a "Check for New Samples" button lets
  existing subscribers pull in newly-published samples later, voluntarily
  rather than automatically — both this and the import step now show a
  visible progress/busy state so a slow check (with a few dozen samples to
  compare against) doesn't look stalled and invite a duplicate-triggering
  repeat click. Marking an entry as a starter sample is supervisor-only
  (James's account) as of 2026-10-14 — see "Account & sign-up" above.
- Import/export a Library bundle as a file (backup, migration, sharing a demo
  set); bulk Export to Excel/CSV for the whole Library in one action; "Import
  from Folder (Replace)" for batch-replacing a set of Library entries'
  content from a folder of files, fuzzy-matched against each entry's title.

### Folders (create real folders from a taxonomy)
Toolbar "Folders ▾" menu:
- **Local Hard Drive** — creates a real folder for every entry in the
  taxonomy (headings included, not just leaves), nested exactly as the
  taxonomy is, directly on the user's computer via the browser's File System
  Access API (Chrome/Edge only). Prompts for a destination (defaults to
  Documents) and an optional top-level folder name (default "Data") to keep
  the taxonomy's folders separate from whatever else is already there.
- **Outlook Client** — downloads a plain folder-path list plus a ready-to-run
  Outlook VBA macro; a one-time macro import in Outlook creates the matching
  mail-folder structure. Genuinely working today, not a placeholder.
- **Outlook 365** — not yet built. Designed to be a one-click "Sign in with
  Microsoft" experience for every licensee once a one-time Microsoft Graph
  API app registration is done (see §4 below).

### Help system
- A custom-styled hover tooltip on every toolbar button and every right-click
  menu item across the whole app (not the browser's plain `title=` tooltip).
- A dedicated, searchable Help page (toolbar "Help" button).
- Both are driven by one editable file (`public/help-text.csv`), downloadable
  in-app (Help page → "Download Help CSV") so James can edit and resend it
  without touching GitHub directly — or edited directly in-app via the
  supervisor-only "Edit Help" button (see "Account & sign-up" above), which
  still produces that same downloadable file at the end.

### Staying current
- A small, dismissible "A new version of Taxonomy Builder is available"
  banner appears for anyone with the app open in a tab across a new deploy
  (polls a small `version.json` marker written alongside each release),
  with a one-click Refresh.
- Three ERP Doctor book recommendations (Amazon links) on the bottom of the
  signed-in landing menu.

### Commercial — live
- **Billing is fully live**: a signed-in subscriber sees their own plan,
  status and limits on the "My Account" page (top-right toolbar), can
  start a 30-day free trial on any paid tier straight from there, and —
  once already paying — manage, switch, or cancel entirely through
  Stripe's own hosted Billing Portal. See §4.
- **"View Pricing"** (reachable from the Login screen and the signed-in
  landing menu) links straight to the real, live pricing page at
  `https://the-erp-doctor.com/taxonomy-builder-pricing/` — a standalone
  WordPress page, not part of this repository, built against the current
  4-tier structure. The old in-app Pricing overlay (a stale pre-Stripe
  mockup) has been removed entirely — see §0.

---

## 3. Architecture, in brief

- **Frontend**: React + TypeScript, built with Vite, hosted as a static
  single-page app on GitHub Pages. No server of its own.
- **Backend**: Supabase — Postgres (with Row Level Security) for accounts,
  Library storage, starter samples, and (new, see below) the subscription
  tier structure; Supabase Auth for sign-in/sign-up; Resend as the custom
  SMTP provider for auth emails (see §4). Twelve one-time SQL migrations
  exist (`supabase/0001`–`0012`), each a one-off manual step in Supabase's
  SQL Editor — eleven have been run; `0012` is new and **not yet run by
  James** (see §4, Stage C). `0001` creates the
  `profiles` table (James's own exportable contact list — see "Account &
  sign-up" in §2); `0002` creates `library_entries` (cloud Library
  storage); `0003` adds the starter-sample flag and its cross-account read
  policy; `0004` adds `source_sample_id` (for "Check for New Samples");
  `0005` restricts starter-sample flagging to James's supervisor account
  at the database level; `0006` was the one-time cleanup of the duplicate
  Library entries found 2026-10-14 (see §0); `0007` adds a unique
  constraint on `(user_id, source_sample_id)` so no account can ever again
  hold two copies of the same starter sample, closing that bug at the
  database level rather than relying on application timing; `0008` adds the
  Resend-via-pg_net trigger that emails James on every new sign-up (the
  Resend API key itself lives in Supabase Vault, not in this file — see §4);
  `0009` adds the one read-only policy that lets the app show James the new
  sign-ups panel (§2) from his own account; `0010` creates
  `subscription_plans` (the tier structure — prices, limits, feature
  gates — as live editable data rather than hardcoded constants, per
  James's explicit requirement) and `subscription_settings` (the single
  global "is Annual billing live yet" toggle), seeded with the 4-tier
  structure agreed 2026-11-24 plus one hidden `beta` row, readable by
  anyone (signed in or not — the Pricing page shows before sign-in too)
  and writable only by the supervisor account; `0011` creates
  `subscriptions` — one row per account, recording which plan it's
  actually on, defaulting every new signup to `free` via a trigger — with
  no write access for ordinary users at all, not even to their own row
  (only the trigger and, later, the Stripe webhook function can ever
  change it); `0012` adds two nullable columns to `subscription_plans` for
  each paid tier's Stripe Price ID, filled in by hand once the real IDs
  are known (see §4, Stage C).
- **Supabase Data API grants — new requirement from 30 October 2026
  onward.** Supabase emailed James (2026-10-21) that from that date, a
  newly *created* table in the `public` schema no longer automatically
  gets Data API access — without an explicit `grant` statement, PostgREST/
  supabase-js gets "permission denied" even if RLS policies are otherwise
  correct. Confirmed this does not affect any table that already exists in
  the live project (every migration above predates the change, and
  Supabase's own email says existing tables keep their current grants) —
  nothing to do for anything already shipped. It DOES mean any *future*
  migration creating a new table needs its own explicit grants alongside
  its RLS policies, e.g.:
  ```sql
  grant select on public.your_table to anon;
  grant select, insert, update, delete on public.your_table to authenticated;
  grant select, insert, update, delete on public.your_table to service_role;
  ```
  — add this to this list of required habits for any new migration file
  from here on, the same way RLS policies already are.
- **Local file system integration**: the File System Access API (Chromium
  browsers only — Chrome, Edge) powers "Choose Export Folder" and "Folders →
  Local Hard Drive". No equivalent exists in Firefox/Safari; both features
  degrade to a clear message rather than failing silently.
- **No server-side component of its own exists yet.** This matters directly
  for billing (below): anything needing a secret credential (a Stripe secret
  key, a Microsoft Graph client secret) cannot live in the frontend and will
  need a small serverless function — Supabase Edge Functions are the natural
  choice, since Supabase is already the one backend piece in place.

---

## 4. Commercial status and what's still needed from James

### Pricing — 4-tier structure agreed 2026-11-24, dollar amounts confirmed final 2026-12-03

Superseding the earlier 3-tier (Free/Professional/Enterprise) draft entirely.
Worked through directly with James across two revisions of his own pricing
spreadsheet; the structure, mechanics, features and dollar amounts below are
all decided — James, 2026-12-03: "let us go with the existing dollar
amounts, we can increase later once we are getting customers":

| | Free | Basic | Advanced | Enterprise |
|---|---|---|---|---|
| Monthly | $0 | $19.99 | $39.99 | $99.99 |
| Annual (total/yr, 25% off monthly) | $0 | $179.91 | $359.91 | $899.91 |
| Code/description columns | Up to 3 | Up to 6 | Up to 9 | Up to 15 (app max) |
| Rows | Up to 30 | Up to 60 | Up to 120 | Unlimited |
| Library entries | 3 | 6 | 12 | Unlimited |
| Lock Taxonomy | No | No | Up to 6 taxonomies | Unlimited |
| Taxonomy Audit | No | No | Yes | Yes |
| Chart of Accounts Wizard | No | Yes | Yes (incl.) | Yes (incl.) |
| Function Master | No | No | Yes | Yes |
| Location Master / Division Master | No | No | No | Yes |
| All taxonomy types | No | No | No | Yes |
| Create Folder Structure — Local Drive / Outlook | No | Yes | Yes | Yes |
| Import from GL Analyser / Export to GL Builder | No | No | "When available" | "When available" |
| Comprehensive help, full sample library, CSV import/export | Yes | Yes | Yes | Yes |

**No money-back guarantee is offered** — the 21-day guarantee originally
agreed 2026-11-24 was reconsidered and dropped 2026-12-07 while building
the real pricing/landing pages (James: "21 day money back can stay
removed – the page is correct without it"); neither page mentions it any
longer. "When available" against the GL Analyser/GL Builder rows is
deliberate — both are separate, not-yet-built products (§5); these are
forward-looking marketing commitments, not something to try to enforce
in code before they exist.

**Mechanics decided alongside the numbers (2026-11-24):**
- **Annual billing**: a flat discount off monthly (25% to start, i.e. "3
  months free" framing — considered against 30/40/50% and kept at 25% as
  the more conventional, less revenue-aggressive choice). Stored as an
  exact, independently-editable two-decimal amount per tier, **not**
  computed at runtime — Stripe Price objects are immutable per amount
  regardless, so changing this later always means creating a new Price
  object (with a separate decision at that time on whether existing
  subscribers move to it or stay on their original price). Shown at launch
  — not hidden — with Monthly/Annual as a toggle, but Annual is labelled
  **"Coming soon"** rather than actually purchasable, so turning it on
  later is a label change, not new engineering. The toggle shows the
  annual *total* (e.g. "$179.91/yr"), not a monthly-equivalent figure.
  Quarterly and Half-Yearly were considered and explicitly dropped.
- **Category names and the break-points themselves must be data James can
  edit, not hardcoded constants** — his explicit requirement, since he
  expects to tune them with real-world experience. Plan: a small Supabase
  table (tier name, price, each numeric/feature limit), editable the same
  way `help-text.csv`/the in-app Help editor already work for his
  supervisor account — not a new mechanism, the same one reused.
- **A real conflict caught and fixed**: the original draft offered Lock
  Taxonomy at Basic while gating Audit Taxonomy (a hard prerequisite for
  Lock) to Advanced+. Resolved by moving Lock up to Advanced+ alongside
  Audit, so no tier is ever sold a feature it structurally can't use.
- **Lower tiers see the full starter-sample Library, not a cut-down one** —
  but a sample whose column/row count exceeds that tier's own limits opens
  **read-only** rather than being hidden or blocked. Confirmed feasible at
  a moderate size: reuses the existing Lock Taxonomy "viewable, can't be
  destructively edited" plumbing rather than needing a new mechanism built
  from scratch. Scoped as its own stage below (Stage D), not assumed free.
- **"Create Folder Structure on Local Drive" and "...in Outlook" need no
  new engineering** — both already exist and work today (§2: Local Hard
  Drive, and the Outlook Client VBA-macro flow). Gating them per tier is
  just the same limit-check every other capability needs. This is
  distinct from **Outlook 365** (§4 below, "one-click" Microsoft Graph
  sign-in), which genuinely isn't built and stays its own separately-
  scheduled piece of work — no dependency forces an order between them.
- **Beta tester override**: a hidden tier/flag giving full tier-equivalent
  access at no charge, explicitly still excluded from the supervisor-only
  Edit Help capability regardless of that override.
- **30-day free trial, agreed 2026-12-02, built and deployed 2026-12-03
  (PR #320)**: every paid tier's Checkout Session now carries
  `trial_period_days: 30`, card required upfront (Stripe's own simplest
  default, per James's "stick with the free trial as per the spreadsheet
  ... we can get more sophisticated once we start getting customers").
  James's own worry going in — a trial subscriber builds a large
  taxonomy at a high tier, then reverts to a lower one once the trial
  ends and can't pay — was already solved by the read-only-over-limit
  mode (above): any taxonomy over the current plan's cap simply opens
  read-only with a clear explanation, whoever owns it. No change was
  needed to the app's own access-gating logic: `isExpired()`
  (`src/subscription.ts`) only ever compares `current_period_end`
  against now, never the Stripe `status` string, and Stripe sets
  `current_period_end` to the trial's own end date while `status` reads
  `'trialing'` — so a trialling subscriber is already granted full
  access through the trial automatically.
- **"Maintenance" tier, raised 2026-12-02, deliberately deferred**:
  James has had pushback on charging the full rate indefinitely once a
  subscriber has finished building their taxonomies, locked them, and
  loaded them into GL Builder/the ERP — at that point they're mostly
  using Lock Taxonomy's own controlled-maintenance functions (Insert Row
  with a reason, Mark as Delete) rather than the full feature set. His
  idea: a long-term discount (he mentioned ~50%) on the core license
  (Basic/Advanced/Enterprise), with a small new-taxonomy cap (he
  mentioned 50 rows/3 columns) rather than full building capacity, while
  Insert Row and Mark as Delete on already-locked taxonomies stay fully
  available. James's own call: wait until there are actual subscribers
  to learn from before deciding the exact numbers, rather than guess now
  and redo it later. Flagged here only so it isn't forgotten — no
  architecture work needed in advance, since every plan's limits (caps,
  price, feature gates) already live as ordinary rows in
  `subscription_plans`, not hardcoded; a future "Maintenance" tier is a
  new row with its own numbers and its own Stripe price, not new code.
- **When someone registers, the chosen tier is logged** at signup (a field
  on the existing `profiles` table or a new `subscriptions` table), kept
  in sync by the Stripe webhook once billing is live as the single system
  of record for "what plan is this account on."
- **Two new feature asks, agreed, not yet built**:
  - A **paid-subscriber report** (supervisor-only) — reuses the existing
    "new sign-ups" panel's exact list+CSV-download pattern, once the plan
    field above exists.
  - **Email notification on starred-Library updates** — when James updates
    a starter sample, notify only the subscribers who actually hold a copy
    of that sample (via the existing Resend infrastructure), pointing them
    at the existing "Check for New Samples" pull mechanism rather than
    silently overwriting their own copy. James expects his starter set to
    be largely complete at launch and updated only rarely, so this doesn't
    need heavyweight automation — a simple, occasionally-triggered action
    is enough.
- **Tax (EU/US VAT, minimum thresholds)**: deliberately parked until Stripe
  setup is actually underway — **Stripe Tax** (a built-in Stripe feature)
  is the practical mechanism to reach for then. Anything with real
  compliance liability (e.g. whether James must register somewhere because
  of a threshold) still wants a real accountant's sign-off, not Claude's.

**Subscription/renewal mechanics James specified earlier, unchanged and
still to be built**: billing renews monthly or annually (quarterly/
half-yearly dropped — see above). On expiry, login is hard-blocked (no
grace-period access) with a clear "your subscription has expired — renew
here" screen in place of the app. Staged reminder emails before that point:
one month out, one week out, one day out, then an expired notice, then a
follow-up nudge if still unrenewed — each sent through the same Resend
infrastructure as the auth emails (see below).

### Delivery plan — agreed 2026-11-24, bite-sized stages, in order
1. **Stage A — business decisions**: done, except final dollar break-points
   (James's own further thought, not blocking the rest).
2. **Stage B — Stripe account/product setup, step by step**: create the
   account (`dashboard.stripe.com/register`, verify email, test mode
   available immediately, no banking details needed yet) → create test-mode
   Product + Price objects for each paid tier (Monthly now; Annual Price
   objects can be created in test mode too, ready for when Annual goes
   live) → enable Stripe Tax → obtain the test-mode publishable key.
   **Done, 2026-11-24** — see §0/§4 "Payment processing" for the full record.
3. **Stage C — Supabase plumbing**: the tier-config table — **done,
   2026-11-24** (`supabase/0010_create_subscription_plans.sql`); the
   per-account plan record, defaulting every signup to Free — **done,
   2026-11-24** (`supabase/0011_create_subscriptions.sql`), both run
   successfully by James; the Checkout Session and webhook Edge Functions,
   the renewal/expiry state machine and the staged reminder emails —
   **all done, 2026-11-25, tested live by James** — see §0.
4. **Stage D — app-side enforcement** — **built in full, 2026-11-25, then
   tested live by James and confirmed working end to end, 2026-12-02**:
   the numeric caps (columns/rows/Library entries/locked taxonomies) and
   the workflow-type gates (reusing the existing `WORKFLOW_LEVELS`/Cubic
   Business Model structure) wired to the live tier config; the
   read-only-over-limit mode, which — after live-testing feedback — now
   applies to any oversized Library entry regardless of ownership, not
   just starter samples; the "subscription expired, renew here"
   hard-block screen, confirmed via a real Stripe test-mode renewal.
   See §0 for the full breakdown.
5. **Stage E — reporting & notifications** — **done, 2026-12-03**: the
   paid-subscriber report; the starred-Library-update subscriber-facing
   mechanism and its email notification. See §0.
6. **Stage F — WordPress** — **done, 2026-12-07**: a fresh pricing page
   built against the current 4-tier structure and published at
   `https://the-erp-doctor.com/taxonomy-builder-pricing/` (a standalone
   WordPress "Custom HTML" block page, no plugin needed); the app's own
   "View Pricing" now links straight to it, and the old in-app Pricing
   overlay is deleted. See §0.
7. **Stage G — go live**: Stripe account to live mode (banking/payout
   details added at this point, not before); one real, small end-to-end
   test payment; launch.

### Email delivery — Resend, configured and working
Supabase's own built-in mailer is explicitly test-only (a handful of
emails/hour, not meant to carry real traffic) — all confirmation/
password-reset emails now route through **Resend** instead, configured as
Supabase's custom SMTP provider:
- Resend account: `jamesar@jar-and-a.com`. Sending domain
  `the-erp-doctor.com`, DNS-verified (SPF/DKIM records at the registrar).
- Supabase → Authentication → Emails (relocated from "SMTP Settings" in an
  earlier Supabase UI) → Custom SMTP: host `smtp.resend.com`, port `465`,
  username the literal word `resend`, password a Resend API key (starts
  `re_...`, generated from Resend → API Keys — **not** an arbitrary chosen
  password), sender an address on the verified domain (e.g.
  `noreply@the-erp-doctor.com`).
- **Confirmed working** by James's own end-to-end test (Create Account +
  Forgot Password, both arrived correctly) once this was set up.
- **2026-10-14 incident, resolved same day:** a signup confirmation email
  didn't arrive for `james.a.robertson@the-erp-doctor.com`. Cause: that
  address had been used before — Supabase deliberately sends no email and
  gives no error for an already-registered address (an anti-enumeration
  measure), which the app was silently treating as a normal new signup. Not
  a Resend/SMTP problem at all; confirmed still working correctly with a
  genuinely new address. Fixed in `auth.ts` (PR #218) so this case is now
  reported honestly instead of silently.

### Payment processing — recommendation: Stripe direct, skip WooCommerce
- The product is a software subscription, not a shopping-cart purchase —
  WooCommerce's whole model (product catalog, cart, shipping) doesn't fit,
  and its subscription-billing capability is itself a separate paid
  extension that would then need custom code to sync back into this app's
  Supabase-based accounts anyway. Two systems of record for "has this person
  paid?" is a recipe for support tickets.
- Going directly to **Stripe Checkout** (hosted, no PCI burden) plus the
  **Stripe Customer Portal** (so subscribers manage/cancel their own plan)
  keeps ONE system of record: Stripe's subscription status flows via webhook
  straight into the same Supabase database everything else already uses. The
  marketing website's only job becomes a "Sign Up" / "Upgrade" link into the
  app.
- **Architecture plan**: two small Supabase Edge Functions — one to create a
  Checkout Session when a user clicks "Upgrade," one to receive and verify
  Stripe's webhook and update that user's `plan` in Supabase. Neither needs
  handled in this app's frontend code at all.

**Needed from James:** a Stripe account. His old one (from ~7 years ago) is
untraceable — a fresh account is the right call. Once created, from the
Stripe Dashboard: the publishable key (safe to share), the secret key, and
(once a webhook endpoint is configured) a webhook signing secret. **None of
these should be pasted into chat** — once the account exists, the secret
key and webhook secret should go directly into Supabase's own dashboard
(Project Settings → Edge Functions → Secrets), the same way Supabase's own
credentials never leave that dashboard today.

**Status — Stage B complete as of 2026-11-24.** Walked through live, one
step at a time, in a single session: Stripe account created (test
mode/sandbox); Stripe Tax enabled in the sandbox (live-mode activation is
a Stage G, go-live step, not needed yet); all three paid-tier Products +
Prices created in GBP, Monthly billing, **tax-exclusive** (James's call —
the advertised price is net, local tax is added on top at checkout,
standard for B2B software — see §0 below for the full reasoning), using
the draft dollar-figure-as-pounds amounts from §4's pricing table (Basic
£19.99/mo, Advanced £39.99/mo, Enterprise £99.99/mo) as placeholders —
trivial to change later since nothing here is live. Test-mode publishable
key obtained: `pk_test_51UfL2jFJfNMrOj5R1LVzxrlVK7jSA1bLth2c75mD4L27l29ZZazVsVMv2wYLFi5m3MUtnnV06GwawTikhYNkHq3O00qV4AC9E3`
— safe to record (publishable keys are meant to be public, embedded in
frontend code). **The secret key was correctly never shared in chat** —
per the rule above, it goes straight into Supabase's own dashboard once
Stage C's Edge Functions are actually being built, not before.

One live-UI note for whoever picks up this walkthrough next: Stripe's
current dashboard no longer has a literal "Developers" sidebar entry —
API keys are reached directly at `dashboard.stripe.com/test/apikeys`
(or `/live/apikeys` once live), and the publishable key shows as a
separate button/panel near the top of that page rather than in the main
"Secret keys" table.

**Open issue on the live account, unrelated to the above (2026-11-24):**
confirming his email took James straight into Stripe's live-account
activation flow (business/bank details), ahead of where Stage G would
otherwise have asked for it. That surfaced an automated "Know Your
Business" compliance flag — an unrecognised "missing director" Stripe
says is required but which James has no association with. Stripe Support
couldn't resolve it on first contact. Confirmed with James this is
entirely a live-account verification matter, structurally unable to touch
the sandbox — nothing in Stage B through F depends on it in any way; it
only blocks Stage G (accepting real payments), which is not imminent.
Needs revisiting with Stripe (a different support escalation, or
supporting documents such as a Companies House extract) whenever James is
ready to actually go live — not before.

**Next:** Stage C (Supabase plumbing — the tier-config table, the
Checkout-Session/webhook Edge Functions, the renewal/expiry + reminder-
email mechanics) is mostly engineering work on this side, with a couple of
one-time steps for James along the way (similar in shape to the existing
Supabase SQL migrations already run for the Library/supervisor features).
Not started yet — a deliberate pause point was offered after Stage B,
since this is a different kind of work from the dashboard click-through
above and warrants being its own bite-sized chunk.

### Outlook 365 — needs a one-time Microsoft 365 app registration
For "Sign in with Microsoft" to be genuinely one-click for every future
licensee (per James's explicit ask — "really easy for someone who licenses
the software to action"), a multi-tenant Azure AD (Entra ID) app registration
needs to be created once, by the ERP Doctor, with delegated Microsoft Graph
permission to read/write mail folders. This is a one-time setup cost that
then makes the feature effortless for every subscriber afterward — they
would just click "Connect Outlook 365," sign in with their own Microsoft
work/school account, and approve access. Not started yet; needs James's
decision to proceed (and access to a Microsoft 365 admin account to register
the app) before it can be built.

**Status:** James asked whether there's a reason to delay this registration
until after Stripe is set up. Answer given (2026-09-28): no technical reason
— it's free, independent of Stripe, and redirect URIs can be edited later;
if anything, earlier is better since app-registration review can have some
lead time. He said he'd follow his own stated order (Stripe first) unless he
says otherwise — so wait for him to ask before giving the step-by-step for
this, rather than starting it unprompted.

### The website (the-erp-doctor.com) — admin access not needed for the above
Site: `https://the-erp-doctor.com/`; admin: `https://the-erp-doctor.com/admin`
(WordPress, with WooCommerce already installed but unused). None of the
billing or Outlook work above touches the WordPress marketing site — the
paywall logic lives entirely in this app plus Supabase plus Stripe.

**Stage F done, 2026-12-07**: a standalone, self-contained pricing page
(`<div>` + `<style>`, a single WordPress "Custom HTML" block, no plugin
or developer needed) is live at
`https://the-erp-doctor.com/taxonomy-builder-pricing/`, built fresh
against the current 4-tier structure (replacing an earlier, never-
published file built against the old 3-tier draft). "Contact Us" was
simplified to "Start Free Trial" at James's own prompt (Stripe treats
all three paid tiers identically, so there's no reason Enterprise
needs a different, non-self-serve path). If direct edits to the
WordPress site are ever needed again, the safe way to grant access is a
WordPress **Application Password** (Users → Profile → Application
Passwords in `wp-admin`) scoped just for that purpose — not the real
admin login (not needed for this round; James pasted the HTML himself
each time, straight into the Custom HTML block).

---

## 5. GL Analyser Management Application — a separate, parked future product

A second, substantially bigger product, deliberately set aside (James's own
call, "let us park what I will call the GL Analyser Management Application
for now... I still have quite a bit to do on Taxonomy Builder") to return
to once there's bandwidth — not started, no repo or Supabase project set
up for it yet. Recorded here in full so picking it back up doesn't require
re-deriving any of this.

- **What it is**: a from-a-trial-balance tool that produces first-draft
  Division/Location/Function/Chart-of-Accounts tables from a client's real
  data — a genuinely new product, not an extension of Taxonomy Builder.
  James and a separate "Claude Chat" conversation (not this codebase)
  already produced a full business workflow document and an application
  specification for it — both exist as files outside this repository, not
  yet reviewed line-by-line against this repo's own conventions.
- **Proposed delivery shape, as last discussed**: Phase 1 (core wizard, no
  billing — auth, file upload, a four-step wizard calling Claude
  server-side with code execution, review/download, iterative refine,
  usage logging), ballparked at 12–22 sessions to a deployed, free-Beta-
  ready state; Phase 2 (Stripe billing) ~3–6 sessions; Phase 3 (dashboards/
  hardening) ~3–6 sessions — roughly 18–34 sessions end to end, Phase 1
  alone enough to run real Beta engagements on.
- **Licensing model, as James specified it**: separate from Taxonomy
  Builder's own recurring subscription — GL Analyser priced as an initial
  one-off per engagement, not a subscription (possibly unified into one
  combined subscription across all three tools later, but not now). GL
  Builder (the third, long-mentioned tool) is explicitly "NOT on the radar
  yet" — no plan, no timeline.
- **Cost ceiling**: James set a rough ~£50/month ceiling on the AI/compute
  cost per engagement as a constraint to design within — not yet validated
  against real numbers (needs the actual prompt/spec files sized for token
  cost, and a technical spike against one real anonymised trial balance,
  before a confident per-engagement cost figure can be given).
- **Payment shape under discussion**: James's own suggestion — 50% upfront,
  50% on delivery — fits a "payment before AI work" constraint and would be
  straightforward in Stripe once Phase 2 is reached.
- **To pick this back up**: review the business workflow + specification
  files James supplied, run one technical spike against a real (anonymised)
  trial balance to tighten the Phase 1 estimate, confirm the domain/
  subdomain it should live at, and set up a new repo + Supabase project
  only once actually starting (deliberately not done ahead of time — "no
  benefit to an empty repo sitting idle").

---

## 6. Open items awaiting James's input

- [x] ~~Duplicate starter-sample Library entries~~ — resolved 2026-10-14
      (PR #219): root-caused, fixed in code, existing duplicates cleaned up,
      and a database constraint now prevents recurrence. See §0.
- [x] ~~New-signup confirmation email not arriving~~ — resolved 2026-10-14
      (PR #218): was a reused test address, not a broken setup; fixed so the
      app now reports this honestly. See §0.
- [x] ~~Audit Taxonomy / Lock Taxonomy tier conflict~~ — resolved 2026-11-24:
      Lock moved up to Advanced+, alongside Audit. See §0/§4.
- [x] ~~Where does WooCommerce fit?~~ — reconfirmed 2026-11-24: nowhere: it
      plays no role, per the existing "Payment processing" recommendation.
- [x] ~~James to finalise the exact dollar break-points for the 4 tiers~~ —
      done 2026-11-25: set directly in Stripe; James has also emailed
      colleagues for marketability feedback, so treat as settled unless he
      revisits it himself.
- [x] ~~James to deploy `supabase/functions/export-database-backup/
      index.ts`~~ — done 2026-11-25, tested successfully (a real backup
      download covering all five tables).
- [x] ~~Create the Stripe account and the paid-tier Products/Prices~~ —
      done 2026-11-24 (Stage B, §4): account created, Stripe Tax enabled in
      the sandbox, Basic/Advanced/Enterprise all created in GBP/Monthly/
      tax-exclusive, test-mode publishable key recorded.
- [x] ~~Run `supabase/0010_create_subscription_plans.sql`~~ — done
      2026-11-24: both tables created successfully in Supabase.
- [x] ~~Run `supabase/0011_create_subscriptions.sql`~~ — done 2026-11-24:
      the per-account plan record, defaulting every signup to Free.
- [x] ~~Add the Stripe secret key to Supabase's Edge Function secrets~~ —
      done 2026-11-24 (as `STRIPE_SECRET_KEY`).
- [x] ~~Run `supabase/0012_add_stripe_price_ids.sql` and populate the
      three paid tiers' monthly Price IDs~~ — done 2026-11-24.
- [x] ~~Deploy `supabase/functions/create-checkout-session/index.ts`~~ —
      done 2026-11-24, under the correct name, with "Verify JWT with
      legacy secret" turned off per Supabase's own recommendation.
- [x] ~~Build a minimal "Upgrade" entry point to test the Checkout
      function~~ — done 2026-11-24: a supervisor-only "Test Checkout ▾"
      toolbar dropdown, three paid tiers.
- [x] ~~Test Checkout live, including a full real test payment~~ — done
      2026-11-24: all three tiers opened a real Stripe Checkout page,
      Stripe's test card (`4242 4242 4242 4242`) was accepted, and Stripe
      redirected cleanly back to the app in the same tab afterward
      (confirmed as correct, expected behaviour, not a bug). Nothing in
      the app visibly reacted yet — expected, since that's the webhook's
      job, not yet built.
- [x] ~~Register the webhook in Stripe, add its signing secret, write/
      deploy the webhook Edge Function, and test end-to-end~~ — done
      2026-11-25 (Stage C3, §0/§4): a real test payment correctly moved a
      test account's `plan_key` from `free` to `basic`. **Stage C3 is now
      fully complete.**
- [x] ~~Build the renewal/expiry state machine and staged reminder
      emails~~ — done 2026-11-25 (Stage C4, §4): `stripe-webhook` now keeps
      renewals/cancellations accurate, and the staged reminder emails
      (30d/7d/1d/expired/followup) were tested live and fire correctly at
      the right day-boundaries. **Stages C1–C4 are now fully complete.**
- [x] ~~Resolve the live Stripe account's "missing director" compliance
      flag~~ — resolved, 2026-12-03: James confirmed it's dummy test data,
      not a real issue, and the live account is fine.
- [x] ~~Wire app-side tier enforcement: numeric caps, workflow-type gates,
      the read-only-over-limit Library mode, and the expired-subscription
      block screen~~ — built in full, 2026-11-25 (Stage D, §0/§4); **the
      numeric caps, workflow-type gates, and read-only-over-limit mode are
      now tested live and confirmed working** (v 1.21) — the last round
      widened read-only-over-limit to every Library entry, not just
      starter samples, at James's explicit direction.
- [x] ~~Run `supabase/0014_add_locked_taxonomy_count.sql`~~ — done,
      2026-11-25; the Lock Taxonomy count cap is tested live and working.
- [x] ~~Test the Expired-subscription hard-block screen~~ — done,
      2026-12-02: James set his own account's `current_period_end` to a
      past date in Supabase, hit the hard-block screen, renewed through a
      real Stripe test-mode Checkout, and was logged back in cleanly.
      **Stage D is now complete in full.**
- [x] ~~Fix Insert Row's gap-check missing existing blank rows sharing the
      same code gap~~ — done, 2026-12-01/02.
- [x] ~~Fix the empty autofill-style pop-up on code cells~~ — done,
      2026-12-02 (`autoComplete="off"`, a Chrome/Edge OTP-autofill
      heuristic, not an app bug).
- [x] ~~Fix the ascending-code check wrongly applying to ancestor columns,
      and block code entry on a description-less row with a clear
      message~~ — done, 2026-12-02 (two related fixes).
- [x] ~~Replace every native `alert()`/`confirm()` with a custom
      "Taxonomy Builder says" dialog~~ — done, 2026-12-02, at James's
      explicit request, after establishing a native dialog's "<domain>
      says" attribution can't be overridden by any page.
- [x] ~~Decide and build the free trial's mechanics~~ — done, 2026-12-03
      (PR #320): 30 days, all three paid tiers, card required upfront;
      deployed live (Edge Function redeployed by James). See §4.
- [ ] Decide the "Maintenance" tier's exact numbers (discount %, new-
      taxonomy caps) once there are actual subscribers to learn from —
      deliberately deferred by James, not forgotten; do not re-raise
      without a real reason. See §4.
- [x] ~~Investigate a Library duplicate-name detection regression James
      flagged as a separate issue during Stage D testing~~ — resolved,
      2026-12-02/03: no duplicate-title check had ever existed anywhere
      in the codebase (not a regression); a real one has now been built
      (Add to Library, New Version, and Library-sidebar rename all block
      a title collision under the same heading) and confirmed working.
- [x] ~~Build the paid-subscriber report~~ — done, 2026-12-03, confirmed
      working live: a supervisor-only "Paid Subscribers" toolbar button
      (full current list + CSV) plus a "new paid subscriber" banner.
- [x] ~~Build the starred-Library-update subscriber-facing mechanism~~ —
      done, 2026-12-03, confirmed working live (via a two-account test):
      "Check for New Samples" now also surfaces a held copy whose source
      has been updated (replace in place) or removed/un-starred (Keep or
      Remove).
- [x] ~~Build the starred-Library-update **email notification**~~ — done,
      2026-12-03: a supervisor-only "Notify Subscribers of Update"
      context menu item, confirmed before sending, reporting back how
      many were actually notified. **Stage E is now complete in full.**
- [x] ~~Fix the duplicate-title check excluding starred entries~~ — done,
      2026-12-03: a starred entry's own exclusion (copied from the
      unrelated entries-cap check) let a duplicate past the collision
      check; the exclusion is gone.
- [x] ~~Fix the items-per-level warning firing at exactly 7 entries~~ —
      done, 2026-12-03: two independent copies of the same check both
      used `>= 7` instead of `> 7`, which also explained a report of
      needing two separate Overrides for one edit.
- [x] ~~Fix the invisible "View Pricing" link on the landing menu~~ —
      done, 2026-12-03 (wrong text colour for the dark background it
      sits on).
- [x] ~~Decide what to do about the in-app Pricing panel showing stale,
      never-connected pricing~~ — resolved, 2026-12-03: James decided to
      drop the in-app prices entirely; "View Pricing" will point at the
      website once Stage F updates it with final dollar amounts.
- [x] ~~Build a "My Account" page~~ — done, 2026-12-03 (PR #322, moved
      into the top-right toolbar per James's own UI-consistency feedback,
      PR #324): email, plan, status (including the free-trial end date),
      and live numeric/feature limits, confirmed working live.
- [x] ~~Wire up the Stripe Billing Portal~~ — done, 2026-12-03 (PR #322's
      `create-portal-session`): an already-paying subscriber's "Manage
      Subscription" hands off to Stripe's own hosted page for switching
      tiers, updating the card, or cancelling; configured in Stripe
      (Cancellations, Upgrades/downgrades with the three paid Products
      added, Payment methods) step by step with James, and confirmed
      working live.
- [x] ~~Give an ordinary Free-tier subscriber a real way to upgrade~~ —
      done, 2026-12-03: previously the only path into Checkout was the
      supervisor's own hidden Test Checkout dropdown; the Account page's
      "Upgrade to ..." buttons are the first real, self-service one.
- [x] ~~Fix duplicate live Stripe subscriptions on repeated Checkout~~ —
      done, 2026-12-03 (PR #323): found live when repeated test upgrades
      left several simultaneously-active subscriptions on one customer;
      `create-checkout-session` now refuses a new Checkout Session while
      one is already live.
- [x] ~~Fix the webhook resetting a live subscription's plan to Free on
      an unrelated cancellation~~ — done, 2026-12-03 (PR #325): cleaning
      up leftover duplicate test subscriptions reset James's own plan to
      Free even though a different, still-live Advanced trial was the
      real current one; the webhook now skips an event about an
      already-ending subscription unless it matches what's on record,
      and derives `plan_key` from the subscription's actual Stripe Price
      rather than its metadata (the Portal doesn't update metadata on a
      plan switch).
- [x] ~~Fix a trialling subscriber briefly (or indefinitely) showing as
      "renewing" instead of on a free trial~~ — done, 2026-12-03 (PR
      #326): `handleCheckoutSessionCompleted` hardcoded `status:
      'active'` on first grant rather than reading the subscription's
      real status; confirmed, at James's own explicit check, that this
      was a real gap and not a test-mode artifact.
- [x] ~~Build and publish the WordPress pricing page, and point "View
      Pricing" at it~~ — done, 2026-12-07 (PR #328, Stage F): a fresh
      page built against the current 4-tier structure, live at
      `https://the-erp-doctor.com/taxonomy-builder-pricing/`; the app's
      "View Pricing" now links there, and the old in-app overlay is
      deleted. See §0.
- [ ] Outlook 365 Microsoft Graph app registration — was explicitly
      parked by James, 2026-12-03, until payment and the website (Stage
      F) are both done; Stage F is now done, so this is unblocked
      whenever James wants to raise it himself — do not raise it
      proactively. See §4.

*See §0 above for the immediate "pick up here" summary of this list.*

---

## 7. Where to look for more detail

- **`CLAUDE.md`** — the original functional specification (data model,
  facilitation workflow, conventions) plus a standing amendment noting the
  project has moved well past its original "v1" scope.
- **`PROGRESS.md`** — the detailed, round-by-round engineering history: every
  PR, what changed and why, in the order it happened. The best place to
  answer "why does X work this way?" The "Current status" section there is
  being kept as the authoritative technical snapshot for anyone (or any AI
  session) picking up the codebase; this document is the higher-level
  business-and-product briefing that sits alongside it.
