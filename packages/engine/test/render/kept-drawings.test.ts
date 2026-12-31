import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  drawnFromValues,
  forgetKeptDrawings,
  keepDrawing,
  keptDrawing,
  keptDrawingBytes,
  letGoKeptDrawings,
} from '../../src/render/gpu/paint/kept-drawings';
import type { Picture } from '../../src/render/gpu/picture';
import type { GpuContext } from '../../src/render/gpu/renderer';
import { prop } from '../../src/schema';

/*
 * What is drawn from values alone is kept on the GPU by those values and
 * the picture's size (`gpu/paint/kept-drawings.ts`): drawn once, laid on again
 * while they stay; never kept when the drawing read something else; only
 * the box it covers kept, handed back whole; let go oldest first under the
 * memory budget, all of it when the device is lost.
 */

// Pictures without a GPU: a copy is a new object naming what it copies,
// a box cut or laid on a clear picture says where, and the pictures
// closed are counted. The box a picture covers is what `covers` says
// (the whole picture when not set), measured when `measured` resolves.
const gpu = vi.hoisted(() => ({
  closed: [] as unknown[],
  lost: null as (() => void) | null,
  covers: new Map<unknown, unknown>(),
  laid: [] as unknown[],
}));
vi.mock('../../src/render/gpu/picture', () => ({
  copyOfPicture: (_: GPUDevice, picture: Picture) => ({
    ...picture,
    of: picture,
  }),
  boxOfPicture: (_: GPUDevice, picture: Picture, box: object) => ({
    ...box,
    cut: picture,
  }),
  copyInto: (
    _: GPUDevice,
    part: Picture,
    into: Picture,
    x: number,
    y: number,
  ) => gpu.laid.push({ part, into, x, y }),
  closePicture: (_: GPUDevice, picture: Picture) => gpu.closed.push(picture),
  pictureBytes: (picture: Picture) => picture.width * picture.height * 16,
}));
vi.mock('../../src/render/gpu/empty', () => ({
  emptyPicture: (_: GPUDevice, width: number, height: number) => ({
    width,
    height,
    clear: true,
  }),
}));
vi.mock('../../src/render/gpu/bounds', () => ({
  testedBoxesOf: async (_: GPUDevice, picture: { of: Picture }) => {
    const box = gpu.covers.has(picture.of)
      ? gpu.covers.get(picture.of)
      : { x: 0, y: 0, width: picture.of.width, height: picture.of.height };
    return { sure: box, maybe: box };
  },
}));
vi.mock('../../src/render/gpu/device', () => ({
  onDeviceLost: (listener: () => void) => {
    gpu.lost = listener;
  },
}));

/** The box's measurement done (it resolves after the keeping returns). */
const measured = () => new Promise((resolve) => setTimeout(resolve, 0));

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
  gpu.laid.length = 0;
  gpu.covers.clear();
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

describe('only what a drawing covers', () => {
  it('is kept once measured, and handed back whole with it in place', async () => {
    const drawn = picture(100, 50);
    gpu.covers.set(drawn, { x: 10, y: 20, width: 30, height: 5 });
    keepDrawing(device, 'a', drawn);
    // Whole until the box is known.
    expect(keptDrawingBytes()).toBe(100 * 50 * 16);
    await measured();
    expect(keptDrawingBytes()).toBe(30 * 5 * 16);
    // The whole copy goes once its box is cut.
    expect(gpu.closed).toHaveLength(1);
    const back = keptDrawing(device, 'a') as Picture & { clear?: boolean };
    expect(back).toMatchObject({ width: 100, height: 50, clear: true });
    expect(gpu.laid).toEqual([
      expect.objectContaining({ into: back, x: 10, y: 20 }),
    ]);
  });

  it('keeps nothing of a drawing that draws nothing, and gives a clear picture', async () => {
    const drawn = picture(100, 50);
    gpu.covers.set(drawn, null);
    keepDrawing(device, 'a', drawn);
    await measured();
    expect(keptDrawingBytes()).toBe(0);
    expect(keptDrawing(device, 'a')).toMatchObject({
      width: 100,
      height: 50,
      clear: true,
    });
    expect(gpu.laid).toEqual([]);
  });

  it('keeps a drawing that covers all of it whole', async () => {
    keepDrawing(device, 'a', picture(4, 2));
    await measured();
    expect(keptDrawingBytes()).toBe(4 * 2 * 16);
    expect(keptDrawing(device, 'a')).toHaveProperty('of');
  });

  it('cuts nothing of a drawing kept again or let go before it was measured', async () => {
    const first = picture(100, 50);
    gpu.covers.set(first, { x: 0, y: 0, width: 10, height: 10 });
    keepDrawing(device, 'a', first);
    keepDrawing(device, 'a', picture(100, 50));
    keepDrawing(device, 'b', first);
    forgetKeptDrawings();
    await measured();
    expect(keptDrawingBytes()).toBe(0);
    expect(keptDrawing(device, 'a')).toBeNull();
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
