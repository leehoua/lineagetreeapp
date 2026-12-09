import { useRef, useState } from 'react';
import { THEMES } from '../themes.js';
import { resizeImage } from '../utils/image.js';

export default function AppearancePanel({ settings, onChange, onUploadBackground, onRemoveBackground, onClose }) {
  const fileRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');

  const pickBackground = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    setError('');
    setStatus('Preparing photo…');
    try {
      // shrink in the browser first (max 2400px JPEG) so uploads stay small and fast
      const blob = await resizeImage(file, { maxSize: 2400, quality: 0.85, as: 'blob' });
      setStatus('Uploading…');
      await onUploadBackground(blob);
      setStatus('Photo saved');
    } catch (err) {
      setStatus('');
      setError(
        err.message === 'That image could not be read'
          ? 'Your browser cannot open this image type (for example HEIC). Please choose a JPEG or PNG.'
          : err.message
      );
    } finally {
      setBusy(false);
    }
  };

  const removeBackground = async () => {
    setBusy(true);
    setError('');
    try {
      await onRemoveBackground();
      setStatus('Photo removed');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <aside className="side-panel appearance" onClick={(e) => e.stopPropagation()}>
      <button type="button" className="panel-close" onClick={onClose} aria-label="Close">×</button>
      <h2 className="panel-title">Appearance</h2>

      <section>
        <h3>Theme</h3>
        <div className="theme-grid">
          {Object.entries(THEMES).map(([key, t]) => (
            <button
              key={key}
              type="button"
              className={`theme-card ${settings.theme === key ? 'is-active' : ''}`}
              onClick={() => onChange({ theme: key })}
              style={t.vars}
            >
              <span className="theme-card__preview">
                <span className="theme-card__mini theme-card__mini--male" />
                <span className="theme-card__mini theme-card__mini--female" />
              </span>
              <span className="theme-card__label">{t.label}</span>
              <span className="theme-card__desc">{t.description}</span>
            </button>
          ))}
        </div>
      </section>

      <section>
        <h3>Background photo</h3>
        <div
          className={`bg-preview ${settings.background ? '' : 'bg-preview--empty'}`}
          style={settings.background ? { backgroundImage: `url(${settings.background})` } : undefined}
        >
          {!settings.background && <span>No photo — using the theme's pattern</span>}
        </div>
        <div className="bg-actions">
          <button type="button" className="btn btn--small btn--primary" onClick={() => fileRef.current.click()} disabled={busy}>
            {busy ? 'Please wait…' : settings.background ? 'Change photo' : 'Upload photo'}
          </button>
          {settings.background && (
            <button type="button" className="btn btn--small" onClick={removeBackground} disabled={busy}>Remove</button>
          )}
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={pickBackground} />
        </div>
        {status && !error && <p className={`bg-status ${busy ? 'is-busy' : ''}`} role="status">{status}</p>}
        {error && <p className="form-error" role="alert">{error}</p>}

        {settings.background && (
          <label className="field">
            <span>Photo fade ({Math.round(settings.overlay * 100)}%)</span>
            <input
              type="range" min="0" max="0.9" step="0.05" value={settings.overlay}
              onChange={(e) => onChange({ overlay: Number(e.target.value) })}
            />
            <small className="field-hint">Fade the photo so the tree stays easy to read.</small>
          </label>
        )}
      </section>
    </aside>
  );
}
