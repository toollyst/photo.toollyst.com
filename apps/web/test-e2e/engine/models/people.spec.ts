import { keptItem } from '@photo/engine/testing';
import type { Page } from '@playwright/test';
import { expect, stubFaceModel, test } from '../../fixtures';
import { standInRecognition } from '../../retouch/faces';
import { call, keepModels, newCanvas, start } from '../agent';

/*
 * Lightroom's People view, as an agent uses it: faces found in the open
 * photos by the models on the device, grouped by who they look like, one
 * named and the name suggested for its look-alike, and a photo read for
 * who is in it. The face finder and the face recognition model are
 * stand-ins kept as a past download left them: every picture has one face
 * in the middle, and a face's vector is the mean color of the square it is
 * set in, so photos of one color are one person.
 */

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
