import { createPortal } from 'react-dom';
import TreeView from './TreeView.jsx';
import MourningRibbon from './MourningRibbon.jsx';

const noop = () => {};

/**
 * What actually goes to the printer. Rendered outside the app (straight into <body>) and
 * hidden on screen; when printing, it's the only thing shown (see styles/print.css).
 * Each page shows a slice of the tree, so a big tree can be split across several sheets.
 */
export default function PrintSheet({ layout, plan, tree, meta, stats, style, printedOn }) {
  const total = plan.pages.length;
  return createPortal(
    <div className="print-root" style={style} aria-hidden="true">
      {plan.pages.map((page, i) => (
        <section
          key={`${page.col}-${page.row}`}
          className="print-page"
          style={{ width: plan.area.width }}
        >
          <header className="print-page__header">
            <div>
              <h1>{tree.title || 'Family Lineage'}</h1>
              <p>
                {stats.people} {stats.people === 1 ? 'person' : 'people'} · {stats.generations}{' '}
                {stats.generations === 1 ? 'generation' : 'generations'} · Printed {printedOn}
              </p>
            </div>
            <div className="print-page__meta">
              <span className="print-legend">
                <i className="swatch swatch--male" /> Male
                <i className="swatch swatch--female" /> Female
                <span className="deceased-badge deceased-badge--legend"><MourningRibbon size={8} /></span> Deceased
              </span>
              {total > 1 && (
                <span className="print-page__number">
                  Page {i + 1} of {total}
                  {plan.cols > 1 || plan.rows > 1 ? ` · row ${page.row + 1}, column ${page.col + 1}` : ''}
                </span>
              )}
            </div>
          </header>

          <div
            className="print-page__body"
            style={{
              width: plan.area.width,
              height: plan.area.height,
              justifyContent: total === 1 ? 'center' : 'flex-start',
            }}
          >
            <div
              className="print-page__tree"
              style={{
                width: layout.width * plan.scale,
                height: layout.height * plan.scale,
                transform: total > 1 ? `translate(${-page.x}px, ${-page.y}px)` : undefined,
              }}
            >
              <div style={{ transform: `scale(${plan.scale})`, transformOrigin: '0 0' }}>
                <TreeView
                  layout={layout}
                  rootId={tree.rootId}
                  meta={meta}
                  selectedId={null}
                  onSelect={noop}
                  onToggle={noop}
                  onAction={noop}
                />
              </div>
            </div>
          </div>
        </section>
      ))}
    </div>,
    document.body
  );
}
