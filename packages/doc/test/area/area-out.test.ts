import { describe, expect, it } from 'vitest';

import {
  addBoard,
  addLayer,
  addMatting,
  changeEdge,
  cleanEdgeFlow,
  featuresFor,
  isFlowProblem,
  maskedLayerFlow,
  maskFlow,
  maskIdOf,
  type PhotoDocument,
  placePicture,
  selectArea,
} from '../../src';
import { after as apply, EMPTY } from '../fixtures';

const FRAME = { width: 1000, height: 1000 };
const PORTS = {
  frame: FRAME,
  combine: () => [],
  maskAsset: async () => ({ assetId: 'mask-pixels' }),
  bake: async (plan: object) => ({
    assetId: 'baked',
    placement: { x: 0, y: 0, width: 1, height: 1, rotation: 0 },
    plan,
  }),
} as unknown as Parameters<typeof maskedLayerFlow>[1];

/** A photo with a refined rectangle selected, `fringe` of the old color to lose. */
function selected(photo: PhotoDocument = EMPTY, fringe = 0) {
  const drawn = apply(
    photo,
    selectArea(photo, {
      kind: 'rect',
      rect: { x: 0.2, y: 0.2, width: 0.5, height: 0.5 },
    }),
  );
  return apply(
    drawn,
    changeEdge(drawn, { radius: 1, decontaminate: fringe }, FRAME),
  );
}

async function made<R>(
  photo: PhotoDocument,
  flow: ReturnType<typeof maskedLayerFlow> | Promise<unknown>,
): Promise<{ photo: PhotoDocument; result: R; label: string }> {
  const flown = (await flow) as Awaited<ReturnType<typeof maskedLayerFlow>>;
  if (isFlowProblem(flown)) throw new Error(flown.problem);
  const edit = flown.make(photo, []);
  if (!edit) throw new Error('Nothing was made.');
  return {
    photo: apply(photo, edit),
    result: edit.result as R,
    label: edit.label,
  };
}

const stepOf = (photo: PhotoDocument, id: string) => {
  const step = photo.steps.find((each) => each.id === id);
  if (!step) throw new Error(`There is no step ${id}.`);
  return step;
};
const offered = (photo: PhotoDocument, clear?: (id: string) => boolean) =>
  featuresFor(photo, { clear }).map(({ id }) => id);

describe('what shows, on a new layer cut by the selection', () => {
  it('has all of the picture under its mask, with the color it loses, and is selected; the selection stays', async () => {
    const before = selected(EMPTY, 60);
    const { photo, result } = await made<string>(
      before,
      maskedLayerFlow(before, PORTS),
    );
    const pixels = stepOf(photo, result);
    expect(pixels).toMatchObject({
      toolId: 'layer:bitmap',
      values: {
        asset: 'baked',
        placement: { x: 0, y: 0, width: 1, height: 1 },
      },
    });
    const own = photo.steps.find(
      (step) =>
        step.groupId === pixels.groupId && step.toolId === 'layer:board',
    );
    expect(own?.values).toMatchObject({
      mask: 'pixels',
      maskImage: 'mask-pixels',
      maskDecontaminate: 60,
    });
    expect(photo.steps.at(-1)).toBe(pixels);
    expect(photo.selection).toEqual({ kind: 'step', stepId: result });
    expect(photo.area).toEqual(before.area);
    // Its mask is the layer's: another selection takes that mask's place.
    expect(maskIdOf(photo, { id: result, groupId: pixels.groupId })).toBe(
      pixels.groupId,
    );
    // Its color fringe is to be changed; matting would find no clear pixel.
    expect(offered(photo)).toContain('decontaminate');
    expect(offered(photo)).not.toContain('layer:matting');
  });

  it('is not made of layers that changed meanwhile, and lets go of both its pictures', async () => {
    const before = selected();
    const flow = await maskedLayerFlow(before, PORTS);
    if (isFlowProblem(flow)) throw new Error(flow.problem);
    expect(flow.assets).toEqual(['baked', 'mask-pixels']);
    const changed = apply(
      before,
      addLayer(before, { toolId: 'layer:adjust', name: 'Adjust' }, []),
    );
    expect(flow.make(changed, [])).toBeNull();
  });

  it('needs something selected', async () => {
    expect(await maskedLayerFlow(EMPTY, PORTS)).toEqual({ problem: 'nothing' });
    expect(await cleanEdgeFlow(EMPTY, PORTS)).toEqual({ problem: 'nothing' });
  });
});

describe('only the old color, taken from along the edge', () => {
  it('is a layer over all with the selection as its mask; all of it at 0', async () => {
    for (const [fringe, amount] of [
      [0, 100],
      [35, 35],
    ]) {
      const before = selected(EMPTY, fringe);
      const { photo, result } = await made<string>(
        before,
        cleanEdgeFlow(before, PORTS),
      );
      expect(photo.steps.at(-1)).toMatchObject({
        id: result,
        toolId: 'layer:decontaminate',
        values: { amount, mask: 'pixels', maskImage: 'mask-pixels' },
      });
      expect(photo.selection).toEqual({ kind: 'step', stepId: result });
    }
  });
});

describe('what a layer’s edge is cleaned by', () => {
  it('is its mask’s color fringe only where it has a mask', async () => {
    const shaped = apply(
      EMPTY,
      addLayer(EMPTY, { toolId: 'layer:shape', name: 'Shape' }, []),
    );
    expect(offered(shaped)).not.toContain('decontaminate');
    const before = selected(shaped);
    const { selection } = shaped;
    const id = selection.kind === 'step' ? selection.stepId : '';
    const { photo } = await made(before, maskFlow(before, [id], PORTS));
    expect(offered(photo)).toContain('decontaminate');
    expect(maskIdOf(photo, { id })).toBe(id);
  });

  it('goes with a mask only where the layer draws a thing of its own: on an adjustment it would stain the photo', async () => {
    const adjusted = apply(
      EMPTY,
      addLayer(EMPTY, { toolId: 'layer:adjust', name: 'Adjust' }, []),
    );
    const adjust = adjusted.steps.at(-1)?.id ?? '';
    const cut = apply(
      adjusted,
      addLayer(
        { ...adjusted, selection: { kind: 'output' } },
        { toolId: 'layer:cutout', name: 'Cutout' },
        [],
      ),
    );
    const cutout =
      cut.steps.find(({ toolId }) => toolId === 'layer:cutout')?.id ?? '';
    const both = apply(
      cut,
      addLayer(cut, { toolId: 'layer:shape', name: 'Shape' }, []),
    );
    const shape =
      both.steps.find(({ toolId }) => toolId === 'layer:shape')?.id ?? '';
    const before = selected(both, 60);
    const { photo } = await made(
      before,
      maskFlow(before, [adjust, cutout, shape], PORTS),
    );
    const fringe = (id: string) => stepOf(photo, id).values.maskDecontaminate;
    expect(stepOf(photo, adjust).values).toMatchObject({
      mask: 'area',
      maskSelection: {
        parts: [
          {
            shape: {
              area: {
                parts: [{ shape: { kind: 'rect' } }],
              },
              drawn: { shape: { kind: 'pixels', asset: 'mask-pixels' } },
            },
          },
        ],
      },
    });
    expect(fringe(adjust)).toBeFalsy();
    // The photo's cutout keeps it, and has a fringe of its own.
    expect(stepOf(photo, cutout).values).toMatchObject({
      keep: { parts: [{ shape: { kind: 'area' } }] },
      fringe: 60,
    });
    expect(fringe(shape)).toBe(60);
  });

  it('is matting where what is on it can be see-through at its own edge', () => {
    // The photo, and an adjustment on it.
    expect(offered(EMPTY)).not.toContain('layer:matting');
    const placed = apply(
      EMPTY,
      addLayer(
        EMPTY,
        { toolId: 'layer:image', name: 'Image', values: { photos: ['png'] } },
        [],
      ),
    );
    expect(offered(placed)).not.toContain('layer:matting');
    expect(offered(placed, (id) => id === 'png')).toContain('layer:matting');
    // Pixels as large as the canvas say nothing; in a box of their own they were cut.
    const pixels = (placement: object) =>
      apply(
        EMPTY,
        addBoard(EMPTY, {
          name: 'Layer 1',
          contents: [
            {
              toolId: 'layer:bitmap',
              values: { asset: 'cut', placement } as never,
            },
          ],
          others: [],
        }),
      );
    expect(
      offered(pixels({ x: 0, y: 0, width: 1, height: 1, rotation: 0 })),
    ).not.toContain('layer:matting');
    const cut = pixels({
      x: 0.2,
      y: 0.3,
      width: 0.4,
      height: 0.4,
      rotation: 0,
    });
    expect(offered(cut)).toContain('layer:matting');

    // On the layer, over all that is on it; once.
    const group = cut.steps.at(-1)?.groupId ?? '';
    const matted = apply(cut, addMatting(cut, group));
    expect(matted.steps.at(-1)).toMatchObject({
      toolId: 'layer:matting',
      groupId: group,
    });
    expect(offered(matted)).not.toContain('layer:matting');
  });

  it('is matting for a cut-out on a layer, never on the photo', () => {
    const cutOut = apply(
      EMPTY,
      addLayer(EMPTY, { toolId: 'layer:cutout', name: 'Cutout' }, []),
    );
    expect(offered(cutOut)).not.toContain('layer:matting');
    const picture = apply(
      EMPTY,
      placePicture(
        EMPTY,
        { assetId: 'a', picture: FRAME, frame: FRAME, name: 'Layer 1' },
        [],
      ),
    );
    const onLayer = apply(
      picture,
      addLayer(picture, { toolId: 'layer:cutout', name: 'Cutout' }, []),
    );
    expect(offered(onLayer)).toContain('layer:matting');
  });
});
