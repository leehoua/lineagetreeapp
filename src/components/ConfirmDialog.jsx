import { useEffect, useRef } from 'react';

/**
 * In-app confirmation dialog.
 *   title, message   – what is about to happen
 *   changes          – optional list of { label, from, to } rows (shown as a before → after table)
 *   items            – optional list of strings (e.g. people who will also be removed)
 *   confirmLabel     – text of the confirm button
 *   preview          – optional { before, after } React nodes shown side by side (e.g. old/new photo)
 *   danger           – red confirm button for destructive actions
 */
export default function ConfirmDialog({
  title, message, preview, changes, items, confirmLabel = 'Confirm', cancelLabel = 'Cancel', danger, onConfirm, onCancel,
}) {
  const confirmRef = useRef(null);
  const cancelRef = useRef(null);

  useEffect(() => {
    // destructive actions focus Cancel, so a stray Enter never deletes anything
    (danger ? cancelRef : confirmRef).current?.focus();
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [danger, onCancel]);

  return (
    <div className="modal-backdrop" onPointerDown={onCancel} onWheel={(e) => e.stopPropagation()}>
      <div
        className="modal confirm-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        aria-describedby="confirm-message"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <div className={`confirm-dialog__icon ${danger ? 'is-danger' : ''}`} aria-hidden="true">
          {danger ? '!' : '?'}
        </div>
        <h2 id="confirm-title">{title}</h2>
        {message && <p id="confirm-message" className="confirm-dialog__message">{message}</p>}

        {preview && (
          <div className="confirm-dialog__image">
            <figure>{preview.before}<figcaption>Current</figcaption></figure>
            <span className="arrow" aria-hidden="true">→</span>
            <figure>{preview.after}<figcaption>New</figcaption></figure>
          </div>
        )}

        {changes?.length > 0 && (
          <table className="confirm-dialog__changes">
            <thead>
              <tr><th>Field</th><th>Before</th><th>After</th></tr>
            </thead>
            <tbody>
              {changes.map((c) => (
                <tr key={c.label}>
                  <td>{c.label}</td>
                  <td className="is-old">{c.from}</td>
                  <td className="is-new">{c.to}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {items?.length > 0 && (
          <ul className="confirm-dialog__items">
            {items.map((it) => <li key={it}>{it}</li>)}
          </ul>
        )}

        <div className="form-actions confirm-dialog__actions">
          <button ref={cancelRef} type="button" className="btn" onClick={onCancel}>{cancelLabel}</button>
          <button
            ref={confirmRef}
            type="button"
            className={`btn ${danger ? 'btn--danger-solid' : 'btn--primary'}`}
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
