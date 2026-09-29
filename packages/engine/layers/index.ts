import { adjust } from './adjust/spec';
import { blur } from './blur/spec';
import { border } from './border/spec';
import { collage } from './collage/spec';
import { crop } from './crop/spec';
import type { LayerSpec } from './define';
import { duotone } from './duotone/spec';
import { encode } from './encode/spec';
import { filter } from './filter/spec';
import { grain } from './grain/spec';
import { pixelate } from './pixelate/spec';
import { resize } from './resize/spec';
import { sharpen } from './sharpen/spec';
import { split } from './split/spec';
import { text } from './text/spec';
import { transform } from './transform/spec';
import { vignette } from './vignette/spec';

/**
 * Every layer kind the engine can render, in inspector order. To add one,
 * create `<kind>/spec.ts` and `<kind>/render.ts` and list it here and in
 * `renderers.ts`.
 */
export const layerSpecs = {
  crop,
  transform,
  resize,
  border,
  collage,
  adjust,
  filter,
  duotone,
  blur,
  sharpen,
  pixelate,
  grain,
  vignette,
  text,
  split,
  encode,
} as const;

export type LayerKind = keyof typeof layerSpecs;

const byKind: Record<string, LayerSpec> = layerSpecs;

export const getLayerSpec = (kind: string): LayerSpec | undefined =>
  Object.hasOwn(byKind, kind) ? byKind[kind] : undefined;
