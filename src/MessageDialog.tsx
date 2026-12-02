// James's ask (2026-12-01): a native alert()/confirm() always shows the browser's own
// "<domain> says" attribution line -- not something a page can ever override, by design (it's
// what stops a page spoofing a trusted system dialog). The only way to get "Taxonomy Builder
// says" instead is to stop using the native dialogs altogether and render the app's own, which
// also happens to fix the "pops up in a random corner of the screen" complaint these have drawn
// separately, since a centered overlay (the same .validation-overlay/.validation-dialog pattern
// Grid.tsx's own dialogs already use) can't land anywhere but dead center.
import { useEffect, useRef, type ReactNode } from 'react';
import './App.css';

function DialogTitle() {
  return <p className="dialog-title">Taxonomy Builder says</p>;
}

// James's report (2026-12-02): opening one of these from a text field's onBlur -- e.g. the
// Library rename box's duplicate-name check -- played the beep but the dialog never visibly
// appeared. Cause: clicking away from a focused input blurs it (synchronously opening this
// dialog, via React's state update) BEFORE that same physical click's mouseup/click event has
// finished dispatching; this dialog's full-viewport overlay now sits right under the cursor, so
// that trailing click lands on the overlay and immediately dismisses it again, all within one
// frame. Ignoring any click in the frame this dialog mounts fixes it -- a genuine click-away to
// dismiss always arrives on a later frame, once the opening gesture's own click has finished.
function useIgnoreOpeningClick() {
  const ignoreRef = useRef(true);
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      ignoreRef.current = false;
    });
    return () => cancelAnimationFrame(id);
  }, []);
  return ignoreRef;
}

interface AlertDialogProps {
  message: ReactNode;
  onDismiss: () => void;
}

/** Drop-in replacement for a plain window.alert() -- single OK button. */
export function AlertDialog({ message, onDismiss }: AlertDialogProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const ignoreOpeningClick = useIgnoreOpeningClick();
  useEffect(() => {
    // Focuses the (non-interactive) dialog itself, not the OK button -- so the dialog's own
    // appearance can't itself be mistaken for having focus-stolen a keystroke, while still
    // leaving Enter free to reach App.tsx's global handler (deliberately NOT stopping
    // propagation here, unlike Grid.tsx's validationError/confirmDialog -- those absorb
    // keystrokes entirely for a narrower reason: a warning popping up mid-typing, where a
    // buffered keystroke is a real, live risk. Every dialog here instead replaces a native
    // alert()/confirm() triggered by a single deliberate click -- e.g. a toolbar button -- so
    // there's no such buffer to guard against, and Enter-to-confirm is simply the expected,
    // convenient behaviour every other such dialog in this app already has.
    dialogRef.current?.focus();
  }, []);
  return (
    <div
      className="validation-overlay"
      onClick={() => {
        if (ignoreOpeningClick.current) return;
        onDismiss();
      }}
    >
      <div ref={dialogRef} className="validation-dialog" tabIndex={-1} onClick={(e) => e.stopPropagation()}>
        <DialogTitle />
        <p>{message}</p>
        <button type="button" onClick={onDismiss}>
          OK
        </button>
      </div>
    </div>
  );
}

interface ConfirmMessageDialogProps {
  message: ReactNode;
  onConfirm: () => void;
  onCancel: () => void;
  confirmLabel?: string;
  cancelLabel?: string;
}

/** Drop-in replacement for `if (!window.confirm(...)) return;` -- Cancel/Confirm buttons, Cancel
 * first so Confirm stays the last (default, Enter-activated, blue) button, matching every other
 * two-button dialog in this app (see App.css's own comment on .confirm-dialog-actions). */
export function ConfirmMessageDialog({
  message,
  onConfirm,
  onCancel,
  confirmLabel,
  cancelLabel,
}: ConfirmMessageDialogProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const ignoreOpeningClick = useIgnoreOpeningClick();
  useEffect(() => {
    // See AlertDialog's own comment above -- same reasoning, Enter deliberately left to reach
    // App.tsx's global handler rather than absorbed here.
    dialogRef.current?.focus();
  }, []);
  return (
    <div
      className="validation-overlay"
      onClick={() => {
        if (ignoreOpeningClick.current) return;
        onCancel();
      }}
    >
      <div ref={dialogRef} className="validation-dialog" tabIndex={-1} onClick={(e) => e.stopPropagation()}>
        <DialogTitle />
        <p>{message}</p>
        <div className="confirm-dialog-actions">
          <button type="button" onClick={onCancel}>
            {cancelLabel ?? 'Cancel'}
          </button>
          <button type="button" onClick={onConfirm}>
            {confirmLabel ?? 'OK'}
          </button>
        </div>
      </div>
    </div>
  );
}
