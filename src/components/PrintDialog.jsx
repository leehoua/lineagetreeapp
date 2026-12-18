import { useEffect, useMemo, useRef, useState } from 'react';
import TreeView from './TreeView.jsx';
import PrintSheet from './PrintSheet.jsx';
import { layoutTree } from '../utils/layout.js';
import { PAPERS, SMALL_TEXT_SCALE, pageCss, planPages } from '../utils/print.js';
import { themeVars } from '../themes.js';

const noop = () => {};
const PREFS_KEY = 'lineage_print_prefs';
const DEFAULTS = { orientation: 'landscape', paper: 'letter', size: 'fit', includeHidden: true, includeExtended: true, friendly: true };

const loadPrefs = () => {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') };
  } catch {
    return DEFAULTS;
  }
};

/** Wait until every photo on the print sheet has loaded (or failed), max ~5 s. */
function photosReady(root) {
  const imgs = [...(root?.querySelectorAll('img') || [])].filter((img) => !img.complete);
  const each = imgs.map((img) => new Promise((ok) => {
    img.addEventListener('load', ok, { once: true });
    img.addEventListener('error', ok, { once: true });
  }));
  return Promise.race([Promise.all(each), new Promise((ok) => setTimeout(ok, 5000))]);
}

export default function PrintDialog({ tree, collapsed, showExtended, meta, stats, theme, onClose }) {
  const [opts, setOpts] = useState(loadPrefs);
  const [busy, setBusy] = useState(false);
  const printBtn = useRef(null);
  const set = (k, v) => setOpts((o) => ({ ...o, [k]: v }));

  useEffect(() => {
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(opts)); } catch { /* ignore */ }
  }, [opts]);

  useEffect(() => {
    printBtn.current?.focus();
    const onKey = (e) => e.key === 'Escape' && !busy && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  // the tree as it will print: optionally with every hidden branch / the extended family shown
  const layout = useMemo(() => layoutTree(tree, {
    collapsed: opts.includeHidden ? new Set() : collapsed,
    showExtended: opts.includeExtended ? true : showExtended,
  }), [tree, collapsed, showExtended, opts.includeHidden, opts.includeExtended]);

  const plan = useMemo(() => planPages(layout, opts), [layout, opts]);
  const printStyle = opts.friendly ? themeVars('classic') : themeVars(theme);
  const printedOn = new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
  const peopleShown = layout.nodes.filter((n) => n.kind === 'person').length;

  const doPrint = async () => {
    setBusy(true);
    const style = document.createElement('style');
    style.id = 'lineage-print-page';
    style.textContent = pageCss(opts.paper, opts.orientation);
    document.head.appendChild(style);
    document.body.classList.add('printing-lineage');
    const cleanup = () => {
      document.body.classList.remove('printing-lineage');
      style.remove();
      window.removeEventListener('afterprint', cleanup);
      setBusy(false);
    };
    window.addEventListener('afterprint', cleanup);
    await photosReady(document.querySelector('.print-root'));
    window.print();
    // some browsers return from print() without firing afterprint
    setTimeout(() => document.body.classList.contains('printing-lineage') && cleanup(), 1000);
  };

  // ── preview: the page grid, with the tree drawn across it ──
  const gridW = plan.cols * plan.area.width;
  const gridH = plan.rows * plan.area.height;
  const previewScale = Math.min(440 / gridW, 300 / gridH);
  const fitOffsetX = plan.pages.length === 1 && opts.size === 'fit'
    ? (plan.area.width - layout.width * plan.scale) / 2 : 0;
  const keep = new Set(plan.pages.map((p) => `${p.col}-${p.row}`));
  const sizeLabel = `${Math.round(plan.scale * 100)}%`;

  return (
    <div className="modal-backdrop" onPointerDown={() => !busy && onClose()} onWheel={(e) => e.stopPropagation()}>
      <div className="modal print-dialog" role="dialog" aria-modal="true" aria-labelledby="print-title" onPointerDown={(e) => e.stopPropagation()}>
        <button type="button" className="panel-close" onClick={onClose} aria-label="Close" disabled={busy}>×</button>
        <h2 id="print-title" className="panel-title">Print family tree</h2>

        <div className="print-dialog__body">
          <div className="print-dialog__options">
            <div className="field">
              <span>Orientation</span>
              <div className="orientation-picker">
                {[['landscape', 'Landscape', 'Horizontal'], ['portrait', 'Portrait', 'Vertical']].map(([key, label, hint]) => (
                  <button
                    key={key} type="button"
                    className={`orientation-opt ${opts.orientation === key ? 'is-active' : ''}`}
                    onClick={() => set('orientation', key)}
                    aria-pressed={opts.orientation === key}
                  >
                    <span className={`orientation-icon orientation-icon--${key}`} aria-hidden="true" />
                    <strong>{label}</strong>
                    <small>{hint}</small>
                  </button>
                ))}
              </div>
            </div>

            <label className="field">
              <span>Paper size</span>
              <select value={opts.paper} onChange={(e) => set('paper', e.target.value)}>
                {Object.entries(PAPERS).map(([key, p]) => <option key={key} value={key}>{p.label} ({p.detail})</option>)}
              </select>
            </label>

            <div className="field">
              <span>Size</span>
              <div className="segmented">
                <button type="button" className={`segmented__opt ${opts.size === 'fit' ? 'is-active' : ''}`} onClick={() => set('size', 'fit')}>
                  Fit on one page
                </button>
                <button type="button" className={`segmented__opt ${opts.size === 'split' ? 'is-active' : ''}`} onClick={() => set('size', 'split')}>
                  Larger, multiple pages
                </button>
              </div>
            </div>

            <label className="checkbox">
              <input type="checkbox" checked={opts.includeHidden} onChange={(e) => set('includeHidden', e.target.checked)} />
              <span>Include hidden branches</span>
            </label>
            <label className="checkbox">
              <input type="checkbox" checked={opts.includeExtended} onChange={(e) => set('includeExtended', e.target.checked)} />
              <span>Include siblings, aunts, uncles &amp; cousins</span>
            </label>
            <label className="checkbox">
              <input type="checkbox" checked={opts.friendly} onChange={(e) => set('friendly', e.target.checked)} />
              <span>Printer-friendly colors (light background)</span>
            </label>
          </div>

          <div className="print-dialog__preview">
            <div
              className={`print-preview print-preview--${opts.orientation}`}
              style={{ width: gridW * previewScale, height: gridH * previewScale, ...printStyle }}
              aria-label="Print preview"
            >
              <div
                className="print-preview__tree"
                style={{ transform: `translate(${fitOffsetX * previewScale}px, 0) scale(${previewScale * plan.scale})` }}
              >
                <TreeView layout={layout} rootId={tree.rootId} meta={meta} selectedId={null} onSelect={noop} onToggle={noop} onAction={noop} />
              </div>
              {Array.from({ length: plan.rows }).map((_, r) => Array.from({ length: plan.cols }).map((__, c) => (
                <div
                  key={`${c}-${r}`}
                  className={`print-preview__page ${keep.has(`${c}-${r}`) ? '' : 'is-skipped'}`}
                  style={{
                    left: c * plan.area.width * previewScale,
                    top: r * plan.area.height * previewScale,
                    width: plan.area.width * previewScale,
                    height: plan.area.height * previewScale,
                  }}
                />
              )))}
            </div>
            <p className="print-dialog__summary">
              <strong>
                {plan.pages.length === 1 ? 'Prints on 1 page' : `Prints on ${plan.pages.length} pages`}
              </strong>
              {plan.pages.length > 1 && ` (${plan.cols} across × ${plan.rows} down${plan.cols * plan.rows > plan.pages.length ? ', blank pages skipped' : ''})`}
              {' · '}{peopleShown} people · cards at {sizeLabel}
            </p>
            {opts.size === 'fit' && plan.scale < SMALL_TEXT_SCALE && (
              <p className="print-dialog__warn">
                The tree is shrunk a lot to fit one page, so names may be hard to read. Try
                {opts.orientation === 'portrait' ? ' Landscape,' : ''} a larger paper size, or “Larger, multiple pages”.
              </p>
            )}
          </div>
        </div>

        <div className="form-actions print-dialog__actions">
          <button type="button" className="btn" onClick={onClose} disabled={busy}>Cancel</button>
          <button ref={printBtn} type="button" className="btn btn--primary" onClick={doPrint} disabled={busy}>
            {busy ? 'Preparing…' : 'Print…'}
          </button>
        </div>
        <p className="print-dialog__tip">
          In your browser's print window, keep “Background graphics” on so card colors print.
          You can also choose “Save as PDF” there.
        </p>
      </div>

      <PrintSheet
        layout={layout}
        plan={plan}
        tree={tree}
        meta={meta}
        stats={stats}
        style={printStyle}
        printedOn={printedOn}
      />
    </div>
  );
}
