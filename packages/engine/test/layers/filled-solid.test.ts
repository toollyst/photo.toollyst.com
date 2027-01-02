import { describe, expect, it } from 'vitest';

import { solidFilled, solidGradientLayer } from '../../src/layers/filled-solid';

describe('what is filled with a paint seen through, filled solid', () => {
  const solid = { fillStyle: 'solid', fill: '#000000' };

  it('turns a gradient with a clear color into a solid fill, the rest kept', () => {
    const shape = { shape: 'ellipse', fillStyle: 'gradient', fill: '#ff0000' };
    expect(solidFilled({ ...shape, fillEnd: 'transparent' })).toMatchObject({
      shape: 'ellipse',
      ...solid,
    });
    expect(solidFilled({ ...shape, fillEnd: '#00ff0080' })).toMatchObject(
      solid,
    );
    expect(
      solidFilled({
        ...shape,
        fillEnd: '#00ff00',
        fillStops: [{ at: 50, color: '#0000ff00' }],
      }),
    ).toMatchObject(solid);
    expect(solidFilled({ ...shape, fillEnd: '#00ff00ff' })).toBeNull();
  });

  it('leaves a solid fill and none as they are', () => {
    expect(solidFilled({ fillStyle: 'solid', fill: '#ff0000' })).toBeNull();
    expect(solidFilled({ fillStyle: 'solid', fill: 'transparent' })).toBeNull();
    expect(solidFilled({ fill: '#ff000080' })).toMatchObject(solid);
  });

  it('sees through patterns without a background, noise with transparency and points', () => {
    const pattern = { fillStyle: 'pattern', fillPattern: 'dots' };
    expect(solidFilled(pattern)).toMatchObject(solid);
    expect(
      solidFilled({ ...pattern, fillPatternBackground: '#ffffff' }),
    ).toBeNull();
    const noise = { fillStyle: 'gradient', fillGradientType: 'noise' };
    expect(solidFilled(noise)).toBeNull();
    expect(
      solidFilled({ ...noise, fillGradientTransparency: true }),
    ).toMatchObject(solid);
    expect(
      solidFilled({
        fillStyle: 'freeform',
        fill: '#000000',
        fillPoints: [{ x: 0, y: 0, color: '#ffffff00' }],
      }),
    ).toMatchObject(solid);
  });

  it('does the same of a gradient layer', () => {
    expect(solidGradientLayer({ from: '#ff0000' })).toMatchObject({
      gradientType: 'solid',
      from: '#000000',
      to: '#000000',
      stops: [],
    });
    expect(solidGradientLayer({ from: '#ff0000', to: '#00ff00' })).toBeNull();
  });
});
