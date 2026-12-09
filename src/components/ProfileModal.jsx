import { useState } from 'react';
import { api } from '../api.js';
import { initials } from '../utils/tree.js';

export default function ProfileModal({ user, treeTitle, stats, onSaved, onClose }) {
  const [name, setName] = useState(user.name);
  const [title, setTitle] = useState(treeTitle || '');
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '' });
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  const saveProfile = async (e) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const { user: updated } = await api('/me', { method: 'PUT', body: { name } });
      onSaved(updated, title.trim() || `${updated.name.split(' ')[0]}'s Family`);
      setMsg({ kind: 'ok', text: 'Profile saved' });
    } catch (err) {
      setMsg({ kind: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const changePassword = async (e) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      await api('/me/password', { method: 'PUT', body: pw });
      setPw({ currentPassword: '', newPassword: '' });
      setMsg({ kind: 'ok', text: 'Password updated' });
    } catch (err) {
      setMsg({ kind: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onPointerDown={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="My profile" onPointerDown={(e) => e.stopPropagation()}>
        <button type="button" className="panel-close" onClick={onClose} aria-label="Close">×</button>

        <div className="profile-head">
          <span className="profile-head__avatar">{initials(user.name)}</span>
          <div>
            <h2>{user.name}</h2>
            <p>{user.email}</p>
            <p className="muted">Member since {new Date(user.createdAt).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</p>
          </div>
        </div>

        <div className="profile-stats">
          <div><strong>{stats.people}</strong><span>People</span></div>
          <div><strong>{stats.generations}</strong><span>Generations</span></div>
        </div>

        <form onSubmit={saveProfile} className="modal-section">
          <h3>Profile</h3>
          <label className="field"><span>Your name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} />
          </label>
          <label className="field"><span>Family tree name</span>
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="The Stevens Family" maxLength={80} />
          </label>
          <label className="field"><span>Email</span>
            <input value={user.email} disabled />
          </label>
          <button type="submit" className="btn btn--primary" disabled={busy}>Save profile</button>
        </form>

        <form onSubmit={changePassword} className="modal-section">
          <h3>Change password</h3>
          <div className="field-row">
            <label className="field"><span>Current password</span>
              <input type="password" autoComplete="current-password" value={pw.currentPassword}
                onChange={(e) => setPw((p) => ({ ...p, currentPassword: e.target.value }))} required />
            </label>
            <label className="field"><span>New password</span>
              <input type="password" autoComplete="new-password" minLength={8} value={pw.newPassword}
                onChange={(e) => setPw((p) => ({ ...p, newPassword: e.target.value }))} required />
            </label>
          </div>
          <button type="submit" className="btn" disabled={busy}>Update password</button>
        </form>

        {msg && <p className={msg.kind === 'ok' ? 'form-success' : 'form-error'}>{msg.text}</p>}
      </div>
    </div>
  );
}
