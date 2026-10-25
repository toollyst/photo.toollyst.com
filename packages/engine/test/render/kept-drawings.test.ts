import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  drawnFromValues,
  forgetKeptDrawings,
  keepDrawing,
  keptDrawing,
  keptDrawingBytes,
  letGoKeptDrawings,
} from '../../src/render/gpu/kept-drawings';
import type { Picture } from '../../src/render/gpu/picture';
import type { GpuContext } from '../../src/render/gpu/renderer';
import { prop } from '../../src/schema';

/*
 * What is drawn from values alone is kept on the GPU by those values and
 * the picture's size (`gpu/kept-drawings.ts`): drawn once, laid on again
 * while they stay; never kept when the drawing read something else; let
 * go oldest first under the memory budget, all of it when the device is
 * lost.
 */

// Pictures without a GPU: a copy is a new object naming what it copies,
// and the pictures closed are counted.
const gpu = vi.hoisted(() => ({
  closed: [] as unknown[],
  lost: null as (() => void) | null,
}));
vi.mock('../../src/render/gpu/picture', () => ({
  copyOfPicture: (_: GPUDevice, picture: Picture) => ({
    ...picture,
    of: picture,
  }),
  closePicture: (_: GPUDevice, picture: Picture) => gpu.closed.push(picture),
  pictureBytes: (picture: Picture) => picture.width * picture.height * 16,
}));
vi.mock('../../src/render/gpu/device', () => ({
  onDeviceLost: (listener: () => void) => {
    gpu.lost = listener;
  },
}));

const device = {} as GPUDevice;
const picture = (width: number, height: number) =>
  ({ width, height }) as unknown as Picture;

const SPEC = {
  kind: 'mark',
  props: { size: prop.number({ label: 'Size', default: 1, min: 0, max: 9 }) },
};

/** A renderer that counts its drawings; `reads` makes it read the photo. */
function counted(reads = false) {
  const drawn: number[] = [];
  const render = drawnFromValues(SPEC, async (input, props, context) => {
    if (reads) context.photo('other');
    drawn.push(props.size);
    return picture(input.width, input.height);
  });
  const context = {
    device,
    scale: 1,
    photo: () => null,
  } as unknown as GpuContext;
  const draw = (size: number, input = picture(4, 2), more = {}) =>
    render(input, { size, ...more } as never, context);
  return { drawn, draw };
}

beforeEach(() => {
  forgetKeptDrawings();
  gpu.closed.length = 0;
});

describe('a drawing from values alone', () => {
  it('is drawn once while its values and size stay, and laid on again', async () => {
    const { drawn, draw } = counted();
    const first = await draw(3);
    // The engine's own settings (opacity, blend) are not the layer's.
    const again = await draw(3, picture(4, 2), { opacity: 50 });
    expect(drawn).toEqual([3]);
    // A copy of the copy kept: the caller owns it, the kept one stays.
    type Copy = Picture & { of: Copy };
    expect((again as Copy).of.of).toBe(first);
    await draw(4);
    await draw(3, picture(8, 4));
    expect(drawn).toEqual([3, 4, 3]);
  });

  it('is not kept when it read another picture', async () => {
    const { drawn, draw } = counted(true);
    await draw(3);
    await draw(3);
    expect(drawn).toEqual([3, 3]);
    expect(keptDrawingBytes()).toBe(0);
  });
});

describe('kept drawings under the budget', () => {
  it('go the least recently used first, and their bytes with them', () => {
    keepDrawing(device, 'a', picture(2, 2));
    keepDrawing(device, 'b', picture(2, 2));
    keepDrawing(device, 'c', picture(2, 2));
    expect(keptDrawingBytes()).toBe(3 * 64);
    keptDrawing(device, 'a');
    expect(letGoKeptDrawings(100)).toBe(128);
    expect(keptDrawing(device, 'b')).toBeNull();
    expect(keptDrawing(device, 'c')).toBeNull();
    expect(keptDrawing(device, 'a')).not.toBeNull();
    expect(keptDrawingBytes()).toBe(64);
    expect(gpu.closed).toHaveLength(2);
  });

  it('all go with a lost device', () => {
    keepDrawing(device, 'a', picture(2, 2));
    keepDrawing(device, 'b', picture(2, 2));
    gpu.lost?.();
    expect(keptDrawingBytes()).toBe(0);
    expect(keptDrawing(device, 'a')).toBeNull();
  });

  it('are not handed to another device', () => {
    keepDrawing(device, 'a', picture(2, 2));
    expect(keptDrawing({} as GPUDevice, 'a')).toBeNull();
  });
});
