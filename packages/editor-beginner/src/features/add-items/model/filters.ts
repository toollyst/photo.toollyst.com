import { msg } from '@photo/editor';
import { type LayerVariant, layerVariants } from '@photo/engine-tools';

/** A heading of the Filters tab, and what is under it. */
export type FilterGroup = {
  id: string;
  /** In English. */
  name: string;
  /**
   * The layers whose tiles are here, in order: a kind, or the options one
   * kind has under one heading of its settings (`gallery/Artistic`).
   */
  of: readonly string[];
};

/**
 * The Filters tab: the layers that turn the photo into another look, a
 * tile for each thing they do (`variants` in their specs). Any option is
 * under one heading (test/add-filters.test.ts), so a new one can't be
 * left out.
 */
export const FILTER_GROUPS: readonly FilterGroup[] = [
  { id: 'color', name: msg('Color looks'), of: ['filter'] },
  { id: 'artistic', name: msg('Artistic'), of: ['gallery/Artistic'] },
  {
    id: 'strokes',
    name: msg('Brush strokes'),
    of: ['gallery/Brush strokes'],
  },
  { id: 'sketch', name: msg('Sketch'), of: ['gallery/Sketch', 'sketch'] },
  { id: 'texture', name: msg('Texture'), of: ['gallery/Texture'] },
  {
    id: 'distort',
    name: msg('Distort'),
    of: ['distort', 'gallery/Distort', 'mirror', 'displace', 'offset', 'shear'],
  },
  {
    id: 'stylize',
    name: msg('Stylize'),
    of: ['stylize', 'gallery/Stylize', 'glitch'],
  },
  { id: 'pixelate', name: msg('Pixelate'), of: ['pixelate', 'halftone'] },
  {
    id: 'light',
    name: msg('Light & clouds'),
    of: ['lens-flare', 'lighting', 'clouds', 'flame'],
  },
  {
    id: 'drawn',
    name: msg('Trees & frames'),
    of: ['tree', 'picture-frame'],
  },
  {
    id: 'other',
    name: msg('Other'),
    of: ['custom', 'svg-filter', 'deinterlace', 'ntsc'],
  },
];

const kindOf = (part: string) => part.split('/')[0];

const KINDS = new Set(
  FILTER_GROUPS.flatMap(({ of }) => of.map((part) => kindOf(part))),
);

/** Whether a layer is on the Filters tab, and so on no other. */
export const isFilter = (kind: string) => KINDS.has(kind);

/** A tile of a group: a layer as a whole, or one thing it does. */
export type FilterTile = { kind: string; variant?: LayerVariant };

/** The tiles under a heading, in order. */
export const tilesOf = ({ of }: FilterGroup): FilterTile[] =>
  of.flatMap((part): FilterTile[] => {
    const kind = kindOf(part);
    const variants = layerVariants(kind);
    if (!variants.length) return [{ kind }];
    const heading = part.slice(kind.length + 1) || undefined;
    return variants
      .filter(({ group }) => group === heading)
      .map((variant) => ({ kind, variant }));
  });

/** The options of the tab's layers that are under no heading, or under two. */
export function misfiled(groups: readonly FilterGroup[]): string[] {
  const filed = groups.flatMap(tilesOf);
  return [...KINDS].flatMap((kind) =>
    layerVariants(kind)
      .filter(
        ({ value }) =>
          filed.filter(
            (tile) => tile.kind === kind && tile.variant?.value === value,
          ).length !== 1,
      )
      .map(({ value }) => `${kind}:${value}`),
  );
}
