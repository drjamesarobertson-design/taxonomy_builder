// James's ask (Stage E): a small "new paid subscriber" banner alongside NewSignupsBanner --
// same dismiss-and-it-stays-gone convention (App.tsx tracks the dismiss as "seen up to this
// point in time", not just a one-render hide).
import { exportPaidSubscribersToCsv } from './paidSubscribers';
import type { PaidSubscriberRecord } from './paidSubscribers';

interface NewPaidSubscribersBannerProps {
  subscribers: PaidSubscriberRecord[];
  onDismiss: () => void;
}

export default function NewPaidSubscribersBanner({ subscribers, onDismiss }: NewPaidSubscribersBannerProps) {
  if (subscribers.length === 0) return null;
  return (
    <div className="new-signups-banner">
      <div className="new-signups-banner-header">
        <strong>
          {subscribers.length} new paid subscriber{subscribers.length === 1 ? '' : 's'} since you last checked
        </strong>
        <div className="new-signups-banner-actions">
          <button
            type="button"
            className="new-signups-banner-download"
            onClick={() => exportPaidSubscribersToCsv(subscribers)}
          >
            Download CSV
          </button>
          <button type="button" className="new-signups-banner-dismiss" onClick={onDismiss} aria-label="Dismiss">
            ✕
          </button>
        </div>
      </div>
      <ul className="new-signups-banner-list">
        {subscribers.map((s) => (
          <li key={s.id}>
            <strong>{s.fullName || '(name not given)'}</strong> — {s.email || '(no email)'}
            {s.companyName && <> · {s.companyName}</>}
            <span className="new-signups-banner-date">
              {' '}
              · {s.planDisplayName} · {new Date(s.updatedAt).toLocaleString()}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
