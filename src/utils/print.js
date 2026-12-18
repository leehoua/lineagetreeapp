/**
 * Print layout: paper sizes, orientation and how the tree is placed on pages.
 * CSS pixels: 96 per inch (what browsers use when printing).
 */
export const PX_PER_IN = 96;
export const MARGIN_IN = 0.4;
export const HEADER_PX = 56; // title + date line at the top of every page

export const PAPERS = {
  letter: { label: 'Letter', detail: '8.5 × 11 in', w: 8.5, h: 11, css: 'letter' },
  legal: { label: 'Legal', detail: '8.5 × 14 in', w: 8.5, h: 14, css: 'legal' },
  tabloid: { label: 'Tabloid', detail: '11 × 17 in', w: 11, h: 17, css: '11in 17in' },
  a4: { label: 'A4', detail: '210 × 297 mm', w: 8.27, h: 11.69, css: 'A4' },
  a3: { label: 'A3', detail: '297 × 420 mm', w: 11.69, h: 16.54, css: 'A3' },
};

/** Card scale used when splitting across pages: about the size they are on screen. */
export const LARGE_SCALE = 0.85;
/** Below this, "fit on one page" makes names hard to read. */
export const SMALL_TEXT_SCALE = 0.45;

/** Printable area of one page in CSS px: { width, height (below the header) }. */
export function pageArea(paperKey, orientation) {
  const paper = PAPERS[paperKey] || PAPERS.letter;
  const [w, h] = orientation === 'landscape' ? [paper.h, paper.w] : [paper.w, paper.h];
  return {
    width: Math.floor((w - 2 * MARGIN_IN) * PX_PER_IN),
    height: Math.floor((h - 2 * MARGIN_IN) * PX_PER_IN) - HEADER_PX,
  };
}

/** The @page rule for the chosen paper and orientation. */
export function pageCss(paperKey, orientation) {
  const paper = PAPERS[paperKey] || PAPERS.letter;
  return `@page { size: ${paper.css} ${orientation}; margin: ${MARGIN_IN}in; }`;
}

/**
 * Decide how the layout goes onto paper.
 *   fit:   one page, scaled down (never up) to fit.
 *   split: cards printed large, tree cut into a grid of pages; blank pages are skipped.
 * Returns { scale, cols, rows, pages: [{ col, row, x, y }], area }.
 */
export function planPages(layout, { paper, orientation, size }) {
  const area = pageArea(paper, orientation);
  if (size === 'fit') {
    const scale = Math.min(1, area.width / layout.width, area.height / layout.height);
    return { scale, cols: 1, rows: 1, pages: [{ col: 0, row: 0, x: 0, y: 0 }], area };
  }
  const scale = LARGE_SCALE;
  const w = layout.width * scale;
  const h = layout.height * scale;
  const cols = Math.max(1, Math.ceil(w / area.width));
  const rows = Math.max(1, Math.ceil(h / area.height));
  const pages = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const x = col * area.width;
      const y = row * area.height;
      // keep a page only if some card is (at least partly) on it
      const used = layout.nodes.some((n) => {
        const nx = n.x * scale;
        const ny = n.y * scale;
        return nx < x + area.width && nx + n.w * scale > x && ny < y + area.height && ny + n.h * scale > y;
      });
      if (used) pages.push({ col, row, x, y });
    }
  }
  return { scale, cols, rows, pages, area };
}
