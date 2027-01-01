import { getTool } from '@photo/engine-tools';
import { describe, expect, it } from 'vitest';

import {
  addBoard,
  BOARD_TOOL,
  clippedIds,
  clipTo,
  FEATURE_GROUPS,
  FEATURES,
  featuresFor,
  featureTargets,
  getFeature,
  type PhotoDocument,
  setArtboards,
} from '../src';
import { add, after, EMPTY, layered } from './fixtures';

const ids = (photo: PhotoDocument, context = {}) =>
  featuresFor(photo, context).map((feature) => feature.id);

const selected = (photo: PhotoDocument, stepId: string): PhotoDocument => ({
  ...photo,
  selection: { kind: 'step', stepId },
});

/** A layer with a shape and a text on it. */
function badge() {
  const photo = after(
    EMPTY,
    addBoard(EMPTY, {
      name: 'Badge',
      contents: [
        { toolId: 'layer:shape', values: { shape: 'rect' } },
        { toolId: 'layer:text', values: { position: 'free' } },
      ],
      others: [],
    }),
  );
  const own = photo.steps.find((step) => step.toolId === BOARD_TOOL);
  return { photo, groupId: own?.groupId ?? '', stepId: own?.id ?? '' };
}

describe('the features', () => {
  it('are each there once, every one in a group of its target', () => {
    const seen = FEATURES.map((feature) => feature.id);
    expect(new Set(seen).size).toBe(seen.length);
    for (const feature of FEATURES) {
      expect(
        FEATURE_GROUPS.some(
          (group) => group.id === feature.group && group.on === feature.on,
        ),
        feature.id,
      ).toBe(true);
    }
  });

  it('are the engine’s layers as they are, and the edits that are not a layer', () => {
    expect(getFeature('layer:adjust')).toMatchObject({
      on: 'photo',
      group: 'adjust',
      use: 'layer',
    });
    expect(getFeature('layer:text')).toMatchObject({
      on: 'photo',
      group: 'add',
    });
    expect(getFeature('layer:clone')).toMatchObject({ use: 'brush' });
    expect(getFeature('layer:crop')).toMatchObject({ group: 'canvas' });
    expect(getFeature('layer:encode')).toMatchObject({ group: 'export' });
    // Reading other open photos: a collage, a PDF.
    expect(getFeature('layer:collage')).toMatchObject({ on: 'photos' });
    // A layer's own step is never put on by itself.
    expect(getFeature('layer:board')).toBeUndefined();
    // The canvas's size and pages are edits that keep the layers in place.
    expect(getFeature('layer:canvas')).toBeUndefined();
    expect(getFeature('layer:artboards')).toBeUndefined();
    expect(getFeature('canvas-size')).toMatchObject({ group: 'canvas' });
    for (const feature of FEATURES) {
      if (feature.use === 'layer') expect(getTool(feature.id)).toBeDefined();
    }
  });
});

describe('what a photo offers', () => {
  it('on its own: the photo’s features, nothing for a layer or a selection', () => {
    const offered = ids(EMPTY);
    expect(offered).toContain('layer:adjust');
    expect(offered).toContain('select-rect');
    expect(offered).not.toContain('merge-down');
    expect(offered).not.toContain('deselect');
    expect(offered).not.toContain('layer:collage');
    expect(offered).toContain('add-artboard');
    expect(offered).not.toContain('remove-artboard');
  });

  it('with artboards: what changes and takes away a page', () => {
    const paged = after(
      EMPTY,
      setArtboards(EMPTY, [
        { name: 'Front', x: 0, y: 0, width: 10, height: 10 },
      ]),
    );
    expect(ids(paged)).toEqual(
      expect.arrayContaining(['change-artboard', 'remove-artboard']),
    );
  });

  it('with text selected: the text’s and the layer’s', () => {
    const { photo, id } = layered(EMPTY, 'layer:text', {
      values: { text: 'Hello', font: 'g:Inter', position: 'free' },
    });
    const now = selected(photo, id);
    expect(featureTargets(now)).toMatchObject({ text: id });
    const offered = ids(now);
    expect(offered).toContain('text-to-shapes');
    expect(offered).toContain('rasterize');
    expect(offered).toContain('flip');
    expect(offered).not.toContain('to-path');
  });

  it('with a shape selected: it becomes a path; a path’s points are edited', () => {
    const shape = layered(EMPTY, 'layer:shape', { values: { shape: 'rect' } });
    expect(ids(selected(shape.photo, shape.id))).toContain('to-path');
    expect(ids(selected(shape.photo, shape.id))).not.toContain('edit-points');
    const path = layered(EMPTY, 'layer:path');
    expect(ids(selected(path.photo, path.id))).toContain('edit-points');
  });

  it('with a picture selected: it bends', () => {
    const { photo, id } = layered(EMPTY, 'layer:bitmap', {
      values: { asset: 'a' },
    });
    const now = selected(photo, id);
    expect(featureTargets(now).picture).toBe(id);
    expect(ids(now)).toEqual(expect.arrayContaining(['perspective', 'warp']));
  });

  it('with a layer of things selected: the layer, by its group', () => {
    const { photo, groupId, stepId } = badge();
    const now: PhotoDocument = {
      ...photo,
      selection: { kind: 'group', groupId },
    };
    expect(featureTargets(now)).toEqual({
      layer: { id: groupId, stepId, groupId },
    });
    expect(ids(now)).not.toContain('text-to-shapes');
    expect(ids(now)).toEqual(
      expect.arrayContaining(['rasterize', 'pass-through']),
    );
  });

  // The photo picks the thing, a row of the layers its layer: one thing.
  it.each([
    ['layer:text', 'text', 'text-to-shapes', { font: 'g:Inter' }],
    ['layer:shape', 'shape', 'to-path', { shape: 'rect' }],
    ['layer:image', 'picture', 'warp', {}],
    ['layer:instance', 'layer', 'break-instance', {}],
  ] as const)(
    'with a layer that holds one thing, that thing, however it is selected: %s',
    (toolId, on, feature, values) => {
      const under = add(EMPTY, 'layer:shape', { values: { shape: 'rect' } });
      const { photo, id } = layered(under, toolId, { values });
      const groupId = photo.steps.find((step) => step.id === id)?.groupId ?? '';
      const own = photo.steps.find(
        (step) => step.groupId === groupId && step.toolId === BOARD_TOOL,
      );
      const thing = selected(photo, id);
      expect(featureTargets(thing)).toEqual({
        layer: { id, stepId: id, groupId },
        ...(on === 'layer' ? {} : { [on]: id }),
      });
      const offered = ids(thing);
      // Its own, and what its whole layer can: go into the one under it.
      expect(offered).toContain(feature);
      expect(offered).toContain('merge-down');
      for (const selection of [
        { kind: 'group', groupId },
        { kind: 'step', stepId: own?.id ?? '' },
      ] as const) {
        const row = { ...photo, selection };
        expect(featureTargets(row)).toEqual(featureTargets(thing));
        expect(ids(row)).toEqual(offered);
      }
    },
  );

  it('with a thing among others on its layer: the thing alone', () => {
    const { photo, groupId } = badge();
    const text = photo.steps.find((step) => step.toolId === 'layer:text');
    const id = text?.id ?? '';
    expect(text?.groupId).toBe(groupId);
    expect(featureTargets(selected(photo, id))).toEqual({
      text: id,
      layer: { id, stepId: id },
    });
  });

  it('with the thing or its layer clipped: a way to release either', () => {
    const under = layered(EMPTY, 'layer:shape', { values: { shape: 'rect' } });
    const { photo, id } = layered(under.photo, 'layer:text');
    const groupId = photo.steps.find((step) => step.id === id)?.groupId ?? '';
    for (const clipped of [id, groupId]) {
      const now = after(photo, clipTo(photo, { ids: [clipped], by: under.id }));
      expect(ids(selected(now, id))).toContain('release-clip');
      const row: PhotoDocument = {
        ...now,
        selection: { kind: 'group', groupId },
      };
      expect(ids(row)).toContain('release-clip');
      expect(clippedIds(now, featureTargets(row))).toEqual([clipped]);
    }
    expect(ids(selected(photo, id))).not.toContain('release-clip');
  });

  it('with an area selected: what works on it', () => {
    const area = {
      parts: [
        {
          op: 'add' as const,
          shape: {
            kind: 'rect' as const,
            rect: { x: 0, y: 0, width: 0.5, height: 0.5 },
          },
        },
      ],
      feather: 0,
      invert: false,
    };
    const offered = ids({ ...EMPTY, area });
    expect(offered).toEqual(
      expect.arrayContaining([
        'fill-area',
        'delete-area',
        'invert-area',
        'deselect',
      ]),
    );
    // A mask needs a layer to go on.
    expect(offered).not.toContain('mask-from-area');
  });

  it('with shapes picked together: they combine, align and arrange', () => {
    const one = layered(EMPTY, 'layer:shape', { values: { shape: 'rect' } });
    const two = layered(one.photo, 'layer:shape', {
      values: { shape: 'ellipse' },
    });
    const offered = ids(two.photo, { picked: [one.id, two.id] });
    expect(offered).toEqual(
      expect.arrayContaining(['combine', 'align', 'arrange', 'flip']),
    );
    // One alone is not several.
    expect(ids(two.photo, { picked: [one.id] })).not.toContain('align');
  });

  it('takes layers picked in the list as the one thing each holds', () => {
    let photo = EMPTY;
    for (const shape of ['rect', 'ellipse']) {
      photo = after(
        photo,
        addBoard(photo, {
          name: shape,
          contents: [{ toolId: 'layer:shape', values: { shape } }],
          others: [],
        }),
      );
    }
    const boards = photo.steps.filter((step) => step.toolId === BOARD_TOOL);
    const shapes = photo.steps.filter((step) => step.toolId === 'layer:shape');
    const picked = boards.map((step) => step.id);
    const offered = ids(photo, { picked });
    for (const id of ['combine', 'live-blend', 'compound-path', 'merge']) {
      expect(offered).toContain(id);
    }
    const targets = featureTargets(photo, { picked });
    expect(targets.several).toEqual(picked);
    expect(targets.things).toEqual(shapes.map((step) => step.id));
  });

  it('with other photos open: what takes several', () => {
    const offered = ids(EMPTY, { photos: 3 });
    expect(offered).toEqual(
      expect.arrayContaining(['layer:collage', 'copy-to-all', 'export-all']),
    );
  });
});
