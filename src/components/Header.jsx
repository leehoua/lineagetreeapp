import { useEffect, useRef, useState } from 'react';
import Logo from './Logo.jsx';
import { initials } from '../utils/tree.js';

export default function Header({
  user, title, stats, scale, showExtended, onToggleExtended, onAddRelative,
  onZoomIn, onZoomOut, onFit, onCollapse, onExpand,
  onOpenAppearance, onOpenProfile, onResetTree, onLogout, onPrint,
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    if (!menuOpen) return;
    const close = (e) => !menuRef.current?.contains(e.target) && setMenuOpen(false);
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [menuOpen]);

  const item = (label, fn) => (
    <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); fn(); }}>{label}</button>
  );

  return (
    <header className="app-header">
      <div className="app-header__brand">
        <Logo />
        <div>
          <h1>{title || 'Family Lineage'}</h1>
          <p>{stats.people} {stats.people === 1 ? 'person' : 'people'} · {stats.generations} {stats.generations === 1 ? 'generation' : 'generations'}</p>
        </div>
      </div>

      <div className="app-header__tools">
        <button type="button" className="btn btn--small btn--primary" onClick={onAddRelative}>
          <span aria-hidden="true">+</span> Add relative
        </button>
        <button
          type="button"
          className={`btn btn--small switch-btn ${showExtended ? 'is-on' : ''}`}
          onClick={onToggleExtended}
          aria-pressed={showExtended}
          title="Show or hide siblings, aunts, uncles and cousins"
        >
          <span className="switch" aria-hidden="true"><span /></span>
          <span className="hide-sm">Extended family</span>
        </button>
        <div className="btn-group">
          <button type="button" className="btn btn--small" onClick={onCollapse}>Collapse</button>
          <button type="button" className="btn btn--small" onClick={onExpand}>Expand all</button>
        </div>
        <div className="btn-group">
          <button type="button" className="btn btn--small btn--icon" onClick={onZoomOut} aria-label="Zoom out">−</button>
          <span className="zoom-readout">{Math.round(scale * 100)}%</span>
          <button type="button" className="btn btn--small btn--icon" onClick={onZoomIn} aria-label="Zoom in">+</button>
          <button type="button" className="btn btn--small" onClick={onFit}>Fit</button>
        </div>
        <button type="button" className="btn btn--small" onClick={onPrint} title="Print the family tree (Ctrl+P)">
          <svg viewBox="0 0 20 20" width="14" height="14" aria-hidden="true">
            <path d="M5.5 7V3h9v4M5.5 14.5h-2a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h13a1 1 0 0 1 1 1v5.5a1 1 0 0 1-1 1h-2" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
            <path d="M5.5 11.5h9V17h-9z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
          </svg>
          <span className="hide-sm">Print</span>
        </button>
        <button type="button" className="btn btn--small" onClick={onOpenAppearance}>
          <svg viewBox="0 0 20 20" width="14" height="14" aria-hidden="true">
            <path d="M10 2a8 8 0 1 0 0 16c1 0 1.5-.7 1.5-1.4 0-.9-.7-1.2-.7-2 0-.8.6-1.4 1.4-1.4H14a4 4 0 0 0 4-4C18 5.3 14.4 2 10 2Z" fill="none" stroke="currentColor" strokeWidth="1.5" />
            <circle cx="6" cy="9" r="1.2" fill="currentColor" /><circle cx="9" cy="6" r="1.2" fill="currentColor" /><circle cx="13" cy="6.5" r="1.2" fill="currentColor" />
          </svg>
          <span className="hide-sm">Appearance</span>
        </button>

        <div className="user-menu" ref={menuRef}>
          <button type="button" className="user-menu__trigger" onClick={() => setMenuOpen((o) => !o)} aria-haspopup="menu" aria-expanded={menuOpen}>
            <span className="user-menu__avatar">{initials(user.name)}</span>
            <span className="hide-sm">{user.name.split(' ')[0]}</span>
            <svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true"><path d="M3 4.5 6 7.5l3-3" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>
          </button>
          {menuOpen && (
            <div className="user-menu__dropdown" role="menu">
              <div className="user-menu__who">
                <strong>{user.name}</strong>
                <small>{user.email}</small>
              </div>
              {item('My profile', onOpenProfile)}
              {item('Appearance', onOpenAppearance)}
              <hr />
              {item('Start a new tree', onResetTree)}
              <hr />
              {item('Sign out', onLogout)}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
