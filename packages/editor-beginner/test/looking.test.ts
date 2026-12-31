import {
  runFeature,
  selectArea,
  selectOne,
  usePhotoStore,
  usePicked,
} from '@photo/editor';
import type { AreaShape } from '@photo/engine';
import { beforeEach, expect, test } from 'vitest';

import { areaName } from '../src/shared/lib/area-name';
import {
  isAboutArea,
  lookAt,
  lookAtNearest,
  useLooking,
} from '../src/shared/model/stage/looking';

/*
 * What the column is about: between what is selected of the picture and the
 * layer selected, what was turned to last.
 */

const blob = new Blob();
const at = () => useLooking.getState().p ?? null;
const store = () => usePhotoStore.getState();
const rect = (x: number): AreaShape => ({
  kind: 'rect',
  rect: { x, y: 0.1, width: 0.2, height: 0.2 },
});

beforeEach(() => {
  usePicked.getState().clear();
  usePhotoStore.setState({ photos: {}, order: [], tabs: [] });
  useLooking.setState({}, true);
  store().addPhotos([
    {
      id: 'p',
      name: 'p',
      source: {
        blob,
        url: '',
        thumbUrl: '',
        thumbBlob: blob,
        width: 100,
        height: 100,
        type: 'image/png',
        size: 0,
      },
      steps: [],
      groups: {},
      selection: { kind: 'output' },
      createdAt: 0,
      updatedAt: 0,
    },
  ]);
});

test('an area drawn is turned to, then a layer, whoever selects it', () => {
  selectArea('p', rect(0.1));
  expect(at()).toBe('area');
  expect(isAboutArea('p')).toBe(true);

  const id = String(runFeature('p', 'layer:text', { values: {} }));
  expect(at()).toBe('step');
  expect(isAboutArea('p')).toBe(false);

  selectArea('p', rect(0.4), 'add');
  expect(at()).toBe('area');
  // The same layer pressed again: nothing about it changes, but it is turned to.
  selectOne('p', { kind: 'step', stepId: id });
  expect(at()).toBe('step');
});

test('the photo pressed is turned to, though it is selected already; the area stays', () => {
  selectOne('p', { kind: 'source' });
  selectArea('p', rect(0.1));
  expect(at()).toBe('area');
  selectOne('p', { kind: 'source' });
  expect(at()).toBe('photo');
  expect(store().photos.p?.area).toBeDefined();
  selectOne('p', { kind: 'output' });
  expect(at()).toBe('photo');
  // Asked for in the title's list again.
  lookAt('p', { kind: 'area' });
  expect(isAboutArea('p')).toBe(true);
});

test('Escape that lets a layer go comes back to the area', () => {
  selectArea('p', rect(0.1));
  runFeature('p', 'layer:text', { values: {} });
  selectOne('p', { kind: 'output' });
  lookAtNearest('p');
  expect(isAboutArea('p')).toBe(true);
});

test('a crop carries the area along: that is no news', () => {
  const crop = String(store().insertStep('p', 'layer:crop', 0));
  selectArea('p', rect(0.4));
  selectOne('p', { kind: 'step', stepId: crop });
  expect(at()).toBe('step');
  const before = store().photos.p?.area;
  store().editStepProps('p', crop, [
    ['layer.area', { x: 0.25, y: 0, width: 0.5, height: 1 }],
  ]);
  expect(store().photos.p?.area).not.toEqual(before);
  expect(at()).toBe('step');
});

test('let go, there is no area to be about', () => {
  selectArea('p', rect(0.1));
  runFeature('p', 'deselect');
  expect(at()).toBeNull();
  expect(isAboutArea('p')).toBe(false);
});

test('an area’s name: its one shape, everything, or none', () => {
  const t = (text: string, values?: Record<string, unknown>) =>
    text.replace(/\{(\w+)\}/g, (_, key) => String(values?.[key]));
  const name = () => {
    const area = store().photos.p?.area;
    return area && areaName(area, t as Parameters<typeof areaName>[1]);
  };
  selectArea('p', rect(0.1));
  expect(name()).toBe('Selection · Rectangle');
  selectArea('p', rect(0.5), 'add');
  expect(name()).toBe('Selection');
  runFeature('p', 'select-all');
  expect(name()).toBe('Selection · Everything');
  selectArea('p', {
    kind: 'ellipse',
    rect: { x: 0.1, y: 0.1, width: 0.5, height: 0.5 },
  });
  expect(name()).toBe('Selection · Ellipse');
  runFeature('p', 'invert-area');
  expect(name()).toBe('Selection');
});

test('an area’s name when it was found: what it is, all but the subject, or the one part of a person', () => {
  const t = (text: string, values?: Record<string, unknown>) =>
    text.replace(/\{(\w+)\}/g, (_, key) => String(values?.[key]));
  const name = (shape: Parameters<typeof selectArea>[1]) => {
    selectArea('p', shape);
    const area = store().photos.p?.area;
    return area && areaName(area, t as Parameters<typeof areaName>[1]);
  };
  const people = (person: number | null, parts: string[]) =>
    name({ kind: 'people', person, parts } as Parameters<typeof name>[0]);
  const subject = {
    parts: [{ op: 'add', shape: { kind: 'subject' } }],
    feather: 0,
  } as const;
  expect(name({ kind: 'sky' })).toBe('Selection · Sky');
  expect(name({ kind: 'subject' })).toBe('Selection · Subject');
  runFeature('p', 'invert-area');
  const inverted = store().photos.p?.area;
  expect(
    inverted && areaName(inverted, t as Parameters<typeof areaName>[1]),
  ).toBe('Selection · Background');
  expect(
    name({
      kind: 'area',
      area: { ...subject, parts: [...subject.parts], invert: true },
    }),
  ).toBe('Selection · Background');
  expect(people(null, ['person'])).toBe('Selection · People');
  expect(people(1, ['person'])).toBe('Selection · Person');
  expect(people(1, ['hair'])).toBe('Selection · Hair');
  expect(people(1, ['hair', 'lips'])).toBe('Selection · Person');
  expect(
    name({
      kind: 'range',
      select: 'reds',
      colors: [],
      fuzziness: 40,
      low: 0,
      high: 100,
    }),
  ).toBe('Selection · Color');
  expect(name({ kind: 'depth', near: 0, far: 20, feather: 0 })).toBe(
    'Selection · Depth',
  );
});
