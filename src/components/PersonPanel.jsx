import { useEffect, useMemo, useRef, useState } from 'react';
import Avatar from './Avatar.jsx';
import MourningRibbon from './MourningRibbon.jsx';
import {
  RELATIONS, childrenOf, displayName, isDeceased, lifeSpan, pedigreeSet, siblingsOf, spouseOf,
} from '../utils/tree.js';
import { relationshipLabel } from '../utils/relationships.js';
import { uploadPersonPhoto } from '../utils/photos.js';
import { formatDate, placeLabel, todayIso } from '../utils/places.js';
import ResidenceFields from './ResidenceFields.jsx';

const CURRENT_YEAR = new Date().getFullYear();

function PersonLink({ person, onSelect, tag }) {
  return (
    <button
      type="button"
      className={`details__link details__link--${person.gender} ${isDeceased(person) ? 'is-deceased' : ''}`}
      onClick={() => onSelect(person.id)}
      title={isDeceased(person) ? 'Deceased' : undefined}
    >
      <Avatar person={person} size={28} />
      <span>
        <strong>{displayName(person)}</strong>
        <small>{[tag, lifeSpan(person)].filter(Boolean).join(' · ')}</small>
      </span>
    </button>
  );
}

export default function PersonPanel({
  tree, personId, editing, onEdit, onCancelEdit, onSave, onSelect, onClose, onAddRelative, onDelete,
  onPhotoChange, onDirtyChange,
}) {
  const person = tree.people[personId];
  if (!person) return null;
  return (
    <aside key={`${person.id}-${editing}`} className={`side-panel details details--${person.gender}`} onClick={(e) => e.stopPropagation()}>
      <button type="button" className="panel-close" onClick={onClose} aria-label="Close">×</button>
      {editing ? (
        <PersonForm
          key={person.id}
          person={person}
          heading={person.name?.trim() ? 'Edit person' : `New ${relationshipLabel(tree, person.id).toLowerCase()}`}
          onSave={onSave}
          onCancel={onCancelEdit}
          onDirtyChange={onDirtyChange}
        />
      ) : (
        <PersonView
          tree={tree} person={person} onEdit={onEdit} onSelect={onSelect}
          onAddRelative={onAddRelative} onDelete={onDelete} onPhotoChange={onPhotoChange}
        />
      )}
    </aside>
  );
}

/** Which "add relative" options make sense for this person. */
function relativeOptions(tree, p, onDirectLine) {
  const spouse = spouseOf(tree, p.id);
  const opts = [];
  if (onDirectLine) {
    if (!p.fatherId) opts.push('father');
    if (!p.motherId) opts.push('mother');
  }
  // siblings need parents that are shown on the tree
  if (onDirectLine || p.fatherId || p.motherId) opts.push('brother', 'sister');
  opts.push('son', 'daughter');
  if (!spouse && (!onDirectLine || p.id === tree.rootId || !childrenOf(tree, p.id).length)) opts.push('spouse');
  if (onDirectLine) opts.push('paternalUncle', 'paternalAunt', 'maternalUncle', 'maternalAunt');
  return opts;
}

function PersonView({ tree, person: p, onEdit, onSelect, onAddRelative, onDelete, onPhotoChange }) {
  const photoInput = useRef(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState('');

  const pickPhoto = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoBusy(true);
    setPhotoError('');
    try {
      onPhotoChange(p.id, await uploadPersonPhoto(file)); // asks for confirmation before saving
    } catch (err) {
      setPhotoError(err.message);
    } finally {
      setPhotoBusy(false);
    }
  };

  const isRoot = p.id === tree.rootId;
  const directLine = useMemo(() => pedigreeSet(tree), [tree]);
  const relation = useMemo(() => relationshipLabel(tree, p.id), [tree, p.id]);
  const father = p.fatherId && tree.people[p.fatherId];
  const mother = p.motherId && tree.people[p.motherId];
  const spouse = spouseOf(tree, p.id);
  const sibs = siblingsOf(tree, p.id);
  const kids = childrenOf(tree, p.id);
  const age = !p.living && p.birth && p.death ? p.death - p.birth : null;
  const options = relativeOptions(tree, p, directLine.has(p.id));

  return (
    <>
      <div className={`details__header ${isDeceased(p) ? 'is-deceased' : ''}`}>
        <div className="avatar-upload">
          <Avatar person={p} size={88} />
          {isRoot && <span className="you-badge you-badge--large">You</span>}
          {isDeceased(p) && (
            <span className="deceased-badge deceased-badge--large" title="Deceased" aria-label="Deceased">
              <MourningRibbon size={15} />
            </span>
          )}
          <button
            type="button"
            className="avatar-upload__btn"
            onClick={() => photoInput.current.click()}
            disabled={photoBusy}
            title={p.photo ? 'Change photo' : 'Upload photo'}
            aria-label={p.photo ? `Change photo of ${displayName(p)}` : `Upload photo of ${displayName(p)}`}
          >
            {photoBusy ? <span className="mini-spinner" /> : (
              <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
                <path d="M4 8h3l2-3h6l2 3h3v11H4z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
                <circle cx="12" cy="13" r="3.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
              </svg>
            )}
          </button>
          <input ref={photoInput} type="file" accept="image/*" hidden onChange={pickPhoto} />
        </div>
        {photoError && <p className="form-error details__photo-error">{photoError}</p>}
        <h2>{displayName(p)}</h2>
        <p className="details__years">{lifeSpan(p) || 'Dates unknown'}</p>
        <div className="details__badges">
          <span className="details__badge">{relation}</span>
          {isDeceased(p) && (
            <span className="details__badge details__badge--deceased">
              <MourningRibbon size={11} /> Deceased{p.death ? ` ${p.death}` : ''}
            </span>
          )}
        </div>
      </div>

      <button type="button" className="btn btn--primary btn--block" onClick={onEdit}>Edit details</button>

      <section className="add-relative">
        <h3>Add a relative of {isRoot ? 'yours' : displayName(p).split(' ')[0]}</h3>
        <div className="relative-grid">
          {options.map((key) => (
            <button
              key={key}
              type="button"
              className={`relative-btn relative-btn--${RELATIONS[key].gender || 'any'}`}
              onClick={() => onAddRelative(p.id, key)}
            >
              <span aria-hidden="true">+</span> {RELATIONS[key].label}
            </button>
          ))}
        </div>
        <p className="field-hint">
          Cousins, nieces, nephews and grandchildren: open their parent and add a son or daughter.
        </p>
      </section>

      <dl className="details__facts">
        <div><dt>Gender</dt><dd>{p.gender === 'male' ? 'Male' : 'Female'}</dd></div>
        <div><dt>Born</dt><dd>{formatDate(p.birthDate) || p.birth || '—'}</dd></div>
        {p.birthPlace && <div><dt>Birthplace</dt><dd>{p.birthPlace}</dd></div>}
        {p.residenceCountry && (
          <div><dt>{p.living ? 'Lives in' : 'Last lived in'}</dt><dd>{placeLabel(p.residenceCountry, p.residenceState)}</dd></div>
        )}
        <div><dt>Died</dt><dd>{p.living ? 'Living' : p.death ?? '—'}</dd></div>
        {age !== null && <div><dt>Lifespan</dt><dd>about {age} years</dd></div>}
      </dl>

      {p.notes && <p className="details__notes">{p.notes}</p>}

      {(father || mother) && (
        <section>
          <h3>Parents</h3>
          {father && <PersonLink person={father} onSelect={onSelect} />}
          {mother && <PersonLink person={mother} onSelect={onSelect} />}
        </section>
      )}
      {spouse && (
        <section>
          <h3>Spouse</h3>
          <PersonLink person={spouse} onSelect={onSelect} />
        </section>
      )}
      {sibs.length > 0 && (
        <section>
          <h3>{sibs.length > 1 ? 'Siblings' : 'Sibling'}</h3>
          {sibs.map((s) => <PersonLink key={s.id} person={s} onSelect={onSelect} tag={s.gender === 'male' ? 'Brother' : 'Sister'} />)}
        </section>
      )}
      {kids.length > 0 && (
        <section>
          <h3>{kids.length > 1 ? 'Children' : 'Child'}</h3>
          {kids.map((k) => <PersonLink key={k.id} person={k} onSelect={onSelect} tag={k.gender === 'male' ? 'Son' : 'Daughter'} />)}
        </section>
      )}

      {!isRoot && (
        <button type="button" className="btn btn--danger btn--block details__delete" onClick={() => onDelete(p.id)}>
          Delete person
        </button>
      )}
    </>
  );
}

function PersonForm({ person, heading, onSave, onCancel, onDirtyChange }) {
  const [draft, setDraft] = useState(() => ({
    ...person,
    birth: person.birth ?? '',
    death: person.death ?? '',
    birthDate: person.birthDate || '',
    residenceCountry: person.residenceCountry || '',
    residenceState: person.residenceState || '',
  }));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);
  const nameRef = useRef(null);

  useEffect(() => nameRef.current?.focus({ preventScroll: true }), []);

  // tell the page whether there are unsaved changes (so clicking away can ask first)
  const initial = useRef(JSON.stringify(draft));
  const dirty = JSON.stringify(draft) !== initial.current;
  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);

  const set = (field) => (e) => {
    const value = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setDraft((d) => ({ ...d, [field]: value }));
  };

  const pickPhoto = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    try {
      const photo = await uploadPersonPhoto(file);
      setDraft((d) => ({ ...d, photo }));
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const submit = (e) => {
    e.preventDefault();
    const year = (v) => (v === '' || v === null ? null : Number(v));
    if (draft.birthDate && draft.birthDate > todayIso()) return setError('Birthday cannot be in the future');
    // a full birthday sets the birth year
    const birth = draft.birthDate ? Number(draft.birthDate.slice(0, 4)) : year(draft.birth);
    const death = draft.living ? null : year(draft.death);
    for (const [label, y] of [['Birth', birth], ['Death', death]]) {
      if (y !== null && (!Number.isInteger(y) || y < 1 || y > CURRENT_YEAR)) {
        return setError(`${label} year must be between 1 and ${CURRENT_YEAR}`);
      }
    }
    if (birth && death && death < birth) return setError('Death year cannot be before birth year');
    onSave(person.id, {
      name: draft.name.trim(),
      placeholder: false,
      gender: draft.gender,
      birth,
      death,
      living: draft.living,
      birthPlace: draft.birthPlace.trim(),
      notes: draft.notes.trim(),
      photo: draft.photo,
      birthDate: draft.birthDate || null,
      residenceCountry: draft.residenceCountry || null,
      residenceState: draft.residenceCountry ? draft.residenceState.trim() : null,
    });
  };

  return (
    <form className="person-form" onSubmit={submit}>
      <h2 className="panel-title">{heading}</h2>

      <div className="photo-field">
        <Avatar person={draft} size={84} />
        <div>
          <button type="button" className="btn btn--small" onClick={() => fileRef.current.click()} disabled={busy}>
            {busy ? 'Uploading…' : draft.photo ? 'Change photo' : 'Upload photo'}
          </button>
          {draft.photo && (
            <button type="button" className="btn btn--small btn--ghost" onClick={() => setDraft((d) => ({ ...d, photo: null }))}>
              Remove
            </button>
          )}
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={pickPhoto} />
        </div>
      </div>

      <label className="field">
        <span>Full name</span>
        <input ref={nameRef} value={draft.name} onChange={set('name')} placeholder="e.g. Rose Ann Jensen" maxLength={120} />
      </label>

      <div className="field">
        <span>Gender</span>
        <div className="segmented">
          {['male', 'female'].map((g) => (
            <button
              key={g} type="button"
              className={`segmented__opt segmented__opt--${g} ${draft.gender === g ? 'is-active' : ''}`}
              onClick={() => setDraft((d) => ({ ...d, gender: g }))}
            >
              {g === 'male' ? 'Male' : 'Female'}
            </button>
          ))}
        </div>
      </div>

      <label className="checkbox">
        <input type="checkbox" checked={draft.living} onChange={set('living')} />
        <span>This person is living</span>
      </label>

      <label className="field">
        <span>Birthday <small className="field-hint">(full date, if known)</small></span>
        <input
          type="date" value={draft.birthDate} max={todayIso()} min="1000-01-01"
          onChange={(e) => {
            const v = e.target.value;
            setDraft((d) => ({ ...d, birthDate: v, birth: v ? v.slice(0, 4) : d.birth }));
          }}
        />
      </label>

      <div className="field-row">
        <label className="field">
          <span>Birth year</span>
          <input type="number" inputMode="numeric" value={draft.birth} onChange={set('birth')} placeholder="1900"
            disabled={Boolean(draft.birthDate)} title={draft.birthDate ? 'Set from the birthday' : undefined} />
        </label>
        <label className="field">
          <span>Death year</span>
          <input type="number" inputMode="numeric" value={draft.living ? '' : draft.death} onChange={set('death')}
            placeholder={draft.living ? 'Living' : '1980'} disabled={draft.living} />
        </label>
      </div>

      <label className="field">
        <span>Birthplace</span>
        <input value={draft.birthPlace} onChange={set('birthPlace')} placeholder="City, State / Country" maxLength={120} />
      </label>

      <ResidenceFields
        label={draft.living ? 'Lives in' : 'Last lived in'}
        country={draft.residenceCountry}
        region={draft.residenceState}
        onChange={({ country, region }) => setDraft((d) => ({ ...d, residenceCountry: country, residenceState: region }))}
      />

      <label className="field">
        <span>Notes</span>
        <textarea rows={4} value={draft.notes} onChange={set('notes')} placeholder="Stories, occupation, sources…" maxLength={2000} />
      </label>

      {error && <p className="form-error">{error}</p>}

      <div className="form-actions">
        <button type="button" className="btn" onClick={onCancel}>Cancel</button>
        <button type="submit" className="btn btn--primary" disabled={busy}>Save</button>
      </div>
    </form>
  );
}
