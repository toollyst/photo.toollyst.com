import { describe, expect, it } from 'vitest';

import type { StepJob } from '../../src/render/protocol';
import { SvgPathWriter } from '../../src/svg/path-writer';
import {
  clippedMarkup,
  svgDocument,
  svgIds,
  vectorMarkup,
} from '../../src/svg/vectors';
import { layerDrawing } from '../../src/vector/drawing';
import { vectorPlan } from '../../src/vector/plan';

const step = (
  id: string,
  kind: string,
  props: Record<string, unknown> = {},
  extra: Partial<StepJob> = {},
): StepJob => ({
  id,
  enabled: true,
  layers: [{ id: 'a', kind, props }],
  ...extra,
});

const IMAGE = { width: 200, height: 100 };

const fail = (what: string): never => {
  throw new Error(`no drawing of ${what}`);
};

describe('svg plan', () => {
  it('keeps shapes and paths on top as vectors, the rest as one picture', () => {
    const plan = vectorPlan([
      step('crop', 'crop'),
      step('tone', 'adjust'),
      step('box', 'shape'),
      step('pen', 'path'),
      step('format', 'encode'),
    ]);
    expect(plan.base).toBe(1);
    expect(plan.parts.map((part) => part.type)).toEqual(['vector', 'vector']);
  });

  it('puts text, and vectors that blend or are masked, in as their own pictures', () => {
    const plan = vectorPlan([
      step('title', 'text'),
      step('tinted', 'shape', { blend: 'multiply' }),
      step('masked', 'shape', { mask: 'ellipse' }),
      step('box', 'shape'),
    ]);
    // A blend mode mixes with what is under it: it and below are the picture.
    expect(plan.base).toBe(1);
    expect(plan.parts).toEqual([
      { type: 'picture', start: 2, end: 2 },
      {
        type: 'vector',
        layer: expect.objectContaining({ kind: 'shape' }),
        index: 3,
      },
    ]);
  });

  it('stops at a mask the cutout model makes', () => {
    const plan = vectorPlan([
      step('label', 'text', { mask: 'subject' }),
      step('box', 'shape'),
    ]);
    expect(plan.base).toBe(0);
  });

  it('needs no picture under an opaque fill over everything', () => {
    const board = (id: string, props: Record<string, unknown> = {}) =>
      step(`${id}-board`, 'board', props, { board: id });
    const layers = [
      step('tone', 'adjust'),
      board('stock'),
      step('paper', 'fill', { color: '#f2e8d5' }, { board: 'stock' }),
      step('ink', 'path'),
    ];
    const covered = vectorPlan(layers);
    expect(covered.covered).toBe(true);
    expect(covered.base).toBe(0);
    expect(covered.parts.map((part) => part.type)).toEqual(['group', 'vector']);
    // Alone (not on a layer of its own) it hides all the same.
    expect(
      vectorPlan([step('tone', 'adjust'), step('paper', 'fill')]).covered,
    ).toBe(true);
    // See-through, or on a faded layer, what is under it shows.
    for (const seen of [
      [step('paper', 'fill', { opacity: 80 })],
      [
        board('stock', { opacity: 90 }),
        step('paper', 'fill', {}, { board: 'stock' }),
      ],
    ]) {
      const plan = vectorPlan([step('tone', 'adjust'), ...seen]);
      expect(plan.covered).toBeUndefined();
      expect(plan.base).toBe(0);
    }
  });

  it('skips hidden steps', () => {
    const plan = vectorPlan([
      step('tone', 'adjust', {}, { enabled: false }),
      step('box', 'shape'),
    ]);
    expect(plan.base).toBe(-1);
    expect(plan.parts).toHaveLength(1);
  });

  it('keeps a board of vectors as a group, and a board with more as a picture', () => {
    const board = (id: string, props: Record<string, unknown> = {}) =>
      step(`${id}-board`, 'board', props, { board: id });
    const plan = vectorPlan([
      board('a', { opacity: 50 }),
      step('a1', 'shape', {}, { board: 'a' }),
      step('a2', 'path', {}, { board: 'a' }),
      board('b'),
      step('b1', 'shape', {}, { board: 'b' }),
      step('b2', 'blur', {}, { board: 'b' }),
    ]);
    expect(plan.base).toBe(-1);
    expect(plan.parts).toEqual([
      {
        type: 'group',
        opacity: 50,
        layers: [
          expect.objectContaining({ kind: 'shape' }),
          expect.objectContaining({ kind: 'path' }),
        ],
        start: 0,
        end: 2,
      },
      { type: 'picture', start: 3, end: 5 },
    ]);
  });

  it('keeps a board whose item has a vector mask a group, the mask round that item', () => {
    const half = [
      {
        closed: true,
        points: [
          { x: 0, y: 0.5 },
          { x: 1, y: 0.5 },
          { x: 1, y: 1 },
          { x: 0, y: 1 },
        ],
      },
    ];
    const plan = vectorPlan([
      step('a-board', 'board', {}, { board: 'a' }),
      step(
        'ring',
        'path',
        { mask: 'path', maskPath: half, maskFeather: 0 },
        { board: 'a' },
      ),
      step('back', 'shape', {}, { board: 'a' }),
    ]);
    expect(plan.base).toBe(-1);
    expect(plan.parts).toEqual([
      {
        type: 'group',
        opacity: 100,
        layers: [
          expect.objectContaining({
            kind: 'path',
            clip: { type: 'path', path: half },
          }),
          expect.not.objectContaining({ clip: expect.anything() }),
        ],
        start: 0,
        end: 2,
      },
    ]);
  });

  it('puts a board with a board in it in as one picture', () => {
    const inner = { board: 'a', nested: [{ board: 'b' }] };
    const plan = vectorPlan([
      step('a-board', 'board', {}, { board: 'a' }),
      step('a1', 'shape', {}, { board: 'a' }),
      step('b-board', 'board', { opacity: 50 }, inner),
      step('b1', 'shape', {}, inner),
    ]);
    expect(plan.base).toBe(-1);
    expect(plan.parts).toEqual([{ type: 'picture', start: 0, end: 3 }]);
  });

  it('puts a board of vectors with a layer style in as a picture', () => {
    const plan = vectorPlan([
      step('a-board', 'board', { styleShadow: true }, { board: 'a' }),
      step('a1', 'shape', {}, { board: 'a' }),
      step('b-board', 'board', { styleStroke: false }, { board: 'b' }),
      step('b1', 'shape', {}, { board: 'b' }),
    ]);
    expect(plan.base).toBe(-1);
    expect(plan.parts).toEqual([
      { type: 'picture', start: 0, end: 1 },
      expect.objectContaining({ type: 'group', start: 2, end: 3 }),
    ]);
  });

  it('puts a board that changes what is under it in the picture', () => {
    const plan = vectorPlan([
      step('a-board', 'board', {}, { board: 'a', boardFrom: 'below' }),
      step('a1', 'adjust', {}, { board: 'a' }),
      step('box', 'shape'),
    ]);
    expect(plan.base).toBe(1);
    expect(plan.parts).toHaveLength(1);
  });
});

describe('svg markup', () => {
  it('puts a knockout board, or one with a Deep knockout in it, in the picture', () => {
    const plan = vectorPlan([
      step('a-board', 'board', { styleKnockout: 'shallow' }, { board: 'a' }),
      step('a1', 'shape', {}, { board: 'a' }),
      step('b-board', 'board', {}, { board: 'b' }),
      step(
        'c-board',
        'board',
        { styleKnockout: 'deep' },
        { board: 'b', nested: [{ board: 'c' }] },
      ),
      step('c1', 'shape', {}, { board: 'b', nested: [{ board: 'c' }] }),
      step('d-board', 'board', {}, { board: 'd' }),
      step('d1', 'shape', {}, { board: 'd' }),
    ]);
    // Both cut through to what is under them: it and below are the picture.
    expect(plan.base).toBe(4);
    expect(plan.parts.map((part) => part.type)).toEqual(['group']);
  });

  it('writes a shape in its turned box, with its fill and outline', () => {
    const markup = vectorMarkup(
      'shape',
      {
        shape: 'rect',
        placement: { x: 0.25, y: 0.25, width: 0.5, height: 0.5, rotation: 90 },
        fill: '#ff0000',
        strokeWidth: 2,
        dash: 'dashed',
        opacity: 40,
      },
      IMAGE,
      svgIds(),
    );
    expect(markup).toContain('transform="translate(100 50) rotate(90)"');
    expect(markup).toContain('opacity="0.4"');
    expect(markup).toContain('fill="#ff0000"');
    // 2% of the shorter side.
    expect(markup).toContain('stroke-width="2"');
    expect(markup).toContain('stroke-dasharray="6 4"');
    expect(markup).toContain(
      'd="M -50 -25 L 50 -25 L 50 25 L -50 25 L -50 -25 Z"',
    );
  });

  it('writes ends, corners, their limit and dashes of one’s own', () => {
    const markup = vectorMarkup(
      'path',
      {
        strokeWidth: 1,
        join: 'miter',
        miterLimit: 3,
        cap: 'butt',
        dash: 'custom',
        dash1: 4,
        gap1: 2,
      },
      IMAGE,
      svgIds(),
    );
    expect(markup).toContain('stroke-linejoin="miter"');
    // SVG's own limit is 4, the canvas's 10: always said.
    expect(markup).toContain('stroke-miterlimit="3"');
    expect(markup).not.toContain('stroke-linecap');
    expect(markup).toContain('stroke-dasharray="4 2"');
  });

  it('aligns dashes to corners: pieces stroked solid over the fill', () => {
    const markup =
      vectorMarkup(
        'shape',
        {
          shape: 'rect',
          strokeWidth: 1,
          dash: 'custom',
          dash1: 4,
          gap1: 4,
          dashAlign: true,
        },
        IMAGE,
        svgIds(),
      ) ?? '';
    expect(markup).not.toContain('stroke-dasharray');
    // The fill on its own, then one stroked path of the dashes.
    const stroked = /<path d="([^"]+)" fill="none" stroke="#000000"/.exec(
      markup,
    );
    expect(stroked).not.toBeNull();
    // Each dash its own piece; four of them turn a corner.
    expect(stroked?.[1].match(/M/g)?.length).toBeGreaterThan(8);
    const plain = vectorMarkup(
      'shape',
      { shape: 'rect', strokeWidth: 1, dash: 'custom', dashAlign: false },
      IMAGE,
      svgIds(),
    );
    expect(plain).toContain('stroke-dasharray');
  });

  it('sizes the end arrowhead on its own', () => {
    const heads = (values: Record<string, unknown>) =>
      /<path d="([^"]+)" fill="#000000"\/>/.exec(
        vectorMarkup(
          'shape',
          {
            shape: 'line',
            strokeWidth: 2,
            arrowStart: 'square',
            arrowEnd: 'square',
            ...values,
          },
          IMAGE,
          svgIds(),
        ) ?? '',
      )?.[1];
    expect(heads({ arrowEndSize: 0 })).toBe(heads({}));
    expect(heads({ arrowEndSize: 300 })).not.toBe(heads({}));
  });

  it('strokes inside clipped to the shape, outside masked by it', () => {
    const inside = vectorMarkup(
      'shape',
      { shape: 'rect', strokeWidth: 2, strokeAlign: 'inside' },
      IMAGE,
      svgIds(),
    );
    expect(inside).toMatch(
      /<clipPath id="clip1"[^>]*><path d="[^"]+" clip-rule="nonzero"\/><\/clipPath>/,
    );
    expect(inside).toContain('fill="#ffffff"/>');
    expect(inside).toMatch(
      /<path d="[^"]+" fill="none" stroke="#000000" stroke-width="4"[^>]* clip-path="url\(#clip1\)"\/>/,
    );
    const outside = vectorMarkup(
      'path',
      { strokeWidth: 2, strokeAlign: 'outside', fillRule: 'evenodd' },
      IMAGE,
      svgIds(),
    );
    expect(outside).toMatch(
      /<mask id="mask1" maskUnits="userSpaceOnUse"[^>]*><rect[^>]* fill="white"\/><path d="[^"]+" fill="black" fill-rule="evenodd"\/><\/mask>/,
    );
    expect(outside).toContain('mask="url(#mask1)"');
    // An open line has no inside: centred as ever.
    const line = vectorMarkup(
      'shape',
      { shape: 'line', strokeWidth: 2, strokeAlign: 'inside' },
      IMAGE,
      svgIds(),
    );
    expect(line).not.toContain('clipPath');
  });

  it('puts arrowheads on a line as shapes in its color', () => {
    const markup = vectorMarkup(
      'shape',
      {
        shape: 'line',
        strokeWidth: 2,
        stroke: '#ff0000',
        arrowStart: 'circle',
        arrowEnd: 'bar',
        arrowSize: 50,
      },
      IMAGE,
      svgIds(),
    );
    const heads = /<path d="([^"]+)" fill="#ff0000"\/>/.exec(markup ?? '');
    // A circle (four curves) and a bar, half their size.
    expect(heads?.[1].match(/C/g)).toHaveLength(4);
    expect(heads?.[1].match(/Z/g)).toHaveLength(2);
    expect(markup).toContain('stroke-linecap="round"');
  });

  it('gives each gradient its own id', () => {
    const ids = svgIds();
    const gradient = { shape: 'ellipse', fillStyle: 'gradient' };
    const first = vectorMarkup('shape', gradient, IMAGE, ids);
    const second = vectorMarkup('shape', gradient, IMAGE, ids);
    expect(first).toContain('url(#gradient1)');
    expect(second).toContain('url(#gradient2)');
    expect(first).toContain('<linearGradient id="gradient1"');
  });

  it('writes every color of a gradient as a stop, in order', () => {
    const markup = vectorMarkup(
      'shape',
      {
        shape: 'rect',
        fillStyle: 'gradient',
        fill: '#ff0000',
        fillEnd: '#0000ff',
        fillStops: [
          { at: 80, color: 'transparent' },
          { at: 30, color: '#00ff00' },
        ],
      },
      IMAGE,
      svgIds(),
    );
    expect(markup).toContain(
      [
        '<stop offset="0" stop-color="#ff0000"/>',
        '<stop offset="0.3" stop-color="#00ff00"/>',
        // See-through: the colors either side, so it fades without darkening.
        '<stop offset="0.8" stop-color="#00ff00" stop-opacity="0"/>',
        '<stop offset="0.8" stop-color="#0000ff" stop-opacity="0"/>',
        '<stop offset="1" stop-color="#0000ff"/>',
      ].join(''),
    );
  });

  it('writes a radial fill as an ellipse reaching the box’s sides', () => {
    const markup = vectorMarkup(
      'shape',
      {
        shape: 'rect',
        fillStyle: 'radial',
        fill: '#ffffff',
        fillEnd: 'transparent',
        placement: { x: 0.25, y: 0.25, width: 0.5, height: 0.5, rotation: 0 },
      },
      IMAGE,
      svgIds(),
    );
    expect(markup).toContain(
      '<radialGradient id="gradient1" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="1" gradientTransform="scale(50 25)">',
    );
    expect(markup).toContain('stop-opacity="0"');
    expect(markup).toContain('fill="url(#gradient1)"');
  });

  it('moves a radial fill’s middle, sizes it and gives it a focal point', () => {
    const markup = vectorMarkup(
      'shape',
      {
        shape: 'rect',
        fillStyle: 'radial',
        fillCenterX: 25,
        fillCenterY: 50,
        fillRadius: 50,
        fillFocusX: 50,
        fillFocusY: 0,
        placement: { x: 0.25, y: 0.25, width: 0.5, height: 0.5, rotation: 0 },
      },
      IMAGE,
      svgIds(),
    );
    // A quarter of the 100 px box in from its left; half the ellipse; the
    // first color halfway to the edge.
    expect(markup).toContain(
      'cx="0" cy="0" r="1" fx="0.5" fy="0" gradientTransform="translate(-25 0) scale(25 12.5)"',
    );
  });

  it('fills only closed paths, by their rule', () => {
    const open = vectorMarkup(
      'path',
      {
        path: [
          {
            closed: false,
            points: [
              { x: 0, y: 0 },
              { x: 1, y: 1 },
            ],
          },
        ],
        strokeWidth: 1,
      },
      IMAGE,
      svgIds(),
    );
    expect(open).toContain('fill="none"');
    expect(open).not.toContain('fill-rule');
    const closed = vectorMarkup('path', {}, IMAGE, svgIds());
    expect(closed).toContain('fill="#ffffff"');
    expect(closed).toContain('fill-rule="evenodd"');
    expect(closed).toContain(' C ');
  });

  it('leaves out what SVG cannot say as a vector', () => {
    const ids = svgIds();
    expect(vectorMarkup('shape', { blend: 'screen' }, IMAGE, ids)).toBeNull();
    expect(vectorMarkup('shape', { mask: 'rect' }, IMAGE, ids)).toBeNull();
    expect(vectorMarkup('text', {}, IMAGE, ids)).toBeNull();
    expect(vectorMarkup('shape', { opacity: 0 }, IMAGE, ids)).toBe('');
  });

  it('writes a whole document the size of the image', () => {
    const fill = vectorMarkup('fill', { color: '#123456' }, IMAGE, svgIds());
    const file = svgDocument(IMAGE, [fill ?? '', '']);
    expect(file).toContain('width="200" height="100" viewBox="0 0 200 100"');
    expect(file).toContain(
      '<path d="M 0 0 L 200 0 L 200 100 L 0 100 Z" fill="#123456"/>',
    );
    expect(file.trim().endsWith('</svg>')).toBe(true);
  });

  it('shows one artboard of the picture from its own corner, its view box at 0 0', () => {
    const fill = vectorMarkup('fill', { color: '#123456' }, IMAGE, svgIds());
    const file = svgDocument(IMAGE, [fill ?? ''], {
      x: 110,
      y: 0,
      width: 90,
      height: 50,
    });
    expect(file).toContain('width="90" height="50" viewBox="0 0 90 50"');
    expect(file).toContain('<g transform="translate(-110 0)">');
    // The marks stay where they are on the picture.
    expect(file).toContain('M 0 0 L 200 0 L 200 100 L 0 100 Z');
  });
});

describe('svg path writer', () => {
  it('rounds a corner as canvas arcTo does', () => {
    const writer = new SvgPathWriter();
    writer.moveTo(0, 0);
    writer.arcTo(10, 0, 10, 10, 2);
    expect(writer.d).toBe('M 0 0 L 8 0 A 2 2 0 0 1 10 2');
  });

  it('draws a whole ellipse in two arcs', () => {
    const writer = new SvgPathWriter();
    writer.ellipse(0, 0, 4, 2);
    expect(writer.d).toBe('M 4 0 A 4 2 0 1 1 -4 0 A 4 2 0 1 1 4 0');
  });
});

describe('svg masks', () => {
  const HALF = [
    {
      closed: true,
      points: [
        { x: 0, y: 0 },
        { x: 0.5, y: 0 },
        { x: 0.5, y: 1 },
        { x: 0, y: 1 },
      ],
    },
  ];

  it('keeps a vector mask as a clip path, and a soft one as a picture', () => {
    const plan = vectorPlan([
      step('soft', 'shape', { mask: 'path', maskPath: HALF, maskFeather: 3 }),
      step('hard', 'shape', { mask: 'path', maskPath: HALF, maskFeather: 0 }),
    ]);
    expect(plan.base).toBe(-1);
    expect(plan.parts).toEqual([
      { type: 'picture', start: 0, end: 0 },
      {
        type: 'vector',
        layer: expect.objectContaining({ kind: 'shape' }),
        index: 1,
        clip: { type: 'path', path: HALF },
      },
    ]);
  });

  it('keeps a clip by vector layers as a mask of them, else a picture', () => {
    const clipped = (id: string, by: string, clips: StepJob['clips']) =>
      step(
        id,
        'path',
        { mask: 'layer', maskLayer: by, maskFeather: 0 },
        { clips },
      );
    const plan = vectorPlan([
      clipped('by-text', 'text', { text: [step('text', 'text')] }),
      clipped('by-shape', 'shape', { shape: [step('shape', 'shape')] }),
    ]);
    expect(plan.parts).toEqual([
      { type: 'picture', start: 0, end: 0 },
      {
        type: 'vector',
        layer: expect.objectContaining({ kind: 'path' }),
        index: 1,
        clip: {
          type: 'layers',
          opacity: 100,
          layers: [expect.objectContaining({ kind: 'shape' })],
        },
      },
    ]);
  });

  it('writes a clip path in picture pixels, and a mask of what clips white', () => {
    const ids = svgIds();
    const body = '<rect width="10" height="10"/>';
    const path = clippedMarkup({ type: 'path', path: HALF }, body, IMAGE, ids);
    expect(path).toContain(
      '<clipPath id="clip1" clipPathUnits="userSpaceOnUse">',
    );
    expect(path).toContain('d="M 0 0 L 100 0 L 100 100 L 0 100 L 0 0 Z"');
    expect(path).toContain(`<g clip-path="url(#clip1)">${body}</g>`);
    const layers = clippedMarkup(
      {
        type: 'layers',
        opacity: 100,
        layers: [
          layerDrawing('shape', { fill: '#ff0000' }, IMAGE) ?? fail('shape'),
        ],
      },
      body,
      IMAGE,
      ids,
    );
    expect(layers).toContain('<mask id="mask2" maskUnits="userSpaceOnUse"');
    expect(layers).toContain('filter="url(#white3)"');
    expect(layers).toContain('fill="#ff0000"');
    expect(layers).toContain(`<g mask="url(#mask2)">${body}</g>`);
  });
});

describe('svg appearance', () => {
  const box = {
    shape: 'rect',
    placement: { x: 0.25, y: 0.25, width: 0.5, height: 0.5, rotation: 0 },
    fill: '#ffffff',
  };

  it('writes each entry as a group of its own: moved, its opacity, its blend', () => {
    const markup = vectorMarkup(
      'shape',
      {
        ...box,
        appearance: [
          { type: 'stroke', color: '#ff0000', width: 4, blend: 'multiply' },
          { type: 'fill', color: '#000000', opacity: 40, x: 3, behind: true },
        ],
      },
      IMAGE,
      svgIds(),
    );
    if (!markup) throw new Error('no markup');
    // Its marks blend among themselves.
    expect(markup).toContain('style="isolation:isolate"');
    expect(markup).toContain('<g transform="translate(3 0)" opacity="0.4">');
    expect(markup).toContain('<g style="mix-blend-mode:multiply">');
    // Behind first, then the shape's own, then the stroke over it.
    const shadow = markup.indexOf('translate(3 0)');
    const own = markup.indexOf('fill="#ffffff"');
    const stroke = markup.indexOf('stroke="#ff0000"');
    expect(shadow).toBeLessThan(own);
    expect(own).toBeLessThan(stroke);
  });

  it('strokes with a gradient', () => {
    const markup = vectorMarkup(
      'shape',
      {
        ...box,
        appearance: [
          {
            type: 'stroke',
            paint: 'radial',
            color: '#ff0000',
            end: '#0000ff',
            width: 2,
            align: 'outside',
          },
        ],
      },
      IMAGE,
      svgIds(),
    );
    expect(markup).toContain('<radialGradient id="gradient1"');
    expect(markup).toContain('stroke="url(#gradient1)"');
    // Outside: twice as wide, masked.
    expect(markup).toContain('stroke-width="4"');
    expect(markup).toContain('mask="url(#mask2)"');
  });
});
