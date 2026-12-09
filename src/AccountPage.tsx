// James's ask (2026-12-03): a "My Account" item on the landing menu so a subscriber can see what
// plan they're on and what it currently gets them, with a way to change it. Free-tier accounts
// get the three "Upgrade to ..." buttons (startCheckout, the same Checkout-Session flow already
// used by the supervisor's own Test Checkout dropdown and by the expired-subscription renewal
// screen) -- right for a first-ever paid purchase, where there's no existing Stripe subscription
// to conflict with. An already-paying account instead gets a single "Manage Subscription" button
// that opens the Stripe-hosted Billing Portal (openBillingPortal/create-portal-session):
// switching tiers, updating the card on file, and cancelling should all modify the existing
// Stripe subscription in place rather than risk creating a second one, which is exactly what the
// Portal (not a second Checkout Session) is for.
//
// James's follow-up (2026-12-09): opening the Portal from a size-limit message that already named
// a specific recommended tier ("Upgrade to Enterprise...") should land straight on that tier's own
// confirm screen, not a plain 3-way picker the subscriber has to read all over again. `targetPlanKey`
// carries that recommendation down from wherever App.tsx's upgradeLink was clicked -- null for the
// plain "My Account" toolbar button, which always gets the ordinary picker.
//
// James's refinement, once the above was confirmed working: the button itself still read the
// generic "Manage Subscription" even when it was about to open one specific tier's confirm
// screen -- now names that tier instead ("Upgrade to Enterprise (via Stripe)"), same wording style
// as the free-tier upgrade buttons below.
import { useState } from 'react';
import { startCheckout, type PaidPlanKey } from './checkout';
import { openBillingPortal } from './billingPortal';
import type { PlanLimits } from './subscription';

interface AccountPageProps {
  onClose: () => void;
  email: string;
  limits: PlanLimits | null;
  targetPlanKey?: PaidPlanKey | null;
}

const PAID_PLAN_KEYS: PaidPlanKey[] = ['basic', 'advanced', 'enterprise'];
const PAID_PLAN_LABELS: Record<PaidPlanKey, string> = {
  basic: 'Basic',
  advanced: 'Advanced',
  enterprise: 'Enterprise',
};

function formatLimit(n: number | null): string {
  return n === null ? 'Unlimited' : String(n);
}

function statusLine(limits: PlanLimits): string {
  if (limits.planKey === 'free' || limits.planKey === 'beta') return 'Free plan — no billing.';
  if (limits.status === 'trialing' && limits.currentPeriodEnd) {
    return `Free trial — ends ${new Date(limits.currentPeriodEnd).toLocaleDateString()}`;
  }
  if (limits.currentPeriodEnd) {
    return `Renews ${new Date(limits.currentPeriodEnd).toLocaleDateString()}`;
  }
  return limits.status;
}

function featureList(limits: PlanLimits): string[] {
  const features: string[] = [];
  if (limits.maxLockedTaxonomies !== 0) features.push('Lock Taxonomy');
  if (limits.auditAllowed) features.push('Taxonomy Audit');
  if (limits.chartOfAccountsWizardAllowed) features.push('Chart of Accounts Wizard');
  if (limits.functionMasterAllowed) features.push('Function Master');
  if (limits.locationMasterAllowed) features.push('Location Master');
  if (limits.divisionMasterAllowed) features.push('Division Master');
  if (limits.foldersLocalDriveAllowed) features.push('Create Folder Structure — Local Drive');
  if (limits.foldersOutlookAllowed) features.push('Create Folder Structure — Outlook');
  if (limits.glAnalyserImportAllowed) features.push('Import from GL Analyser');
  if (limits.glBuilderExportAllowed) features.push('Export to GL Builder');
  return features;
}

export default function AccountPage({ onClose, email, limits, targetPlanKey = null }: AccountPageProps) {
  const [upgrading, setUpgrading] = useState<PaidPlanKey | null>(null);
  const [managingSubscription, setManagingSubscription] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleUpgrade(planKey: PaidPlanKey) {
    setError(null);
    setUpgrading(planKey);
    const { error: checkoutError } = await startCheckout(planKey);
    if (checkoutError) {
      setError(checkoutError);
      setUpgrading(null);
    }
    // On success the browser navigates away to Stripe Checkout -- nothing left to do here.
  }

  async function handleManageSubscription() {
    setError(null);
    setManagingSubscription(true);
    const { error: portalError } = await openBillingPortal(targetPlanKey ?? undefined);
    if (portalError) {
      setError(portalError);
      setManagingSubscription(false);
    }
    // On success the browser navigates away to the Stripe Billing Portal.
  }

  const isPaid = limits && limits.planKey !== 'free' && limits.planKey !== 'beta';

  return (
    <div className="validation-overlay" onClick={onClose}>
      <div className="validation-dialog account-page" tabIndex={-1} onClick={(e) => e.stopPropagation()}>
        <div className="help-page-header">
          <h2>My Account</h2>
          <button type="button" className="help-page-close" onClick={onClose} aria-label="Close account">
            ×
          </button>
        </div>

        <p className="account-page-row">
          <strong>Signed in as:</strong> {email}
        </p>

        {!limits ? (
          <p>Loading your plan…</p>
        ) : (
          <>
            <p className="account-page-row">
              <strong>Plan:</strong> {limits.displayName}
            </p>
            <p className="account-page-status">{statusLine(limits)}</p>

            <h3>Your current limits</h3>
            <ul className="account-page-limits">
              <li>Code/description columns: {formatLimit(limits.maxCodeColumns)}</li>
              <li>Rows per taxonomy: {formatLimit(limits.maxRows)}</li>
              <li>Taxonomies in your Library: {formatLimit(limits.maxLibraryEntries)}</li>
              <li>
                Locked taxonomies: {limits.lockedTaxonomyCount} used
                {limits.maxLockedTaxonomies !== null ? ` of ${limits.maxLockedTaxonomies}` : ' (unlimited)'}
              </li>
            </ul>

            {featureList(limits).length > 0 && (
              <>
                <h3>Also included in your plan</h3>
                <ul className="pricing-tier-features">
                  {featureList(limits).map((f) => (
                    <li key={f}>{f}</li>
                  ))}
                </ul>
              </>
            )}

            {error && <p className="login-error">{error}</p>}

            {isPaid ? (
              <button type="button" onClick={handleManageSubscription} disabled={managingSubscription}>
                {managingSubscription
                  ? 'Opening Stripe…'
                  : targetPlanKey
                    ? `Upgrade to ${PAID_PLAN_LABELS[targetPlanKey]} (via Stripe)`
                    : 'Manage Subscription (via Stripe)'}
              </button>
            ) : (
              <>
                <p className="account-page-row">Upgrade to unlock more:</p>
                <div className="account-page-upgrade-buttons">
                  {PAID_PLAN_KEYS.map((planKey) => (
                    <button
                      type="button"
                      key={planKey}
                      onClick={() => handleUpgrade(planKey)}
                      disabled={upgrading !== null}
                    >
                      {upgrading === planKey ? 'Starting checkout…' : `Upgrade to ${PAID_PLAN_LABELS[planKey]}`}
                    </button>
                  ))}
                </div>
              </>
            )}
          </>
        )}

        <div className="confirm-dialog-actions">
          <button type="button" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
