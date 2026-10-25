import type { BrushArt } from '../../layers/brushes';
import type { PropSchema, PropsOf } from '../../schema';
import type { Picture } from './picture';

/*
 * Worker only. What a layer computes on the GPU: its input picture and
 * settings in, a new picture out (or the input itself when it changes
 * nothing). The layer's `gpu.ts` holds it; `layers/gpu-renderers.ts` lists
 * them, as `renderers.ts` lists the 8-bit ones until the engine moves.
 */

export type GpuContext = {
  device: GPUDevice;
  /** Pixels of this picture per pixel of the full-size one (`RenderContext.scale`). */
  scale: number;
  /** Tells the user what a slow layer is doing. */
  status: (message: string) => void;
  /**
   * The latest result of another photo in the workspace, or null
   * (`RenderContext.photo`). The caller keeps it: a layer only reads it.
   */
  photo: (photoId: string) => Picture | null;
  /**
   * On a layer (board), the picture under the layer; null elsewhere
   * (`RenderContext.under`).
   */
  under: Picture | null;
  /** Pixels kept apart from the steps (an asset), decoded (`RenderContext.asset`). */
  asset?: (assetId: string) => Promise<ImageBitmap | null>;
  /**
   * Another layer of this photo as a brush or a pattern draws it, or null
   * (`RenderContext.art`); nothing is found when left out.
   */
  art?: (id: string) => Promise<BrushArt | null>;
};

export type GpuRenderer<S extends PropSchema> = (
  input: Picture,
  props: PropsOf<S>,
  context: GpuContext,
) => Picture | Promise<Picture>;
