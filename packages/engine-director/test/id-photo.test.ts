import { faceBox, materialize, valuesOf } from '@photo/engine';
import { getTool, idPhotoSpec } from '@photo/engine-tools';
import { describe, expect, it } from 'vitest';

import {
  CROWN_SHARE,
  HEAD_SHARE,
  ID_BACKGROUND_TOOL,
  ID_PHOTO_TOOL,
  idPhotoFit,
  idPhotoFlow,
  insertStep,
  isFlowProblem,
  makeIdPhoto,
  type PhotoDocument,
} from '../src';
import { add, after, EMPTY, faceAt, tools } from './fixtures';

const PHOTO = { width: 3000, height: 4000 };
const KOREA = idPhotoSpec('35x45');
const US = idPhotoSpec('2x2in');
const RESUME = idPhotoSpec('30x40');

/** A face's chin, forehead top and crown in pixels of `photo`, as the edit reads them. */
function head(points: number[], photo = PHOTO) {
  const box = faceBox(points);
  const top = box.y * photo.height;
  const chin = (box.y + box.height) * photo.height;
  const crown = top - CROWN_SHARE * (chin - top);
  return { top, chin, crown, middle: (box.x + box.width / 2) * photo.width };
}

describe('idPhotoFit', () => {
  it('sizes the head to the middle of the rules, centred, a third of the room above it', () => {
    const face = faceAt(0.45, 0.4, 0.2);
    const fit = idPhotoFit(face, KOREA, PHOTO);
    expect(fit).not.toBeNull();
    if (!fit) return;
    expect(fit.head).toBeCloseTo(34, 5);
    expect(fit.offCentre).toBeCloseTo(0, 5);
    // 45 mm − 34 mm = 11 mm of room: a third above the crown.
    expect(fit.above).toBeCloseTo(11 / 3, 5);
    expect(fit.short).toEqual([]);
    // The crop has the print's shape in pixels.
    const width = fit.area.width * PHOTO.width;
    const height = fit.area.height * PHOTO.height;
    expect(width / height).toBeCloseTo(413 / 531, 5);
    // And the head is where it says: the crown 11/3 mm from the top.
    const { crown, chin, middle } = head(face);
    const top = fit.area.y * PHOTO.height;
    expect(((crown - top) / height) * 45).toBeCloseTo(11 / 3, 5);
    expect(((chin - crown) / height) * 45).toBeCloseTo(34, 5);
    expect((fit.area.x + fit.area.width / 2) * PHOTO.width).toBeCloseTo(
      middle,
      3,
    );
  });

  it('measures in the rules’ own unit', () => {
    const fit = idPhotoFit(faceAt(0.5, 0.45, 0.2), US, PHOTO);
    // 1–1 3/8 in: the middle, 1 3/16 in.
    expect(fit?.head).toBeCloseTo(1.1875, 5);
    expect(fit?.area.width).toBeCloseTo(
      ((fit?.area.height ?? 0) * PHOTO.height) / PHOTO.width,
      5,
    );
  });

  it('gives the head a share of the height when the rules name no head size', () => {
    const fit = idPhotoFit(faceAt(0.5, 0.45, 0.2), RESUME, PHOTO);
    expect(fit?.head).toBeCloseTo(HEAD_SHARE * 40, 5);
  });

  it('stays on the photo and says where it ran out', () => {
    // The face at the top: no room above the crown.
    const high = idPhotoFit(faceAt(0.5, 0.12, 0.2), KOREA, PHOTO);
    expect(high?.area.y).toBe(0);
    expect(high?.short).toEqual(['top']);
    expect(high?.above).toBeLessThan(11 / 3);
    // A face that fills the photo: the crop as big as it can be, the head bigger.
    const close = idPhotoFit(faceAt(0.5, 0.5, 0.7), KOREA, PHOTO);
    expect(close?.area.width).toBeCloseTo(1, 5);
    expect(close?.head).toBeGreaterThan(36);
    expect(close?.short).toContain('left');
  });

  it('is null for points that are not a face', () => {
    expect(idPhotoFit([0.1, 0.2], KOREA, PHOTO)).toBeNull();
  });
});

describe('makeIdPhoto', () => {
  const request = {
    points: faceAt(0.45, 0.4, 0.2),
    spec: KOREA,
    photo: PHOTO,
    maxKB: 500,
    background: true,
  };

  it('adds the passport photo step and the background under every layer, one undo', () => {
    const text = add(EMPTY, 'layer:text');
    const edit = makeIdPhoto(text, request, []);
    const done = after(text, edit);
    expect(tools(done)).toEqual([
      ID_PHOTO_TOOL,
      ID_BACKGROUND_TOOL,
      'layer:board',
      'layer:text',
    ]);
    expect(edit?.label).toBe('Make ID photo');
    const step = done.steps[0];
    expect(edit?.result.stepId).toBe(step.id);
    expect(edit?.result.backgroundId).toBe(done.steps[1].id);
    expect(done.selection).toEqual({ kind: 'step', stepId: step.id });
    const tool = getTool(ID_PHOTO_TOOL);
    if (!tool) throw new Error('no tool');
    expect(valuesOf(tool, step)).toMatchObject({
      document: '35x45',
      area: edit?.result.fit.area,
      maxKB: 500,
    });
    expect(done.steps[1].values).toMatchObject({
      background: 'color',
      color: '#ffffff',
    });
  });

  it('keeps no JPEG settings of its own after the passport photo’s', () => {
    const done = after(EMPTY, makeIdPhoto(EMPTY, request, []));
    const background = getTool(ID_BACKGROUND_TOOL);
    if (!background) throw new Error('no tool');
    expect(
      materialize(background, done.steps[1]).map((layer) => layer.kind),
    ).toEqual(['cutout']);
  });

  it('turns a Change Background Color step from before into the cutout layer', () => {
    const old = after(
      EMPTY,
      insertStep(EMPTY, {
        toolId: 'change-background-color',
        index: 0,
        values: { color: '#00ff00' },
        others: [],
      }),
    );
    const done = after(old, makeIdPhoto(old, request, []));
    expect(tools(done)).toEqual([ID_PHOTO_TOOL, ID_BACKGROUND_TOOL]);
    expect(done.steps[1].values.color).toBe('#ffffff');
  });

  it('sets the encoder to the size limit at the same pixels', () => {
    const done = after(EMPTY, makeIdPhoto(EMPTY, request, []));
    const tool = getTool(ID_PHOTO_TOOL);
    if (!tool) throw new Error('no tool');
    const layers = materialize(tool, done.steps[0]);
    expect(
      layers.find((layer) => layer.kind === 'encode')?.props,
    ).toMatchObject({
      format: 'image/jpeg',
      mode: 'size',
      targetKB: 500,
      shrink: false,
    });
    expect(
      layers.find((layer) => layer.kind === 'resize')?.props,
    ).toMatchObject({ width: 413, height: 531 });
  });

  it('changes the steps it has instead of adding more, and turns them on', () => {
    const once = after(EMPTY, makeIdPhoto(EMPTY, request, []));
    const hidden: PhotoDocument = {
      ...once,
      steps: once.steps.map((step) => ({ ...step, enabled: false })),
    };
    const again = after(
      hidden,
      makeIdPhoto(
        hidden,
        { ...request, spec: US, points: faceAt(0.6, 0.5, 0.25) },
        [],
      ),
    );
    expect(tools(again)).toEqual([ID_PHOTO_TOOL, ID_BACKGROUND_TOOL]);
    expect(again.steps.map((step) => step.id)).toEqual(
      once.steps.map((step) => step.id),
    );
    expect(again.steps.every((step) => step.enabled)).toBe(true);
    expect(again.steps[0].values.document).toBe('2x2in');
  });

  it('leaves the background alone without `background`', () => {
    const done = after(
      EMPTY,
      makeIdPhoto(EMPTY, { ...request, background: false }, []),
    );
    expect(tools(done)).toEqual([ID_PHOTO_TOOL]);
  });
});

describe('idPhotoFlow', () => {
  const ports = (found: number[][]) => {
    const asked: (string | undefined)[] = [];
    return {
      asked,
      faces: async (on?: 'photo') => {
        asked.push(on);
        return found;
      },
    };
  };
  const photo = { document: EMPTY, size: PHOTO };

  it('looks on the photo as opened, picks the face by number, and follows the rules', async () => {
    const window = ports([faceAt(0.7, 0.4, 0.2), faceAt(0.3, 0.4, 0.2)]);
    const flow = await idPhotoFlow(
      { face: 2, spec: '35x45', maxKB: null, background: null },
      photo,
      window,
    );
    expect(window.asked).toEqual(['photo']);
    if (isFlowProblem(flow)) throw new Error(flow.problem);
    const edit = flow.make(EMPTY, []);
    const done = after(EMPTY, edit);
    // Korea's rules reject an edited background: kept. Its limit: 500 KB.
    expect(tools(done)).toEqual([ID_PHOTO_TOOL]);
    expect(done.steps[0].values.maxKB).toBe(500);
    // Face 2 is the right one.
    const area = edit?.result.fit.area;
    expect((area?.x ?? 0) + (area?.width ?? 0) / 2).toBeCloseTo(0.7, 2);
  });

  it('replaces the background where the rules allow it', async () => {
    const flow = await idPhotoFlow(
      { face: 1, spec: '30x40', maxKB: 100, background: null },
      photo,
      ports([faceAt(0.5, 0.4, 0.2)]),
    );
    if (isFlowProblem(flow)) throw new Error(flow.problem);
    const done = after(EMPTY, flow.make(EMPTY, []));
    expect(tools(done)).toEqual([ID_PHOTO_TOOL, ID_BACKGROUND_TOOL]);
    expect(done.steps[0].values.maxKB).toBe(100);
  });

  it('says when there is no such face, or when other crops are on', async () => {
    expect(
      await idPhotoFlow(
        { face: 2, spec: '35x45', maxKB: null, background: null },
        photo,
        ports([faceAt(0.5, 0.4, 0.2)]),
      ),
    ).toEqual({ problem: 'no-face', count: 1 });
    const cropped = add(EMPTY, 'layer:crop');
    expect(
      await idPhotoFlow(
        { face: 1, spec: '35x45', maxKB: null, background: null },
        { document: cropped, size: PHOTO },
        ports([faceAt(0.5, 0.4, 0.2)]),
      ),
    ).toEqual({ problem: 'reframed' });
  });
});
