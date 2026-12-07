import { useState } from 'react';
import type { FormEvent } from 'react';
import { signIn, signUp, sendPasswordReset } from './auth';
import Logo from './Logo';

interface LoginProps {
  onSuccess: (email: string) => void;
}

type Mode = 'login' | 'register' | 'forgot';

// James's decision (2026-12-03): the in-app Pricing panel never matched the real, live
// Stripe-backed prices, so it's retired -- "View Pricing" now links straight to the real
// pricing page on the marketing site instead of opening an in-app overlay.
const PRICING_URL = 'https://the-erp-doctor.com/taxonomy-builder-pricing/';

// The sign-on gate shown before anything else (App.tsx). Backed by Supabase (auth.ts) — real
// accounts, real password hashing/reset, not the static hardcoded list this used to be.
// A leading "+" then 7-15 digits (spaces allowed for readability) — loose E.164-style check,
// just enough to catch a missing country code rather than fully validating real numbers.
const MOBILE_NUMBER_PATTERN = /^\+[1-9]\d[\d ]{5,17}$/;

// James's report (2026-12-07): a stray "/" typo in the mobile number tripped the pattern above
// with no clue which character was the problem -- the field now strips anything that isn't a
// digit as it's typed, so a typo like that can never be entered in the first place rather than
// only being caught afterwards. The leading "+" is kept if it was there (it's the one non-digit
// character the field allows, and only in the leftmost position); everything else non-digit,
// wherever it appears, is simply dropped.
function sanitizeMobileNumber(raw: string): string {
  const leadingPlus = raw.trimStart().startsWith('+') ? '+' : '';
  return leadingPlus + raw.replace(/\D/g, '');
}

export default function Login({ onSuccess }: LoginProps) {
  // James's ask: a "Get Started Free" link from the marketing site (the-erp-doctor.com) should
  // land straight on the registration form, not the ordinary login form -- a plain ?mode=register
  // in the URL is the simplest way for a static WordPress page to ask for that with nothing more
  // than an <a> tag, no API call or shared session needed. Any other/missing value just falls
  // back to the ordinary login form, so this is a no-op for every existing link into the app.
  const initialMode = new URLSearchParams(window.location.search).get('mode') === 'register' ? 'register' : 'login';
  const [mode, setMode] = useState<Mode>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  // James's report: the "check your email" message never actually appeared — setInfo(...) was
  // immediately followed by switchMode('login'), whose own setInfo(null) reset it before the
  // next render. A separate, dedicated bit of state (rather than reusing `info`, which
  // switchMode always clears) plus an actual modal — matching the app's own .validation-dialog
  // convention, so it's unmissable and gets the same Enter-to-dismiss App.tsx already wires up
  // for that class — replaces the small inline paragraph this used to be.
  const [showConfirmEmailNotice, setShowConfirmEmailNotice] = useState(false);

  function switchMode(next: Mode) {
    setMode(next);
    setError(null);
    setInfo(null);
    setPassword('');
    setConfirmPassword('');
    setFullName('');
    setCompanyName('');
    setMobileNumber('');
  }

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    setChecking(true);
    setError(null);
    const { error: err } = await signIn(email, password);
    setChecking(false);
    if (err) {
      setError(err);
      return;
    }
    // .toLowerCase() matches Supabase's own normalization of session.user.email -- without it,
    // this differs from what App.tsx's auth-state-change listener sets moments later whenever the
    // typed address has any uppercase in it, which the [authedEmail] effect in App.tsx (starter-
    // sample seeding, among other things) reads as TWO separate sign-ins rather than one.
    onSuccess(email.trim().toLowerCase());
  }

  async function handleRegister(e: FormEvent) {
    e.preventDefault();
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (!MOBILE_NUMBER_PATTERN.test(mobileNumber.trim())) {
      setError('Mobile number must include the international dialling code, e.g. +44 7700 900123.');
      return;
    }
    setChecking(true);
    setError(null);
    const { error: err, needsEmailConfirmation } = await signUp(email, password, {
      fullName,
      companyName,
      mobileNumber,
    });
    setChecking(false);
    if (err) {
      setError(err);
      return;
    }
    if (needsEmailConfirmation) {
      switchMode('login');
      setShowConfirmEmailNotice(true);
      return;
    }
    // .toLowerCase() matches Supabase's own normalization of session.user.email -- without it,
    // this differs from what App.tsx's auth-state-change listener sets moments later whenever the
    // typed address has any uppercase in it, which the [authedEmail] effect in App.tsx (starter-
    // sample seeding, among other things) reads as TWO separate sign-ins rather than one.
    onSuccess(email.trim().toLowerCase());
  }

  async function handleForgot(e: FormEvent) {
    e.preventDefault();
    setChecking(true);
    setError(null);
    const { error: err } = await sendPasswordReset(email);
    setChecking(false);
    if (err) {
      setError(err);
      return;
    }
    setInfo('Check your email for a link to set a new password.');
  }

  return (
    <div className="login-screen">
      <Logo className="login-logo" />
      <h1 className="login-heading">The ERP Doctor Taxonomy Builder</h1>
      <p className="login-tagline">
        Taxonomy Builder by the ERP Doctor
        <br />
        James A Robertson and Associates Limited
      </p>
      <p className="login-switch-mode">
        <a href={PRICING_URL} target="_blank" rel="noopener noreferrer">
          View Pricing
        </a>
      </p>

      {mode === 'login' && (
        <form className="login-form" onSubmit={handleLogin}>
          <label>
            Email
            <input
              className="login-email-input"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoFocus
              autoComplete="username"
            />
          </label>
          <label>
            Password
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              autoComplete="current-password"
            />
          </label>
          {info && <p className="login-info">{info}</p>}
          {error && <p className="login-error">{error}</p>}
          <button type="submit" disabled={checking}>
            {checking ? 'Checking…' : 'Log In'}
          </button>
          <p className="login-switch-mode">
            <a href="#" onClick={(e) => { e.preventDefault(); switchMode('forgot'); }}>
              Forgot your password?
            </a>
          </p>
          <p className="login-switch-mode">
            New here?{' '}
            <a href="#" onClick={(e) => { e.preventDefault(); switchMode('register'); }}>
              Create an account
            </a>
          </p>
        </form>
      )}

      {mode === 'register' && (
        <form className="login-form" onSubmit={handleRegister}>
          <label>
            Name
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
              autoFocus
              autoComplete="name"
            />
          </label>
          <label>
            Company Name
            <input
              type="text"
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              required
              autoComplete="organization"
            />
          </label>
          <label>
            Mobile Number (with country dialling code)
            <input
              type="tel"
              value={mobileNumber}
              onChange={(e) => setMobileNumber(sanitizeMobileNumber(e.target.value))}
              required
              placeholder="+44 7700 900123"
              autoComplete="tel"
            />
          </label>
          <label>
            Email
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete="username"
            />
          </label>
          <label>
            Password
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={8}
              autoComplete="new-password"
            />
          </label>
          <label>
            Confirm Password
            <input
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
              minLength={8}
              autoComplete="new-password"
            />
          </label>
          {error && <p className="login-error">{error}</p>}
          <button type="submit" disabled={checking}>
            {checking ? 'Creating…' : 'Create Account'}
          </button>
          <p className="login-switch-mode">
            Already have an account?{' '}
            <a href="#" onClick={(e) => { e.preventDefault(); switchMode('login'); }}>
              Log in
            </a>
          </p>
        </form>
      )}

      {mode === 'forgot' && (
        <form className="login-form" onSubmit={handleForgot}>
          <label>
            Email
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoFocus
              autoComplete="username"
            />
          </label>
          {info && <p className="login-info">{info}</p>}
          {error && <p className="login-error">{error}</p>}
          <button type="submit" disabled={checking}>
            {checking ? 'Sending…' : 'Send Reset Link'}
          </button>
          <p className="login-switch-mode">
            <a href="#" onClick={(e) => { e.preventDefault(); switchMode('login'); }}>
              Back to log in
            </a>
          </p>
        </form>
      )}

      {showConfirmEmailNotice && (
        <div className="validation-overlay">
          <div className="validation-dialog">
            <p>Email on its way — please click the link in it to verify your account before logging in.</p>
            <button type="button" onClick={() => setShowConfirmEmailNotice(false)}>
              OK
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
