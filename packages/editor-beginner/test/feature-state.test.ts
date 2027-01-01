import { FEATURES } from '@photo/doc';
import { describe, expect, test } from 'vitest';

import { EDITOR_FORMS } from '../src/pages/beginner-editor';
import { registerFeatureForms } from '../src/shared/lib/feature-forms';
import { featureGroups } from '../src/shared/model/feature-list';
import {
  FEATURE_STATE,
  hasButton,
  isOn,
} from '../src/shared/model/feature-state';

/** The features that are not a layer of their own. */
const named = FEATURES.filter(({ id }) => !id.startsWith('layer:'));

describe('which features the editor offers', () => {
  test('every one is on, has a screen of its own or waits for its item, once', () => {
    expect(named).toHaveLength(203);
    expect(Object.keys(FEATURE_STATE).sort()).toEqual(
      named.map(({ id }) => id).sort(),
    );
    const on = Object.keys(FEATURE_STATE).filter(isOn);
    expect(on).toHaveLength(43);
    // The photo's values and their dropper, and the tools that draw a
    // selection: not a line in the lists too.
    expect(
      Object.entries(FEATURE_STATE).flatMap(([id, state]) =>
        state === 'screen' ? [id] : [],
      ),
    ).toEqual([
      'camera-raw',
      'pick-white-balance',
      'lens-profile',
      'white-paper',
      'focus-blur',
      'straighten',
      'select-rect',
      'select-ellipse',
      'select-lasso',
      'magnetic-lasso',
      'quick-selection',
      'select-people',
      'select-object',
      'select-named',
      'select-color',
      'depth-range',
      'history-brush',
      'pattern-brush',
      'heal-blemishes',
      'heal-dust',
      'open-eyes',
      'visualize-spots',
      'photo-text',
      'feather-area',
      'transform-selection',
      'modify-selection',
      'decontaminate',
      'live-mask',
      'installed-fonts',
      'font-files',
      'variable-font',
      'tab-stops',
      'touch-type',
      'perspective',
      'warp',
      'envelope-distort',
      'three-d',
      'vector-puppet-warp',
      'liquify-tools',
      'perspective-grid',
      'attach-to-perspective',
      'straighten-warp',
      'face',
      'body',
      'assisted-culling',
      'keyword-list',
      'metadata-presets',
      'capture-time',
      'people',
      'copy-to-all',
      'sync-settings',
      'auto-sync',
      'develop-presets',
      'sky-replacement',
      'actions',
      'export-photos',
      'export-all',
      'print',
      'book',
      'web-gallery',
      'before-after',
      'slideshow',
      'work-video',
      'pen',
      'curvature',
      'edit-points',
      'average-points',
      'pencil',
      'shaper',
      'blob-brush',
      'magnetic-pen',
      'path-eraser',
      'erase-shapes',
      'smooth-tool',
      'join-tool',
      'shape-builder',
      'knife',
      'part-in-front',
      'line-tools',
      'split-into-grid',
      'offset-path',
      'simplify-path',
      'stroke-path',
      'live-paint-bucket',
      'live-paint-gaps',
      'spray-symbols',
      'symbolism',
      'symbol-overrides',
      'nine-slice',
      'appearance',
      'live-effects',
      'graphic-style',
      'swatches',
      'brush-presets',
      'custom-shapes',
      'color-guide',
      'recolor',
      'trace',
      'trace-picture',
      'text-on-path',
      'area-type',
      'area-type-options',
      'thread-text',
      'text-wrap',
      'text-effects',
      'change-case',
      'find-replace',
      'check-spelling',
      'find-font',
      'skew',
      'frame',
      'global-light',
      'layer-comps',
      'saved-selections',
      'transform-each',
      'arrange',
      'canvas-size',
      'trim-marks',
      'change-artboard',
      'fit-artboard',
      'remove-artboard',
      'guides',
      'grid',
      'document-settings',
      'count',
      'color-samples',
      'record-measurements',
      'slices',
      'color-settings',
      'libraries',
      'mockup',
      'keyframe',
      'motion',
      'pan-and-zoom',
      'transition',
      'video-clip',
      'clip-speed',
      'clip-sound',
      'detach-sound',
      'split-clip',
      'close-gaps',
    ]);
  });

  test('those on, by what they are for', () => {
    const on = (target: string) =>
      named.filter(({ id, on }) => isOn(id) && on === target).length;
    expect({
      photo: on('photo'),
      text: on('text'),
      shape: on('shape'),
      layer: on('layer'),
      several: on('several'),
      photos: on('photos'),
      area: on('area'),
    }).toEqual({
      photo: 12,
      text: 1,
      shape: 7,
      layer: 11,
      several: 8,
      photos: 1,
      area: 3,
    });
  });

  test('matting is put on a layer by a press, not laid over the photo', () => {
    expect(isOn('layer:matting')).toBe(true);
    expect(isOn('layer:decontaminate')).toBe(false);
    expect(FEATURES.find(({ id }) => id === 'layer:matting')).toMatchObject({
      on: 'layer',
    });
  });

  test('those that use an area have their buttons, and are in no list too', () => {
    expect(Object.keys(FEATURE_STATE).filter(hasButton)).toEqual([
      // Beside the values of what is selected.
      'fit-background',
      'real-size',
      'fill-area',
      'stroke-area',
      'path-from-area',
      'retouch-area',
      'delete-area',
      'mask-from-area',
      'copy-area',
      'crop-to-selection',
      // A switch of the layer's, and what it goes by.
      'clip',
      'release-clip',
      'opacity-mask',
      'combine',
      'pass-through',
      'select-same',
      'flip',
      // The columns of a sheet, in its window.
      'variables',
      // Over what is picked.
      'align',
    ]);
    const area = FEATURES.filter(({ on }) => on === 'area');
    registerFeatureForms(EDITOR_FORMS);
    const listed = featureGroups(area, 'area').flatMap(({ features }) =>
      features.map(({ id }) => id),
    );
    registerFeatureForms([]);
    expect(listed).toEqual([
      'modify-selection',
      'save-selection',
      'invert-area',
      'deselect',
      'record-measurements',
    ]);
  });
});
