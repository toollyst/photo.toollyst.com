import { FEATURES, featuresFor } from '@photo/doc';
import {
  putDown,
  registerTools,
  runFeature,
  SELECT,
  takeTool,
  usePhotoStore,
  usePicked,
} from '@photo/editor';
import { ScissorsIcon } from 'lucide-react';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';

import { registerFeatureForms } from '../src/shared/lib/feature-forms';
import { featureGroups } from '../src/shared/model/feature-list';
import { isOn } from '../src/shared/model/feature-state';
import { lookAt } from '../src/shared/model/stage/looking';
import {
  closeView,
  openedView,
  openView,
} from '../src/shared/model/stage/opened-view';

const ids = (groups: ReturnType<typeof featureGroups>) =>
  groups.flatMap(({ features }) => features.map(({ id }) => id));

const blob = new Blob();
const now = () => {
  const photo = usePhotoStore.getState().photos.p;
  if (!photo) throw new Error('no photo');
  return photo;
};

/** The photo with one thing put on, selected. */
const withOne = (
  id: 'layer:text' | 'layer:shape' | 'layer:vignette',
  values = {},
) => {
  runFeature('p', id, { values });
  return now();
};

beforeEach(() => {
  usePicked.getState().clear();
  usePhotoStore.setState({ photos: {}, order: [], tabs: [] });
  usePhotoStore.getState().addPhotos([
    {
      id: 'p',
      name: 'p',
      source: {
        blob,
        url: '',
        thumbUrl: '',
        thumbBlob: blob,
        width: 10,
        height: 10,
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
afterEach(() => registerFeatureForms([]));

describe('the features the column lists', () => {
  test('are those on of what it is about, each once, under its group', () => {
    const effect = withOne('layer:vignette');
    const shape = withOne('layer:shape', { shape: 'rect' });
    const text = withOne('layer:text');
    for (const [photo, target, on] of [
      [text, 'photo', ['photo']],
      [text, 'step', ['text', 'layer']],
      [shape, 'step', ['shape', 'layer']],
      [effect, 'step', ['layer']],
      [effect, 'photos', ['photos']],
    ] as const) {
      const all = featuresFor(photo, { photos: 3 });
      const listed = ids(featureGroups(all, target));
      expect(listed.sort(), `${target} ${on}`).toEqual(
        all
          .filter(
            (feature) =>
              isOn(feature.id) &&
              (on as readonly string[]).includes(feature.on),
          )
          .map(({ id }) => id)
          .sort(),
      );
      // An effect has none of its own yet.
      if (photo !== effect || target !== 'step') {
        expect(listed.length, target).toBeGreaterThan(0);
      }
    }
  });

  test('several together: what takes them all, never one of them alone', () => {
    withOne('layer:shape', { shape: 'rect' });
    const photo = withOne('layer:shape', { shape: 'rect' });
    const picked = photo.steps
      .filter(({ toolId }) => toolId === 'layer:shape')
      .map(({ id }) => id);
    expect(picked).toHaveLength(2);
    const groups = featureGroups(featuresFor(photo, { picked }), 'many');
    expect(groups.map(({ id }) => id)).toEqual(['arrange', 'layer']);
    const listed = ids(groups);
    expect(listed).toContain('compound-path');
    expect(listed).toContain('merge');
    expect(listed).toContain('transform-again');
    expect(listed).not.toContain('rasterize');
    expect(listed).not.toContain('merge-down');
  });

  test('the photo’s groups in their order, without what stands before them', () => {
    const all = featuresFor(withOne('layer:text'), {});
    const groups = featureGroups(all, 'photo');
    expect(groups.map(({ id }) => id)).toEqual([
      'adjust',
      'select',
      'canvas',
      'convert',
      'words',
      'versions',
    ]);
    expect(ids(groups)).toContain('auto-settings');
    expect(ids(featureGroups(all, 'photo', ['auto-settings']))).not.toContain(
      'auto-settings',
    );
  });

  test('of a part of the picture: all but it, and nothing', () => {
    const photo = withOne('layer:text');
    expect(ids(featureGroups(featuresFor(photo), 'area'))).toEqual([]);
    runFeature('p', 'select-all');
    expect(ids(featureGroups(featuresFor(now()), 'area'))).toEqual([
      'save-selection',
      'invert-area',
      'deselect',
    ]);
  });

  test('one that asks for something first shows once its form is registered', () => {
    const photo = withOne('layer:text');
    const listed = () => ids(featureGroups(featuresFor(photo), 'photo'));
    expect(listed()).not.toContain('canvas-size');
    registerFeatureForms([
      { id: 'canvas-size', start: () => ({}), Form: () => null },
    ]);
    expect(listed()).toContain('canvas-size');
  });

  test('is short of nothing: every feature on shows for what it is on', () => {
    const on = FEATURES.filter(({ id }) => isOn(id));
    for (const [target, count] of [
      ['photo', 12],
      ['area', 3],
      ['photos', 1],
      ['many', 10],
      ['step', 20],
    ] as const) {
      expect(ids(featureGroups(on, target)), target).toHaveLength(count);
    }
  });
});

describe('what stands in place of the values', () => {
  beforeEach(() => {
    registerTools([
      {
        kind: 'held',
        id: SELECT,
        name: 'Select',
        group: 'select',
        icon: ScissorsIcon,
        keys: [],
        on: 'selected',
      },
      {
        kind: 'held',
        id: 'crop',
        name: 'Crop',
        group: 'crop',
        icon: ScissorsIcon,
        keys: [],
        on: 'photo',
        Options: () => null,
      },
    ]);
    closeView();
    putDown('p');
  });

  test('is the photo’s it was opened on, and goes back a step at a time', () => {
    openView('p', 'all');
    expect(openedView('p')).toBe('all');
    expect(openedView('q')).toBeNull();
    openView('p', 'canvas-size');
    expect(openedView('p')).toBe('canvas-size');
    expect(closeView()).toBe(true);
    expect(openedView('p')).toBe('all');
    expect(closeView()).toBe(true);
    expect(openedView('p')).toBeNull();
    expect(closeView()).toBe(false);
  });

  test('goes, and stays gone, once something else is selected or a tool taken', () => {
    const id = runFeature('p', 'layer:shape', { values: { shape: 'rect' } });
    const { select } = usePhotoStore.getState();
    openView('p', 'canvas-size');
    select('p', { kind: 'output' });
    expect(openedView('p')).toBeNull();
    select('p', { kind: 'step', stepId: String(id) });
    expect(openedView('p')).toBeNull();

    openView('p', 'canvas-size');
    takeTool('p', 'crop');
    expect(openedView('p')).toBeNull();
    putDown('p');
    expect(openedView('p')).toBeNull();

    openView('p', 'canvas-size');
    usePicked.getState().pick('p', [String(id), 'another']);
    expect(openedView('p')).toBeNull();

    openView('p', 'canvas-size');
    lookAt('p', { kind: 'photo' });
    expect(openedView('p')).toBeNull();
  });

  test('stays while the photo is edited under it, as an agent does', () => {
    runFeature('p', 'layer:adjust', { values: {} });
    openView('p', 'canvas-size');
    usePhotoStore.getState().edit('p', (photo) => ({
      label: 'Brighter',
      selection: photo.selection,
      steps: photo.steps.map((step) => ({
        ...step,
        values: { ...step.values, brightness: 5 },
      })),
      result: undefined,
    }));
    expect(now().steps[0].values.brightness).toBe(5);
    expect(openedView('p')).toBe('canvas-size');
  });
});
