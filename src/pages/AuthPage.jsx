import { useState } from 'react';
import Logo from '../components/Logo.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { themeVars } from '../themes.js';

export default function AuthPage() {
  const { login, register } = useAuth();
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState({ name: '', email: '', password: '', gender: 'female' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (mode === 'login') await login(form.email, form.password);
      else await register(form);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <div className="auth-page" style={themeVars('classic')}>
      <header className="auth-header">
        <Logo size={32} />
        <span>Family Lineage</span>
      </header>

      <main className="auth-main">
        <section className="auth-hero">
          <h1>Map out the family that made you.</h1>
          <p>Build your own lineage tree, add photos and stories for every ancestor, and pick up right where you left off on any device.</p>
          <ul>
            <li>Private tree for every account</li>
            <li>Paternal and maternal lines side by side</li>
            <li>Themes and your own background photo</li>
          </ul>
        </section>

        <form className="auth-card" onSubmit={submit}>
          <div className="auth-tabs" role="tablist">
            {['login', 'register'].map((m) => (
              <button
                key={m} type="button" role="tab" aria-selected={mode === m}
                className={mode === m ? 'is-active' : ''}
                onClick={() => { setMode(m); setError(''); }}
              >
                {m === 'login' ? 'Sign in' : 'Create account'}
              </button>
            ))}
          </div>

          {mode === 'register' && (
            <>
              <label className="field"><span>Your name</span>
                <input value={form.name} onChange={set('name')} autoComplete="name" required placeholder="Jane Stevens" />
              </label>
              <div className="field">
                <span>You are</span>
                <div className="segmented">
                  {['female', 'male'].map((g) => (
                    <button key={g} type="button"
                      className={`segmented__opt segmented__opt--${g} ${form.gender === g ? 'is-active' : ''}`}
                      onClick={() => setForm((f) => ({ ...f, gender: g }))}>
                      {g === 'male' ? 'Male' : 'Female'}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          <label className="field"><span>Email</span>
            <input type="email" value={form.email} onChange={set('email')} autoComplete="email" required placeholder="you@example.com" />
          </label>
          <label className="field"><span>Password</span>
            <input type="password" value={form.password} onChange={set('password')} required
              minLength={mode === 'register' ? 8 : undefined}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              placeholder={mode === 'register' ? 'At least 8 characters' : ''} />
          </label>

          {error && <p className="form-error">{error}</p>}

          <button type="submit" className="btn btn--primary btn--block btn--large" disabled={busy}>
            {busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create my tree'}
          </button>
        </form>
      </main>

      <footer className="auth-footer">© {new Date().getFullYear()} Family Lineage · Your tree is private to your account</footer>
    </div>
  );
}
