import { useEffect, useRef, useState } from 'react';
import Logo from '../components/Logo.jsx';
import Avatar from '../components/Avatar.jsx';
import ResidenceFields from '../components/ResidenceFields.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { themeVars } from '../themes.js';
import { todayIso } from '../utils/places.js';

const EMPTY = {
  name: '', email: '', password: '', gender: 'female',
  birthDate: '', birthPlace: '', familyName: '', residenceCountry: '', residenceState: '', notes: '',
};

/** Suggest the last word of the name as the family name ("Jane Ann Stevens" → "Stevens"). */
const guessFamilyName = (name) => {
  const parts = name.trim().split(/\s+/);
  return parts.length > 1 ? parts[parts.length - 1] : '';
};

export default function AuthPage() {
  const { login, register } = useAuth();
  const [mode, setMode] = useState('login');
  const [step, setStep] = useState(1); // sign-up: 1 = account, 2 = about you
  const [form, setForm] = useState(EMPTY);
  const [photo, setPhoto] = useState(null); // { file, url } preview
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const photoInput = useRef(null);
  const firstStep2Field = useRef(null);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  // free the preview image when it changes or the page closes
  useEffect(() => () => photo && URL.revokeObjectURL(photo.url), [photo]);
  useEffect(() => {
    if (mode === 'register' && step === 2) firstStep2Field.current?.focus();
  }, [mode, step]);

  const switchMode = (m) => {
    setMode(m);
    setStep(1);
    setError('');
  };

  const pickPhoto = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Please choose an image file for your photo.');
      return;
    }
    setError('');
    setPhoto({ file, url: URL.createObjectURL(file) });
  };

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (mode === 'register' && step === 1) {
      // account details are checked by the browser (required, email, 8+ characters); now ask about them
      setForm((f) => ({ ...f, familyName: f.familyName || guessFamilyName(f.name) }));
      setStep(2);
      return;
    }
    if (mode === 'register' && form.birthDate && form.birthDate > todayIso()) {
      setError('Your birthday cannot be in the future.');
      return;
    }
    setBusy(true);
    try {
      if (mode === 'login') await login(form.email, form.password);
      else await register(form, photo?.file);
    } catch (err) {
      setError(err.message);
      setBusy(false);
      // a problem with the account details (e.g. email already used) is fixed on step 1
      if (mode === 'register' && (err.status === 409 || /email|password|name/i.test(err.message))) setStep(1);
    }
  };

  const registering = mode === 'register';

  return (
    <div className="auth-page" style={themeVars('classic')}>
      <header className="auth-header">
        <Logo size={32} />
        <span>Family Lineage</span>
      </header>

      <main className="auth-main">
        <section className="auth-hero">
          <h1>Map out the family that made you - See your lineage.</h1>
          <p>Build your own lineage tree, add photos and stories for every individual, and access it from any device.</p>
          <ul>
            <li>Private tree for every account</li>
            <li>Paternal and maternal lineages side by side</li>
            <li>Customizable themes and background photos to your desire</li>
          </ul>
        </section>

        <form className={`auth-card ${registering && step === 2 ? 'auth-card--wide' : ''}`} onSubmit={submit} noValidate={registering && step === 2}>
          <div className="auth-tabs" role="tablist">
            {['login', 'register'].map((m) => (
              <button
                key={m} type="button" role="tab" aria-selected={mode === m}
                className={mode === m ? 'is-active' : ''}
                onClick={() => switchMode(m)}
              >
                {m === 'login' ? 'Sign in' : 'Create account'}
              </button>
            ))}
          </div>

          {registering && (
            <ol className="auth-steps" aria-label="Sign-up steps">
              <li className={step === 1 ? 'is-current' : 'is-done'}>
                <span>1</span> Account
              </li>
              <li className={step === 2 ? 'is-current' : ''}>
                <span>2</span> About you
              </li>
            </ol>
          )}

          {(!registering || step === 1) && (
            <>
              {registering && (
                <>
                  <label className="field"><span>Your full name</span>
                    <input value={form.name} onChange={set('name')} autoComplete="name" required placeholder="Jane Stevens" maxLength={80} />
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
                  minLength={registering ? 8 : undefined}
                  autoComplete={registering ? 'new-password' : 'current-password'}
                  placeholder={registering ? 'At least 8 characters' : ''} />
              </label>
            </>
          )}

          {registering && step === 2 && (
            <div className="about-you">
              <p className="about-you__intro">
                These go on <strong>your card</strong> in the tree. Everything here is optional and can be changed later.
              </p>

              <div className="auth-photo">
                {photo ? (
                  <img className="avatar" src={photo.url} alt="Your new photo" width={84} height={84} />
                ) : (
                  <Avatar person={{ name: form.name }} size={84} />
                )}
                <div>
                  <button type="button" className="btn btn--small" onClick={() => photoInput.current.click()}>
                    {photo ? 'Change photo' : 'Add a photo'}
                  </button>
                  {photo && (
                    <button type="button" className="btn btn--small btn--ghost" onClick={() => setPhoto(null)}>Remove</button>
                  )}
                  <small className="field-hint">JPEG or PNG. It's cropped to a square.</small>
                  <input ref={photoInput} type="file" accept="image/*" hidden onChange={pickPhoto} />
                </div>
              </div>

              <div className="field-row">
                <label className="field"><span>Birthday</span>
                  <input ref={firstStep2Field} type="date" value={form.birthDate} onChange={set('birthDate')} max={todayIso()} min="1800-01-01" />
                </label>
                <label className="field"><span>Birthplace</span>
                  <input value={form.birthPlace} onChange={set('birthPlace')} placeholder="City, State / Country" maxLength={120} />
                </label>
              </div>

              <label className="field"><span>Family name</span>
                <input value={form.familyName} onChange={set('familyName')} placeholder="Stevens" maxLength={60} autoComplete="family-name" />
                <small className="field-hint">
                  Your tree will be called <strong>
                    {form.familyName.trim()
                      ? (/family$/i.test(form.familyName.trim()) ? form.familyName.trim() : `The ${form.familyName.trim()} Family`)
                      : `${form.name.trim().split(' ')[0] || 'Your'}'s Family`}
                  </strong>.
                </small>
              </label>

              <ResidenceFields
                label="Where you live now"
                country={form.residenceCountry}
                region={form.residenceState}
                onChange={({ country, region }) => setForm((f) => ({ ...f, residenceCountry: country, residenceState: region }))}
              />

              <label className="field"><span>Notes</span>
                <textarea rows={3} value={form.notes} onChange={set('notes')} maxLength={2000}
                  placeholder="Anything about you worth remembering: your story, occupation, family traditions…" />
              </label>
            </div>
          )}

          {error && <p className="form-error" role="alert">{error}</p>}

          <div className={registering && step === 2 ? 'auth-actions' : ''}>
            {registering && step === 2 && (
              <button type="button" className="btn btn--large" onClick={() => { setStep(1); setError(''); }} disabled={busy}>
                Back
              </button>
            )}
            <button type="submit" className="btn btn--primary btn--block btn--large" disabled={busy}>
              {busy ? 'Please wait…' : !registering ? 'Sign in' : step === 1 ? 'Continue' : 'Create my tree'}
            </button>
          </div>
        </form>
      </main>

      <footer className="auth-footer">© {new Date().getFullYear()} Family Lineage · Your tree is private to your account</footer>
    </div>
  );
}
