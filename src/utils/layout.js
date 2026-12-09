/**
 * Layout engine for the extended family tree.
 *
 * Rows are generations (0 = home couple, +1 parents, −1 children).
 * The direct line (home couple + ancestors) is laid out like a pedigree, with each
 * person's brothers and sisters beside them — and their spouses and descendants
 * (nieces, nephews, cousins…) hanging below.
 *
 * Every sub-tree is a "block" with a per-row contour [min, max]; blocks are packed
 * side by side using the contours, so branches never overlap.
 */
import { childIndex, childrenOf, hasParents, pedigreeSet, rootCouple, siblingsOf, spouseOf } from './tree.js';

export const CARD_W = 106;
export const CARD_H = 172;
export const FOCUS_W = 126;
export const FOCUS_H = 186;
const COUPLE_GAP = 2;
const SIB_GAP = 18;
const BLOCK_GAP = 30;
const ROW_GAP = 80;
const BAR_OFFSET = 48; // distance of the horizontal connector above the child row
const PAD = 40;

// ── Block helpers ──────────────────────────────────────
const mkBlock = () => ({ nodes: [], links: [], couples: [], toggles: [], contour: new Map(), anchor: null });

function extend(b, row, min, max) {
  const c = b.contour.get(row);
  if (!c) b.contour.set(row, { min, max });
  else {
    c.min = Math.min(c.min, min);
    c.max = Math.max(c.max, max);
  }
}
function addNode(b, n) {
  b.nodes.push(n);
  extend(b, n.row, n.x, n.x + n.w);
  return n;
}
function shift(b, dx) {
  if (!dx || !Number.isFinite(dx)) return;
  b.nodes.forEach((n) => { n.x += dx; });
  for (const c of b.contour.values()) {
    c.min += dx;
    c.max += dx;
  }
}
function merge(a, b) {
  a.nodes.push(...b.nodes);
  a.links.push(...b.links);
  a.couples.push(...b.couples);
  a.toggles.push(...b.toggles);
  for (const [r, c] of b.contour) extend(a, r, c.min, c.max);
  return a;
}
/** smallest dx that puts b to the right of a on every shared row */
function minShiftRight(a, b, gap) {
  let need = -Infinity;
  for (const [r, c] of b.contour) {
    const ac = a.contour.get(r);
    if (ac) need = Math.max(need, ac.max + gap - c.min);
  }
  return need;
}
/** largest dx that keeps b to the left of a on every shared row */
function maxShiftLeft(a, b, gap) {
  let lim = Infinity;
  for (const [r, c] of b.contour) {
    const ac = a.contour.get(r);
    if (ac) lim = Math.min(lim, ac.min - gap - c.max);
  }
  return lim;
}
const center = (n) => n.x + n.w / 2;
const spanCenter = (nodes) => (nodes[0].x + nodes[nodes.length - 1].x + nodes[nodes.length - 1].w) / 2;

/**
 * Branch keys used for show/hide:
 *   anc:<personId>  – that person's parents, grandparents… plus their brothers & sisters
 *   sib:<personId>  – the brothers & sisters of a direct-line person (and their families)
 *   desc:<personId> – a person's children, grandchildren… (and their spouses)
 */
export const branchKey = {
  ancestors: (id) => `anc:${id}`,
  siblings: (id) => `sib:${id}`,
  descendants: (id) => `desc:${id}`,
};

/** Number of people reachable from `starts` without passing through `barrier`. */
function branchSize(tree, kids, starts, barrier) {
  const seen = new Set();
  const stack = starts.filter(Boolean);
  while (stack.length) {
    const id = stack.pop();
    const p = tree.people[id];
    if (!p || seen.has(id) || barrier.has(id)) continue;
    seen.add(id);
    [p.fatherId, p.motherId, spouseOf(tree, id)?.id, ...(kids.get(id) || [])].forEach((n) => n && stack.push(n));
  }
  return seen.size;
}

// ── Main ───────────────────────────────────────────────
export function layoutTree(tree, { collapsed = new Set(), showExtended = true } = {}) {
  const people = tree.people;
  const placed = new Set();
  const pedigree = pedigreeSet(tree);
  const kidIndex = childIndex(tree);
  const count = (starts, barrier) => branchSize(tree, kidIndex, starts, new Set(barrier.filter(Boolean)));

  const personNode = (p, row) => {
    placed.add(p.id);
    const focus = p.id === tree.rootId;
    return {
      key: p.id, kind: 'person', person: p, row, x: 0,
      w: focus ? FOCUS_W : CARD_W, h: focus ? FOCUS_H : CARD_H,
      pedigree: pedigree.has(p.id),
    };
  };
  const ghostNode = (key, row, ghost) => ({ key, kind: 'ghost', ghost, row, x: 0, w: CARD_W, h: CARD_H });

  function packRow(blocks) {
    const acc = mkBlock();
    const anchors = [];
    blocks.forEach((bl, i) => {
      if (i) shift(bl, minShiftRight(acc, bl, SIB_GAP));
      merge(acc, bl);
      anchors.push(bl.anchor);
    });
    return { block: acc, anchors };
  }

  /** Hang a list of children (already filtered) under the given parent nodes. */
  function attachChildren(b, parentNodes, kids, row) {
    if (!kids.length) return;
    const { block, anchors } = packRow(kids.map((k) => descendantBlock(k, row - 1)));
    const kidsCenter = (center(anchors[0]) + center(anchors[anchors.length - 1])) / 2;
    shift(block, spanCenter(parentNodes) - kidsCenter);
    // children rows never overlap the parents' row, but may collide with other content
    const clash = maxShiftLeft(b, block, SIB_GAP);
    if (clash !== Infinity && clash < 0) shift(block, minShiftRight(b, block, SIB_GAP));
    merge(b, block);
    b.links.push({ parents: parentNodes, children: anchors });
  }

  /** A show/hide toggle for the children hanging below `parentNodes`. */
  function childrenToggle(b, parentNodes, kids, key, barrier, title) {
    if (!kids.length) return false;
    const isCollapsed = collapsed.has(key);
    b.toggles.push({
      key, dir: 'down', nodes: parentNodes, collapsed: isCollapsed, title,
      count: isCollapsed ? count(kids.map((k) => k.id), barrier) : 0,
    });
    return isCollapsed;
  }

  /** A person with their spouse and all descendants (used for siblings, cousins, children…). */
  function descendantBlock(p, row) {
    const b = mkBlock();
    const pn = addNode(b, personNode(p, row));
    const s = spouseOf(tree, p.id);
    let sn = null;
    if (s && !placed.has(s.id)) {
      sn = personNode(s, row);
      sn.x = pn.w + COUPLE_GAP;
      addNode(b, sn);
    }
    const kids = [...childrenOf(tree, p.id), ...(s ? childrenOf(tree, s.id) : [])]
      .filter((k, i, arr) => !placed.has(k.id) && arr.findIndex((x) => x.id === k.id) === i);
    const parentNodes = [pn, sn].filter(Boolean);
    const hidden = childrenToggle(b, parentNodes, kids, branchKey.descendants(p.id), [p.id, s?.id], 'children');
    if (!hidden) attachChildren(b, parentNodes, kids, row);
    b.anchor = pn;
    return b;
  }

  function parentSlots(child, row) {
    const f = child.fatherId && people[child.fatherId];
    const m = child.motherId && people[child.motherId];
    return [
      f ? personNode(f, row) : ghostNode(`ghost-f-${child.id}`, row, { label: 'Add father', gender: 'male', action: { type: 'relative', personId: child.id, relation: 'father' } }),
      m ? personNode(m, row) : ghostNode(`ghost-m-${child.id}`, row, { label: 'Add mother', gender: 'female', action: { type: 'relative', personId: child.id, relation: 'mother' } }),
    ];
  }

  function groupLabel(child) {
    const root = people[tree.rootId];
    if (child.id === root.id) return { text: 'Parents', kind: 'parents' };
    if (child.id === spouseOf(tree, root.id)?.id) return { text: 'In-laws', kind: 'parents' };
    return child.gender === 'male'
      ? { text: 'Paternal', kind: 'paternal' }
      : { text: 'Maternal', kind: 'maternal' };
  }

  /** A direct-line couple at `row`, with siblings beside them and ancestors above. */
  function coupleBlock(slots, row, depth, label) {
    const b = mkBlock();
    let x = 0;
    slots.forEach((n) => {
      n.x = x;
      addNode(b, n);
      x += n.w + COUPLE_GAP;
    });
    const persons = slots.filter((n) => n.kind === 'person');
    const key = persons.map((n) => n.key).join('+');
    b.couples.push({ key, slots, label, depth });

    // the home couple's children and grandchildren
    if (depth === 0) {
      const kids = persons.flatMap((n) => childrenOf(tree, n.person.id))
        .filter((k, i, arr) => !placed.has(k.id) && arr.findIndex((x2) => x2.id === k.id) === i);
      const hidden = childrenToggle(b, persons, kids, branchKey.descendants(tree.rootId), persons.map((n) => n.key), 'children');
      if (!hidden) attachChildren(b, persons, kids, row);
    }

    const left = slots[0];
    const right = slots.length > 1 ? slots[slots.length - 1] : null;
    const members = [left, right].filter((m) => m?.kind === 'person');

    // which members have their ancestors (and therefore their siblings) shown
    const showAncestors = new Map();
    for (const m of members) {
      if (!hasParents(m.person)) continue;
      const k = branchKey.ancestors(m.person.id);
      const isCollapsed = collapsed.has(k);
      const parents = [m.person.fatherId, m.person.motherId];
      b.toggles.push({
        key: k, dir: 'up', nodes: [m], collapsed: isCollapsed, title: 'ancestors',
        count: isCollapsed ? count([...parents, ...siblingsOf(tree, m.person.id).map((x2) => x2.id)], [m.person.id]) : 0,
      });
      showAncestors.set(m.key, !isCollapsed);
    }

    // brothers & sisters (with their families) beside each member
    const groups = new Map(members.map((m) => [m.key, [m]]));
    const siblingsHidden = new Map();
    for (const m of members) {
      if (!showExtended || !showAncestors.get(m.key)) continue;
      const sibs = siblingsOf(tree, m.person.id).filter((sb) => !placed.has(sb.id));
      if (!sibs.length) continue;
      const k = branchKey.siblings(m.person.id);
      if (collapsed.has(k)) {
        siblingsHidden.set(m.key, { key: k, count: count(sibs.map((x2) => x2.id), [m.person.id, m.person.fatherId, m.person.motherId]) });
        continue;
      }
      siblingsHidden.set(m.key, { key: k, count: 0, shown: true });
      if (m === left) {
        for (const sib of [...sibs].reverse()) {
          const sb = descendantBlock(sib, row);
          shift(sb, maxShiftLeft(b, sb, SIB_GAP));
          merge(b, sb);
          groups.get(m.key).unshift(sb.anchor);
        }
      } else {
        for (const sib of sibs) {
          const sb = descendantBlock(sib, row);
          shift(sb, minShiftRight(b, sb, SIB_GAP));
          merge(b, sb);
          groups.get(m.key).push(sb.anchor);
        }
      }
    }

    // ancestors: left member's parents go up-left, right member's up-right
    for (const member of members) {
      if (!showAncestors.get(member.key)) continue;
      const pslots = parentSlots(member.person, row + 1);
      const pb = coupleBlock(pslots, row + 1, depth + 1, groupLabel(member.person));
      const group = groups.get(member.key);
      const desired = spanCenter(group) - spanCenter(pslots);
      const dx = member === left && right
        ? Math.min(desired, maxShiftLeft(b, pb, BLOCK_GAP))
        : Math.max(desired, minShiftRight(b, pb, BLOCK_GAP));
      shift(pb, dx);
      merge(b, pb);
      b.links.push({ parents: pslots, children: group });
      const sib = siblingsHidden.get(member.key);
      if (sib) {
        b.toggles.push({
          key: sib.key, dir: 'down', nodes: pslots, collapsed: !sib.shown, count: sib.count, title: 'brothers & sisters',
        });
      }
    }
    return b;
  }

  // ── Build from the home couple ─────────────────────
  const couple = rootCouple(tree).filter(Boolean);
  const rootSlots = couple.map((p) => personNode(p, 0));
  if (rootSlots.length === 1) {
    const root = couple[0];
    const ghost = ghostNode('ghost-spouse', 0, {
      label: 'Add spouse', gender: root.gender === 'male' ? 'female' : 'male',
      action: { type: 'relative', personId: root.id, relation: 'spouse' },
    });
    if (root.gender === 'male') rootSlots.push(ghost);
    else rootSlots.unshift(ghost);
  }
  const block = coupleBlock(rootSlots, 0, 0, null);

  // ── Normalize to pixel coordinates ─────────────────
  const minX = Math.min(...block.nodes.map((n) => n.x));
  block.nodes.forEach((n) => { n.x += PAD - minX; });
  const rows = [...new Set(block.nodes.map((n) => n.row))].sort((a, b) => b - a);
  const rowY = new Map();
  let y = PAD;
  for (const r of rows) {
    rowY.set(r, y);
    y += Math.max(...block.nodes.filter((n) => n.row === r).map((n) => n.h)) + ROW_GAP;
  }
  block.nodes.forEach((n) => { n.y = rowY.get(n.row); });

  // connector lines; horizontal bars that share a gap get different heights so they never merge
  const BAR_LEVELS = [BAR_OFFSET, BAR_OFFSET - 14, BAR_OFFSET + 12, BAR_OFFSET - 26];
  const levelsByGap = new Map(); // child-row y → array of [level] = last used right edge
  const links = block.links
    .map(({ parents, children }) => {
      const px = spanCenter(parents);
      const xs = [px, ...children.map(center)];
      return { parents, children, px, minX: Math.min(...xs), maxX: Math.max(...xs), cy: Math.min(...children.map((n) => n.y)) };
    })
    .sort((a, b) => a.cy - b.cy || a.minX - b.minX);

  const paths = links.map(({ parents, children, px, minX, maxX, cy }) => {
    const py = Math.max(...parents.map((n) => n.y + n.h));
    if (!levelsByGap.has(cy)) levelsByGap.set(cy, []);
    const used = levelsByGap.get(cy);
    let level = used.findIndex((right) => right < minX - 10);
    if (level === -1) level = used.length < BAR_LEVELS.length ? used.length : 0;
    used[level] = Math.max(used[level] ?? -Infinity, maxX);
    const barY = Math.max(py + 10, cy - BAR_LEVELS[level]);
    let d = `M${px},${py}V${barY}M${minX},${barY}H${maxX}`;
    children.forEach((c) => { d += `M${center(c)},${barY}V${cy}`; });
    return { d, key: `${parents.map((n) => n.key).join('+')}>${children.map((c) => c.key).join(',')}` };
  });

  const couples = block.couples.map((c) => ({ key: c.key, label: c.label, depth: c.depth, cx: spanCenter(c.slots), top: c.slots[0].y }));
  const toggles = block.toggles.map((t) => ({
    key: t.key, dir: t.dir, collapsed: t.collapsed, count: t.count, title: t.title,
    personRow: t.nodes[0].row,
    x: t.dir === 'up' ? center(t.nodes[0]) : spanCenter(t.nodes),
    y: t.dir === 'up' ? t.nodes[0].y : Math.max(...t.nodes.map((n) => n.y + n.h)),
  }));

  return {
    nodes: block.nodes,
    paths,
    couples,
    toggles,
    width: Math.max(...block.nodes.map((n) => n.x + n.w)) + PAD,
    height: y - ROW_GAP + PAD,
    generations: rows.length,
    rootNode: block.nodes.find((n) => n.key === tree.rootId),
  };
}
