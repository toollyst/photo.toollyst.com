import type { AlongMap } from '../path/path-brushes';
import type { PathXY } from '../path/vector-path';
import type { Rect } from '../types';

/*
 * A graph's columns made of a picture (Illustrator's Graph Column design):
 * where each copy of it lands, and the part of it that shows. Pure.
 */

/** How a picture fills a column: stacked, pulled as long, grown as a whole, or pulled at one place. */
export const DESIGN_FITS = ['repeat', 'stretch', 'scale', 'slide'] as const;
export type DesignFit = (typeof DESIGN_FITS)[number];

export type DesignOptions = {
  fit: DesignFit;
  /** What one of a stack stands for, in the graph's own numbers; 0: as many as are as wide as the column. */
  each: number;
  /** Where it is pulled, % of its length from where it stands. */
  at: number;
};

/** A column: what it stands on and reaches to (a column's y, a bar's x), its two sides, and how long one of its numbers is. */
export type Stand = {
  way: 'up' | 'across';
  base: number;
  tip: number;
  from: number;
  size: number;
  per: number;
};

export type DesignPlace = {
  map: AlongMap;
  /** How its lines grow. */
  scale: number;
  /** Only this much of it shows. */
  within?: Rect;
};

/** Copies in one column, at the most: past them they are too small to see. */
const MOST = 2000;
/** How long the place that is pulled is, as a share of its length: lines that cross it are bent, not torn. */
const PULLED = 0.01;

/**
 * Where a picture `aspect` (width / height) wide lands to fill a column. It
 * stands upright whichever way the column goes; below zero it hangs.
 */
export function designPlaces(
  stand: Stand,
  aspect: number,
  { fit, each, at }: DesignOptions,
  /** How many of the picture's own pixels are one of its height. */
  height: number,
): DesignPlace[] {
  const long = Math.abs(stand.tip - stand.base);
  if (!(long > 0) || !(stand.size > 0) || !(aspect > 0)) return [];
  const up = stand.way === 'up';
  const sign = stand.tip < stand.base ? -1 : 1;
  const middle = stand.from + stand.size / 2;
  /** Along the column from its foot, and across it from its middle, to the graph. */
  const put = (along: number, across: number): PathXY =>
    up
      ? { x: middle + across, y: stand.base + sign * along }
      : { x: stand.base + sign * along, y: middle + across };
  // A picture's own places: along the column 0–1 from its foot, across it -0.5–0.5.
  // One that hangs, or goes left, is turned over so its foot stays at the base.
  const own = (u: number, v: number) =>
    up
      ? { along: 0.5 - v, across: u - 0.5 }
      : { along: sign > 0 ? u : 1 - u, across: v };
  /** How long it is for each of its width across the column. */
  const ratio = up ? 1 / aspect : aspect;
  const across = stand.size;
  /** The picture's size as it lands, to its own: how its lines grow. */
  const scaleOf = (tall: number) => tall / (height || 1);

  if (fit === 'stretch') {
    return [
      {
        map: (u, v) => {
          const place = own(u, v);
          return put(place.along * long, place.across * across);
        },
        scale: scaleOf(up ? across / aspect : across),
      },
    ];
  }
  if (fit === 'scale') {
    const wide = long / ratio;
    return [
      {
        map: (u, v) => {
          const place = own(u, v);
          return put(place.along * long, place.across * wide);
        },
        scale: scaleOf(up ? long : wide),
      },
    ];
  }
  if (fit === 'slide') {
    const natural = across * ratio;
    const scale = scaleOf(up ? natural : across);
    if (long <= natural) {
      return [
        {
          map: (u, v) => {
            const place = own(u, v);
            return put(place.along * long, place.across * across);
          },
          scale,
        },
      ];
    }
    const line = Math.min(1, Math.max(0, at / 100));
    const [low, high] = [
      Math.max(0, line - PULLED / 2),
      Math.min(1, line + PULLED / 2),
    ];
    const more = long - natural;
    return [
      {
        map: (u, v) => {
          const place = own(u, v);
          const past = Math.min(
            1,
            Math.max(0, (place.along - low) / (high - low || 1)),
          );
          return put(
            place.along * natural + past * more,
            place.across * across,
          );
        },
        scale,
      },
    ];
  }
  const one = each > 0 ? each * stand.per : across * ratio;
  if (!(one > 0)) return [];
  const count = Math.min(MOST, Math.ceil(long / one - 1e-6));
  const wide = one / ratio;
  const scale = scaleOf(up ? one : wide);
  return Array.from({ length: count }, (_, i): DesignPlace => {
    const begins = i * one;
    const shown = Math.min(one, long - begins);
    const map: AlongMap = (u, v) => {
      const place = own(u, v);
      return put(begins + place.along * one, place.across * wide);
    };
    if (shown > one - 1e-6) return { map, scale };
    // The last is cut where the column ends.
    const a = put(begins, -wide);
    const b = put(begins + shown, wide);
    return {
      map,
      scale,
      within: {
        x: Math.min(a.x, b.x),
        y: Math.min(a.y, b.y),
        width: Math.abs(b.x - a.x),
        height: Math.abs(b.y - a.y),
      },
    };
  });
}

/** The pictures of a graph's series, by their layers' ids: one for all, or one each. */
export const designsOf = (text: unknown): string[] =>
  String(text ?? '')
    .split(';')
    .map((id) => id.trim());

/** The picture a series has: its own, or the one for all. */
export const designFor = (designs: readonly string[], series: number) =>
  designs.length === 1 ? designs[0] : (designs[series] ?? '');

/** The kinds of graph that have columns to fill. */
export const COLUMN_GRAPHS: readonly string[] = [
  'column',
  'stacked-column',
  'bar',
  'stacked-bar',
];
