// Real authentication via Supabase (supabaseClient.ts) — replaces the previous fully-static,
// no-backend hardcoded login list (this file used to hold a manually-seeded salt+hash per
// person). Registration, login, password reset/set and session persistence are now all handled
// server-side by Supabase; this file stays as a thin wrapper so the rest of the app doesn't
// need to import '@supabase/supabase-js' directly, and so the login-related pieces (Login.tsx,
// App.tsx) have one stable place to call into.

import type { AuthChangeEvent, Session } from '@supabase/supabase-js';
import { supabase } from './supabaseClient';

export async function signIn(email: string, password: string): Promise<{ error: string | null }> {
  const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
  return { error: error?.message ?? null };
}

export interface SignUpProfile {
  fullName: string;
  companyName: string;
  mobileNumber: string;
}

/** `needsEmailConfirmation` is true when the project requires clicking a confirmation link
 * before the new account can log in — a Supabase project setting, not something this app
 * controls — signalled by Supabase returning no session yet for a brand-new signup.
 * `emailRedirectTo` is explicit here for the same reason sendPasswordReset already sets its own
 * `redirectTo` below — without it, Supabase falls back to the project's own "Site URL" setting
 * (its own default is `http://localhost:3000`, unless someone's changed it), which is exactly
 * what sent James's first confirmation link to a dead localhost address instead of the actual
 * deployed site. Supabase will only actually honour this value if the exact URL is also listed
 * in the project's Authentication -> URL Configuration -> Redirect URLs allowlist; setting it
 * here alone isn't enough on its own. Also preserves the page's own query string (not just its
 * path) -- James's ask (2026-12-07): clicking a specific tier's "Start Free Trial" button on the
 * public pricing page passes which tier as `?plan=...` on this app's own URL, and that has to
 * survive the email round trip so App.tsx can still see it once the user clicks the confirmation
 * link and is signed in, however much later that turns out to be. If Supabase's own Redirect
 * URLs allowlist (Authentication -> URL Configuration) is ever set to an exact URL rather than a
 * wildcard, a `?plan=...` suffix could cause it to reject this and silently fall back to the
 * project's default Site URL instead -- worth confirming there if a signup from a tier-specific
 * link ever seems to lose track of which plan was requested.
 * `profile` (James's ask) is stored as Supabase Auth user metadata via `options.data` — no
 * separate database table needed for this; it shows up on each user's record in the Supabase
 * dashboard (Authentication -> Users).
 * James's report (2026-10-14): signing up with an email that already belongs to a confirmed
 * account silently showed the same "check your email" notice as a real new signup, with no email
 * actually sent and no warning that anything was wrong. Root cause: Supabase deliberately returns
 * no error and no session for this exact case (an anti-enumeration measure, so the signup API
 * can't be used to probe "does this email exist") — the one signal it does give is `data.user`
 * coming back with an empty `identities` array, which a genuinely new signup never has. Checking
 * for that here is what tells the two cases apart. */
export async function signUp(
  email: string,
  password: string,
  profile: SignUpProfile,
): Promise<{ error: string | null; needsEmailConfirmation: boolean }> {
  const { data, error } = await supabase.auth.signUp({
    email: email.trim(),
    password,
    options: {
      emailRedirectTo: window.location.origin + window.location.pathname + window.location.search,
      data: {
        full_name: profile.fullName.trim(),
        company_name: profile.companyName.trim(),
        mobile_number: profile.mobileNumber.trim(),
      },
    },
  });
  if (error) return { error: error.message, needsEmailConfirmation: false };
  if (data.user?.identities?.length === 0) {
    return {
      error: 'An account already exists for this email. Try logging in, or use "Forgot password" to reset it.',
      needsEmailConfirmation: false,
    };
  }
  return { error: null, needsEmailConfirmation: data.session === null };
}

/** James's report (2026-12-07): a confirmation link that sits unclicked for a while (he was
 * pulled into a meeting) simply expires -- Supabase redirects back to the app with
 * `#error=access_denied&error_code=otp_expired` in the URL, which this app wasn't reading at
 * all, and a login attempt on the still-unconfirmed account just says "Email not confirmed"
 * with no way forward from there. This resends a fresh confirmation email on demand, the same
 * way signUp's own first email was sent (`emailRedirectTo` set explicitly for the same reason
 * noted on signUp, above). */
export async function resendConfirmation(email: string): Promise<{ error: string | null }> {
  const { error } = await supabase.auth.resend({
    type: 'signup',
    email: email.trim(),
    options: { emailRedirectTo: window.location.origin + window.location.pathname + window.location.search },
  });
  return { error: error?.message ?? null };
}

/** Sends the "click here to reset your password" email. `redirectTo` points back at this same
 * app; Supabase appends its own recovery token to that URL, which App.tsx's onAuthStateChange
 * listener picks up as a PASSWORD_RECOVERY event. */
export async function sendPasswordReset(email: string): Promise<{ error: string | null }> {
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
    redirectTo: window.location.origin + window.location.pathname,
  });
  return { error: error?.message ?? null };
}

/** Sets a new password for whoever the CURRENT session belongs to — used both for the
 * password-reset-email flow (a temporary recovery session) and for logging in this app's very
 * first users, who need to create their initial real password. */
export async function updatePassword(newPassword: string): Promise<{ error: string | null }> {
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  return { error: error?.message ?? null };
}

export async function signOut(): Promise<void> {
  await supabase.auth.signOut();
}

export function getSession(): Promise<Session | null> {
  return supabase.auth.getSession().then(({ data }) => data.session);
}

export function onAuthStateChange(callback: (event: AuthChangeEvent, session: Session | null) => void) {
  return supabase.auth.onAuthStateChange(callback);
}
