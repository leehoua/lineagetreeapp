import { forwardRef } from 'react';
import PersonCard, { GhostCard } from './PersonCard.jsx';

/**
 * Draws a computed layout: SVG connector lines, absolutely-positioned cards,
 * and the Paternal/Maternal labels + collapse toggles on each direct-line couple.
 */
const TreeView = forwardRef(function TreeView({ layout, rootId, meta, selectedId, onSelect, onToggle, onAction }, ref) {
  return (
    <div
      className="canvas"
      ref={ref}
      style={{ width: layout.width, height: layout.height }}
    >
      <svg className="links" width={layout.width} height={layout.height} aria-hidden="true">
        {layout.paths.map((p) => (
          <g key={p.key}>
            <path className="links__halo" d={p.d} />
            <path d={p.d} />
          </g>
        ))}
      </svg>

      {layout.nodes.map((n) => (
        <div key={n.key} className="node" style={{ left: n.x, top: n.y, width: n.w, height: n.h }}>
          {n.kind === 'person' ? (
            <PersonCard
              person={n.person}
              isRoot={n.key === rootId}
              title={meta?.get(n.key)?.title}
              generation={meta?.get(n.key)?.generation}
              canAddParents={n.pedigree && !n.person.fatherId && !n.person.motherId}
              highlightAdd={n.row === 0}
              selected={selectedId === n.key}
              onSelect={onSelect}
              onAddParents={(id) => onAction({ type: 'relative', personId: id, relation: 'father' })}
            />
          ) : (
            <GhostCard label={n.ghost.label} gender={n.ghost.gender} onClick={() => onAction(n.ghost.action)} />
          )}
        </div>
      ))}

      {layout.couples.map((c) => c.label && (
        <div key={c.key} className="couple-decor" style={{ left: c.cx, top: c.top }}>
          <span className={`group-label group-label--${c.label.kind}`}>{c.label.text}</span>
        </div>
      ))}

      {layout.toggles.map((t) => {
        const label = t.collapsed
          ? `Show ${t.count} hidden ${t.count === 1 ? 'person' : 'people'} (${t.title})`
          : `Hide ${t.title}`;
        return (
          <button
            key={t.key}
            type="button"
            className={`branch-toggle branch-toggle--${t.dir} ${t.collapsed ? 'is-collapsed' : ''}`}
            style={{ left: t.x, top: t.y }}
            onClick={(e) => {
              e.stopPropagation();
              onToggle(t.key);
            }}
            title={label}
            aria-label={label}
            aria-expanded={!t.collapsed}
          >
            {t.collapsed ? (
              <>
                <svg viewBox="0 0 12 12" width="9" height="9" aria-hidden="true">
                  <path d="M6 2v8M2 6h8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                </svg>
                <span>{t.count}</span>
              </>
            ) : (
              <svg viewBox="0 0 12 12" width="9" height="9" aria-hidden="true">
                <path d="M2.5 6h7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
            )}
          </button>
        );
      })}
    </div>
  );
});

export default TreeView;
