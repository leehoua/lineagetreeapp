import MourningRibbon from './MourningRibbon.jsx';
const STATUS = {
  idle: { text: 'All changes saved', kind: 'ok' },
  saving: { text: 'Saving…', kind: 'busy' },
  saved: { text: 'All changes saved', kind: 'ok' },
  error: { text: 'Could not save — will retry on next change', kind: 'error' },
};

export default function Footer({ saveStatus, updatedAt }) {
  const s = STATUS[saveStatus] || STATUS.idle;
  return (
    <footer className="app-footer">
      <div className="app-footer__left">
        © {new Date().getFullYear()} Family Lineage
        <span className="app-footer__sep">·</span>
        <span className="hide-sm">Preserve your family's story</span>
      </div>

      <div className="app-footer__legend">
        <span><i className="swatch swatch--male" /> Male</span>
        <span><i className="swatch swatch--female" /> Female</span>
        <span><span className="deceased-badge deceased-badge--legend" aria-hidden="true"><MourningRibbon size={9} /></span> Deceased</span>
        <span className="app-footer__hint hide-sm">Drag to pan · scroll to zoom · click anyone to edit or add relatives</span>
      </div>

      <div className={`save-status save-status--${s.kind}`} title={updatedAt ? `Last saved ${new Date(updatedAt).toLocaleString()}` : undefined}>
        <i className="save-status__dot" /> {s.text}
      </div>
    </footer>
  );
}
