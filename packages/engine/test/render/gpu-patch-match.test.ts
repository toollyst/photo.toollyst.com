import { describe, expect, it } from 'vitest';
import { gpuFill, shaderOf } from '../../src/render/gpu/patch-match';
import { MATCH_KERNELS } from '../../src/retouch/fill-match';
import type { Grid } from '../../src/retouch/kernels';
import {
  holeIn,
  inpaintParallel,
  KERNELS,
  type KernelName,
  sampledBox,
} from '../../src/retouch/patch-match-parallel';
import { boundsOf } from '../../src/retouch/pixels';

/*
 * The GPU fill's plumbing (`render/gpu/patch-match.ts`): a stand-in for
 * the device runs each pass it is sent as the kernel its pipeline is
 * named for (`KERNELS`, which its WGSL writes line for line), on the
 * grids bound in the order the kernel lists them, with the uniforms read
 * from the buffer in the kernel's order, over the workgroups dispatched.
 * Work runs when it is submitted, a resource destroyed before then fails,
 * as does anything asked of an encoder with a pass open, and the fill comes
 * out bit for bit as the reference's (`inpaintParallel`).
 */

type FakeTexture = {
  width: number;
  height: number;
  format: string;
  data: Float32Array | Uint32Array;
  destroyed: boolean;
  createView(): { texture: FakeTexture };
  destroy(): void;
};
type FakeBuffer = {
  size: number;
  bytes: ArrayBuffer;
  destroyed: boolean;
  destroy(): void;
};
type Dispatch = {
  kind: 'dispatch';
  label: string;
  entries: { binding: number; resource: unknown }[];
  groups: [number, number];
};
type Copy = {
  kind: 'copy';
  from: FakeTexture;
  to: FakeTexture;
  origin: [number, number];
  size: [number, number];
};

const CHANNELS: Record<string, 1 | 2 | 4> = {
  rgba32float: 4,
  r32uint: 1,
  r8uint: 1,
  rg32uint: 2,
};

function fakeDevice() {
  const dispatched: KernelName[] = [];
  /** The kernels each compute pass ran, in order. */
  const passes: KernelName[][] = [];
  const texture = (width: number, height: number, format: string) => {
    const channels = CHANNELS[format];
    const made: FakeTexture = {
      width,
      height,
      format,
      data:
        format === 'rgba32float'
          ? new Float32Array(width * height * 4)
          : new Uint32Array(width * height * channels),
      destroyed: false,
      createView: () => ({ texture: made }),
      destroy() {
        made.destroyed = true;
      },
    };
    return made;
  };
  const alive = (thing: { destroyed: boolean }) => {
    if (thing.destroyed) throw new Error('used after it was destroyed');
  };
  const gridOf = (resource: unknown): Grid => {
    if ((resource as { texture?: FakeTexture }).texture) {
      const t = (resource as { texture: FakeTexture }).texture;
      alive(t);
      return {
        width: t.width,
        height: t.height,
        channels: CHANNELS[t.format],
        data: t.data,
      };
    }
    const buffer = (resource as { buffer: FakeBuffer }).buffer;
    alive(buffer);
    const data = new Uint32Array(buffer.bytes);
    return { width: data.length, height: 1, channels: 1, data };
  };
  const kernelOf = (label: string) => label.replace(/^fill /, '') as KernelName;
  const run = (command: Dispatch | Copy) => {
    if (command.kind === 'copy') {
      alive(command.from);
      alive(command.to);
      const [w, h] = command.size;
      const [x, y] = command.origin;
      for (let row = 0; row < h; row++) {
        for (let i = 0; i < w * 4; i++) {
          command.to.data[((row + y) * command.to.width + x) * 4 + i] =
            command.from.data[row * command.from.width * 4 + i];
        }
      }
      return;
    }
    const name = kernelOf(command.label);
    dispatched.push(name);
    const kernel = KERNELS[name];
    const names = [...kernel.reads, ...kernel.writes] as string[];
    const values = new Uint32Array(
      (command.entries[0].resource as { buffer: FakeBuffer }).buffer.bytes,
    );
    const uniforms: Record<string, number> = {};
    (kernel.uniforms as readonly string[]).forEach((field, i) => {
      uniforms[field] = values[i];
    });
    const grids: Record<string, Grid> = {};
    names.forEach((grid, i) => {
      const entry = command.entries.find((e) => e.binding === i + 1);
      if (!entry) throw new Error(`${name}: nothing bound for ${grid}`);
      grids[grid] = gridOf(entry.resource);
    });
    const [gx, gy] = command.groups;
    for (let y = 0; y < gy * 16; y++) {
      for (let x = 0; x < gx * 16; x++) {
        kernel.thread(x, y, grids, uniforms);
      }
    }
  };
  const device = {
    limits: {
      maxTextureDimension2D: 16384,
      maxStorageBufferBindingSize: 2 ** 30,
      maxBufferSize: 2 ** 31,
    },
    createTexture: ({ size, format }: { size: number[]; format: string }) =>
      texture(size[0], size[1], format),
    createBuffer: ({ size }: { size: number }) => {
      const made: FakeBuffer = {
        size,
        bytes: new ArrayBuffer(size),
        destroyed: false,
        destroy() {
          made.destroyed = true;
        },
      };
      return made;
    },
    createShaderModule: ({ label }: { label: string }) => ({ label }),
    createComputePipeline: ({ label }: { label: string }) => ({
      label,
      getBindGroupLayout: () => ({}),
    }),
    createBindGroup: (group: { entries: Dispatch['entries'] }) => group,
    createCommandEncoder: () => {
      const commands: (Dispatch | Copy)[] = [];
      let open = false;
      const closed = () => {
        if (open) throw new Error('a compute pass is open');
      };
      return {
        beginComputePass: () => {
          closed();
          open = true;
          const ran: KernelName[] = [];
          passes.push(ran);
          let label = '';
          let entries: Dispatch['entries'] = [];
          return {
            setPipeline: (pipeline: { label: string }) => {
              label = pipeline.label;
            },
            setBindGroup: (
              _: number,
              group: { entries: Dispatch['entries'] },
            ) => {
              entries = group.entries;
            },
            dispatchWorkgroups: (x: number, y: number) => {
              ran.push(kernelOf(label));
              commands.push({
                kind: 'dispatch',
                label,
                entries,
                groups: [x, y],
              });
            },
            end() {
              open = false;
            },
          };
        },
        copyTextureToTexture: (
          from: { texture: FakeTexture; origin?: [number, number] },
          to: { texture: FakeTexture; origin?: [number, number] },
          size: [number, number],
        ) => {
          closed();
          if (from.origin) throw new Error('copies from a corner only');
          commands.push({
            kind: 'copy',
            from: from.texture,
            to: to.texture,
            origin: to.origin ?? [0, 0],
            size,
          });
        },
        finish: () => {
          closed();
          return commands;
        },
      };
    },
    queue: {
      writeBuffer: (buffer: FakeBuffer, offset: number, data: Uint32Array) => {
        alive(buffer);
        new Uint8Array(buffer.bytes).set(
          new Uint8Array(data.buffer, data.byteOffset, data.byteLength),
          offset,
        );
      },
      writeTexture: (
        { texture: t }: { texture: FakeTexture },
        data: Uint8Array,
      ) => {
        alive(t);
        t.data.set(data);
      },
      submit: (buffers: (Dispatch | Copy)[][]) => {
        for (const commands of buffers)
          for (const command of commands) run(command);
      },
    },
  };
  return {
    device: device as unknown as GPUDevice,
    dispatched,
    passes,
    texture,
  };
}

/** A picture with texture, an edge and some see-through, 0–1 floats. */
function pictureOf(width: number, height: number) {
  const data = new Float32Array(width * height * 4);
  let state = 5;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      state = (state * 1103515245 + 12345) & 0x7fffffff;
      const n = (state % 64) / 640;
      const stripe = x % 7 < 3 ? 0.8 : 0.2;
      const i = (y * width + x) * 4;
      data[i] = stripe + n;
      data[i + 1] = y > x * 0.5 + 20 ? 0.15 + n : 1.4 - n;
      data[i + 2] = (x + y) / (width + height) - 0.1;
      data[i + 3] = x < 12 ? 0.5 : 1;
    }
  }
  return data;
}

function holeOf(width: number, height: number) {
  const hole = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (((x - 92) / 26) ** 2 + ((y - 70) / 19) ** 2 <= 1) {
        hole[y * width + x] = 1;
      }
    }
  }
  return hole;
}

/** The corners a picture tilted 45° leaves empty: its box's four triangles. */
function cornersOf(width: number, height: number) {
  const hole = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [dx, dy] = [
        Math.min(x, width - 1 - x),
        Math.min(y, height - 1 - y),
      ];
      if (dx / width + dy / height < 0.45) hole[y * width + x] = 1;
    }
  }
  return hole;
}

describe('the GPU fill', () => {
  for (const [name, avoids, seed, shape] of [
    ['all round it', false, 1, holeOf],
    ['not where avoided', true, 4, holeOf],
    ['between empty corners', false, 2, cornersOf],
  ] as const) {
    it(`gives the reference's fill to the bit, sampling ${name}`, () => {
      const [width, height] = [176, 136];
      const floats = pictureOf(width, height);
      const hole = shape(width, height);
      const avoid = avoids
        ? Uint8Array.from({ length: width * height }, (_, i) =>
            i % width > 130 ? 1 : 0,
          )
        : undefined;
      const box = boundsOf(hole, width, height);
      if (!box) throw new Error('no hole');
      const { device, dispatched, passes, texture } = fakeDevice();
      const area = texture(width, height, 'rgba32float');
      area.data.set(floats);
      const part = gpuFill(
        device,
        { texture: area as unknown as GPUTexture, width, height },
        box,
        holeIn(hole, width, box),
        avoid,
        sampledBox(avoid, width, height),
        seed,
      );
      const want = inpaintParallel(floats, width, height, hole, {
        seed,
        avoid,
      });
      const got = (part.texture as unknown as FakeTexture).data;
      let apart = 0;
      for (let y = 0; y < box.height; y++) {
        for (let x = 0; x < box.width * 4; x++) {
          const w = want[((y + box.y) * width + box.x) * 4 + x];
          if (got[y * box.width * 4 + x] !== w) apart++;
        }
      }
      expect(apart).toBe(0);
      // It did fill: every kernel ran, a few levels deep.
      expect(new Set(dispatched)).toEqual(new Set(Object.keys(KERNELS)));
      expect(dispatched.filter((k) => k === 'halve').length).toBeGreaterThan(1);
      // The match's many small kernels take a pass a submit, not one each:
      // on a Mac beginning them took longer than all they do.
      const matching = passes.filter((ran) =>
        ran.some((kernel) => kernel in MATCH_KERNELS),
      );
      expect(matching.flat().length).toBeGreaterThan(50);
      expect(matching.length).toBeLessThanOrEqual(4);
      let changed = 0;
      for (let p = 0; p < width * height; p++) {
        if (hole[p] && want[p * 4] !== floats[p * 4]) changed++;
      }
      expect(changed).toBeGreaterThan(100);
    });
  }

  it('declares in WGSL what each kernel binds, in its order', () => {
    const names = Object.keys(KERNELS) as KernelName[];
    for (const [name, code] of [
      ...names.map((name) => [name, shaderOf(name)] as const),
      ...names.map((name) => [name, shaderOf(name, true)] as const),
    ]) {
      const { reads, writes, uniforms } = KERNELS[name];
      [...reads, ...writes].forEach((grid, i) => {
        expect(code).toMatch(
          new RegExp(`@binding\\(${i + 1}\\) var(<[^>]+>)? ${grid}:`),
        );
      });
      for (const field of uniforms) expect(code).toContain(`  ${field}: u32,`);
    }
    // On the software adapter no workgroup waits on its threads.
    for (const name of names) {
      expect(shaderOf(name, true)).not.toMatch(/var<workgroup>|Barrier/);
    }
  });
});
