import { adjust } from './adjust/spec';
import { border } from './border/spec';
import { crop } from './crop/spec';
import type { LayerSpec } from './define';
import { encode } from './encode/spec';
import { resize } from './resize/spec';
import { transform } from './transform/spec';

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
  adjust,
  encode,
} as const;

export type LayerKind = keyof typeof layerSpecs;

const byKind: Record<string, LayerSpec> = layerSpecs;

export const getLayerSpec = (kind: string): LayerSpec | undefined =>
  Object.hasOwn(byKind, kind) ? byKind[kind] : undefined;
