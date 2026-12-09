/**
 * Pedigree (ancestor) tree data.
 *
 * Each "unit" is a couple:
 *   { husband, wife, husbandParents?, wifeParents? }
 * husbandParents / wifeParents are themselves units, so the tree grows upward.
 *
 * Person fields:
 *   id       – unique string
 *   name     – full name ('' for private/living people)
 *   gender   – 'male' | 'female'
 *   birth    – year (number) or null
 *   death    – year (number) or null
 *   living   – true if still living (shows "Living")
 *   photo    – optional image URL, e.g. '/photos/edmund.jpg' (put files in /public/photos)
 *   birthPlace, notes – optional, shown in the details panel
 */

const person = (id, name, gender, birth, death, extra = {}) => ({
  id,
  name,
  gender,
  birth,
  death,
  ...extra,
});

const living = (id, gender, birth = null, extra = {}) =>
  person(id, '', gender, birth, null, { living: true, ...extra });

export const familyTree = {
  husband: living('root-spouse', 'male'),
  wife: living('root', 'female', 1970, { isFocus: true }),

  wifeParents: {
    husband: living('father', 'male'),
    wife: living('mother', 'female'),

    // ── Sanders / Lyman side ──────────────────────────────
    husbandParents: {
      husband: person('elden-sanders', 'Elden Sanders', 'male', 1909, 1987),
      wife: person('isabelle-lyman', 'Isabelle Lyman', 'female', 1909, 1999),
      husbandParents: {
        husband: person('alex-sanders', 'Alex Christian Sanders', 'male', 1876, 1951),
        wife: person('catherine-hopkin', 'Catherine Hopkin', 'female', 1887, 1957),
      },
      wifeParents: {
        husband: person('clark-lyman', 'Clark Ward Lyman', 'male', 1885, 1951),
        wife: person('maude-stubbs', 'Maude Amelia Ann Stubbs', 'female', 1885, 1967),
      },
    },

    // ── Stevens / Bischoff side ───────────────────────────
    wifeParents: {
      husband: person('chester-stevens', 'Chester Stevens', 'male', 1909, 1990),
      wife: person('rebecca-bischoff', 'Rebecca Bischoff', 'female', 1910, 2001),
      husbandParents: {
        husband: person('william-robert-stevens', 'William Robert Stevens', 'male', 1875, 1952),
        wife: person('alice-constance-banks', 'Alice Constance Banks', 'female', 1882, 1964),
        husbandParents: {
          husband: person('joseph-stevens-sr', 'Joseph Stevens Sr.', 'male', 1842, 1911),
          wife: person('lucy-munford', 'Lucy Munford', 'female', 1839, 1903),
          husbandParents: {
            husband: person('edmund-stevens', 'Edmund Stevens', 'male', 1806, 1867),
            wife: person('elizabeth-norman', 'Elizabeth Norman', 'female', 1810, 1852),
          },
          wifeParents: {
            husband: person('robert-munford', 'Robert Munford', 'male', 1790, 1867),
            wife: person('lydia-morphew', 'Lydia Morphew', 'female', 1801, 1872),
          },
        },
        wifeParents: {
          husband: person('william-ellis-banks-jr', 'William Ellis Banks Jr.', 'male', 1857, 1929),
          wife: person('alice-lovina-hobbs', 'Alice Lovina Hobbs', 'female', 1859, 1936),
          husbandParents: {
            husband: person('william-ellis-banks-ii', 'William Ellis Banks II', 'male', 1816, 1895),
            wife: person('ellen-eyre', 'Ellen Eyre', 'female', 1820, 1898),
          },
          wifeParents: {
            husband: person('william-down-hobbs-jr', 'William Down Hobbs Jr.', 'male', 1816, 1856),
            // Name was cut off in the template image – fill in the full name.
            wife: person('mar-hobbs', 'Mar…', 'female', null, null),
          },
        },
      },
      wifeParents: {
        husband: person('robert-bischoff', 'Robert John Bischoff', 'male', 1869, 1950),
        wife: person('rose-jensen', 'Rose Ann Jensen', 'female', 1873, 1959),
      },
    },
  },
};

import { fromNested } from '../utils/tree.js';

/** Sample family in the app's flat format (used by "Load sample family"). */
export const sampleTree = () => fromNested(structuredClone(familyTree), 'The Stevens–Sanders Family');
