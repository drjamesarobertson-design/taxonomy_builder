// James's ask (Stage E, MASTER_BRIEFING.md §4): an on-demand, always-available report of every
// currently-paid subscriber (plan, billing period, status, renewal date) -- the full-list
// counterpart to NewPaidSubscribersBanner's "what's new" view, for whenever he wants the complete
// current picture rather than just what changed since he last looked. Self-contained: fetches its
// own data on mount, independent of App.tsx's own newPaidSubscribers banner state.
import { useEffect, useState } from 'react';
import { exportPaidSubscribersToCsv, listPaidSubscribers } from './paidSubscribers';
import type { PaidSubscriberRecord } from './paidSubscribers';

interface PaidSubscribersPanelProps {
  onClose: () => void;
}

export default function PaidSubscribersPanel({ onClose }: PaidSubscribersPanelProps) {
  const [subscribers, setSubscribers] = useState<PaidSubscriberRecord[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    listPaidSubscribers()
      .then(setSubscribers)
      .catch((err) => setError(err instanceof Error ? err.message : String(err)));
  }, []);

  return (
    <div className="validation-overlay" onClick={onClose}>
      <div
        className="validation-dialog wide-report-dialog"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
      >
        <p>
          <strong>Paid Subscribers</strong>
          {subscribers && (
            <>
              {' '}
              ({subscribers.length})
            </>
          )}
        </p>
        {error && <p className="field-error">Couldn't load paid subscribers: {error}</p>}
        {!error && !subscribers && <p>Loading…</p>}
        {!error && subscribers && subscribers.length === 0 && <p>No paid subscribers yet.</p>}
        {!error && subscribers && subscribers.length > 0 && (
          <div className="paid-subscribers-table-wrap">
            <table className="paid-subscribers-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Company</th>
                  <th>Plan</th>
                  <th>Billing</th>
                  <th>Status</th>
                  <th>Renews/Expires</th>
                </tr>
              </thead>
              <tbody>
                {subscribers.map((s) => (
                  <tr key={s.id}>
                    <td>{s.fullName || '(name not given)'}</td>
                    <td>{s.email || '(no email)'}</td>
                    <td>{s.companyName || ''}</td>
                    <td>{s.planDisplayName}</td>
                    <td>{s.billingPeriod || ''}</td>
                    <td>{s.status}</td>
                    <td>{s.currentPeriodEnd ? new Date(s.currentPeriodEnd).toLocaleDateString() : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="confirm-dialog-actions">
          <button type="button" onClick={onClose}>
            Close
          </button>
          {subscribers && subscribers.length > 0 && (
            <button type="button" onClick={() => exportPaidSubscribersToCsv(subscribers)}>
              Download CSV
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
