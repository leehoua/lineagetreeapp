/**
 * Tree model (flat, easy to edit):
 * {
 *   title, rootId,
 *   people: { [id]: { id, name, gender, birth, death, living, birthPlace, notes, photo,
 *                     fatherId, motherId, spouseId, placeholder? } }
 * }
 * Every relationship is derived from three links:
 *   fatherId / motherId  → parents, children, siblings (same parents), aunts/uncles, cousins…
 *   spouseId             → marriages (couples are also inferred from shared children)
 */

export const newId = () =>
  (crypto.randomUUID ? crypto.randomUUID() : `p-${Date.now()}-${Math.random().toString(36).slice(2)}`);

export function blankPerson(overrides = {}) {
  return {
    id: newId(), name: '', gender: 'female', birth: null, death: null, living: false,
    birthPlace: '', notes: '', photo: null, fatherId: null, motherId: null, spouseId: null,
    ...overrides,
  };
}

// ── Display helpers ────────────────────────────────────
export function lifeSpan(p) {
  if (!p) return '';
  if (p.living) return p.birth ? `${p.birth}–Living` : 'Living';
  if (!p.birth && !p.death) return '';
  return `${p.birth ?? '?'}–${p.death ?? '?'}`;
}

export function displayName(p) {
  if (p?.name?.trim()) return p.name.trim();
  if (p?.placeholder) return p.gender === 'male' ? 'Unknown father' : 'Unknown mother';
  return p?.living ? 'Living' : 'Unnamed';
}

export const hasParents = (p) => Boolean(p?.fatherId || p?.motherId);

/** Deceased = not marked as living. Empty "Unknown father/mother" placeholders aren't marked: nothing is known yet. */
export const isDeceased = (p) => Boolean(p) && !p.living && !(p.placeholder && !p.name?.trim());

export const initials = (name = '') =>
  name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';

export const byBirth = (a, b) => {
  if (a.birth == null && b.birth == null) return 0;
  if (a.birth == null) return 1;
  if (b.birth == null) return -1;
  return a.birth - b.birth;
};

// ── Queries ────────────────────────────────────────────
export function childrenOf(tree, id) {
  return Object.values(tree.people).filter((p) => p.fatherId === id || p.motherId === id).sort(byBirth);
}

/** Spouse: explicit spouseId, otherwise the co-parent of one of their children. */
export function spouseOf(tree, id) {
  const p = tree.people[id];
  if (!p) return null;
  if (p.spouseId && tree.people[p.spouseId]) return tree.people[p.spouseId];
  for (const c of Object.values(tree.people)) {
    if (c.fatherId === id && c.motherId) return tree.people[c.motherId] || null;
    if (c.motherId === id && c.fatherId) return tree.people[c.fatherId] || null;
  }
  return null;
}

/** Full siblings: same father and mother. */
export function siblingsOf(tree, id) {
  const p = tree.people[id];
  if (!p || !hasParents(p)) return [];
  return Object.values(tree.people)
    .filter((s) => s.id !== id && s.fatherId === p.fatherId && s.motherId === p.motherId)
    .sort(byBirth);
}

export function rootCouple(tree) {
  const root = tree.people[tree.rootId];
  const spouse = root ? spouseOf(tree, root.id) : null;
  if (!spouse) return [root];
  // male on the left, like the template
  return root.gender === 'female' && spouse.gender === 'male' ? [spouse, root] : [root, spouse];
}

/** The home couple and all of their ancestors (the "direct line"). */
export function pedigreeSet(tree) {
  const out = new Set();
  const stack = rootCouple(tree).filter(Boolean).map((p) => p.id);
  while (stack.length) {
    const id = stack.pop();
    const p = tree.people[id];
    if (!p || out.has(id)) continue;
    out.add(id);
    if (p.fatherId) stack.push(p.fatherId);
    if (p.motherId) stack.push(p.motherId);
  }
  return out;
}

/** Generation number for everyone connected to the home person (0 = home, +1 parents, −1 children). */
export function generationMap(tree) {
  const gen = new Map([[tree.rootId, 0]]);
  const queue = [tree.rootId];
  const kids = childIndex(tree);
  while (queue.length) {
    const id = queue.shift();
    const g = gen.get(id);
    const p = tree.people[id];
    const next = [
      ...[p.fatherId, p.motherId].filter(Boolean).map((n) => [n, g + 1]),
      ...(kids.get(id) || []).map((n) => [n, g - 1]),
      ...[spouseOf(tree, id)?.id].filter(Boolean).map((n) => [n, g]),
    ];
    for (const [n, ng] of next) {
      if (tree.people[n] && !gen.has(n)) {
        gen.set(n, ng);
        queue.push(n);
      }
    }
  }
  return gen;
}

export function childIndex(tree) {
  const kids = new Map();
  for (const p of Object.values(tree.people)) {
    for (const pid of [p.fatherId, p.motherId]) {
      if (!pid) continue;
      if (!kids.has(pid)) kids.set(pid, []);
      kids.get(pid).push(p.id);
    }
  }
  return kids;
}

export function stats(tree) {
  const gen = generationMap(tree);
  const values = [...gen.values()];
  return {
    people: Object.keys(tree.people).length,
    generations: values.length ? Math.max(...values) - Math.min(...values) + 1 : 0,
  };
}

// ── Mutations (all return a new tree) ──────────────────
const withPeople = (tree, people) => ({ ...tree, people });

export function updatePerson(tree, id, patch) {
  return withPeople(tree, { ...tree.people, [id]: { ...tree.people[id], ...patch } });
}

export function addParent(tree, childId, role, extra = {}) {
  const parent = blankPerson({ gender: role === 'father' ? 'male' : 'female', ...extra });
  const key = role === 'father' ? 'fatherId' : 'motherId';
  const people = {
    ...tree.people,
    [parent.id]: parent,
    [childId]: { ...tree.people[childId], [key]: parent.id },
  };
  return { tree: withPeople(tree, people), id: parent.id };
}

/** Make sure a person has parents to hang siblings from (creates "Unknown" placeholders). */
function ensureParents(tree, id) {
  if (hasParents(tree.people[id])) return tree;
  let t = addParent(tree, id, 'father', { placeholder: true }).tree;
  t = addParent(t, id, 'mother', { placeholder: true }).tree;
  return t;
}

function addPerson(tree, person) {
  return { tree: withPeople(tree, { ...tree.people, [person.id]: person }), id: person.id };
}

export const RELATIONS = {
  father: { label: 'Father', gender: 'male' },
  mother: { label: 'Mother', gender: 'female' },
  brother: { label: 'Brother', gender: 'male' },
  sister: { label: 'Sister', gender: 'female' },
  son: { label: 'Son', gender: 'male' },
  daughter: { label: 'Daughter', gender: 'female' },
  spouse: { label: 'Spouse', gender: null },
  paternalUncle: { label: 'Paternal uncle', gender: 'male' },
  paternalAunt: { label: 'Paternal aunt', gender: 'female' },
  maternalUncle: { label: 'Maternal uncle', gender: 'male' },
  maternalAunt: { label: 'Maternal aunt', gender: 'female' },
};

/**
 * Add a relative of `personId`. Returns { tree, id } where id is the new person.
 * Missing in-between people (e.g. the parents of someone getting a sibling) are created
 * as "Unknown" placeholders that can be filled in later.
 */
export function addRelative(tree, personId, relation) {
  const p = tree.people[personId];
  switch (relation) {
    case 'father':
    case 'mother':
      return addParent(tree, personId, relation);

    case 'brother':
    case 'sister': {
      const t = ensureParents(tree, personId);
      const me = t.people[personId];
      return addPerson(t, blankPerson({
        gender: relation === 'brother' ? 'male' : 'female',
        fatherId: me.fatherId, motherId: me.motherId,
      }));
    }

    case 'son':
    case 'daughter': {
      const spouse = spouseOf(tree, personId);
      const meKey = p.gender === 'male' ? 'fatherId' : 'motherId';
      const otherKey = meKey === 'fatherId' ? 'motherId' : 'fatherId';
      return addPerson(tree, blankPerson({
        gender: relation === 'son' ? 'male' : 'female',
        living: true,
        [meKey]: personId,
        [otherKey]: spouse?.id ?? null,
      }));
    }

    case 'spouse': {
      const spouse = blankPerson({ gender: p.gender === 'male' ? 'female' : 'male', living: p.living, spouseId: personId });
      const t = addPerson(tree, spouse).tree;
      return { tree: updatePerson(t, personId, { spouseId: spouse.id }), id: spouse.id };
    }

    case 'paternalUncle':
    case 'paternalAunt':
    case 'maternalUncle':
    case 'maternalAunt': {
      const role = relation.startsWith('paternal') ? 'father' : 'mother';
      const key = role === 'father' ? 'fatherId' : 'motherId';
      let t = tree;
      if (!p[key]) t = addParent(t, personId, role, { placeholder: true }).tree;
      const parentId = t.people[personId][key];
      return addRelative(t, parentId, relation.endsWith('Uncle') ? 'brother' : 'sister');
    }

    default:
      throw new Error(`Unknown relation: ${relation}`);
  }
}

/** Everyone connected to the home person through parent, child or spouse links. */
function connectedIds(tree) {
  const kids = childIndex(tree);
  const seen = new Set();
  const stack = [tree.rootId];
  while (stack.length) {
    const id = stack.pop();
    const p = tree.people[id];
    if (!p || seen.has(id)) continue;
    seen.add(id);
    [p.fatherId, p.motherId, p.spouseId, ...(kids.get(id) || [])].forEach((n) => n && stack.push(n));
  }
  return seen;
}

/** Remove a person, unlink them everywhere, then drop anyone no longer connected. */
export function deletePerson(tree, id) {
  if (id === tree.rootId) return tree;
  const people = {};
  for (const p of Object.values(tree.people)) {
    if (p.id === id) continue;
    people[p.id] = {
      ...p,
      fatherId: p.fatherId === id ? null : p.fatherId,
      motherId: p.motherId === id ? null : p.motherId,
      spouseId: p.spouseId === id ? null : p.spouseId,
    };
  }
  const next = withPeople(tree, people);
  const keep = connectedIds(next);
  return withPeople(tree, Object.fromEntries(Object.entries(people).filter(([pid]) => keep.has(pid))));
}

/** How many people a delete would remove (the person + anyone only connected through them). */
export function deleteImpact(tree, id) {
  return Object.keys(tree.people).length - Object.keys(deletePerson(tree, id).people).length;
}

// ── Import the old nested format (used for the sample family) ──
export function fromNested(nested, title = 'Sample Family') {
  const people = {};
  const add = (p) => {
    if (p && !people[p.id]) people[p.id] = blankPerson({ ...p, living: Boolean(p.living) });
    return p && people[p.id];
  };
  const walk = (unit) => {
    if (!unit) return;
    const h = add(unit.husband);
    const w = add(unit.wife);
    if (unit.husbandParents && h) {
      h.fatherId = unit.husbandParents.husband?.id ?? null;
      h.motherId = unit.husbandParents.wife?.id ?? null;
    }
    if (unit.wifeParents && w) {
      w.fatherId = unit.wifeParents.husband?.id ?? null;
      w.motherId = unit.wifeParents.wife?.id ?? null;
    }
    walk(unit.husbandParents);
    walk(unit.wifeParents);
  };
  walk(nested);
  const root = nested.wife?.isFocus ? nested.wife : nested.husband;
  const spouse = root === nested.wife ? nested.husband : nested.wife;
  if (spouse) {
    people[root.id].spouseId = spouse.id;
    people[spouse.id].spouseId = root.id;
  }
  Object.values(people).forEach((p) => delete p.isFocus);
  return { title, rootId: root.id, people };
}
