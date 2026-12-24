import { describe, expect, it } from 'vitest';
import { getLayerSpec } from '../../src/layers';
import { layerSchema } from '../../src/layers/define';
import { HEAVY_SETTINGS } from '../../src/render/bench-performance';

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
      const props = (spec && layerSchema(spec)) as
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
    ]) {
      expect(names).toContain(name);
    }
  });
});
