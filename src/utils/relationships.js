import { childIndex, spouseOf } from './tree.js';

/**
 * Shortest path from the home person to everyone, written as steps:
 *   U = up to a parent, D = down to a child, S = across to a spouse.
 * e.g. uncle = "UUD", first cousin = "UUDD", sister-in-law = "SUD".
 */
export function relationshipPaths(tree) {
  const people = tree.people;
  const kids = childIndex(tree);
  const res = new Map([[tree.rootId, { path: '', via: [] }]]);
  const queue = [tree.rootId];
  while (queue.length) {
    const id = queue.shift();
    const cur = res.get(id);
    const p = people[id];
    const steps = [
      ...[p.fatherId, p.motherId].filter(Boolean).map((n) => ['U', n]),
      ...(kids.get(id) || []).map((n) => ['D', n]),
      ...[spouseOf(tree, id)?.id].filter(Boolean).map((n) => ['S', n]),
    ];
    for (const [step, n] of steps) {
      if (people[n] && !res.has(n)) {
        res.set(n, { path: cur.path + step, via: [...cur.via, n] });
        queue.push(n);
      }
    }
  }
  return res;
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const ordinal = (n) => ['first', 'second', 'third', 'fourth', 'fifth', 'sixth'][n - 1] || `${n}th`;
const times = (n) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);
const greats = (n) => (n <= 0 ? '' : n === 1 ? 'great-' : `${n}× great-`);

function label(path, via, gender, people) {
  const g = (m, f) => (gender === 'male' ? m : f);
  const side = () => (people[via[0]]?.gender === 'male' ? 'paternal ' : 'maternal ');
  let m;

  if (path === '') return 'you';
  if (path === 'S') return g('husband', 'wife');
  if (/^U+$/.test(path)) {
    const n = path.length;
    return n === 1 ? g('father', 'mother') : side() + greats(n - 2) + g('grandfather', 'grandmother');
  }
  if (/^D+$/.test(path)) {
    const n = path.length;
    return n === 1 ? g('son', 'daughter') : greats(n - 2) + g('grandson', 'granddaughter');
  }
  if (path === 'UD') return g('brother', 'sister');
  if ((m = path.match(/^(U{2,})D$/))) return side() + greats(m[1].length - 2) + g('uncle', 'aunt');
  if ((m = path.match(/^U(D{2,})$/))) {
    const n = m[1].length;
    return (n === 2 ? '' : `${greats(n - 3)}grand`) + g('nephew', 'niece');
  }
  if ((m = path.match(/^(U{2,})(D{2,})$/))) {
    const up = m[1].length;
    const down = m[2].length;
    const removed = Math.abs(up - down);
    return `${side()}${ordinal(Math.min(up, down) - 1)} cousin${removed ? `, ${times(removed)} removed` : ''}`;
  }

  // in-laws and step relations
  if (path === 'US') return g('stepfather', 'stepmother');
  if (path === 'SD') return g('stepson', 'stepdaughter');
  if (path === 'DS') return g('son-in-law', 'daughter-in-law');
  if (path === 'UDS' || path === 'SUD') return g('brother-in-law', 'sister-in-law');
  if (path === 'SU') return g('father-in-law', 'mother-in-law');
  if ((m = path.match(/^(U{2,})DS$/))) return `${side()}${g('uncle', 'aunt')} by marriage`;

  if (path.endsWith('S') && path.length > 1) {
    const inner = path.slice(0, -1);
    const innerPerson = people[via[via.length - 2]];
    return `spouse of ${label(inner, via.slice(0, -1), innerPerson?.gender, people)}`;
  }
  if (path.startsWith('S')) {
    return `spouse's ${label(path.slice(1), via.slice(1), gender, people)}`;
  }
  return 'relative';
}

/** Human-readable relationship to the home person, e.g. "Paternal aunt". */
export function relationshipLabel(tree, id, paths = relationshipPaths(tree)) {
  const r = paths.get(id);
  if (!r) return 'Relative';
  if (r.path === '') return 'Home person (you)';
  return cap(label(r.path, r.via, tree.people[id]?.gender, tree.people));
}

/**
 * Title + generation for every person (used on the cards).
 * generation: +1 parents, +2 grandparents … 0 your generation, −1 children …
 */
export function relationshipMeta(tree) {
  const paths = relationshipPaths(tree);
  const meta = new Map();
  for (const [id, r] of paths) {
    const up = (r.path.match(/U/g) || []).length;
    const down = (r.path.match(/D/g) || []).length;
    meta.set(id, {
      title: r.path === '' ? 'You' : relationshipLabel(tree, id, paths),
      generation: up - down,
    });
  }
  return meta;
}
