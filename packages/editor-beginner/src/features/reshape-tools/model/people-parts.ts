import {
  BODY_SETTINGS,
  EYE_SETTINGS,
  FACE_DEFAULTS,
  RIGHT_EYE_SETTINGS,
  SKIN_SETTINGS,
} from '@photo/doc';
import { msg } from '@photo/editor';
import { type FacePart, getLayerSpec } from '@photo/engine';
import { create } from 'zustand';

import type { PeopleKind, PeopleSettings } from './people';

/*
 * What of a face is looked at now, and its settings: a part at a time, as
 * many lines as fit beside the photo.
 */

/** What is said of faces and of bodies. */
export const WORDS: Readonly<
  Record<PeopleKind, { one: string; which: string; numbered: string }>
> = {
  face: {
    one: msg('One face'),
    which: msg('Which face'),
    numbered: msg('Face {number}'),
  },
  body: {
    one: msg('One body'),
    which: msg('Which body'),
    numbered: msg('Body {number}'),
  },
};

export type PartId = FacePart | 'skin';
export type Side = 'both' | 'left' | 'right';

export const FACE_PARTS: readonly {
  part: PartId;
  name: string;
  keys: readonly string[];
}[] = [
  {
    part: 'face',
    name: msg('Face'),
    keys: ['width', 'jawline', 'chin', 'forehead', 'head'],
  },
  { part: 'eyes', name: msg('Eyes'), keys: [...EYE_SETTINGS, 'eyeDistance'] },
  { part: 'nose', name: msg('Nose'), keys: ['noseWidth', 'noseHeight'] },
  {
    part: 'mouth',
    name: msg('Mouth'),
    keys: ['smile', 'mouthWidth', 'mouthHeight', 'upperLip', 'lowerLip'],
  },
  { part: 'skin', name: msg('Skin'), keys: SKIN_SETTINGS },
];

export const usePart = create<{ part: PartId; side: Side }>(() => ({
  part: 'face',
  side: 'both',
}));

/** The settings shown as lines: of the part looked at, or all of a body's. */
export const keysShown = (kind: PeopleKind, part: PartId): readonly string[] =>
  kind === 'body'
    ? BODY_SETTINGS
    : (FACE_PARTS.find((each) => each.part === part)?.keys ?? []);

/** A setting of an eye as the eye picked has it. */
export function keyOf(key: string, side: Side): string {
  const i = (EYE_SETTINGS as readonly string[]).indexOf(key);
  return side === 'right' && i >= 0 ? RIGHT_EYE_SETTINGS[i] : key;
}

/** A change made with one eye picked: each has its own from then on. */
export const withSide = (set: PeopleSettings, side: Side): PeopleSettings =>
  side !== 'both' &&
  Object.keys(set).some((key) =>
    [...EYE_SETTINGS, ...RIGHT_EYE_SETTINGS].includes(key as never),
  )
    ? { eyesApart: true, ...set }
    : set;

export type Line = { name: string; least: number; most: number; start: number };

/** A setting as its layer says it. */
export function lineOf(kind: PeopleKind, key: string): Line {
  const spec = getLayerSpec(kind)?.props[key];
  const start = Number(FACE_DEFAULTS[key as keyof typeof FACE_DEFAULTS] ?? 0);
  return spec?.type === 'number'
    ? {
        name: spec.label,
        least: spec.min ?? -100,
        most: spec.max ?? 100,
        start: Number(spec.default),
      }
    : { name: key, least: -100, most: 100, start };
}
