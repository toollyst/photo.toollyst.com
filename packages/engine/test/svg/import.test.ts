import { describe, expect, it } from 'vitest';

import { type PathData, pathExtent } from '../../src/core/vector-path';
import { parsePathData, parseTransform } from '../../src/svg/import/geometry';
import { readSvg, type SvgItem, type SvgPart } from '../../src/svg/import/read';
import { parseColor, parseStyleSheet } from '../../src/svg/import/style';
import { parseXml } from '../../src/svg/import/xml';
import { flatten } from '../core/flatten';

/** A logo as drawing programs write one: a doctype, a style sheet, groups, transforms. */
const LOGO = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">
<!-- Generator: a drawing program -->
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="200px" height="100px" viewBox="0 0 400 200">
  <defs>
    <style>.cls-1{fill:#e63946;}.cls-2{fill:none;stroke:#1d3557;stroke-width:4px;stroke-dasharray:12 6}</style>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#a8dadc"/>
      <stop offset="1" stop-color="#457b9d"/>
    </linearGradient>
  </defs>
  <rect width="400" height="200" fill="url(#sky)"/>
  <g id="Mark" opacity="0.5">
    <circle class="cls-1" cx="100" cy="100" r="50"/>
    <path class="cls-2" d="M 200 50 L 300 50 Q 350 100 300 150 Z"/>
    <g transform="translate(10 20) rotate(45)">
      <rect x="0" y="0" width="20" height="10" rx="3" style="fill: rgb(0, 128, 255)"/>
    </g>
  </g>
  <text x="200" y="190" font-family="Inter, sans-serif" font-size="24" font-weight="bold" text-anchor="middle" fill="white">Hello <tspan>there</tspan></text>
  <image x="10" y="10" width="40" height="20" xlink:href="data:image/png;base64,iVBORw0KGgo="/>
  <g clip-path="url(#clip)"><polygon points="0,0 10,0 5,8"/></g>
</svg>`;

describe('reading XML', () => {
  it('reads elements, attributes, text and entities', () => {
    const root = parseXml(
      '<?xml version="1.0"?><svg a="1 &amp; 2"><![CDATA[<raw>]]><svg:g b=\'x\'/>&#x41;</svg>',
    );
    expect(root.name).toBe('svg');
    expect(root.attrs.a).toBe('1 & 2');
    expect(root.children).toEqual([
      '<raw>',
      { name: 'g', attrs: { b: 'x' }, children: [] },
      'A',
    ]);
  });

  it('refuses what is not well formed', () => {
    expect(() => parseXml('<svg><g></svg>')).toThrow(/Not a readable SVG/);
    expect(() => parseXml('just text')).toThrow(/Not a readable SVG/);
  });
});

describe('path data and transforms', () => {
  it('reads every command, relative ones and arcs too', () => {
    const path = parsePathData(
      'M10 10 h 20 v20 H10 z m 40 0 c 0 -10 20 -10 20 0 s 20 10 20 0 l 0 10 t 10 10 a 5 5 0 0 1 10 0 L 100 100',
    );
    expect(path).toHaveLength(2);
    expect(path[0].closed).toBe(true);
    expect(path[0].points).toEqual([
      { x: 10, y: 10 },
      { x: 30, y: 10 },
      { x: 30, y: 30 },
      { x: 10, y: 30 },
    ]);
    // After z, a relative move starts from the subpath's start.
    expect(path[1].points[0]).toMatchObject({ x: 50, y: 10 });
    expect(path[1].points.at(-1)).toMatchObject({ x: 100, y: 100 });
  });

  it('turns arcs into curves that keep to the circle', () => {
    const [circle] = parsePathData(
      'M 10 0 A 10 10 0 1 1 -10 0 A 10 10 0 1 1 10 0 Z',
    );
    for (const point of flatten([circle]).flat()) {
      expect(Math.hypot(point.x, point.y)).toBeCloseTo(10, 1);
    }
  });

  it('reads flags written without spaces', () => {
    const [arc] = parsePathData('M0 0a5 5 0 1010 0');
    expect(arc.points.at(-1)).toMatchObject({ x: 10, y: 0 });
  });

  it('composes transforms in order', () => {
    const m = parseTransform('translate(10 20) scale(2) rotate(90)');
    // (1, 0) turns to (0, 1), doubles to (0, 2), moves to (10, 22).
    expect(m[0] * 1 + m[4]).toBeCloseTo(10, 9);
    expect(m[1] * 1 + m[5]).toBeCloseTo(22, 9);
  });
});

describe('colors and styles', () => {
  it('reads the color forms files use', () => {
    expect(parseColor('#abc')).toEqual({ hex: '#aabbcc', alpha: 1 });
    expect(parseColor('#11223380')?.alpha).toBeCloseTo(0.5, 2);
    expect(parseColor('rgb(255, 0, 0)')).toEqual({ hex: '#ff0000', alpha: 1 });
    expect(parseColor('rgba(0 0 0 / 50%)')).toEqual({
      hex: '#000000',
      alpha: 0.5,
    });
    expect(parseColor('hsl(120, 100%, 50%)')).toEqual({
      hex: '#00ff00',
      alpha: 1,
    });
    expect(parseColor('RebeccaPurple')).toEqual({ hex: '#663399', alpha: 1 });
    expect(parseColor('nonsense')).toBeNull();
  });

  it('keeps simple rules and leaves at-rules out', () => {
    const sheet = parseStyleSheet(
      '@media print { .a { fill: red } } .a, path.b { fill: blue } svg > g { fill: green }',
    );
    expect(sheet.map((rule) => rule.style.fill)).toEqual(['blue', 'blue']);
  });
});

describe('reading an SVG file', () => {
  const drawing = readSvg(LOGO);
  const items = drawing.groups.flatMap((group) => group.items);
  const byName = (name: string) =>
    items.find((item) => item.name === name) as SvgItem;

  it('takes its size from width and height, in pixels', () => {
    expect(drawing.width).toBe(200);
    expect(drawing.height).toBe(100);
  });

  it('makes a group of each top-level <g>, the loose items between in their own', () => {
    expect(drawing.groups.map((group) => group.name)).toEqual([
      '',
      'Mark',
      '',
      '',
    ]);
    expect(drawing.groups[1].opacity).toBe(0.5);
    expect(drawing.groups[1].items).toHaveLength(3);
  });

  it('reads rectangles and ellipses as shapes, in the drawing’s pixels', () => {
    const back = drawing.groups[0].items[0];
    expect(back).toMatchObject({
      type: 'shape',
      shape: 'rect',
      box: { cx: 100, cy: 50, width: 200, height: 100, angle: 0 },
    });
    // The gradient runs down the box.
    expect(back.type === 'shape' && back.fill).toEqual({
      kind: 'gradient',
      from: '#a8dadc',
      to: '#457b9d',
      stops: [],
      angle: 90,
      opacity: 1,
    });
    const circle = drawing.groups[1].items[0];
    expect(circle).toMatchObject({
      type: 'shape',
      shape: 'ellipse',
      box: { cx: 50, cy: 50, width: 50, height: 50 },
      fill: { kind: 'color', color: '#e63946', opacity: 1 },
      // The group's opacity is the layer's.
      opacity: 1,
    });
  });

  it('reads paths with the style sheet’s outline, dashes and all', () => {
    const path = drawing.groups[1].items[1];
    expect(path).toMatchObject({
      type: 'path',
      fill: null,
      stroke: { kind: 'color', color: '#1d3557' },
      strokeWidth: 2,
      dash: 'dashed',
    });
    const extent = pathExtent(path.type === 'path' ? path.path : []);
    expect(extent.x).toBeCloseTo(100, 6);
    expect(extent.y).toBeCloseTo(25, 6);
  });

  it('flattens transforms into a turned box', () => {
    const turned = drawing.groups[1].items[2];
    expect(turned.type).toBe('shape');
    if (turned.type !== 'shape') return;
    expect(turned.box.angle).toBeCloseTo(Math.PI / 4, 9);
    expect(turned.box.width).toBeCloseTo(10, 9);
    expect(turned.radius).toBeCloseTo(1.5, 9);
    expect(turned.fill).toEqual({
      kind: 'color',
      color: '#0080ff',
      opacity: 1,
    });
  });

  it('reads simple text as text', () => {
    expect(byName('Text')).toMatchObject({
      type: 'text',
      text: 'Hello there',
      x: 100,
      y: 95,
      size: 12,
      anchor: 'middle',
      family: 'Inter, sans-serif',
      weight: 700,
      color: '#ffffff',
    });
  });

  it('brings embedded pictures, and says what it leaves out', () => {
    expect(byName('Picture')).toMatchObject({
      type: 'image',
      href: 'data:image/png;base64,iVBORw0KGgo=',
      box: { cx: 15, cy: 10, width: 20, height: 10 },
    });
    // A clip path that isn't there clips nothing, as browsers draw it.
    expect(drawing.skipped).not.toContain('clip paths');
  });

  it('reads lines of text from tspans, and rotated or skewed parts', () => {
    const lines = readSvg(`<svg viewBox="0 0 100 100">
      <text x="10" y="20" font-size="10"><tspan x="10" dy="0">One</tspan><tspan x="10" dy="15">Two</tspan></text>
      <rect x="0" y="0" width="10" height="10" transform="skewX(30)"/>
      <image href="https://example.com/a.png" width="5" height="5"/>
    </svg>`);
    const [text, skewed] = lines.groups[0].items;
    expect(text).toMatchObject({
      type: 'text',
      text: 'One\nTwo',
      lineHeight: 15,
    });
    // A skewed rectangle is no box: it comes in as a path.
    expect(skewed.type).toBe('path');
    expect(lines.skipped).toContain(
      'linked pictures (only pictures inside the file come in)',
    );
  });

  it('refuses a file that is not SVG', () => {
    expect(() => readSvg('<html></html>')).toThrow(/Not an SVG file/);
  });
});

describe('clip paths', () => {
  const drawing = readSvg(`<svg width="100" height="100">
    <defs>
      <clipPath id="frame"><rect x="10" y="10" width="30" height="20"/></clipPath>
      <clipPath id="round" clipPathUnits="objectBoundingBox"><circle cx="0.5" cy="0.5" r="0.5"/></clipPath>
      <clipPath id="words"><text x="0" y="10">Hi</text></clipPath>
    </defs>
    <g id="Framed" clip-path="url(#frame)" transform="translate(5 0)"><rect width="50" height="50"/></g>
    <rect id="Pill" x="20" y="20" width="40" height="20" clip-path="url(#round)"/>
    <g id="Deep"><g clip-path="url(#frame)"><rect id="Inner" x="0" y="0" width="80" height="80" clip-path="url(#round)"/><rect id="Outer" width="10" height="10"/></g></g>
    <rect id="Worded" width="10" height="10" clip-path="url(#words)"/>
  </svg>`);
  const group = (name: string) =>
    drawing.groups.find((each) => each.name === name);
  const all = (items: SvgPart[]): SvgPart[] =>
    items.flatMap((each) =>
      each.type === 'group' ? [each, ...all(each.items)] : [each],
    );
  const item = (name: string) =>
    all(drawing.groups.flatMap((each) => each.items)).find(
      (each) => each.name === name,
    ) as SvgItem;
  const extent = (path: PathData | undefined) => {
    const { x, y, width, height } = pathExtent(path ?? []);
    return [x, y, width, height].map((n) => Math.round(n * 1000) / 1000 + 0);
  };

  it('keeps a top-level group’s clip path on its layer, in its user space', () => {
    // The group's own transform moves its clip too.
    expect(extent(group('Framed')?.clip)).toEqual([15, 10, 30, 20]);
    expect(group('Framed')?.items[0].clip).toBeUndefined();
  });

  it('keeps an item’s clip path, sized to the item for bounding-box units', () => {
    expect(extent(item('Pill').clip)).toEqual([20, 20, 40, 20]);
    expect(item('Pill').clip?.every((subpath) => subpath.closed)).toBe(true);
  });

  it('makes a clipped group in a group a group of its own, its items clipped inside it', () => {
    const [nested] = group('Deep')?.items ?? [];
    expect(nested.type).toBe('group');
    expect(extent(nested.clip)).toEqual([10, 10, 30, 20]);
    expect(item('Outer').clip).toBeUndefined();
    expect(extent(item('Inner').clip)).toEqual([0, 0, 80, 80]);
    expect(drawing.skipped).not.toContain(
      'clip paths within clip paths (the inner one is kept)',
    );
  });

  it('makes a faded group in a group a group of its own, its items at full strength', () => {
    const faded = readSvg(`<svg width="100" height="100">
      <g id="Top"><g id="Half" opacity="0.5"><rect id="A" width="50" height="50" opacity="0.8"/><rect id="B" x="25" width="50" height="50"/></g></g>
    </svg>`);
    const [nested] = faded.groups[0].items;
    expect(nested).toMatchObject({ type: 'group', name: 'Half', opacity: 0.5 });
    if (nested.type !== 'group') throw new Error('not a group');
    expect(
      nested.items.map((each) => each.type === 'shape' && each.opacity),
    ).toEqual([0.8, 1]);
  });

  it('says so when a clip path has no outline to keep', () => {
    expect(item('Worded').clip).toBeUndefined();
    expect(drawing.skipped).toContain('clip paths');
  });
});

describe('gradients with more colors', () => {
  const read = (stops: string) =>
    readSvg(`<svg width="100" height="100">
      <linearGradient id="sky">${stops}</linearGradient>
      <rect width="100" height="100" fill="url(#sky)"/>
    </svg>`);
  const fill = (drawing: ReturnType<typeof readSvg>) => {
    const item = drawing.groups[0].items[0];
    return item.type === 'shape' ? item.fill : null;
  };

  it('keep every color, each at its place', () => {
    const drawing = read(
      '<stop offset="0" stop-color="#ff0000"/><stop offset="40%" stop-color="#00ff00"/><stop offset="1" stop-color="#0000ff"/>',
    );
    expect(fill(drawing)).toMatchObject({
      kind: 'gradient',
      from: '#ff0000',
      to: '#0000ff',
      stops: [{ at: 40, color: '#00ff00' }],
    });
    expect(drawing.skipped).toEqual([]);
  });

  it('keep the colors before the first stop and after the last', () => {
    const drawing = read(
      '<stop offset="0.2" stop-color="#ff0000"/><stop offset="0.1" stop-color="#00ff00" stop-opacity="0"/><stop offset="0.8" stop-color="#0000ff"/>',
    );
    // A stop before the one ahead of it sits where that one does.
    expect(fill(drawing)).toMatchObject({
      from: '#ff0000',
      to: '#0000ff',
      stops: [
        { at: 20, color: '#ff0000' },
        { at: 20, color: 'transparent' },
        { at: 80, color: '#0000ff' },
      ],
    });
  });

  it('say so past 16 colors', () => {
    const many = Array.from(
      { length: 20 },
      (_, i) => `<stop offset="${i / 19}" stop-color="#ff0000"/>`,
    ).join('');
    const drawing = read(many);
    expect(fill(drawing)).toMatchObject({ stops: { length: 14 } });
    expect(drawing.skipped).toEqual([
      'gradients with more than 16 colors (some are left out)',
    ]);
  });
});

describe('radial gradients', () => {
  const read = (attrs: string) =>
    readSvg(`<svg width="100" height="100">
      <radialGradient id="glow" ${attrs}><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#000000"/></radialGradient>
      <circle cx="50" cy="50" r="40" fill="url(#glow)"/>
    </svg>`);

  it('come in as radial fills from the middle out', () => {
    const drawing = read('');
    const circle = drawing.groups[0].items[0];
    expect(circle.type === 'shape' && circle.fill).toEqual({
      kind: 'radial',
      from: '#ffffff',
      to: '#000000',
      stops: [],
      opacity: 1,
    });
    expect(drawing.skipped).toEqual([]);
  });

  it('match in user space when they sit on the middle', () => {
    const drawing = read(
      'gradientUnits="userSpaceOnUse" cx="50" cy="50" r="40"',
    );
    expect(drawing.skipped).toEqual([]);
  });

  it('say so when they sit off the middle', () => {
    const drawing = read('cx="0.3" fx="0.2"');
    const circle = drawing.groups[0].items[0];
    expect(circle.type === 'shape' && circle.fill).toMatchObject({
      kind: 'radial',
    });
    expect(drawing.skipped).toEqual([
      'radial gradients off the middle (drawn from the middle)',
    ]);
  });
});
