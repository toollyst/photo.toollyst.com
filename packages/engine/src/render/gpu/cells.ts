import type { Cells } from '../../core/cells';
import { BUFFER } from './flags';

/*
 * Worker only. A pass over some cells of a picture alone (`core/cells.ts`):
 * they are listed in a buffer, and each workgroup (or as many as a cell
 * takes, by `group.z`) finds its own in it.
 */

/** Cells across a dispatch: all of a large picture's in one row would be too many. */
const LISTED = 256;

/** WGSL: `cell_of(group)`, the cell listed in `cells` a workgroup is on, across and down the picture; `NO_CELL` past the list's end. */
export const WGSL_CELL = /* wgsl */ `
const NO_CELL = vec2u(0xffffffffu);
fn cell_of(group: vec3u) -> vec2u {
  let k = group.y * ${LISTED}u + group.x;
  if (k >= arrayLength(&cells)) { return NO_CELL; }
  return vec2u(cells[k] & 0xffffu, cells[k] >> 16u);
}
`;

export type CellList = {
  /** Each cell's place across the picture in its low half, down it in its high. */
  buffer: GPUBuffer;
  /** Workgroups across and down that hold them all, one a cell. */
  groups: [number, number];
};

/** The cells asked for (one at the least), listed for a pass; the buffer is the caller's to destroy. */
export function cellList(
  device: GPUDevice,
  { across, asked }: Cells,
): CellList {
  const list: number[] = [];
  asked.forEach((yes, k) => {
    if (yes) list.push((k % across) | (Math.floor(k / across) << 16));
  });
  const buffer = device.createBuffer({
    label: 'cells',
    size: list.length * 4,
    usage: BUFFER.STORAGE | BUFFER.COPY_DST,
  });
  device.queue.writeBuffer(buffer, 0, new Uint32Array(list));
  return {
    buffer,
    groups: [
      Math.min(LISTED, list.length),
      Math.max(1, Math.ceil(list.length / LISTED)),
    ],
  };
}
