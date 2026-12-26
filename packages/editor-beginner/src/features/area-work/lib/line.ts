import type { AreaUses, EraseBy } from '@photo/doc';
import { shortenMiddle, type Translate } from '@photo/editor';

/*
 * What the uses of a selection are on, in one line of whole sentences: the
 * longest that fits is shown (`linesOf`, longest first). Long names in it are
 * shortened first, then what erasing does goes, then the background's, and
 * names are cut short last: the menu under the line says all of it.
 */

/** How long a name may be in the line, longest first. */
const NAMES = [24, 16, 12, 9, 7, 5];
/** Shorter than this a name is hard to know: something else is left out first. */
const KNOWN = 12;

type Said = (name: (of: string) => string) => string[];

/** The line, all of it and shorter, for a way of writing names. */
function said(uses: AreaUses, fill: EraseBy, t: Translate): Said {
  const { erase, adjust, background } = uses;
  const noPhoto = erase.held === 'blank' || background.held === 'blank';
  const over = adjust.name;
  const name = erase.name ?? '';
  const both = over === erase.name;

  if (erase.on === 'photo') {
    if (over === null) {
      if (noPhoto) return () => [t('Select a layer to erase from it')];
      return () => [
        fill === 'model'
          ? t('Photo · what is erased is filled by the model')
          : t('Photo · what is erased is filled from around'),
        t('Photo'),
      ];
    }
    return (as) => {
      const names = { over: as(over) };
      return noPhoto
        ? [
            t('To erase, select a layer; adjusting: ‘{over}’ and below', names),
            t('Adjusting: ‘{over}’ and below', names),
          ]
        : [
            t(
              'Erasing, background: photo; adjusting: ‘{over}’ and below',
              names,
            ),
            t('Erasing: photo; adjusting: ‘{over}’ and below', names),
          ];
    };
  }

  if (erase.on === 'shown') {
    return (as) => {
      const names = { over: as(over ?? name) };
      const short = t('Erasing, adjusting: ‘{over}’ and below', names);
      return noPhoto
        ? [short]
        : [
            t(
              'Erasing, adjusting: ‘{over}’ and below; background: photo',
              names,
            ),
            short,
          ];
    };
  }

  return (as) => {
    const names = { name: as(name), over: as(over ?? '') };
    if (background.on === 'layer') {
      return both
        ? [
            t('‘{name}’ · erasing hides, adjusting reaches below', names),
            t('‘{name}’, adjusting reaches below', names),
          ]
        : [
            t('‘{name}’ · erasing hides, adjusting: ‘{over}’ and below', names),
            t('‘{name}’, adjusting: ‘{over}’ and below', names),
          ];
    }
    if (over === null) {
      return [
        t('Erasing: ‘{name}’; adjusting, background: photo', names),
        t('Erasing: ‘{name}’; the rest: photo', names),
      ];
    }
    const short = both
      ? t('Erasing: ‘{name}’; adjusting reaches below', names)
      : t('Erasing: ‘{name}’; adjusting: ‘{over}’ and below', names);
    if (noPhoto) return [short];
    return [
      both
        ? t(
            'Erasing: ‘{name}’; adjusting reaches below; background: photo',
            names,
          )
        : t(
            'Erasing: ‘{name}’; adjusting: ‘{over}’ and below; background: photo',
            names,
          ),
      short,
    ];
  };
}

/** The line as it is with room for all of it. */
export const wholeLine = (uses: AreaUses, fill: EraseBy, t: Translate) =>
  said(uses, fill, t)((name) => t(name))[0];

/** The line in every way it can be written, longest first, each once. */
export function linesOf(uses: AreaUses, fill: EraseBy, t: Translate): string[] {
  const by = said(uses, fill, t);
  const each = [
    by((name) => t(name)),
    ...NAMES.map((most) => by((name) => shortenMiddle(t(name), most))),
  ];
  const last = each[0].length - 1;
  const known = NAMES.filter((most) => most >= KNOWN).length + 1;
  return [
    ...new Set(
      each[0].flatMap((_, kind) =>
        (kind < last ? each.slice(0, known) : each).map((ways) => ways[kind]),
      ),
    ),
  ];
}
