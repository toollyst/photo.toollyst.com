import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  type FaceTable,
  facesLike,
  readFaceTable,
} from '../../src/reading/faces';
import { inkBox } from '../../src/reading/likeness';

const table = readFaceTable(
  new Uint8Array(
    readFileSync(join(import.meta.dirname, '../../src/type-worker/faces.bin')),
  ).buffer,
);

/** Words as the table has a face draw them, letters `em` pixels big. */
function drawnIn(
  { letters, parts, drawings, scale, scores, advance, bounds }: FaceTable,
  face: number,
  text: string,
  em: number,
) {
  const { cells, mean, basis } = drawings;
  const [width, height] = [Math.ceil(em * text.length), Math.ceil(em * 2)];
  const cover = new Uint8ClampedArray(width * height);
  let x = em / 4;
  for (const letter of text) {
    const l = letters.indexOf(letter);
    if (l < 0) {
      x += em / 4;
      continue;
    }
    const own = face * letters.length + l;
    const [left, right, up, down] = bounds.subarray(own * 4, own * 4 + 4);
    const box = {
      x: x + (left / 64) * em,
      y: em * 1.3 - (up / 64) * em,
      width: ((right - left) / 64) * em,
      height: ((up + down) / 64) * em,
    };
    for (let py = Math.floor(box.y); py < box.y + box.height; py++)
      for (let px = Math.floor(box.x); px < box.x + box.width; px++) {
        const i = Math.floor(((px + 0.5 - box.x) / box.width) * cells);
        const j = Math.floor(((py + 0.5 - box.y) / box.height) * cells);
        if (i < 0 || j < 0 || i >= cells || j >= cells) continue;
        const cell = j * cells + i;
        let dark = mean[l * cells * cells + cell];
        for (let part = 0; part < parts; part++)
          dark +=
            scores[own * parts + part] *
            scale[l * parts + part] *
            basis[(l * parts + part) * cells * cells + cell];
        const to = py * width + px;
        cover[to] = Math.max(cover[to], dark);
      }
    x += (advance[own] / 64) * em;
  }
  return { cover, width, height };
}

describe('the table of Google’s faces', () => {
  it('has two thousand of them, a family’s weights each', () => {
    expect(table.faces.length).toBeGreaterThan(2000);
    expect(table.faces).toContainEqual(['Inter', 400]);
    expect(table.faces).toContainEqual(['Inter', 700]);
  });

  it('finds the face words are set in among the first few', () => {
    for (const family of ['Playfair Display', 'Pacifico', 'Inter', 'Lobster']) {
      const face = table.faces.findIndex(([name]) => name === family);
      const ink = drawnIn(table, face, 'Grand Opening', 48);
      const box = inkBox(ink);
      if (!box) throw new Error('nothing drawn');
      const like = facesLike(table, ink, box, 'Grand Opening');
      expect(like.slice(0, 5).map((each) => each.family)).toContain(family);
    }
  });

  it('says none for letters it doesn’t know', () => {
    const ink = drawnIn(table, 0, 'ab', 48);
    const box = inkBox(ink);
    if (!box) throw new Error('nothing drawn');
    expect(facesLike(table, ink, box, '사진 속 글자')).toEqual([]);
  });
});
