import { describe, expect, it } from 'vitest';
import {
  PHOTO_FILTERS,
  photoFilter,
  photoFilterGains,
} from '../../src/adjust/channels';
import { isNeutralCalibration } from '../../src/core/color/calibration';
import { byteOfLinear, LINEAR_OF_BYTE } from '../../src/core/color/color-space';

/* What the GPU engine's channel passes read, shared with the 8-bit ones. */

describe('the channel adjustments’ numbers', () => {
  it('photo filter: the 8-bit filter is its gains in linear light', () => {
    const gains = photoFilterGains(PHOTO_FILTERS['warming-85'], 40, true);
    expect(gains).not.toBeNull();
    const [r, g, b] = gains ?? [1, 1, 1];
    // Brightness kept: the lens's own luminance comes out 1.
    expect(0.2126 * r + 0.7152 * g + 0.0722 * b).toBeCloseTo(1, 9);
    const data = Uint8ClampedArray.of(120, 90, 200, 255);
    photoFilter(data, PHOTO_FILTERS['warming-85'], 40, true);
    expect([...data]).toEqual([
      byteOfLinear(LINEAR_OF_BYTE[120] * r),
      byteOfLinear(LINEAR_OF_BYTE[90] * g),
      byteOfLinear(LINEAR_OF_BYTE[200] * b),
      255,
    ]);
  });

  it('photo filter: no density changes nothing', () => {
    expect(photoFilterGains('#ff0000', 0, true)).toBeNull();
  });

  it('calibration: only its own settings count', () => {
    const plain = {
      shadowsTint: 0,
      redHue: 0,
      redSaturation: 0,
      greenHue: 0,
      greenSaturation: 0,
      blueHue: 0,
      blueSaturation: 0,
    };
    expect(isNeutralCalibration({ ...plain, opacity: 100 } as never)).toBe(
      true,
    );
    expect(isNeutralCalibration({ ...plain, blueHue: 5 })).toBe(false);
  });
});
