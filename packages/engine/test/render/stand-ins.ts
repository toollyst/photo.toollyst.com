import type { Picture } from '../../src/render/gpu/picture';
import type { PhotoState } from '../../src/render/state';
import {
  type Color,
  FLOAT_TILES,
  type Surface,
  surfaceOf,
  type TileCodec,
} from '../../src/render/surface';

/*
 * Stand-ins for what the cache holds without a GPU (Vitest has none): a
 * device that makes stand-in textures and counts those destroyed, and
 * pictures that carry their pixels as floats. The codec hands those
 * floats to the scratch and makes a stand-in of what comes back, so a
 * spill read back can be held to what was written, bit for bit.
 */

/** A picture that carries its RGBA floats. */
export type Stand = Picture & { floats: Float32Array };

/** A device that makes stand-in textures, counting those destroyed. */
export function standDevice() {
  const destroyed: unknown[] = [];
  const device = {
    limits: { maxTextureDimension2D: 16384 },
    createTexture({ size: [width, height] }: { size: number[] }) {
      const texture = {
        width,
        height,
        destroy: () => destroyed.push(texture),
      };
      return texture;
    },
  } as unknown as GPUDevice;
  return { device, destroyed };
}

/** A stand-in picture holding `floats` (RGBA, `width` × `height`). */
export function standPicture(
  floats: Float32Array,
  width = floats.length / 4,
  height = 1,
): Stand {
  const texture = { width, height, destroy() {} } as unknown as GPUTexture;
  return { texture, width, height, floats };
}

/** A surface of one stand-in picture on `device`. */
export const standSurface = (
  device: GPUDevice,
  floats: Float32Array,
  width = floats.length / 4,
  height = 1,
): Surface => surfaceOf(device, standPicture(floats, width, height));

/** The floats of a surface of one stand-in picture. */
export function floatsOfStand(surface: Surface | null | undefined) {
  const tile = surface?.tiles[0];
  if (!tile || !('picture' in tile)) throw new Error('Not in memory.');
  return (tile.picture as Stand).floats;
}

/** A float's bits, so NaN's payload and −0 count. */
export const bitsOf = (floats: Float32Array) => [
  ...new Uint32Array(floats.buffer, floats.byteOffset, floats.length),
];

/** A codec that writes a stand-in's floats and counts the pictures it makes. */
export function standCodec(device: GPUDevice) {
  const made = { pictures: 0 };
  const codec: TileCodec = {
    device: async () => device,
    bytes: async (_, picture) => (picture as Stand).floats,
    picture: (_, width, height, data) => {
      made.pictures++;
      return standPicture(new Float32Array(data), width, height);
    },
    filled: (_, width, height, color: Color) => {
      const floats = new Float32Array(width * height * 4);
      for (let i = 0; i < floats.length; i += 4) floats.set(color, i);
      return standPicture(floats, width, height);
    },
    rows: FLOAT_TILES.rows,
  };
  return { codec, made };
}

/** An open photo holding `source`, used at `used`, in no other state. */
export function openStand(
  photos: Map<string, PhotoState>,
  id: string,
  used: number,
  source: Surface,
): PhotoState {
  const photo: PhotoState = {
    blob: new Blob(),
    sourceType: 'image/png',
    source,
    decoding: null,
    size: { width: source.width, height: source.height },
    proxy: null,
    previews: new Map(),
    wake: null,
    revision: 0,
    jobs: [],
    chains: [],
    steps: new Map(),
    reports: new Map(),
    computing: new Map(),
    previewing: new Map(),
    replaced: new Set(),
    final: null,
    output: null,
    queue: Promise.resolve(),
    used,
    dropped: false,
  };
  photos.set(id, photo);
  return photo;
}
