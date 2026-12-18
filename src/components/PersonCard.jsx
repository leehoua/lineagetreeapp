import Avatar from './Avatar.jsx';
import MourningRibbon from './MourningRibbon.jsx';
import { displayName, isDeceased, lifeSpan } from '../utils/tree.js';

const genText = (g) => (g > 0 ? `↑${g}` : `↓${-g}`);
const genTitle = (g) => `${Math.abs(g)} generation${Math.abs(g) === 1 ? '' : 's'} ${g > 0 ? 'above' : 'below'} you`;

export default function PersonCard({
  person, isRoot, title, generation = 0, canAddParents, highlightAdd, selected, onSelect, onAddParents,
}) {
  const named = Boolean(person.name?.trim());
  const deceased = isDeceased(person);
  return (
    <div className="person-slot">
      {canAddParents && (
        <button
          type="button"
          className={`add-parents ${highlightAdd ? 'add-parents--visible' : ''}`}
          title="Add parents"
          aria-label={`Add parents for ${displayName(person)}`}
          onClick={(e) => {
            e.stopPropagation();
            onAddParents(person.id);
          }}
        >
          +
        </button>
      )}
      <button
        type="button"
        className={[
          'person-card',
          `person-card--${person.gender}`,
          isRoot && 'person-card--focus',
          selected && 'person-card--selected',
          person.placeholder && !named && 'person-card--placeholder',
          deceased && 'person-card--deceased',
        ].filter(Boolean).join(' ')}
        onClick={(e) => {
          e.stopPropagation();
          onSelect(person.id);
        }}
        title={deceased ? `${displayName(person)} (deceased)` : displayName(person)}
      >
        <span className="card-avatar">
          <Avatar person={person} size={isRoot ? 72 : 52} />
          {isRoot && <span className="you-badge">You</span>}
          {deceased && (
            <span className="deceased-badge" title="Deceased" aria-label="Deceased">
              <MourningRibbon size={11} />
            </span>
          )}
          {!isRoot && generation !== 0 && (
            <span className="gen-badge" title={genTitle(generation)} aria-label={genTitle(generation)}>
              {genText(generation)}
            </span>
          )}
        </span>
        {named ? (
          <span className="person-card__name">{person.name}</span>
        ) : (
          !person.living && <span className="person-card__name person-card__name--empty">{displayName(person)}</span>
        )}
        {!isRoot && title && <span className={`person-card__title person-card__title--${person.gender}`}>{title}</span>}
        <span className="person-card__years">{lifeSpan(person)}</span>
      </button>
    </div>
  );
}

/** Dashed placeholder card for a missing father / mother / spouse. */
export function GhostCard({ label, gender, onClick }) {
  return (
    <div className="person-slot">
      <button
        type="button"
        className={`person-card person-card--ghost person-card--${gender}`}
        onClick={(e) => {
          e.stopPropagation();
          onClick();
        }}
      >
        <span className="ghost-plus">+</span>
        <span className="person-card__name">{label}</span>
      </button>
    </div>
  );
}
