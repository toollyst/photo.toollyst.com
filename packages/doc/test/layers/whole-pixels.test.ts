import type { Placement } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import { placedBox, toWholePixels } from '../../src';
import { after, EMPTY, layered } from '../fixtures';

const FRAME = { width: 1000, height: 500 };

const shape = (x: number, y: number, w: number, h: number, more = {}) =>
  layered(EMPTY, 'layer:shape', {
    values: {
      placement: {
        x: x / 1000,
        y: y / 500,
        width: w / 1000,
        height: h / 500,
        rotation: 0,
      } satisfies Placement,
      stroke: 'transparent',
      strokeWidth: 0,
      ...more,
    },
  });

const pixels = (photo: ReturnType<typeof shape>['photo'], id: string) => {
  const step = photo.steps.find((each) => each.id === id);
  const box = step && placedBox(step)?.box;
  if (!box) throw new Error('no box');
  return [box.x * 1000, box.y * 500, box.width * 1000, box.height * 500].map(
    (n) => Math.round(n * 1e6) / 1e6,
  );
};

describe('fitting to whole pixels', () => {
  it('puts both ends of a shape on them, and is done once', () => {
    const { photo, id } = shape(10.4, 20.6, 99.5, 0.3);
    const fit = after(photo, toWholePixels(photo, [id], FRAME));
    expect(pixels(fit, id)).toEqual([10, 21, 100, 1]);
    expect(toWholePixels(fit, [id], FRAME)).toBeNull();
  });

  it('puts the middle of a line one pixel wide between them, so it covers one', () => {
    const { photo, id } = shape(10.2, 20.2, 100, 100, {
      stroke: '#000000',
      strokeWidth: 1,
      strokeAlign: 'center',
    });
    const fit = after(photo, toWholePixels(photo, [id], FRAME));
    expect(pixels(fit, id)).toEqual([10.5, 20.5, 100, 100]);
  });

  it('only moves text, as wide as its letters are, and leaves what is aslant', () => {
    const text = layered(EMPTY, 'layer:text', {
      values: {
        text: 'Hi',
        position: 'free',
        placement: {
          x: 0.1003,
          y: 0.2007,
          width: 0.2004,
          height: 0.1,
          rotation: 0,
        },
      },
    });
    const before = pixels(text.photo, text.id);
    const edit = toWholePixels(text.photo, [text.id], FRAME);
    if (edit) {
      const [, , width, height] = pixels(after(text.photo, edit), text.id);
      expect([width, height]).toEqual(before.slice(2));
    }
    const { photo, id } = shape(10.4, 20.6, 99.5, 30, {});
    const turned = {
      ...photo,
      steps: photo.steps.map((step) =>
        step.id === id
          ? {
              ...step,
              values: {
                ...step.values,
                placement: {
                  ...(step.values.placement as Placement),
                  rotation: 20,
                },
              },
            }
          : step,
      ),
    };
    expect(toWholePixels(turned, [id], FRAME)).toBeNull();
  });
});
