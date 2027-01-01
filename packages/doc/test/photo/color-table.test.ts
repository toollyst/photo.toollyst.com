import { describe, expect, it } from 'vitest';

import { colorTablePlan, type PhotoDocument } from '../../src';
import { add, EMPTY, layered } from '../fixtures';

const kinds = (photo: PhotoDocument) =>
  colorTablePlan(photo).jobs.flatMap(({ layers }) =>
    layers.map(({ kind }) => kind),
  );

describe('the color table of a photo’s corrections', () => {
  it('holds those told by color alone, and names the rest', () => {
    const color = add(
      add(EMPTY, 'layer:adjust', { values: { saturation: 40 } }),
      'layer:curve',
    );
    const grain = layered(color, 'layer:grain');
    const masked = layered(grain.photo, 'layer:exposure', {
      values: { mask: 'linear' },
    });
    const photo = add(masked.photo, 'layer:text', { values: { text: 'Hi' } });
    expect(kinds(photo)).toEqual(['adjust', 'curve']);
    const left = colorTablePlan(photo).left;
    expect(left.map(({ why }) => why)).toEqual(['kind', 'mask']);
    expect(left[0].id).toBe(grain.id);
  });

  it('leaves hidden ones and automatic levels out', () => {
    const auto = layered(EMPTY, 'layer:levels', { values: { auto: true } });
    expect(colorTablePlan(auto.photo)).toEqual({
      jobs: [],
      left: [{ id: auto.id, why: 'kind' }],
    });
    const hidden: PhotoDocument = {
      ...auto.photo,
      steps: auto.photo.steps.map((step) => ({ ...step, enabled: false })),
    };
    expect(colorTablePlan(hidden)).toEqual({ jobs: [], left: [] });
  });
});
