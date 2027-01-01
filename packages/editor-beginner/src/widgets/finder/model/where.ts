import {
  askExport,
  askPages,
  askPaste,
  askPlay,
  askWorkVideo,
  changeTogether,
  copyEdits,
  type FeatureId,
  goHome,
  requestExport,
  selectOne,
  usePhotoStore,
} from '@photo/editor';
import { openWords } from '../../../features/area-tools';
import { pressWork } from '../../../features/area-work';
import { openSheet } from '../../../features/data-sheet';
import { showFits } from '../../../features/fit-background';
import {
  type EraserWay,
  type PencilWay,
  setHandPaths,
} from '../../../features/hand-paths';
import {
  askClip,
  askMotion,
  closeUp,
  pickMedia,
  splitHere,
  useMotion,
} from '../../../features/motion';
import { usePart } from '../../../features/reshape-tools';
import { type BuildWay, useBuildWay } from '../../../features/shape-builder';
import type { FEATURE_STATE } from '../../../shared/model/feature-state';
import { openImageSize } from '../../../shared/model/image-size';
import { useBeginner } from '../../../shared/model/stage/beginner';
import { openForm } from '../../../shared/model/stage/opened-view';
import { reveal } from '../lib/reveal';

/*
 * Where each feature with a screen or a button of its own is, for finding
 * it by its name. The rest are pressed by name (`pressFeatureNamed`). A
 * feature that gets a screen doesn't compile until it says where that is.
 */

/** What is with the values of the layer selected: brought into view, by what marks it there. */
/** `one`: only one layer has it, not several picked together. */
type Beside = { beside: string; one?: true };

export type Where =
  /** What it asks for opens in place of the values (`registerFeatureForms`). */
  | 'form'
  /** A tool, taken in hand; with `way`, set first to what of it does this. */
  | { tool: string; way?: () => void }
  /** What a command's key does. */
  | { key: string }
  /** A group of the photo's own values. */
  | { group: string }
  | Beside
  /** In the menu of what is selected, a line for each of its ways. */
  | { menu: string }
  /** Another feature, which is this one under its own name. */
  | { does: FeatureId }
  /** Something else that opens, or is done. */
  | { opens: (photoId: string) => unknown };

type State = typeof FEATURE_STATE;
/** The features that have a screen or a button of their own. */
type Own = {
  [Id in keyof State]: State[Id] extends 'screen' | 'button' ? Id : never;
}[keyof State];

const pencil = (way: PencilWay): Where => ({
  tool: 'pencil',
  way: () => setHandPaths({ pencil: way }),
});
const eraser = (way: EraserWay): Where => ({
  tool: 'path-eraser',
  way: () => setHandPaths({ eraser: way }),
});
const build = (way: BuildWay): Where => ({
  tool: 'shape-builder',
  way: () => useBuildWay.setState({ way }),
});
const work = (id: Parameters<typeof pressWork>[1]): Where => ({
  opens: (photoId) => pressWork(photoId, id),
});
const pages = (kind: Parameters<typeof askPages>[1]): Where => ({
  opens: (photoId) => askPages([photoId], kind),
});
/** A part of the timeline under the photo; `isWhole`: of the whole picture, no layer. */
const motion = (
  part: Parameters<typeof askMotion>[0],
  isWhole = false,
): Where => ({
  opens: (photoId) => {
    if (isWhole) selectOne(photoId, { kind: 'output' });
    askMotion(part, isWhole);
  },
});
/** Something done on the timeline, opened for it. */
const timeline = (does: (photoId: string) => unknown): Where => ({
  opens: (photoId) => {
    useMotion.setState({ on: true });
    void does(photoId);
  },
});
const add = (tab: string): Where => ({
  opens: () => useBeginner.getState().showAdd(tab),
});
/** Over many photos: with those on Home. */
const HOME: Where = { opens: () => goHome() };
const EFFECTS: Where = { beside: '[data-effects]' };
/** One of what fits a picture to what is under it, turned on. */
const fit = (kind: Parameters<typeof showFits>[1]): Where => ({
  opens: (photoId) => showFits(photoId, kind),
});

export const WHERE: Record<Own, Where> = {
  'camera-raw': { group: 'light' },
  'pick-white-balance': { tool: 'white-balance' },
  'lens-profile': { group: 'lens' },
  'white-paper': { group: 'lens' },
  'focus-blur': { tool: 'blur-focus' },
  straighten: { tool: 'crop' },

  'select-rect': { tool: 'select-rect' },
  'select-ellipse': { tool: 'select-ellipse' },
  'select-lasso': { tool: 'select-lasso' },
  'magnetic-lasso': { tool: 'magnetic-lasso' },
  'quick-selection': { tool: 'quick-selection' },
  'select-people': { tool: 'select-people' },
  'select-object': { tool: 'select-object' },
  'select-color': { tool: 'select-color' },
  // The words are asked for with every tool that selects.
  'select-named': {
    tool: 'select-object',
    way: () => {
      openWords();
      reveal(() => document.querySelector('[data-named]'));
    },
  },
  'depth-range': { tool: 'depth-range' },

  'history-brush': { tool: 'history-brush' },
  'pattern-brush': { tool: 'pattern-brush' },
  'heal-blemishes': { tool: 'blemishes' },
  'heal-dust': { tool: 'dust' },
  'photo-text': { tool: 'photo-text' },
  'open-eyes': {
    tool: 'faces',
    way: () => usePart.setState({ part: 'eyes' }),
  },
  'visualize-spots': { tool: 'heal' },

  'feather-area': { tool: 'refine-edge' },
  'transform-selection': { tool: 'transform-area' },
  'modify-selection': 'form',
  decontaminate: 'form',
  'sky-replacement': 'form',
  'fill-area': work('fill'),
  'stroke-area': work('stroke'),
  'path-from-area': work('path'),
  'retouch-area': work('move'),
  'delete-area': work('erase'),
  'mask-from-area': work('mask'),
  'copy-area': work('layer'),
  'crop-to-selection': work('crop'),

  'live-mask': { tool: 'mask' },
  clip: { beside: '[data-only-below]' },
  'fit-background': { beside: '[data-fit]', one: true },
  'real-size': { beside: '[data-real-size]', one: true },
  'release-clip': { beside: '[data-only-below]' },
  'opacity-mask': { beside: '[data-only-below]' },

  'installed-fonts': { beside: '[data-text-font]', one: true },
  'font-files': { beside: '[data-text-font]', one: true },
  'variable-font': { beside: '[data-font-axes]', one: true },
  'tab-stops': { beside: '[data-text-tabs]', one: true },
  'touch-type': { tool: 'one-letter' },

  perspective: { tool: 'corners' },
  warp: { tool: 'warp' },
  'envelope-distort': { tool: 'warp' },
  'three-d': { tool: 'three-d' },
  mockup: { tool: 'mockup' },

  keyframe: motion('values'),
  motion: motion('moves'),
  transition: motion('transition'),
  'pan-and-zoom': motion('moves', true),
  'clip-speed': timeline(askClip),
  'clip-sound': timeline(askClip),
  'detach-sound': timeline(askClip),
  'video-clip': timeline(pickMedia),
  'split-clip': timeline(splitHere),
  'close-gaps': timeline(closeUp),
  'vector-puppet-warp': { tool: 'pins' },
  'liquify-tools': { tool: 'liquify' },
  'perspective-grid': { tool: 'perspective-grid' },
  'attach-to-perspective': { tool: 'perspective-grid' },
  'straighten-warp': { tool: 'planes' },
  face: { tool: 'faces' },
  body: { tool: 'bodies' },

  'assisted-culling': HOME,
  'keyword-list': HOME,
  'metadata-presets': HOME,
  'capture-time': HOME,
  people: HOME,

  'copy-to-all': {
    opens: async (photoId) => {
      const others = usePhotoStore
        .getState()
        .tabs.filter((id) => id !== photoId);
      if (await copyEdits(photoId, true)) askPaste(others);
    },
  },
  'sync-settings': { key: 'edits.paste' },
  'auto-sync': { opens: () => changeTogether(true) },
  'develop-presets': { key: 'edits.paste' },

  actions: { opens: (photoId) => askPlay([photoId]) },

  'export-photos': { key: 'edits.export' },
  'export-all': {
    opens: () => askExport(usePhotoStore.getState().tabs),
  },

  print: pages('print'),
  book: pages('book'),
  'web-gallery': pages('gallery'),
  'before-after': pages('before-after'),
  slideshow: pages('slideshow'),
  'work-video': { opens: askWorkVideo },

  pen: { tool: 'pen' },
  curvature: { tool: 'curvature' },
  'edit-points': { tool: 'edit-points' },
  'average-points': { tool: 'edit-points' },

  pencil: pencil('line'),
  shaper: pencil('shape'),
  'blob-brush': pencil('blob'),
  'magnetic-pen': pencil('edge'),
  'path-eraser': eraser('erase'),
  'erase-shapes': eraser('erase'),
  'smooth-tool': eraser('smooth'),
  'join-tool': eraser('join'),

  combine: { menu: 'combine' },
  'shape-builder': build('join'),
  knife: build('cut'),
  'part-in-front': build('front'),
  'line-tools': { tool: 'line-shapes' },
  'split-into-grid': 'form',
  'offset-path': 'form',
  'simplify-path': 'form',
  'stroke-path': 'form',

  'live-paint-bucket': { tool: 'paint-bucket' },
  'live-paint-gaps': { tool: 'paint-bucket' },

  'spray-symbols': { tool: 'symbol-sprayer' },
  symbolism: { tool: 'symbol-sprayer' },

  'symbol-overrides': { beside: '[data-original]', one: true },
  'nine-slice': { beside: '[data-original]', one: true },

  appearance: { beside: '[data-appearance]', one: true },
  'live-effects': EFFECTS,
  'graphic-style': { beside: '[data-styles]' },
  swatches: 'form',
  'brush-presets': { tool: 'brush' },
  'custom-shapes': add('shapes'),
  'color-guide': { opens: (photoId) => openForm(photoId, 'swatches') },
  recolor: 'form',

  trace: 'form',
  'trace-picture': 'form',

  'text-on-path': { tool: 'text-onto' },
  'area-type': { tool: 'text-onto' },
  'area-type-options': { beside: '[data-text-layout]', one: true },
  'thread-text': { tool: 'next-text-box' },
  'text-wrap': { beside: '[data-text-wrap]', one: true },
  'text-effects': EFFECTS,
  'change-case': { menu: 'case' },

  'find-replace': { tool: 'find-words' },
  'check-spelling': { tool: 'find-words' },
  'find-font': { tool: 'find-words' },

  'pass-through': { beside: '[data-layer-mix]' },
  'select-same': { menu: 'same' },
  flip: { menu: 'flip' },
  skew: 'form',
  frame: 'form',

  'global-light': 'form',

  'layer-comps': 'form',
  'saved-selections': 'form',
  variables: { opens: openSheet },

  align: { menu: 'align' },
  'transform-each': 'form',
  arrange: 'form',

  'canvas-size': 'form',
  'trim-marks': 'form',
  'change-artboard': { tool: 'artboard' },
  'fit-artboard': { tool: 'artboard' },
  'remove-artboard': { tool: 'artboard' },

  guides: 'form',
  grid: 'form',
  'document-settings': 'form',
  count: { tool: 'count' },
  'color-samples': { tool: 'color-samples' },
  'record-measurements': 'form',

  slices: { tool: 'slice' },

  'color-settings': { key: 'view.print' },

  libraries: add('library'),
};

/** The group of the photo's values a tool's button is in: opened with it. */
export const TOOL_GROUPS: Readonly<Record<string, string>> = {
  'white-balance': 'color',
  'curve-pick': 'curve',
  'color-pull': 'mixer',
  'point-pick': 'point-color',
  'perspective-lines': 'perspective',
};

const EXPORT: Where = {
  opens: requestExport,
};

/**
 * The layers another screen adds than the Add sheet (`ELSEWHERE`), and the
 * photo's own: where each is.
 */
export const LAYER_WHERE: Readonly<Record<string, Where>> = {
  crop: { tool: 'crop' },
  transform: { tool: 'crop' },
  'perspective-crop': { tool: 'perspective-crop' },
  clone: { tool: 'clone' },
  heal: { tool: 'heal' },
  inpaint: { tool: 'erase' },
  patch: { tool: 'patch' },
  dodge: { tool: 'dodge' },
  rub: { tool: 'rub' },
  liquify: { tool: 'liquify' },
  puppet: { tool: 'pins' },
  'perspective-warp': { tool: 'planes' },
  face: { tool: 'faces' },
  body: { tool: 'bodies' },
  'red-eye': { tool: 'red-eye' },
  upscale: { opens: openImageSize },
  stack: { key: 'edits.merge' },
  panorama: { key: 'edits.merge' },
  collage: { opens: () => askPages(usePhotoStore.getState().tabs, 'collage') },
  encode: EXPORT,
  split: { tool: 'slice' },
  pdf: EXPORT,
  'convert-profile': EXPORT,
  'assign-profile': { opens: (id) => openForm(id, 'layer:assign-profile') },
  path: { tool: 'pen' },
  'gradient-mesh': { does: 'create-gradient-mesh' },
  'live-paint': { tool: 'paint-bucket' },
  instance: { does: 'linked-copy' },
  symbols: { tool: 'symbol-sprayer' },
  repeat: { does: 'repeat-layer' },
  dimension: { tool: 'dimension' },
  bitmap: { does: 'rasterize' },
  video: { does: 'video-clip' },
  audio: { does: 'video-clip' },
  timeline: { key: 'view.motion' },
  animation: { key: 'view.motion' },
  canvas: { opens: (id) => openForm(id, 'canvas-size') },
  artboards: { tool: 'artboard' },
  decontaminate: { opens: (id) => openForm(id, 'decontaminate') },
  harmonize: fit('harmonize'),
  'match-focus': fit('match-focus'),
  'match-grain': fit('match-grain'),
  'light-wrap': fit('light-wrap'),
  'cast-shadow': fit('cast-shadow'),
};

export const whereIs = (id: FeatureId): Where | undefined =>
  (WHERE as Partial<Record<FeatureId, Where>>)[id];
