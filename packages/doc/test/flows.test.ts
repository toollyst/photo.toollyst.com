import {
  type AreaJob,
  combinePaths,
  type Paper,
  type TextOutline,
} from '@photo/engine';
import paper from 'paper/dist/paper-core.js';
import { describe, expect, it } from 'vitest';

import {
  areaRetouchFlow,
  type BakePlan,
  BITMAP_TOOL,
  bakeFlow,
  combineFlow,
  copyFlow,
  eraseFlow,
  type Flow,
  fillFlow,
  isFlowProblem,
  maskFlow,
  type PhotoDocument,
  type PhotoPorts,
  patternFlow,
  selectArea,
  selectionPathFlow,
  strokeBand,
  strokeSelectionFlow,
  toPathFlow,
} from '../src';
import { after, EMPTY, layered, levelsAt, tools } from './fixtures';

const FRAME = { width: 1000, height: 500 };

/** Ports as a window gives them, writing down what they were asked. */
function portsFor(): PhotoPorts & { asked: string[] } {
  const asked: string[] = [];
  return {
    asked,
    frame: FRAME,
    lineSet: async () => null,
    skyPicture: async () => ({
      size: { width: 10, height: 10 },
      lines: [1],
    }),
    blemishes: async () => [],
    dust: async () => [],
    openEyes: async ({ own }) => ({ pixels: own, edge: 0 }),
    combine: async (op, outlines) => {
      asked.push(`combine ${op}`);
      return combinePaths(paper as unknown as Paper, op, outlines);
    },
    paper: async () => {
      asked.push('paper');
      return paper as unknown as Paper;
    },
    outlineText: async (props): Promise<TextOutline> => {
      asked.push(`letters ${String(props.text)}`);
      return {
        cx: 500,
        cy: 250,
        angle: 0,
        px: 40,
        background: null,
        path: [
          {
            closed: true,
            points: [
              { x: 480, y: 230 },
              { x: 520, y: 230 },
              { x: 520, y: 270 },
            ],
          },
        ],
      };
    },
    answer: async ({ ask }) => {
      throw new Error(`Not asked here: ${ask.kind}.`);
    },
    bake: async (plan: BakePlan) => {
      asked.push(`bake ${plan.draw.length}`);
      return {
        assetId: `asset-${asked.length}`,
        placement: { x: 0.1, y: 0.1, width: 0.5, height: 0.5, rotation: 0 },
        plan,
      };
    },
    effects: async (plan: BakePlan, of: string) => {
      asked.push(`effects ${of}`);
      return [
        {
          effect: 'styleShadow' as const,
          place: 'under' as const,
          opacity: 60,
          blend: 'multiply',
          baked: {
            assetId: 'asset-shadow',
            placement: { x: 0.1, y: 0.1, width: 0.5, height: 0.5, rotation: 0 },
            plan,
          },
        },
      ];
    },
    areaOutline: async (_job: AreaJob) => {
      asked.push('outline');
      return [
        {
          closed: true,
          points: [
            { x: 0.25, y: 0.25 },
            { x: 0.75, y: 0.25 },
            { x: 0.75, y: 0.75 },
            { x: 0.25, y: 0.75 },
          ],
        },
      ];
    },
    maskAsset: async (_job: AreaJob) => {
      asked.push('mask');
      return { assetId: `mask-${asked.length}` };
    },
    areaShare: async (_job: AreaJob) => {
      asked.push('share');
      return 0.25;
    },
    areaBounds: async (_job: AreaJob) => {
      asked.push('bounds');
      return { x: 0.25, y: 0.25, width: 0.5, height: 0.5 };
    },
    faces: async () => {
      asked.push('faces');
      return [];
    },
    bodies: async () => {
      asked.push('bodies');
      return [];
    },
    people: async () => {
      asked.push('people');
      return [];
    },
    trace: async () => {
      asked.push('trace');
      return { preset: 'logo' as const, width: 10, height: 5, shapes: [] };
    },
    pixels: async () => {
      asked.push('pixels');
      return { width: 1, height: 1, data: new Uint8ClampedArray(4) };
    },
    measure: async () => {
      asked.push('measure');
      return { width: 1, height: 1, data: new Uint8ClampedArray(4) };
    },
    findSource: async ({ stroke, place }) => {
      asked.push('findSource');
      const [x, y] = stroke.points;
      return { from: { x: x + 0.05, y }, found: place };
    },
    openedLevels: async () => {
      asked.push('openedLevels');
      return levelsAt({ 90: 1, 91: 1 });
    },
    patch: async () => {
      asked.push('patch');
      return { width: 1, height: 1, data: new Uint8ClampedArray(4) };
    },
    around: async () => {
      asked.push('around');
      return [];
    },
    keepTip: async () => 'tip',
    keep: async () => {
      asked.push('keep');
      return 'kept';
    },
  };
}

const square = (photo: PhotoDocument, x: number) =>
  layered(photo, 'layer:shape', {
    values: {
      shape: 'rect',
      fill: '#ff0000',
      placement: { x, y: 0.2, width: 0.2, height: 0.4, rotation: 0 },
    },
  });

/** What a flow gives, made of `photo` as it is then. */
async function made<R>(flow: Promise<Flow<R>>, photo: PhotoDocument) {
  const got = await flow;
  if (isFlowProblem(got)) throw new Error(got.problem);
  return { edit: got.make(photo, []), assets: got.assets };
}

describe('flows through the window', () => {
  it('combine shapes: the window combines, the edit is made of the photo as it is then', async () => {
    const one = square(EMPTY, 0.1);
    const two = square(one.photo, 0.2);
    const ports = portsFor();
    const { edit } = await made(
      combineFlow(two.photo, [one.id, two.id], 'unite', ports),
      two.photo,
    );
    expect(ports.asked).toEqual(['combine unite']);
    expect(tools(after(two.photo, edit))).toContain('layer:path');
    expect(await combineFlow(one.photo, [one.id], 'unite', portsFor())).toEqual(
      { problem: 'too-few', count: 1 },
    );
  });

  it('to a path: a shape at once, text through its letters', async () => {
    const shape = square(EMPTY, 0.1);
    const ports = portsFor();
    const { edit } = await made(
      toPathFlow(shape.photo, shape.id, ports),
      shape.photo,
    );
    expect(ports.asked).toEqual([]);
    expect(tools(after(shape.photo, edit))).toContain('layer:path');
    const text = layered(EMPTY, 'layer:text', {
      values: { text: 'Hi', font: 'g:Inter', position: 'free' },
    });
    const lettered = await made(
      toPathFlow(text.photo, text.id, ports),
      text.photo,
    );
    expect(ports.asked).toEqual(['letters Hi']);
    expect(tools(after(text.photo, lettered.edit))).toContain('layer:path');
    const fill = layered(EMPTY, 'layer:fill');
    expect(await toPathFlow(fill.photo, fill.id, ports)).toEqual({
      problem: 'nothing',
    });
  });

  it('bake: the window draws, the assets are said so they can be let go', async () => {
    const one = square(EMPTY, 0.1);
    const ports = portsFor();
    const flow = await bakeFlow(
      one.photo,
      { kind: 'rasterize', id: one.id },
      ports,
    );
    if (isFlowProblem(flow)) throw new Error(flow.problem);
    expect(flow.assets).toEqual(['asset-1']);
    expect(tools(after(one.photo, flow.make(one.photo, [])))).toContain(
      BITMAP_TOOL,
    );
    // An adjustment draws nothing of its own to rasterize.
    const adjust = layered(EMPTY, 'layer:adjust');
    expect(
      await bakeFlow(
        adjust.photo,
        { kind: 'rasterize', id: adjust.id },
        portsFor(),
      ),
    ).toEqual({ problem: 'nothing' });
  });

  it('the selection: mask, fill, delete and copy, nothing without one', async () => {
    const one = square(EMPTY, 0.1);
    const ports = portsFor();
    expect(await maskFlow(one.photo, [one.id], ports)).toEqual({
      problem: 'nothing',
    });
    expect(await fillFlow(one.photo, '#00ff00', ports)).toEqual({
      problem: 'nothing',
    });
    const selected = after(
      one.photo,
      selectArea(one.photo, { kind: 'subject' }),
    );
    const masked = await made(maskFlow(selected, [one.id], ports), selected);
    expect(masked.assets).toEqual(['mask-1']);
    expect(masked.edit?.result).toEqual([one.id]);
    const filled = await made(fillFlow(selected, '#00ff00', ports), selected);
    expect(tools(after(selected, filled.edit)).at(-1)).toBe('layer:fill');
    const copied = await made(copyFlow(selected, undefined, ports), selected);
    expect(tools(after(selected, copied.edit))).toContain(BITMAP_TOOL);
    expect(await eraseFlow(selected, one.id, ports)).toEqual({
      problem: 'nothing',
    });
  });

  it('Edit › Stroke draws a line along the selection’s edge, its width a value, the selection kept', async () => {
    const one = square(EMPTY, 0.1);
    const ports = portsFor();
    expect(
      await strokeSelectionFlow(one.photo, { width: 10, color: '#000' }, ports),
    ).toEqual({ problem: 'nothing' });
    const selected = after(
      one.photo,
      selectArea(one.photo, { kind: 'subject' }),
    );
    const stroked = await made(
      strokeSelectionFlow(
        selected,
        { width: 10, color: '#ff0000', location: 'outside' },
        ports,
      ),
      selected,
    );
    expect(ports.asked).toEqual(['outline']);
    expect(stroked.edit?.label).toBe('Stroke');
    const done = after(selected, stroked.edit);
    expect(done.area).toEqual(selected.area);
    // 10 px of a 500 px short side: 2%.
    expect(done.steps.at(-1)).toMatchObject({
      toolId: 'layer:path',
      values: {
        fill: 'transparent',
        stroke: '#ff0000',
        strokeWidth: 2,
        strokeAlign: 'outside',
        placement: { x: 0.25, y: 0.25, width: 0.5, height: 0.5 },
      },
    });
    // Outlines are their own edge: nothing is drawn to find it.
    const boxed = after(
      one.photo,
      selectArea(one.photo, {
        kind: 'rect',
        rect: { x: 0.2, y: 0.2, width: 0.4, height: 0.4 },
      }),
    );
    const round = await made(
      strokeSelectionFlow(boxed, { width: 10, color: '#ff0000' }, ports),
      boxed,
    );
    expect(ports.asked).toEqual(['outline']);
    expect(after(boxed, round.edit).steps.at(-1)?.toolId).toBe('layer:path');
  });

  it('Make Work Path: the selection’s edge as a path, outlines as they are, one drawn by pixels found', async () => {
    const one = square(EMPTY, 0.1);
    const ports = portsFor();
    const line = { width: 2, color: '#112233' };
    expect(await selectionPathFlow(one.photo, line, ports)).toEqual({
      problem: 'nothing',
    });
    const found = after(one.photo, selectArea(one.photo, { kind: 'subject' }));
    const traced = await made(selectionPathFlow(found, line, ports), found);
    expect(ports.asked).toEqual(['outline']);
    expect(traced.edit?.label).toBe('Path from selection');
    const done = after(found, traced.edit);
    expect(done.area).toEqual(found.area);
    expect(done.steps.at(-1)).toMatchObject({
      toolId: 'layer:path',
      values: {
        fill: 'transparent',
        stroke: '#112233',
        placement: { x: 0.25, y: 0.25, width: 0.5, height: 0.5 },
      },
    });
    const round = after(
      one.photo,
      selectArea(one.photo, {
        kind: 'ellipse',
        rect: { x: 0.2, y: 0.2, width: 0.4, height: 0.4 },
      }),
    );
    const own = await made(selectionPathFlow(round, line, ports), round);
    expect(ports.asked).toEqual(['outline']);
    expect(after(round, own.edit).steps.at(-1)).toMatchObject({
      values: { path: [{ closed: true, points: { length: 4 } }] },
    });
  });

  it('Edit › Stroke of a soft edge fills a band as soft along it', async () => {
    const one = square(EMPTY, 0.1);
    const ports = portsFor();
    const found = after(one.photo, selectArea(one.photo, { kind: 'subject' }));
    const area = found.area && { ...found.area, feather: 3 };
    if (!area) throw new Error('no selection');
    const selected = { ...found, area };
    // 10 px of a 500 px short side: 2%, half each way when centered.
    const band = strokeBand(area, 2, 'center');
    expect(band.parts.map((part) => part.op)).toEqual(['add', 'subtract']);
    expect(band.parts[0].shape).toMatchObject({
      kind: 'area',
      area: { modify: [{ kind: 'expand', amount: 1 }] },
    });
    expect(strokeBand(area, 2, 'inside').parts[0].shape).toEqual({
      kind: 'area',
      area,
    });
    const stroked = await made(
      strokeSelectionFlow(selected, { width: 10, color: '#000000' }, ports),
      selected,
    );
    expect(stroked.edit?.label).toBe('Stroke');
    const done = after(selected, stroked.edit);
    expect(tools(done).at(-1)).toBe('layer:fill');
    expect(done.area).toEqual(area);
  });

  it('content-aware fill and move of the selection: its mask the selection', async () => {
    const one = square(EMPTY, 0.1);
    const ports = portsFor();
    const fill = { kind: 'fill', fill: 'texture' } as const;
    expect(await areaRetouchFlow(one.photo, fill, ports)).toEqual({
      problem: 'nothing',
    });
    const selected = after(
      one.photo,
      selectArea(one.photo, { kind: 'subject' }),
    );
    const filled = await made(areaRetouchFlow(selected, fill, ports), selected);
    expect(filled.assets).toEqual(['mask-1']);
    const inpaint = after(selected, filled.edit).steps.at(-1);
    expect(inpaint).toMatchObject({
      toolId: 'layer:inpaint',
      values: { fill: 'texture', mask: 'pixels', maskImage: 'mask-1' },
    });
    const moved = await made(
      areaRetouchFlow(
        selected,
        { kind: 'patch', mode: 'move', by: { x: 20, y: 0 } },
        ports,
      ),
      selected,
    );
    const patch = after(selected, moved.edit);
    expect(patch.steps.at(-1)).toMatchObject({
      toolId: 'layer:patch',
      values: { mode: 'move', byX: 20, mask: 'pixels' },
    });
    // The selection stays, as after Photoshop's.
    expect(patch.area).toEqual(selected.area);
  });

  it('define pattern: what shows, or one layer, as a new pattern fill or into one', async () => {
    const one = square(EMPTY, 0.1);
    const ports = portsFor();
    // Without a selection, the whole picture as it shows.
    const shown = await made(patternFlow(one.photo, {}, ports), one.photo);
    expect(ports.asked).toEqual(['bake 0']);
    const filled = after(one.photo, shown.edit);
    const fill = filled.steps.find((step) => step.toolId === 'layer:pattern');
    expect(fill?.values).toMatchObject({ pattern: 'image', image: 'asset-1' });
    expect(fill?.groupId).toBeDefined();
    expect(shown.edit?.result).toBe(fill?.id);
    // One layer alone, into the pattern fill there is.
    const into = await made(
      patternFlow(filled, { from: one.id, into: fill?.id }, ports),
      filled,
    );
    expect(ports.asked).toEqual(['bake 0', 'bake 1']);
    const again = after(filled, into.edit);
    expect(
      again.steps.filter((step) => step.toolId === 'layer:pattern'),
    ).toHaveLength(1);
    expect(again.steps.find((step) => step.id === fill?.id)?.values.image).toBe(
      'asset-2',
    );
    // Into anything else, or a photo changed meanwhile: nothing.
    const wrong = await made(
      patternFlow(filled, { into: one.id }, ports),
      filled,
    );
    expect(wrong.edit).toBeNull();
    const moved = await made(patternFlow(one.photo, {}, ports), filled);
    expect(moved.edit).toBeNull();
  });
});
