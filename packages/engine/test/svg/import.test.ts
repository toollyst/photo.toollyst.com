import { describe, expect, it } from 'vitest';

import { type PathData, pathExtent } from '../../src/core/vector-path';
import { svgFilterFloats } from '../../src/filters/svg-filter';
import { recolorFunction, recolorMarkup } from '../../src/svg/import/filter';
import { parsePathData, parseTransform } from '../../src/svg/import/geometry';
import {
  MAX_SVG_ITEMS,
  readSvg,
  type SvgItem,
  type SvgPart,
} from '../../src/svg/import/read';
import { parseColor, parseStyleSheet } from '../../src/svg/import/style';
import { parseXml } from '../../src/svg/import/xml';
import { fastestOf, tenfoldBound } from '../../testing/timing';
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

  it('reads a text’s weight and italics, from it or its group', () => {
    const drawing = readSvg(`<svg viewBox="0 0 100 100">
      <g font-style="italic"><text x="10" y="20" font-weight="300">Lean</text></g>
      <text x="10" y="60" style="font-style: oblique; font-weight: 800">Heavy</text>
      <text x="10" y="90">Plain</text>
    </svg>`);
    expect(
      drawing.groups.flatMap((group) =>
        group.items.map((item) =>
          item.type === 'text' ? [item.weight, item.italic] : null,
        ),
      ),
    ).toEqual([
      [300, true],
      [800, true],
      [400, false],
    ]);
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

describe('masks and patterns', () => {
  it('reads a mask as what it draws, on the thing it masks', () => {
    const drawing = readSvg(`<svg width="100" height="100">
      <mask id="fade"><rect width="100" height="50" fill="white"/></mask>
      <mask id="box" maskContentUnits="objectBoundingBox" mask-type="alpha">
        <rect width="0.5" height="1" fill="black"/>
      </mask>
      <rect width="100" height="100" fill="#ff0000" mask="url(#fade)"/>
      <g><g mask="url(#box)"><circle cx="50" cy="50" r="10" fill="#00f"/></g></g>
    </svg>`);
    expect(drawing.skipped).toEqual([]);
    const [square, group] = drawing.groups.flatMap((g) => g.items);
    expect(square.type).toBe('shape');
    expect(square.mask?.items).toHaveLength(1);
    expect(square.mask?.alpha).toBeUndefined();
    const [white] = square.mask?.items ?? [];
    expect(white.type === 'shape' && white.box).toMatchObject({
      cx: 50,
      cy: 25,
      width: 100,
      height: 50,
    });
    // A masked group is a group of its own; the mask in its box's units.
    expect(group.type).toBe('group');
    expect(group.mask?.alpha).toBe(true);
  });

  it('a mask within a mask is named, the outer one kept', () => {
    const drawing = readSvg(`<svg width="100" height="100">
      <mask id="inner"><rect width="10" height="10" fill="white"/></mask>
      <mask id="outer"><rect width="50" height="50" fill="white" mask="url(#inner)"/></mask>
      <rect width="100" height="100" fill="#ff0000" mask="url(#outer)"/>
    </svg>`);
    expect(drawing.skipped).toEqual(['masks']);
    const [square] = drawing.groups[0].items;
    expect(square.mask?.items).toHaveLength(1);
  });

  it('reads a pattern fill as one repeat of its artwork', () => {
    const drawing = readSvg(`<svg width="200" height="200">
      <pattern id="dots" width="20" height="20" patternUnits="userSpaceOnUse" patternTransform="rotate(30)">
        <circle cx="10" cy="10" r="5" fill="#ff0000"/>
      </pattern>
      <g transform="scale(2)"><rect width="100" height="100" fill="url(#dots)"/></g>
    </svg>`);
    expect(drawing.skipped).toEqual([]);
    const [square] = drawing.groups[0].items as SvgItem[];
    const fill = square.type === 'shape' ? square.fill : null;
    expect(fill?.kind).toBe('pattern');
    if (fill?.kind !== 'pattern') return;
    // Twice as big, as the rectangle is drawn.
    expect(fill.tile.width).toBeCloseTo(40);
    expect(fill.tile.height).toBeCloseTo(40);
    expect(fill.art.x).toBeCloseTo(10);
    expect(fill.art.width).toBeCloseTo(20);
    expect(fill.angle).toBeCloseTo(30);
    expect(fill.color).toBe('#ff0000');
    expect(fill.items).toHaveLength(1);
  });

  it('a pattern in bounding-box units repeats a share of the shape', () => {
    const drawing = readSvg(`<svg width="200" height="100">
      <pattern id="p" width="0.25" height="0.5" patternContentUnits="objectBoundingBox">
        <rect width="0.1" height="0.2" fill="#00ff00"/>
      </pattern>
      <rect width="200" height="100" fill="url(#p)"/>
    </svg>`);
    const [square] = drawing.groups[0].items as SvgItem[];
    const fill = square.type === 'shape' ? square.fill : null;
    if (fill?.kind !== 'pattern') throw new Error('no pattern');
    expect(fill.tile).toEqual({ width: 50, height: 50 });
    expect(fill.art.width).toBeCloseTo(20);
    expect(fill.art.height).toBeCloseTo(20);
  });
});

describe('filters', () => {
  const only = (svg: string) => {
    const drawing = readSvg(svg);
    return { drawing, part: drawing.groups[0]?.items[0] };
  };

  it('reads a lone Gaussian blur', () => {
    const { drawing, part } = only(`<svg width="100" height="100">
      <filter id="soft"><feGaussianBlur stdDeviation="4"/></filter>
      <rect width="50" height="50" fill="#f00" filter="url(#soft)" transform="scale(2)"/>
    </svg>`);
    expect(drawing.skipped).toEqual([]);
    expect(part.filter).toEqual({ blur: 8, shadows: [] });
  });

  it('reads Figma’s drop and inner shadows, each its color and opacity', () => {
    const { drawing, part } = only(`<svg width="100" height="100">
      <filter id="f" x="0" y="0" width="1" height="1" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB">
        <feFlood flood-opacity="0" result="BackgroundImageFix"/>
        <feColorMatrix in="SourceAlpha" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 127 0" result="hardAlpha"/>
        <feOffset dy="4"/>
        <feGaussianBlur stdDeviation="2"/>
        <feComposite in2="hardAlpha" operator="out"/>
        <feColorMatrix type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0.25 0"/>
        <feBlend mode="normal" in2="BackgroundImageFix" result="effect1_dropShadow"/>
        <feBlend mode="normal" in="SourceGraphic" in2="effect1_dropShadow" result="shape"/>
        <feColorMatrix in="SourceAlpha" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 127 0" result="hardAlpha"/>
        <feOffset dx="-3"/>
        <feGaussianBlur stdDeviation="1"/>
        <feComposite in2="hardAlpha" operator="arithmetic" k2="-1" k3="1"/>
        <feColorMatrix type="matrix" values="0 0 0 0 1 0 0 0 0 0 0 0 0 0 0 0 0 0 0.5 0"/>
        <feBlend mode="normal" in2="shape" result="effect2_innerShadow"/>
      </filter>
      <g filter="url(#f)"><rect width="50" height="50" fill="#0f0"/></g>
    </svg>`);
    expect(drawing.skipped).toEqual([]);
    // A top-level group's filter is its layer's.
    expect(part.filter).toBeUndefined();
    expect(drawing.groups[0].filter?.shadows).toEqual([
      { inner: false, dx: 0, dy: 4, blur: 2, color: '#000000', opacity: 0.25 },
      { inner: true, dx: -3, dy: 0, blur: 1, color: '#ff0000', opacity: 0.5 },
    ]);
  });

  it('reads feDropShadow, the classic offset blur and CSS drop-shadow', () => {
    const drop = only(`<svg width="100" height="100">
      <filter id="d"><feDropShadow dx="3" dy="5" stdDeviation="2" flood-color="#00f" flood-opacity="0.5"/></filter>
      <rect width="50" height="50" filter="url(#d)"/>
    </svg>`);
    expect(drop.part.filter?.shadows).toEqual([
      { inner: false, dx: 3, dy: 5, blur: 2, color: '#0000ff', opacity: 0.5 },
    ]);
    const classic = only(`<svg width="100" height="100">
      <filter id="c">
        <feGaussianBlur in="SourceAlpha" stdDeviation="3"/>
        <feOffset dx="2" dy="2" result="offsetblur"/>
        <feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge>
      </filter>
      <rect width="50" height="50" filter="url(#c)"/>
    </svg>`);
    expect(classic.part.filter?.shadows).toEqual([
      { inner: false, dx: 2, dy: 2, blur: 3, color: '#000000', opacity: 1 },
    ]);
    const css = only(`<svg width="100" height="100">
      <rect width="50" height="50" style="filter: drop-shadow(4px 6px 8px rgba(0, 0, 0, 0.5))"/>
    </svg>`);
    expect(css.part.filter?.shadows).toEqual([
      { inner: false, dx: 4, dy: 6, blur: 4, color: '#000000', opacity: 0.5 },
    ]);
  });

  it('reads CSS color functions as one change of colors, in order', () => {
    const { drawing, part } = only(`<svg width="100" height="100">
      <rect width="50" height="50" style="filter: grayscale(100%) brightness(0.5) opacity(50%)"/>
    </svg>`);
    expect(drawing.skipped).toEqual([]);
    const colors = part.filter?.colors ?? [];
    // Red out: half of the gray's weights, no constant.
    expect(colors.slice(0, 4).map((n) => Math.round(n * 1e4) / 1e4)).toEqual([
      0.1063, 0.3576, 0.0361, 0,
    ]);
    expect(part.filter?.opacity).toBe(0.5);
    const turned = only(`<svg width="100" height="100">
      <rect width="50" height="50" style="filter: invert(1) contrast(2) hue-rotate(0.5turn)"/>
    </svg>`);
    const [r, g, b, k] = turned.part.filter?.colors ?? [];
    // Inverted then doubled about the middle: slope −2, +1.5; turned half way.
    expect(r + g + b).toBeCloseTo(-2, 3);
    expect(k).toBeCloseTo(1.5, 3);
  });

  it('reads color matrices worked in sRGB or in linear light, not both in one', () => {
    const srgb = only(`<svg width="100" height="100">
      <filter id="m" color-interpolation-filters="sRGB">
        <feColorMatrix type="saturate" values="0"/>
        <feColorMatrix type="matrix" values="1 0 0 0 0.1  0 1 0 0 0  0 0 1 0 0  0 0 0 1 0"/>
      </filter>
      <rect width="50" height="50" filter="url(#m)"/>
    </svg>`);
    expect(srgb.drawing.skipped).toEqual([]);
    const colors = srgb.part.filter?.colors ?? [];
    expect(colors.slice(0, 4).map((n) => Math.round(n * 1e3) / 1e3)).toEqual([
      0.213, 0.715, 0.072, 0.1,
    ]);
    const linear = only(`<svg width="100" height="100">
      <filter id="l"><feColorMatrix type="saturate" values="0"/></filter>
      <rect width="50" height="50" filter="url(#l)"/>
    </svg>`);
    expect(linear.drawing.skipped).toEqual([]);
    expect(linear.part.filter?.linearColors).toBe(true);
    expect(srgb.part.filter?.linearColors).toBeUndefined();
    const both = only(`<svg width="100" height="100">
      <filter id="b">
        <feColorMatrix type="saturate" values="0"/>
        <feColorMatrix type="saturate" values="0" color-interpolation-filters="sRGB"/>
      </filter>
      <rect width="50" height="50" filter="url(#b)"/>
    </svg>`);
    // Each in its space: steps a color table bakes.
    expect(both.drawing.skipped).toEqual([]);
    expect(both.part.filter?.colors).toBeUndefined();
    expect(both.part.filter?.recolor?.map((step) => step.linear)).toEqual([
      true,
      false,
    ]);
  });

  it('reads transfer functions as steps, each channel its own', () => {
    const { drawing, part } = only(`<svg width="100" height="100">
      <filter id="t" color-interpolation-filters="sRGB">
        <feComponentTransfer>
          <feFuncR type="table" tableValues="1 0"/>
          <feFuncG type="linear" slope="0.5" intercept="0.25"/>
          <feFuncB type="discrete" tableValues="0 1"/>
        </feComponentTransfer>
        <feGaussianBlur stdDeviation="2"/>
      </filter>
      <rect width="50" height="50" filter="url(#t)"/>
    </svg>`);
    expect(drawing.skipped).toEqual([]);
    expect(part.filter?.blur).toBe(2);
    const recolor = recolorFunction(part.filter?.recolor ?? []);
    const [r, g, b] = recolor(0.2, 0.6, 0.4);
    expect(r).toBeCloseTo(0.8);
    expect(g).toBeCloseTo(0.55);
    expect(b).toBe(0);
    expect(recolor(0.2, 0.6, 0.7)[2]).toBe(1);
    // A gamma in linear light (SVG's default), the same color back out.
    const gamma = only(`<svg width="100" height="100">
      <filter id="g"><feComponentTransfer>
        <feFuncR type="gamma" amplitude="1" exponent="1" offset="0"/>
      </feComponentTransfer></filter>
      <rect width="50" height="50" filter="url(#g)"/>
    </svg>`);
    expect(
      recolorFunction(gamma.part.filter?.recolor ?? [])(0.5, 0.5, 0.5)[0],
    ).toBeCloseTo(0.5, 5);
    // Alpha changed: not a layer's colors, the whole filter instead.
    const alpha = only(`<svg width="100" height="100">
      <filter id="a"><feComponentTransfer><feFuncA type="linear" slope="0.5"/></feComponentTransfer></filter>
      <rect width="50" height="50" filter="url(#a)"/>
    </svg>`);
    expect(alpha.part.filter?.svg?.markup).toContain('feFuncA');
  });

  it('writes a chain of color steps as an SVG filter that does what they do', () => {
    const { part } = only(`<svg width="100" height="100">
      <filter id="c">
        <feColorMatrix type="saturate" values="0.3"/>
        <feComponentTransfer color-interpolation-filters="sRGB">
          <feFuncR type="discrete" tableValues="0 0.4 1"/>
          <feFuncG type="gamma" amplitude="1.2" exponent="0.7" offset="-0.05"/>
          <feFuncB type="table" tableValues="0.1 0.9 0.2"/>
        </feComponentTransfer>
        <feComponentTransfer><feFuncG type="linear" slope="0.8" intercept="0.1"/></feComponentTransfer>
      </filter>
      <rect width="50" height="50" filter="url(#c)"/>
    </svg>`);
    const steps = part?.filter?.recolor ?? [];
    expect(steps).toHaveLength(3);
    const n = 17 ** 3;
    const source = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      source.set([(i % 17) / 16, (Math.floor(i / 17) % 17) / 16], i * 4);
      source[i * 4 + 2] = Math.floor(i / 289) / 16;
      source[i * 4 + 3] = 1;
    }
    const done = svgFilterFloats(source, n, 1, recolorMarkup(steps), {
      scale: 1,
    });
    if (!done) throw new Error('no filter');
    const recolor = recolorFunction(steps);
    let most = 0;
    for (let i = 0; i < n; i++) {
      const meant = recolor(
        source[i * 4],
        source[i * 4 + 1],
        source[i * 4 + 2],
      );
      for (let c = 0; c < 3; c++) {
        most = Math.max(most, Math.abs(done[i * 4 + c] - meant[c]));
      }
    }
    expect(most).toBeLessThan(1e-5);
  });

  it('reads a shadow’s spread and a fill of one color', () => {
    const { drawing } = only(`<svg width="100" height="100">
      <filter id="f" color-interpolation-filters="sRGB">
        <feFlood flood-opacity="0" result="BackgroundImageFix"/>
        <feColorMatrix in="SourceAlpha" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 127 0" result="hardAlpha"/>
        <feMorphology radius="3" operator="dilate" in="SourceAlpha" result="effect1_dropShadow"/>
        <feOffset dy="2"/>
        <feGaussianBlur stdDeviation="2"/>
        <feComposite in2="hardAlpha" operator="out"/>
        <feColorMatrix type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0.25 0"/>
        <feBlend mode="normal" in2="BackgroundImageFix" result="effect1_dropShadow"/>
        <feBlend mode="normal" in="SourceGraphic" in2="effect1_dropShadow" result="shape"/>
      </filter>
      <g filter="url(#f)"><rect width="50" height="50" fill="#0f0"/></g>
    </svg>`);
    expect(drawing.skipped).toEqual([]);
    expect(drawing.groups[0].filter?.shadows).toEqual([
      {
        inner: false,
        dx: 0,
        dy: 2,
        blur: 2,
        color: '#000000',
        opacity: 0.25,
        spread: 3,
      },
    ]);
    const fill = only(`<svg width="100" height="100">
      <filter id="p"><feFlood flood-color="#3366ff" flood-opacity="0.5" result="c"/><feComposite in="c" in2="SourceAlpha" operator="in"/></filter>
      <rect width="50" height="50" fill="#000" filter="url(#p)"/>
    </svg>`);
    expect(fill.drawing.skipped).toEqual([]);
    expect(fill.part.filter).toEqual({
      shadows: [],
      overlay: { color: '#3366ff', opacity: 0.5 },
    });
  });

  it('keeps a filter that does more than layers can whole, for an SVG filter', () => {
    const { drawing, part } = only(`<svg width="100" height="100">
      <style>.lit { lighting-color: #ffcc00 }</style>
      <filter id="t"><feTurbulence baseFrequency="0.05"/><feDiffuseLighting class="lit"><feDistantLight elevation="45"/></feDiffuseLighting></filter>
      <g transform="translate(10 20) scale(2)"><rect width="20" height="20" filter="url(#t)"/></g>
    </svg>`);
    expect(drawing.skipped).toEqual([]);
    expect(part.filter?.svg).toMatchObject({
      unit: 2,
      originX: -5,
      originY: -10,
    });
    // What the style sheet gives it, written in.
    expect(part.filter?.svg?.markup).toContain('lighting-color="#ffcc00"');
    expect(part.filter?.svg?.markup).toContain(
      '<feDistantLight elevation="45"/>',
    );
    // Turned, it can't say where its lights are.
    const turned = only(`<svg width="100" height="100">
      <filter id="t"><feTurbulence baseFrequency="0.05"/></filter>
      <rect width="50" height="50" transform="rotate(30)" filter="url(#t)"/>
    </svg>`);
    expect(turned.drawing.skipped).toEqual([
      'filter effects other than blurs, shadows and color changes',
    ]);
  });
});

describe('a drawing that uses itself over and over', () => {
  /**
   * `levels` groups, each drawing the one before it ten times with `<use>`:
   * a few hundred bytes that ask for 10^levels shapes (RT-78).
   */
  const fanOut = (levels: number) => {
    const defs = ['<rect id="g0" width="1" height="1"/>'];
    for (let level = 1; level <= levels; level++) {
      const uses = Array.from(
        { length: 10 },
        () => `<use href="#g${level - 1}"/>`,
      ).join('');
      defs.push(`<g id="g${level}">${uses}</g>`);
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><defs>${defs.join('')}</defs><use href="#g${levels}"/></svg>`;
  };

  it('stops at its budget and says what it left out', () => {
    const start = performance.now();
    const drawing = readSvg(fanOut(10), { maxItems: 400 });
    expect(performance.now() - start).toBeLessThan(2000);
    expect(drawing.groups.flatMap((group) => group.items)).toHaveLength(400);
    expect(drawing.skipped.length).toBeGreaterThan(0);
  });

  it('reads no more than the 30,000 shapes a drawing may hold', {
    timeout: 300_000,
  }, () => {
    // Read once each, as long as a drawing of that many takes (`a drawing
    // of Illustrator's 30,000 layers`), not the ten billion it asks for.
    const drawing = readSvg(fanOut(10));
    expect(
      drawing.groups.flatMap((group) => group.items).length,
    ).toBeLessThanOrEqual(MAX_SVG_ITEMS);
    expect(drawing.skipped.length).toBeGreaterThan(0);
  });
});

describe('a drawing of Illustrator’s 30,000 layers', () => {
  /** `n` shapes, rectangles and paths, fifty to a group. */
  const shapes = (n: number) => {
    const parts: string[] = [];
    for (let g = 0; g < n / 50; g++) {
      parts.push(`<g id="g${g}">`);
      for (let i = 0; i < 50; i++) {
        const k = g * 50 + i;
        const x = (k % 200) * 5;
        const y = (Math.floor(k / 200) % 150) * 5;
        parts.push(
          k % 2
            ? `<rect x="${x}" y="${y}" width="4" height="4" fill="#f00"/>`
            : `<path d="M${x} ${y}l4 0l-2 4z" fill="#f80"/>`,
        );
      }
      parts.push('</g>');
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="750">${parts.join('')}</svg>`;
  };
  it('comes in whole, in time that grows as the shapes do', {
    timeout: 300_000,
  }, async () => {
    expect(MAX_SVG_ITEMS).toBeGreaterThanOrEqual(30_000);
    const large = shapes(30_000);
    const drawing = readSvg(large);
    expect(drawing.groups.flatMap((group) => group.items)).toHaveLength(30_000);
    expect(drawing.skipped).toEqual([]);
    const small = shapes(3_000);
    // Ten times the shapes: about ten times as long, never a hundred.
    expect(await fastestOf(() => readSvg(large))).toBeLessThan(
      tenfoldBound(await fastestOf(() => readSvg(small))),
    );
  });
});
