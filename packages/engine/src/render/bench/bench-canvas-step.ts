import { getLayerSpec, type LayerKind } from '../../layers';
import type { BrushArt } from '../../layers/brushes';
import type { LayerRenderer, RenderContext } from '../../layers/define';
import { isMaskable, layerSchema } from '../../layers/define';
import { renderers } from '../../layers/renderers';
import { normalizeProps, type PropSchema } from '../../schema';
import { vectorArt } from '../../vector/drawing';
import { assetPixels } from '../assets';
import { blendOver, decontaminated } from '../blend';
import { scaledCopy, toBitmap } from '../canvas';
import { type MaskSources, type MaskValues, maskOf } from '../mask/mask';
import type { StepJob } from '../protocol';
import { fitSide } from '../screen/copy-sizes';
import { cutToDrawn } from '../screen/drawn';
import { message, type Settings, type Telling } from '../state';

/*
 * Worker only, for the benches and the live G3 comparison alone: one step
 * as the 8-bit engine computed it (the canvas renderers, `layers/renderers.ts`),
 * kept apart from the pipeline, which runs on the GPU (docs/high-bit-pipeline.md
 * P7). Goes with the 8-bit engine (P7 WP9), when the frozen goldens stand
 * for it.
 */

/** The 8-bit engine's `computeStep`: what the pipeline did before P7. */
export async function canvasComputeStep(
  input: ImageBitmap,
  step: StepJob,
  inherited: Settings,
  tell: Telling,
  others: Map<string, ImageBitmap | null>,
  scale: number,
  sources: MaskSources,
  under: ImageBitmap | null = null,
) {
  const context: RenderContext = {
    ...inherited,
    photo: (id) => (others.has(id) ? (others.get(id) ?? null) : null),
    asset: assetPixels,
    status: tell.status,
    progress: tell.progress,
    check: tell.check,
    scale,
    under,
    layer: sources.clip,
    art: brushArt(step, input, sources),
  };
  if (!step.enabled) {
    return { bitmap: input, settings: inherited, passthrough: true };
  }
  let current = input;
  try {
    for (const layer of step.layers) {
      const spec = getLayerSpec(layer.kind);
      if (!spec) throw new Error(`Unknown layer "${layer.kind}".`);
      const render = renderers[
        layer.kind as LayerKind
      ] as LayerRenderer<PropSchema>;
      const props = normalizeProps(layerSchema(spec), layer.props);
      let out = toBitmap(await render(current, props, context));
      if (spec.role === 'pixel' && out !== current) {
        const mask =
          isMaskable(spec) && !spec.ownMask
            ? await maskOf(
                props as unknown as MaskValues,
                current,
                tell.status,
                // What a layer that draws something drew, alone; whose
                // mask it is, so a live area's shapes sampled from it
                // don't read it as another layer.
                spec.overlay
                  ? { ...sources, own: out, self: step.id }
                  : { ...sources, self: step.id },
              )
            : null;
        if (mask && Number(props.maskDecontaminate) > 0) {
          const clean = decontaminated(
            out,
            mask,
            Number(props.maskDecontaminate),
          );
          out.close();
          out = clean;
        }
        out = blendOver(
          current,
          out,
          Number(props.opacity),
          String(props.blend),
          spec.overlay,
          mask,
        );
      }
      if (out !== current && current !== input) current.close();
      current = out;
    }
    return {
      bitmap: current,
      settings: {
        output: context.output,
        split: context.split,
        pdf: context.pdf,
        artboards: context.artboards,
      },
      passthrough: current === input,
    };
  } catch (error) {
    if (current !== input) current.close();
    return {
      bitmap: input,
      settings: inherited,
      passthrough: true,
      error: message(error),
    };
  }
}

/**
 * The layers a step's brushes draw, by id, as the step carries them: as
 * vectors when they are shapes and paths, else drawn alone and cut to
 * where they draw. Each found once a step.
 */
function brushArt(
  step: StepJob,
  input: ImageBitmap,
  sources: MaskSources,
): RenderContext['art'] {
  const found = new Map<string, Promise<BrushArt | null>>();
  const find = async (id: string): Promise<BrushArt | null> => {
    const vector = vectorArt(step.clips?.[id], input);
    if (vector) return vector;
    const drawn = await sources.clip(id);
    if (!drawn) return null;
    try {
      const cut = cutToDrawn(drawn);
      return cut ? { bounds: cut.box, picture: cut.canvas } : null;
    } finally {
      drawn.close();
    }
  };
  return (id) => {
    let art = found.get(id);
    if (!art) {
      art = find(id);
      found.set(id, art);
    }
    return art;
  };
}

/** The 8-bit engine's frame for the screen (`frames.ts` before P7): a copy scaled down to `maxSide`. */
export function canvasCopyOf(
  bitmap: ImageBitmap,
  maxSide = 0,
): Promise<ImageBitmap> {
  const { width, height } = fitSide(bitmap, maxSide);
  if (width === bitmap.width && height === bitmap.height) {
    return createImageBitmap(bitmap);
  }
  return Promise.resolve(scaledCopy(bitmap, width, height));
}
