import { type KeptFile, keptItem } from '@photo/engine/testing';
import type { Page } from '@playwright/test';

import { expect, stubFaceModel, test } from '../fixtures';
import { call, newCanvas, start } from './agent';

/*
 * Lightroom's People view, as an agent uses it: faces found in the open
 * photos by the models on the device, grouped by who they look like, one
 * named and the name suggested for its look-alike, and a photo read for
 * who is in it. The face finder and the face recognition model are
 * stand-ins kept as a past download left them: every picture has one face
 * in the middle, and a face's vector is the mean color of the square it is
 * set in, so photos of one color are one person.
 */

/** Puts model files where the editor keeps models (OPFS), as ai-masks.spec does. */
async function keepModels(page: Page, files: KeptFile[]) {
  await page.addInitScript((files) => {
    void (async () => {
      for (const { path, bytes, model } of files) {
        let folder = await navigator.storage.getDirectory();
        for (const name of path.slice(0, -1)) {
          folder = await folder.getDirectoryHandle(name, { create: true });
        }
        const file = await folder.getFileHandle(path[path.length - 1], {
          create: true,
        });
        const writable = await file.createWritable();
        await writable.truncate(bytes);
        await writable.write({
          type: 'write',
          position: 0,
          data: new TextEncoder().encode(model),
        });
        await writable.close();
      }
    })();
  }, files);
}

/** ONNX Runtime Web with the face recognition model: a face's mean color as its vector. */
async function standInRecognition(page: Page) {
  await page
    .context()
    .route('https://cdn.jsdelivr.net/npm/onnxruntime-web@*/**', (route) =>
      route.fulfill({
        contentType: 'text/javascript',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: `
export const env = { wasm: {} };
export class Tensor {
  constructor(type, data, dims) { Object.assign(this, { type, data, dims }); }
}
const recognize = ({ data }) => {
  const [, , h, w] = data.dims;
  if (h !== 112 || w !== 112) throw new Error('not 112');
  const plane = h * w;
  const vector = new Float32Array(128);
  for (let c = 0; c < 3; c++) {
    let sum = 0;
    for (let i = 0; i < plane; i++) sum += data.data[c * plane + i];
    vector[c] = sum / plane;
  }
  return { fc1: { data: vector, dims: [1, 128] } };
};
const MODELS = {
  'sface-2021dec-f32-1': { inputNames: ['data'], outputNames: ['fc1'], run: recognize },
};
export const InferenceSession = {
  async create(model) {
    const id = new TextDecoder().decode(model.subarray(0, 64)).replace(/\\0[\\s\\S]*$/, '');
    const found = MODELS[id];
    if (!found) throw new Error('no model');
    return { ...found, run: async (feeds) => found.run(feeds) };
  },
};`,
      }),
    );
}

const NONE = { workIds: null, faces: null, name: null, personIds: null };

const people = (page: Page, args: Record<string, unknown>) =>
  call(page, 'people', { ...NONE, ...args });

type Face = { workId: string; faceId: string; box: number[] };
type Group = { faces: Face[]; suggested?: { name: string } };

test('People view groups the faces by who they look like, and suggests a name given once', async ({
  page,
}) => {
  const { downloads } = await stubFaceModel(page, [
    { x: 0.5, y: 0.45, size: 0.5 },
  ]);
  await standInRecognition(page);
  await keepModels(page, keptItem('identity'));
  await start(page);
  const ann = await newCanvas(page, 200, 200, '#ff0000', 'Ann at home');
  const again = await newCanvas(page, 200, 200, '#ff0000', 'Ann again');
  const bo = await newCanvas(page, 200, 200, '#0000ff', 'Bo');

  const found = await people(page, { action: 'find' });
  expect(found).toMatchObject({ faces: 3, people: [] });
  expect([...(found.scanned as string[])].sort()).toEqual(
    [ann, again, bo].sort(),
  );
  const groups = found.unnamed as Group[];
  expect(groups.map((group) => group.faces.length)).toEqual([2, 1]);
  const [anns, bos] = groups;
  expect(anns.faces.map((face) => face.workId).sort()).toEqual(
    [ann, again].sort(),
  );
  expect(bos.faces[0].workId).toBe(bo);
  // The face's box: in the middle, as the face finder put it.
  const [x, y, width, height] = anns.faces[0].box;
  expect(x + width / 2).toBeCloseTo(0.5, 1);
  expect(y + height / 2).toBeGreaterThan(0.3);

  // Named once, the name is suggested for the other photo's face.
  const first = anns.faces.find((face) => face.workId === ann) as Face;
  const named = await people(page, {
    action: 'name',
    faces: [first],
    name: 'Ann',
  });
  expect(named).toMatchObject({
    name: 'Ann',
    people: [{ name: 'Ann', workIds: [ann], faces: 1 }],
  });
  const left = named.unnamed as Group[];
  const suggested = left.find(
    (group) => group.faces[0].workId === again,
  ) as Group;
  const stranger = left.find((group) => group.faces[0].workId === bo) as Group;
  expect(suggested).toMatchObject({
    faces: [{ workId: again }],
    suggested: { name: 'Ann' },
  });
  expect(stranger.suggested).toBeUndefined();

  // The suggestion confirmed: who is in each photo.
  await people(page, { action: 'name', faces: suggested.faces, name: 'Ann' });
  const read = await people(page, { action: 'photo', workIds: [again] });
  expect(read.faces).toMatchObject([{ name: 'Ann' }]);
  const list = await people(page, { action: 'list' });
  expect(list.people).toMatchObject([{ name: 'Ann', faces: 2 }]);
  expect(list.unnamed).toHaveLength(1);
  expect(downloads.count).toBe(0);
});
