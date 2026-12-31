import type { Area, AreaJob, AreaShape } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  areaJob,
  changeEdge,
  changePick,
  drawPieces,
  featherArea,
  insertStep,
  invertArea,
  type PhotoDocument,
  picturesNow,
  piecesToDraw,
  readDocument,
  saveChannel,
  savedDocument,
  selectArea,
  settle,
  settleOn,
  updateStepValues,
} from '../../src';
import { EMPTY, layered } from '../fixtures';

/*
 * What a selection came to, kept beside it: drawn from that until a value of
 * it changes, moved by a crop, found on what comes to light alone.
 */

const SIZE = { width: 1000, height: 800 };

/** The window: each mask it draws is another asset. */
function window() {
  const jobs: AreaJob[] = [];
  return {
    jobs,
    maskAsset: async (job: AreaJob) => {
      jobs.push(job);
      return { assetId: `mask-${jobs.length}` };
    },
  };
}

const after = <P extends PhotoDocument>(
  photo: P,
  edit: Parameters<typeof settleOn>[1] | null,
): PhotoDocument => {
  if (!edit) throw new Error('Nothing to do.');
  return settleOn(photo, edit, SIZE);
};

const put = (
  photo: PhotoDocument,
  toolId: string,
  values?: Record<string, unknown>,
) =>
  insertStep(photo, {
    toolId,
    index: photo.steps.length,
    others: [],
    ...(values ? { values: values as never } : {}),
  });

async function kept(photo: PhotoDocument, ports = window()) {
  const { drawn } = await drawPieces(photo, ports);
  return settle(photo, {
    steps: photo.steps,
    selection: photo.selection,
    drawn: [...drawn, ...(photo.drawn ?? [])],
  });
}

const pick = (photo: PhotoDocument, shape: AreaShape) =>
  after(photo, selectArea(photo, shape));

/** The kinds a job is drawn from, at any depth. */
const kindsOf = ({ parts }: Pick<AreaJob, 'parts'>): string[] =>
  parts.flatMap(({ shape }) =>
    shape.kind === 'area' || shape.kind === 'moved'
      ? [shape.kind, ...kindsOf(shape.area)]
      : [shape.kind],
  );
const drawnFrom = (photo: PhotoDocument, area?: Area) => {
  const job = areaJob(photo, area);
  return job ? kindsOf(job) : [];
};

const crop = (photo: PhotoDocument, area: AreaShape & { kind: 'rect' }) => {
  const step = photo.steps.find(({ toolId }) => toolId === 'layer:crop');
  const values = { area: area.rect };
  return after(
    photo,
    step
      ? updateStepValues(photo, step.id, values)
      : put(photo, 'layer:crop', values),
  );
};
const box = (x: number, y: number, width: number, height: number) => ({
  kind: 'rect' as const,
  rect: { x, y, width, height },
});

describe('the picture of what is selected', () => {
  it('is drawn once, and is what is drawn from then on', async () => {
    const photo = pick(EMPTY, { kind: 'subject' });
    expect(piecesToDraw(photo)).toHaveLength(1);
    const ports = window();
    const now = await kept(photo, ports);
    expect(ports.jobs).toHaveLength(1);
    expect(kindsOf(ports.jobs[0])).toEqual(['subject']);
    expect(drawnFrom(now)).toEqual(['pixels']);
    expect(piecesToDraw(now)).toEqual([]);
    // What it is of stays as it was asked.
    expect(now.area).toEqual(photo.area);
  });

  it('is none for shapes told by nothing on the photo, nor where a layer is', () => {
    expect(piecesToDraw(pick(EMPTY, box(0, 0, 0.5, 0.5)))).toEqual([]);
    const layered = after(EMPTY, put(EMPTY, 'layer:shape'));
    const { id } = layered.steps[0];
    const all = pick(layered, { kind: 'layer', id });
    expect(piecesToDraw(all)).toEqual([]);
  });

  it('stays through a soft edge, an inversion, another shape, a layer over it and a saved copy', async () => {
    let photo = await kept(pick(EMPTY, { kind: 'sky' }));
    photo = after(photo, featherArea(photo, 2));
    photo = after(photo, invertArea(photo));
    photo = after(photo, selectArea(photo, box(0, 0, 0.2, 0.2), 'add'));
    expect(drawnFrom(photo)).toEqual(['area', 'pixels', 'rect']);
    photo = after(photo, saveChannel(photo));
    photo = after(photo, put(photo, 'layer:adjust'));
    expect(piecesToDraw(photo)).toEqual([]);
    const [channel] = photo.channels ?? [];
    expect(drawnFrom(photo, channel.area)).toEqual(['area', 'pixels', 'rect']);
  });

  it('goes once a value of it is another, or nothing is selected', async () => {
    const depth: AreaShape = { kind: 'depth', near: 0, far: 40, feather: 10 };
    const photo = await kept(pick(EMPTY, depth));
    const wider = after(photo, changePick(photo, { far: 60 }));
    expect(drawnFrom(wider)).toEqual(['depth']);
    expect(wider.drawn).toBeUndefined();
    expect(after(photo, selectArea(photo, box(0, 0, 1, 1))).drawn).toBe(
      undefined,
    );
  });

  it('stays once a layer it looked at is another, and is found there when it is asked for again', async () => {
    let photo = after(EMPTY, put(EMPTY, 'layer:adjust'));
    const [{ id }] = photo.steps;
    photo = await kept(pick(photo, { kind: 'sky' }));
    const { photo: over, id: top } = layered(photo, 'layer:shape');
    const lit = after(over, updateStepValues(over, top, { fill: '#112233' }));
    expect(drawnFrom(lit)).toEqual(['pixels']);
    const under = after(over, updateStepValues(over, id, { exposure: 40 }));
    expect(under.drawn).toEqual(photo.drawn);
    expect(drawnFrom(under)).toEqual(['pixels']);
    const again = after(under, selectArea(under, { kind: 'sky' }));
    expect(drawnFrom(again)).toEqual(['sky']);
  });

  it('keeps what an edge is refined on beside the edge it came to', async () => {
    const photo = pick(EMPTY, { kind: 'subject' });
    const edged = after(photo, changeEdge(photo, { radius: 1 }));
    const ports = window();
    const now = await kept(edged, ports);
    expect(ports.jobs.map(kindsOf)).toEqual([['subject'], ['pixels']]);
    expect(drawnFrom(now)).toEqual(['pixels']);
    // Another radius: worked out again, on what is there.
    const wider = after(now, changeEdge(now, { radius: 2 }));
    expect(drawnFrom(wider)).toEqual(['pixels']);
    expect(areaJob(wider)?.modify).toHaveLength(1);
  });

  it('goes with a crop and a turn, and is found where a crop let out shows more, there alone', async () => {
    let photo = crop(pick(EMPTY, { kind: 'sky' }), box(0.25, 0, 0.5, 0.5));
    photo = await kept(photo);
    const tighter = crop(photo, box(0.3, 0.1, 0.2, 0.2));
    expect(drawnFrom(tighter)).toEqual(['moved', 'pixels']);
    expect(piecesToDraw(tighter)).toEqual([]);
    expect(crop(tighter, box(0.25, 0, 0.5, 0.5)).drawn).toEqual(photo.drawn);

    const wide = crop(photo, box(0, 0, 1, 1));
    expect(piecesToDraw(wide)).toHaveLength(1);
    const ports = window();
    const all = await kept(wide, ports);
    expect(kindsOf(ports.jobs[0])).toEqual([
      'area',
      'sky',
      'moved',
      'rect',
      'moved',
      'pixels',
    ]);
    expect(ports.jobs[0].parts.map(({ op }) => op)).toEqual([
      'add',
      'subtract',
      'add',
    ]);
    expect(all.drawn).toHaveLength(1);
    expect(drawnFrom(all)).toEqual(['pixels']);
  });

  it('is of a thing, a person and strokes as well, wherever a crop puts what was asked', async () => {
    const stroke = { points: [0.4, 0.4, 0.6, 0.6], size: 5 };
    const shapes: AreaShape[] = [
      {
        kind: 'object',
        at: { x: 0.4, y: 0.4 },
        rect: box(0.3, 0.3, 0.2, 0.2).rect,
      },
      {
        kind: 'people',
        person: 0,
        parts: ['person'],
        box: box(0.3, 0.3, 0.2, 0.2).rect,
      },
      { kind: 'quick', strokes: [stroke as never], over: true },
    ];
    for (const shape of shapes) {
      const photo = await kept(pick(EMPTY, shape));
      const cropped = crop(photo, box(0.2, 0.2, 0.6, 0.6));
      expect(cropped.area).not.toEqual(photo.area);
      expect(drawnFrom(cropped)).toEqual(['moved', 'pixels']);
    }
  });

  it('drawn of what was selected before a crop is of that alone: not of what a quicker hand selected since', async () => {
    const start = pick(EMPTY, { kind: 'subject' });
    const { drawn } = await drawPieces(start, window());
    const now = crop(start, box(0.1, 0, 0.5, 1));
    const twice = crop(now, box(0.2, 0.1, 0.3, 0.7));
    for (const photo of [now, twice]) {
      const [picture] = picturesNow(start, photo, SIZE, drawn);
      expect(drawnFrom({ ...photo, drawn: [picture] })).toEqual([
        'moved',
        'pixels',
      ]);
    }
    const other = after(now, selectArea(now, { kind: 'sky' }));
    expect(picturesNow(start, other, SIZE, drawn)).toEqual([]);
    // Of the one that is there still, beside another.
    const both = after(now, selectArea(now, { kind: 'sky' }, 'add'));
    expect(picturesNow(start, both, SIZE, drawn)).toEqual([]);
  });

  it('is written and read with the document', async () => {
    const photo = await kept(pick(EMPTY, { kind: 'subject' }));
    const read = readDocument(JSON.parse(JSON.stringify(savedDocument(photo))));
    expect(read?.drawn).toEqual(photo.drawn);
    expect(read && drawnFrom(read)).toEqual(['pixels']);
  });
});
