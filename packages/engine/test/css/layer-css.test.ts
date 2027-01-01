import { describe, expect, it } from 'vitest';
import { cssRule, layerCss } from '../../src';

const IMAGE = { width: 1000, height: 500 };
const placement = { x: 0.1, y: 0.2, width: 0.2, height: 0.4, rotation: 0 };
const cssOf = (props: Record<string, unknown>, on = null as never) =>
  Object.fromEntries(
    layerCss(
      { kind: 'shape', props: { shape: 'rect', placement, ...props } },
      on,
      IMAGE,
    )?.rules ?? [],
  );

describe('a layer as CSS', () => {
  it('is a box where it is', () => {
    expect(cssOf({ fill: '#ff0000', opacity: 50 })).toEqual({
      position: 'absolute',
      left: '100px',
      top: '100px',
      width: '200px',
      height: '200px',
      'box-sizing': 'border-box',
      background: '#ff0000',
      opacity: '0.5',
    });
  });

  it('grows by the outline over its edge, its corners with it', () => {
    const css = cssOf({ strokeWidth: 2, stroke: '#112233', radius: 10 });
    expect(css).toMatchObject({
      left: '95px',
      width: '210px',
      border: '10px solid #112233',
      'border-radius': '25px',
    });
    expect(
      cssOf({ strokeWidth: 2, strokeAlign: 'inside', radius: 10 }),
    ).toMatchObject({ left: '100px', width: '200px', 'border-radius': '20px' });
  });

  it('has a gradient from edge to edge, clockwise from the top', () => {
    const css = cssOf({
      fillStyle: 'gradient',
      fill: '#ff0000',
      fillEnd: '#0000ff',
      fillAngle: 0,
    });
    expect(css.background).toBe(
      'linear-gradient(90deg, #ff0000 0%, #0000ff 100%)',
    );
  });

  it('says what it leaves out, and is none for a picture', () => {
    const made = layerCss(
      { kind: 'shape', props: { shape: 'rect', placement, blend: 'hard-mix' } },
      null,
      IMAGE,
    );
    expect(made?.left).toEqual(['blend mode']);
    expect(made && cssRule('2 Große Box!', made)).toMatch(
      /^\.layer-2-große-box \{\n {2}position: absolute;[\s\S]+\/\* Not in CSS: blend mode \*\/\n\}$/,
    );
    expect(layerCss({ kind: 'bitmap', props: {} }, null, IMAGE)).toBeNull();
  });
});
