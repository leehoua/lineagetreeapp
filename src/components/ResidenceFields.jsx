import { COUNTRIES, REGIONS, regionLabel } from '../utils/places.js';

/** "Lives in" country + state/province. value = { country: 'US', region: 'Texas' } */
export default function ResidenceFields({ country, region, onChange, label = 'Lives in' }) {
  const regions = REGIONS[country];
  return (
    <div className="field">
      <span>{label}</span>
      <div className="field-row field-row--tight">
        <select
          aria-label="Country"
          value={country || ''}
          onChange={(e) => onChange({ country: e.target.value, region: '' })}
        >
          <option value="">Country…</option>
          {COUNTRIES.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
        </select>
        {regions ? (
          <select aria-label={regionLabel(country)} value={region || ''} onChange={(e) => onChange({ country, region: e.target.value })}>
            <option value="">{regionLabel(country)}…</option>
            {regions.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
        ) : (
          <input
            aria-label={regionLabel(country)}
            value={region || ''}
            onChange={(e) => onChange({ country, region: e.target.value })}
            placeholder={country ? `${regionLabel(country)} (optional)` : 'State / region'}
            disabled={!country}
            maxLength={80}
          />
        )}
      </div>
    </div>
  );
}
