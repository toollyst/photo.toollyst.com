import {
  boxToImage,
  type FormValues,
  type PathData,
  type Placement,
  readSvg,
  type TextOutline,
} from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  BOARD_TOOL,
  convertTextToPath,
  editPathPoints,
  extendPath,
  fontForFamily,
  importSvgLayers,
  joinPaths,
  type PhotoDocument,
  pathStepOf,
  putTextOnPath,
  settle,
  textStepProps,
} from '../../src';
import { EMPTY, layered } from '../fixtures';

const FRAME = { width: 1000, height: 500 };

/** An element on a layer of its own: the photo after and its step's id. */
const add = (photo: PhotoDocument, toolId: string, values: FormValues) =>
  layered(photo, toolId, { values });

const LINE: PathData = [
  {
    closed: false,
    points: [
      { x: 0, y: 0 },
      { x: 1, y: 1 },
    ],
  },
];

const BOX: Placement = { x: 0.1, y: 0.1, width: 0.2, height: 0.4, rotation: 0 };

describe('convertTextToPath', () => {
  const square = (x: number): PathData[number] => ({
    closed: true,
    points: [
      { x, y: -20 },
      { x: x + 20, y: -20 },
      { x: x + 20, y: 0 },
      { x, y: 0 },
    ],
  });
  const outline: TextOutline = {
    cx: 500,
    cy: 250,
    angle: Math.PI / 2,
    px: 50,
    path: [square(-40), square(0)],
    background: { x: -60, y: -40, width: 120, height: 60, radius: 12.5 },
  };

  it('puts the letters in a path layer where the text was, in its color and turn', () => {
    const { photo, id } = add(EMPTY, 'layer:text', {
      text: 'Hi',
      color: '#ff0000',
      outline: '#0000ff',
      outlineWidth: 10,
      background: '#00ff00',
      opacity: 70,
      blend: 'multiply',
    });
    expect(textStepProps(photo, id)).toMatchObject({ text: 'Hi' });
    const edit = convertTextToPath(photo, id, outline, FRAME);
    expect(edit?.label).toBe('Convert text to shapes');
    if (!edit) return;
    const after = settle(photo, edit);
    expect(after.steps.map((step) => step.toolId)).toEqual([
      BOARD_TOOL,
      'layer:shape',
      'layer:path',
    ]);
    const path = after.steps[2];
    expect(path.id).toBe(edit.result);
    expect(path.groupId).toBe(photo.steps[1].groupId);
    expect(path.values).toMatchObject({
      fill: '#ff0000',
      fillRule: 'nonzero',
      stroke: '#0000ff',
      // 10% of 50 px, as a share of the 500 px short side.
      strokeWidth: 1,
      opacity: 70,
      blend: 'multiply',
    });
    // The letters' box, turned with the text around its middle.
    const placement = path.values.placement as Placement;
    expect(placement.rotation).toBe(90);
    expect(placement.width * FRAME.width).toBeCloseTo(60, 6);
    expect(placement.height * FRAME.height).toBeCloseTo(20, 6);
    // The local box's middle (−10, −10) turned a quarter: (10, −10) from the centre.
    expect((placement.x + placement.width / 2) * FRAME.width).toBeCloseTo(
      510,
      6,
    );
    expect((placement.y + placement.height / 2) * FRAME.height).toBeCloseTo(
      240,
      6,
    );
    expect(after.steps[1].values).toMatchObject({
      shape: 'rect',
      fill: '#00ff00',
      radius: (12.5 / 60) * 100,
    });
  });

  it('keeps the text’s live effects live on its path', () => {
    const effects = [{ type: 'roughen', size: 2, detail: 10 }];
    const { photo, id } = add(EMPTY, 'layer:text', { text: 'Hi', effects });
    const edit = convertTextToPath(photo, id, outline, FRAME);
    if (!edit) throw new Error('no edit');
    const path = settle(photo, edit).steps.find(
      (step) => step.id === edit.result,
    );
    expect(path?.values.effects).toMatchObject(effects);
  });

  it('makes a path for each color of text in more than one', () => {
    const { photo, id } = add(EMPTY, 'layer:text', {
      text: 'Hi',
      color: '#ff0000',
    });
    const edit = convertTextToPath(
      photo,
      id,
      {
        ...outline,
        background: null,
        parts: [
          { path: [square(-40)], color: '#ff0000' },
          { path: [square(0)], color: '#0000ff' },
        ],
      },
      FRAME,
    );
    if (!edit) throw new Error('no edit');
    const after = settle(photo, edit);
    const paths = after.steps.filter((step) => step.toolId === 'layer:path');
    expect(paths.map((step) => step.values.fill)).toEqual([
      '#ff0000',
      '#0000ff',
    ]);
    // Each placed by its own letters: one 20 px square each.
    expect(
      (paths[1].values.placement as Placement).height * FRAME.height,
    ).toBeCloseTo(20, 6);
    expect(edit.result).toBe(paths[1].id);
  });

  it('works only on text', () => {
    const { photo, id } = add(EMPTY, 'layer:shape', {});
    expect(convertTextToPath(photo, id, outline, FRAME)).toBeNull();
  });

  it('bends the box behind warped text into a path of its own', () => {
    const { photo, id } = add(EMPTY, 'layer:text', {
      text: 'Hi',
      background: '#00ff00',
    });
    const box = [square(-60)];
    const edit = convertTextToPath(
      photo,
      id,
      { ...outline, background: null, backgroundPath: box },
      FRAME,
    );
    if (!edit) throw new Error('no edit');
    const after = settle(photo, edit);
    expect(after.steps.map((step) => step.toolId)).toEqual([
      BOARD_TOOL,
      'layer:path',
      'layer:path',
    ]);
    expect(after.steps[1].values).toMatchObject({ fill: '#00ff00' });
  });
});

describe('putTextOnPath', () => {
  it('sets the text along the path, in its box, and takes the path in', () => {
    const text = add(EMPTY, 'layer:text', { text: 'Around', size: 6 });
    const path = add(text.photo, 'layer:path', { path: LINE, placement: BOX });
    const edit = putTextOnPath(path.photo, text.id, path.id, FRAME);
    if (!edit) throw new Error('no edit');
    expect(edit.label).toBe('Put text on path');
    expect(edit.result).toBe(text.id);
    const after = settle(path.photo, edit);
    expect(after.steps.some((step) => step.id === path.id)).toBe(false);
    const props = textStepProps(after, text.id);
    expect(props).toMatchObject({
      text: 'Around',
      size: 6,
      position: 'free',
      placement: BOX,
      path: LINE,
    });
    // The path's own layer, empty now, goes with it.
    expect(
      after.steps.filter((step) => step.toolId === BOARD_TOOL),
    ).toHaveLength(1);
  });

  it('takes a shape’s outline too, and leaves locked paths and non-text alone', () => {
    const text = add(EMPTY, 'layer:text', { text: 'Round' });
    const circle = add(text.photo, 'layer:shape', {
      shape: 'ellipse',
      placement: BOX,
    });
    const edit = putTextOnPath(circle.photo, text.id, circle.id, FRAME);
    if (!edit) throw new Error('no edit');
    const props = textStepProps(settle(circle.photo, edit), text.id);
    expect((props?.path as PathData | undefined)?.[0].closed).toBe(true);
    expect(putTextOnPath(circle.photo, circle.id, text.id, FRAME)).toBeNull();
    const locked = {
      ...circle.photo,
      steps: circle.photo.steps.map((step) =>
        step.id === circle.id ? { ...step, locked: true } : step,
      ),
    };
    expect(putTextOnPath(locked, text.id, circle.id, FRAME)).toBeNull();
  });
});

describe('editing a path layer’s points', () => {
  const { photo, id } = add(EMPTY, 'layer:path', {
    path: LINE,
    placement: BOX,
  });

  it('adds, cuts, reverses and closes as one undo each', () => {
    const added = editPathPoints(photo, id, {
      action: 'add_point',
      subpath: 0,
      segment: 0,
      t: 0.5,
    });
    expect(added?.label).toBe('Add point');
    const withPoint = settle(photo, added as never);
    expect(pathStepOf(withPoint, id)?.path[0].points).toEqual([
      { x: 0, y: 0 },
      { x: 0.5, y: 0.5 },
      { x: 1, y: 1 },
    ]);
    const cut = settle(
      withPoint,
      editPathPoints(withPoint, id, {
        action: 'cut',
        subpath: 0,
        point: 1,
      }) as never,
    );
    expect(pathStepOf(cut, id)?.path).toHaveLength(2);
    const closed = editPathPoints(withPoint, id, {
      action: 'close',
      subpath: 0,
    });
    expect(closed?.label).toBe('Close path');
    expect(
      editPathPoints(photo, id, {
        action: 'delete_point',
        subpath: 0,
        point: 0,
      }),
    ).toBeNull();
    expect(
      editPathPoints(photo, 'nope', { action: 'reverse', subpath: null }),
    ).toBeNull();
  });

  it('makes a point smooth or a corner, as the anchor point tool does', () => {
    const withPoint = settle(
      photo,
      editPathPoints(photo, id, {
        action: 'add_point',
        subpath: 0,
        segment: 0,
        t: 0.5,
      }) as never,
    );
    const smooth = editPathPoints(withPoint, id, {
      action: 'smooth',
      subpath: 0,
      point: 1,
    });
    expect(smooth?.label).toBe('Smooth point');
    const point = pathStepOf(settle(withPoint, smooth as never), id)?.path[0]
      .points[1];
    expect(point?.in).toBeTruthy();
    expect(point?.out).toBeTruthy();
    expect(
      editPathPoints(withPoint, id, { action: 'corner', subpath: 0, point: 1 }),
    ).toBeNull();
  });

  it('carries the path on from an end, growing its box around the new points', () => {
    // The line's end is at the box's bottom right: (0.3, 0.5) of the picture.
    const edit = extendPath(
      photo,
      id,
      {
        subpath: 0,
        end: 'end',
        points: [
          { x: 0.3, y: 0.5 },
          { x: 0.6, y: 0.5 },
        ],
      },
      FRAME,
    );
    expect(edit?.label).toBe('Continue path');
    const after = settle(photo, edit as never);
    const found = pathStepOf(after, id);
    expect(found?.path[0].points).toHaveLength(3);
    expect(found?.placement.x).toBeCloseTo(0.1, 6);
    expect(found?.placement.width).toBeCloseTo(0.5, 6);
    const last = found?.path[0].points[2];
    const at = boxToImage(last as never, found?.placement as Placement, FRAME);
    expect(at.x).toBeCloseTo(0.6, 6);
    expect(at.y).toBeCloseTo(0.5, 6);
  });

  it('joins two path layers into one, the second leaving with its layer', () => {
    const second = add(photo, 'layer:path', {
      path: LINE,
      placement: { x: 0.5, y: 0.5, width: 0.2, height: 0.2, rotation: 0 },
    });
    const edit = joinPaths(
      second.photo,
      { stepId: id, subpath: 0, end: 'end' },
      { stepId: second.id, subpath: 0, end: 'start' },
      FRAME,
    );
    expect(edit?.label).toBe('Join paths');
    const after = settle(second.photo, edit as never);
    expect(after.steps.map((step) => step.toolId)).toEqual([
      BOARD_TOOL,
      'layer:path',
    ]);
    const joined = pathStepOf(after, id);
    expect(joined?.path).toHaveLength(1);
    expect(joined?.path[0].points).toHaveLength(4);
    const end = boxToImage(
      joined?.path[0].points[3] as never,
      joined?.placement as Placement,
      FRAME,
    );
    expect(end.x).toBeCloseTo(0.7, 6);
    expect(end.y).toBeCloseTo(0.7, 6);
  });
});

describe('importSvgLayers', () => {
  const drawing = readSvg(`<svg width="200" height="100">
    <rect x="0" y="0" width="200" height="100" fill="#ffffff"/>
    <g id="Badge" opacity="0.5">
      <circle cx="50" cy="50" r="40" fill="#ff0000" stroke="#000" stroke-width="5"/>
      <path d="M 100 10 L 190 10 L 190 90 Z" fill="#00ff00" fill-opacity="0.5"/>
      <text x="100" y="60" font-family="Lobster" font-size="20" text-anchor="middle">Sale</text>
      <image x="0" y="0" width="20" height="20" href="data:image/png;base64,AAAA"/>
      <image x="0" y="0" width="20" height="20" href="data:image/png;base64,BBBB"/>
    </g>
  </svg>`);

  it('makes a layer of each group, fitted into the picture', () => {
    const edit = importSvgLayers(EMPTY, drawing, {
      frame: FRAME,
      name: 'logo',
      assets: { 'data:image/png;base64,AAAA': 'asset-1' },
    });
    expect(edit?.label).toBe('Import logo');
    if (!edit) return;
    const after = settle(EMPTY, edit);
    expect(edit.result.layerIds).toHaveLength(2);
    expect(Object.values(after.groups).map((group) => group.name)).toEqual([
      'logo 1',
      'Badge',
    ]);
    expect(after.steps.map((step) => step.toolId)).toEqual([
      BOARD_TOOL,
      'layer:shape',
      BOARD_TOOL,
      'layer:shape',
      'layer:path',
      'layer:text',
      // The picture without an asset is left out.
      'layer:bitmap',
    ]);
    // 200 × 100 into 1000 × 500: five times as big, and it fills the frame.
    expect(after.steps[1].values.placement).toEqual({
      x: 0,
      y: 0,
      width: 1,
      height: 1,
      rotation: 0,
    });
    expect(after.steps[2].values).toEqual({ opacity: 50 });
    expect(after.steps[3].values).toMatchObject({
      shape: 'ellipse',
      fill: '#ff0000',
      stroke: '#000000',
      // 5 px × 5 of a 500 px short side.
      strokeWidth: 5,
    });
    expect(after.steps[4].values).toMatchObject({
      fill: '#00ff00',
      opacity: 50,
    });
    expect(after.steps[5].values).toMatchObject({
      text: 'Sale',
      font: 'g:Lobster',
      align: 'center',
      size: 20,
      position: 'free',
      fit: 'wrap',
    });
    expect(after.steps[6].values).toMatchObject({ asset: 'asset-1' });
    expect(after.selection).toEqual({
      kind: 'group',
      groupId: edit.result.layerIds[1],
    });
  });

  it('keeps every color of a gradient', () => {
    const sky = readSvg(`<svg width="200" height="100">
      <linearGradient id="sky" x2="0" y2="1">
        <stop offset="0" stop-color="#1e3a8a"/>
        <stop offset="0.5" stop-color="#f97316"/>
        <stop offset="1" stop-color="#fde68a"/>
      </linearGradient>
      <rect width="200" height="100" fill="url(#sky)"/>
    </svg>`);
    expect(sky.skipped).toEqual([]);
    const edit = importSvgLayers(EMPTY, sky, { frame: FRAME, name: 'sky' });
    if (!edit) throw new Error('nothing came in');
    const after = settle(EMPTY, edit);
    expect(after.steps.at(-1)?.values).toMatchObject({
      shape: 'rect',
      fillStyle: 'gradient',
      fill: '#1e3a8a',
      fillEnd: '#fde68a',
      fillStops: [{ at: 50, color: '#f97316' }],
      fillAngle: 90,
    });
  });

  it('keeps an outline’s ends, corners and dashes', () => {
    const lines = readSvg(`<svg width="200" height="100">
      <path d="M10 10 L190 90" stroke="#000" stroke-width="4" stroke-dasharray="10 5 2"/>
      <rect x="20" y="20" width="60" height="40" fill="none" stroke="#000" stroke-linecap="round" stroke-linejoin="bevel"/>
    </svg>`);
    const edit = importSvgLayers(EMPTY, lines, { frame: FRAME, name: 'lines' });
    if (!edit) throw new Error('nothing came in');
    const [path, rect] = settle(EMPTY, edit).steps.filter(
      (step) => step.toolId !== BOARD_TOOL,
    );
    // SVG's own: flat ends, sharp corners up to 4; an odd list repeats.
    expect(path?.values).toMatchObject({
      cap: 'butt',
      join: 'miter',
      miterLimit: 4,
      dash: 'custom',
      // In % of the shorter side (100 → 500 pixels: ×5, then of 500).
      dash1: 10,
      gap1: 5,
      dash2: 2,
      gap2: 10,
      dash3: 5,
      gap3: 2,
    });
    expect(rect?.values).toMatchObject({
      cap: 'round',
      join: 'bevel',
      dash: 'solid',
    });
  });

  it('keeps clip paths as vector masks, and radial gradients as radial fills', () => {
    const clipped = readSvg(`<svg width="200" height="100">
      <defs>
        <clipPath id="left"><rect x="0" y="0" width="100" height="100"/></clipPath>
        <radialGradient id="glow"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#000"/></radialGradient>
      </defs>
      <g id="Clipped" clip-path="url(#left)">
        <circle cx="100" cy="50" r="50" fill="url(#glow)" clip-path="url(#left)"/>
      </g>
    </svg>`);
    expect(clipped.skipped).toEqual([]);
    const edit = importSvgLayers(EMPTY, clipped, {
      frame: FRAME,
      name: 'logo',
    });
    if (!edit) throw new Error('nothing came in');
    const after = settle(EMPTY, edit);
    // The left half of the drawing is the left half of the picture, in its 0–1 units.
    const mask = {
      mask: 'path',
      maskFeather: 0,
      maskPath: [
        {
          closed: true,
          points: [
            { x: 0, y: 0 },
            { x: 0.5, y: 0 },
            { x: 0.5, y: 1 },
            { x: 0, y: 1 },
          ],
        },
      ],
    };
    expect(after.steps[0].values).toEqual({ opacity: 100, ...mask });
    expect(after.steps[1].values).toMatchObject({
      shape: 'ellipse',
      fillStyle: 'radial',
      fill: '#ffffff',
      fillEnd: '#000000',
      ...mask,
    });
  });

  it('maps font families to fonts the editor has', () => {
    expect(fontForFamily("'Playfair Display', serif")).toBe(
      'g:Playfair Display',
    );
    expect(fontForFamily('Georgia, serif')).toBe('serif');
    expect(fontForFamily('Menlo, monospace')).toBe('mono');
    expect(fontForFamily('Helvetica')).toBe('sans');
  });
});

describe('importSvgLayers: masks and patterns', () => {
  it('makes a mask a hidden layer that clips the masked layer by its brightness', () => {
    const drawing = readSvg(`<svg width="100" height="100">
      <mask id="m"><rect width="100" height="50" fill="white"/></mask>
      <rect width="100" height="100" fill="#ff0000" mask="url(#m)"/>
    </svg>`);
    const edit = importSvgLayers(EMPTY, drawing, {
      frame: { width: 100, height: 100 },
      name: 'masked',
    });
    if (!edit) throw new Error('nothing came in');
    const after = settle(EMPTY, edit);
    const mask = Object.values(after.groups).find(
      (group) => group.name === 'Mask',
    );
    expect(mask?.enabled).toBe(false);
    const masked = after.steps.find(
      (step) => step.toolId === BOARD_TOOL && step.values.mask === 'layer',
    );
    expect(masked?.values).toMatchObject({
      maskLayer: mask?.id,
      maskLuminance: true,
    });
    // The rectangle is on the masked layer, inside the drawing's layer.
    expect(
      after.steps.find(
        (step) =>
          step.toolId === 'layer:shape' && step.values.fill === '#ff0000',
      )?.groupId,
    ).toBe(masked?.groupId);
    expect(edit.result.layerIds).toHaveLength(1);
  });

  it('makes a pattern a hidden layer its fills repeat, spaced as its tiles', () => {
    const drawing = readSvg(`<svg width="200" height="100">
      <pattern id="dots" width="20" height="20" patternUnits="userSpaceOnUse">
        <circle cx="10" cy="10" r="5" fill="#ff0000"/>
      </pattern>
      <rect width="100" height="100" fill="url(#dots)"/>
      <rect x="100" width="100" height="100" fill="url(#dots)"/>
    </svg>`);
    const edit = importSvgLayers(EMPTY, drawing, {
      frame: { width: 400, height: 200 },
      name: 'dots',
    });
    if (!edit) throw new Error('nothing came in');
    const after = settle(EMPTY, edit);
    const swatches = Object.values(after.groups).filter((group) =>
      group.name.startsWith('Pattern'),
    );
    // One pattern, one swatch, however many use it.
    expect(swatches).toHaveLength(1);
    expect(swatches[0].enabled).toBe(false);
    const filled = after.steps.filter(
      (step) => step.values.fillPattern === 'art',
    );
    expect(filled).toHaveLength(2);
    expect(filled[0].values).toMatchObject({
      fillStyle: 'pattern',
      fillPatternArt: swatches[0].id,
      fillPatternTile: 'grid',
      // A 10 px dot every 20 px: as much space as dot.
      fillPatternGapX: 100,
      fillPatternGapY: 100,
      // 10 px twice as big, of a 200 px short side.
      fillPatternSize: 10,
    });
  });

  it('makes a filter’s shadow its layer’s style, and its blur a blur on the layer', () => {
    const drawing = readSvg(`<svg width="100" height="100">
      <filter id="d"><feDropShadow dx="0" dy="4" stdDeviation="2" flood-color="#000" flood-opacity="0.25"/></filter>
      <filter id="b"><feGaussianBlur stdDeviation="3"/></filter>
      <rect width="50" height="50" fill="#ff0000" filter="url(#d)"/>
      <rect x="50" width="50" height="50" fill="#0000ff" filter="url(#b)"/>
    </svg>`);
    const edit = importSvgLayers(EMPTY, drawing, {
      frame: { width: 200, height: 200 },
      name: 'shadows',
    });
    if (!edit) throw new Error('nothing came in');
    const after = settle(EMPTY, edit);
    const styled = after.steps.find((step) => step.values.styleShadow === true);
    expect(styled?.toolId).toBe(BOARD_TOOL);
    expect(styled?.values).toMatchObject({
      styleShadowColor: '#000000',
      styleShadowOpacity: 25,
      // Falling down: lit from above.
      styleShadowAngle: 90,
      // 4 px twice as big, of a 200 px side.
      styleShadowDistance: 4,
      styleShadowSize: 4,
      styleShadowBlend: 'source-over',
    });
    const blur = after.steps.find((step) => step.toolId === 'layer:blur');
    expect(blur?.values).toEqual({ method: 'gaussian', radius: 3 });
    const blue = after.steps.find((step) => step.values.fill === '#0000ff');
    expect(blur?.groupId).toBe(blue?.groupId);
  });

  it('puts a filter with lighting or noise whole on the layer as an SVG filter', () => {
    const drawing = readSvg(`<svg width="100" height="100">
      <filter id="r"><feTurbulence baseFrequency="0.1" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="8"/></filter>
      <rect x="10" y="10" width="50" height="50" fill="#ff0000" filter="url(#r)"/>
    </svg>`);
    expect(drawing.skipped).toEqual([]);
    const edit = importSvgLayers(EMPTY, drawing, {
      frame: { width: 200, height: 200 },
      name: 'rough',
    });
    if (!edit) throw new Error('nothing came in');
    const after = settle(EMPTY, edit);
    const svg = after.steps.find((step) => step.toolId === 'layer:svg-filter');
    const red = after.steps.find((step) => step.values.fill === '#ff0000');
    expect(svg?.groupId).toBe(red?.groupId);
    // A unit of the drawing is two pixels of the picture.
    expect(svg?.values).toMatchObject({ unit: 2, originX: 0, originY: 0 });
    expect(String(svg?.values.filter)).toContain('feDisplacementMap');
  });

  it('makes a filter’s color change a Channel mixer on the layer, its opacity the layer’s', () => {
    const drawing = readSvg(`<svg width="100" height="100">
      <rect width="50" height="50" fill="#ff0000" style="filter: invert(1) opacity(0.5)"/>
    </svg>`);
    const edit = importSvgLayers(EMPTY, drawing, {
      frame: { width: 200, height: 200 },
      name: 'colors',
    });
    if (!edit) throw new Error('nothing came in');
    const after = settle(EMPTY, edit);
    const mixer = after.steps.find(
      (step) => step.toolId === 'layer:channel-mixer',
    );
    expect(mixer?.values).toMatchObject({
      redRed: -100,
      redGreen: 0,
      redConstant: 100,
      blueBlue: -100,
    });
    const red = after.steps.find((step) => step.values.fill === '#ff0000');
    expect(mixer?.groupId).toBe(red?.groupId);
    const board = after.steps.find(
      (step) => step.toolId === BOARD_TOOL && step.groupId === red?.groupId,
    );
    expect(board?.values.opacity).toBe(50);
    // Over what is on the layer.
    expect(after.steps.indexOf(mixer as never)).toBeGreaterThan(
      after.steps.indexOf(red as never),
    );
  });

  it('keeps a color matrix worked in linear light a mixer in linear light', () => {
    const at = (svg: string) => {
      const edit = importSvgLayers(EMPTY, readSvg(svg), {
        frame: { width: 200, height: 200 },
        name: 'colors',
      });
      if (!edit) throw new Error('nothing came in');
      return settle(EMPTY, edit).steps.find(
        (step) => step.toolId === 'layer:channel-mixer',
      )?.values;
    };
    const linear = at(`<svg width="100" height="100">
      <filter id="g"><feColorMatrix type="saturate" values="0"/></filter>
      <rect width="50" height="50" fill="#ff0000" filter="url(#g)"/>
    </svg>`);
    expect(linear).toMatchObject({
      linear: true,
      redRed: 21.3,
      redGreen: 71.5,
    });
    const srgb = at(`<svg width="100" height="100">
      <rect width="50" height="50" fill="#ff0000" style="filter: grayscale(1)"/>
    </svg>`);
    expect(srgb?.linear).toBeUndefined();
  });

  it('keeps transfer functions an SVG filter, a spread into the shadow, one color into an overlay', () => {
    const drawing = readSvg(`<svg width="100" height="100">
      <filter id="t" color-interpolation-filters="sRGB"><feComponentTransfer>
        <feFuncR type="table" tableValues="1 0"/><feFuncG type="table" tableValues="1 0"/><feFuncB type="table" tableValues="1 0"/>
      </feComponentTransfer></filter>
      <filter id="s"><feMorphology radius="2" operator="dilate" in="SourceAlpha"/><feGaussianBlur stdDeviation="1"/><feOffset dy="2"/><feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter>
      <filter id="o"><feFlood flood-color="#00ff00" result="c"/><feComposite in="c" in2="SourceAlpha" operator="in"/></filter>
      <rect width="50" height="50" fill="#ff0000" filter="url(#t)"/>
      <rect x="50" width="50" height="50" fill="#0000ff" filter="url(#s)"/>
      <rect y="50" width="50" height="50" fill="#000000" filter="url(#o)"/>
    </svg>`);
    const edit = importSvgLayers(EMPTY, drawing, {
      frame: { width: 200, height: 200 },
      name: 'filters',
    });
    if (!edit) throw new Error('nothing came in');
    const after = settle(EMPTY, edit);
    // Worked out pixel by pixel, never through a table (a discrete step
    // stays crisp, a gamma exact; the user's decision, 2026-10-23).
    expect(after.steps.some((step) => step.toolId === 'layer:lut')).toBe(false);
    const colors = after.steps.find(
      (step) => step.toolId === 'layer:svg-filter',
    );
    expect(colors?.values).toMatchObject({ unit: 1, originX: 0, originY: 0 });
    const markup = String(colors?.values.filter);
    expect(markup).toContain('color-interpolation-filters="sRGB"');
    expect(markup).toContain('<feFuncR type="table" tableValues="1 0"/>');
    const red = after.steps.find((step) => step.values.fill === '#ff0000');
    expect(colors?.groupId).toBe(red?.groupId);
    const shadow = after.steps.find((step) => step.values.styleShadow === true);
    // Grown 2 px, then fading over 2 more, twice as big: 4 % of 200 px, half solid.
    expect(shadow?.values).toMatchObject({
      styleShadowSize: 4,
      styleShadowSpread: 50,
    });
    const overlay = after.steps.find(
      (step) => step.values.styleOverlay === true,
    );
    expect(overlay?.values).toMatchObject({
      styleOverlayColor: '#00ff00',
      styleOverlayOpacity: 100,
    });
  });
});
