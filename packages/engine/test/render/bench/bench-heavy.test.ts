import { describe, expect, it } from 'vitest';
import { getLayerSpec } from '../../../src/layers';
import { layerSchema } from '../../../src/layers/define';
import { path } from '../../../src/layers/path/spec';
import { pathVector } from '../../../src/layers/path/vector';
import { shape } from '../../../src/layers/shape/spec';
import { shapeVector } from '../../../src/layers/shape/vector';
import { STYLE_PROPS } from '../../../src/layers/style';
import { benchProps } from '../../../src/render/bench/bench';
import {
  HEAVY_SETTINGS,
  STYLE_ROW,
} from '../../../src/render/bench/bench-performance';
import { normalizeProps } from '../../../src/schema';

/*
 * The heavy settings the G5 bench times beside each layer's (`HEAVY_SETTINGS`):
 * each sets its layer's own values, so a renamed or removed value can't
 * leave a row timing the bench's settings under another name.
 */

describe('the bench’s heavy settings', () => {
  it('set values their layers have, within their ranges', () => {
    for (const { name, kind, given } of HEAVY_SETTINGS) {
      const spec = getLayerSpec(kind);
      // Its own values and those every pixel layer has (blend, mask …).
      const props = (
        kind === STYLE_ROW ? STYLE_PROPS : spec && layerSchema(spec)
      ) as
        | Record<
            string,
            {
              type: string;
              min?: number;
              max?: number;
              options?: readonly { value: unknown }[];
            }
          >
        | undefined;
      expect(props, name).toBeDefined();
      for (const [key, value] of Object.entries(given)) {
        const prop = props?.[key];
        expect(prop, `${name}: ${key}`).toBeDefined();
        if (prop?.type === 'number') {
          expect(value, `${name}: ${key}`).toBeGreaterThanOrEqual(
            prop.min ?? Number.NEGATIVE_INFINITY,
          );
          expect(value, `${name}: ${key}`).toBeLessThanOrEqual(
            prop.max ?? Number.POSITIVE_INFINITY,
          );
        }
        if (prop?.type === 'select') {
          expect(
            prop.options?.map((option) => option.value),
            `${name}: ${key}`,
          ).toContain(value);
        }
      }
    }
  });

  it('make the 3D objects their names say, none of the bench’s moves in them', () => {
    const faces = (name: string, layer = shape, vector = shapeVector) => {
      const row = HEAVY_SETTINGS.find((each) => each.name === name);
      const props = normalizeProps(layerSchema(layer), {
        ...benchProps(layer.kind),
        ...row?.given,
      });
      return vector.draw(props, { width: 6000, height: 4000 }).marks.length;
    };
    expect(faces('3D ellipse revolved')).toBe(4608);
    expect(faces('3D star 50 revolved')).toBe(4800);
    expect(faces('3D star 50 revolved, whole picture')).toBe(4800);
    expect(faces('3D ellipse beveled, twisted')).toBe(2594);
    expect(faces('3D star 1000 revolved')).toBe(96_000);
    expect(faces('3D leaf revolved', path as never, pathVector)).toBe(2304);
  });

  it('have the settings no other row times: the rank filter’s reach, blurs of their own, light kept', () => {
    const names = HEAVY_SETTINGS.map(({ name }) => name);
    for (const name of [
      'median radius 2',
      'median radius 40',
      'blur lens',
      'blur lens 8 px',
      'blur lens by depth',
      'blur path',
      'blur smart 11 px',
      'stack × 16 light',
      // A 3D object's faces, a pattern's largest tile, a graph's stacks.
      '3D ellipse revolved',
      '3D star 50 revolved',
      '3D ellipse beveled, twisted',
      '3D leaf revolved',
      '3D extruded, artwork on it',
      '3D star 50 revolved, whole picture',
      '3D star 1000 revolved',
      'pattern waves 100%',
      'pattern bricks 100%',
      'pattern crosshatch 100%',
      'shape pattern fill 100%',
      'style pattern overlay 100%',
      'graph stacked columns',
    ]) {
      expect(names).toContain(name);
    }
  });
});
