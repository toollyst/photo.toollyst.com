// Reading the photos: which are open, one photo's layers, and what it
// offers now.

import { jsonResult, type Tool, tool } from '@photo/director-mcp';
import { type FeatureTarget, featuresFor } from '@photo/doc';
import { z } from 'zod';

import type { PhotoAccess } from './deps';
import { describePhoto } from './describe';
import { PhotoId, photoOf } from './target';

export function readTools(deps: PhotoAccess): Tool[] {
  return [
    tool({
      name: 'list_photos',
      title: 'Look at the open photos',
      description:
        'The open photos in order: id, file name, size in pixels, step count, which one the person is editing, and whether it has proposals not yet accepted. Start here.',
      scope: 'read',
      readOnly: true,
      input: z.object({}).describe('Nothing.'),
      run: async (_input, context) => {
        const { photos, activeId } = deps.photos(context);
        return jsonResult({
          editing: activeId,
          photos: photos.map((photo) => ({
            photoId: photo.id,
            name: photo.name,
            width: photo.width,
            height: photo.height,
            steps: photo.document.steps.length,
            proposed: photo.proposed,
          })),
        });
      },
    }),
    tool({
      name: 'get_photo',
      title: 'Look at a photo’s layers',
      description:
        'One photo’s steps as the layer stack shows them: canvas steps (crop, size), the layers bottom up (an element, or a layer holding text, shapes and images), export settings. A line each: id, element, summary; hidden or locked when so. Ask for values only when needed. No pixels.',
      scope: 'read',
      readOnly: true,
      input: z
        .object({
          photoId: PhotoId,
          detail: z
            .string()
            .min(1)
            .nullable()
            .describe(
              'null: a line per step. "layers": also the values that differ from defaults. A stepId or groupId: that one with every value.',
            ),
        })
        .describe('Which photo, and how much of it.'),
      run: async ({ photoId, detail }, context) =>
        jsonResult(
          describePhoto(
            photoOf(deps, context, photoId).photo,
            detail === null || detail === 'summary'
              ? 'summary'
              : detail === 'layers'
                ? 'layers'
                : { id: detail },
          ),
        ),
    }),
    tool({
      name: 'get_features',
      title: 'See what a photo offers now',
      description:
        'The features that work now on what the photo holds and what is selected (or `select`, or the steps `picked` together), by what each works on, each with the tool that does it. The same list the editor’s screens are built from. Every element of help("elements") also goes on with add_layer.',
      scope: 'read',
      readOnly: true,
      input: z
        .object({
          photoId: PhotoId,
          select: z
            .string()
            .min(1)
            .nullable()
            .describe(
              'A stepId or groupId, looked at as if selected. null: the selection as it is.',
            ),
          picked: z
            .array(z.string().min(1))
            .nullable()
            .describe('Step ids picked together (two or more). null: none.'),
        })
        .describe('Which photo, and what to look at as selected.'),
      run: async ({ photoId, select, picked }, context) => {
        const { photo } = photoOf(deps, context, photoId);
        const { document } = photo;
        const selection =
          select === null
            ? document.selection
            : document.groups[select]
              ? ({ kind: 'group', groupId: select } as const)
              : ({ kind: 'step', stepId: select } as const);
        const offered = featuresFor(
          { ...document, selection },
          { picked: picked ?? [], photos: deps.photos(context).photos.length },
        );
        const on: Partial<Record<FeatureTarget, string[]>> = {};
        for (const feature of offered) {
          // The layers are help("elements"); only the rest is listed.
          if (feature.use === 'layer') continue;
          const tool = FEATURE_TOOLS[feature.id] ?? 'add_layer';
          on[feature.on] = [
            ...(on[feature.on] ?? []),
            `${feature.id} (${tool})`,
          ];
        }
        return jsonResult({ photoId, on });
      },
    }),
  ];
}

/** The tool that does each feature that is not a layer. */
export const FEATURE_TOOLS: Record<string, string> = {
  stamp: 'layer',
  trace: 'trace',
  'trace-picture': 'trace',
  pen: 'add_layer',
  face: 'reshape_face',
  body: 'reshape_body',
  'canvas-size': 'canvas_size',
  'add-artboard': 'artboards',
  'change-artboard': 'artboards',
  'remove-artboard': 'artboards',
  'reveal-all': 'canvas_size',
  'fit-artboard': 'artboards',
  'trim-marks': 'path_ops',
  'replace-contents': 'layer',
  'symbol-overrides': 'set_values',
  'linked-copy': 'add_layer',
  'repeat-layer': 'add_layer',
  'break-instance': 'layer',
  'nine-slice': 'set_values',
  'straighten-warp': 'reshape',
  'sky-replacement': 'replace_sky',
  'text-wrap': 'layer',
  'live-paint-bucket': 'path_ops',
  'live-paint-gaps': 'set_values',
  'expand-live-paint': 'path_ops',
  'release-live-paint': 'path_ops',
  'release-compound-path': 'path_ops',
  'compound-path': 'combine_shapes',
  'auto-align-layers': 'align',
  'auto-blend-layers': 'align',
  'layer-comps': 'comps',
  variables: 'variables',
  'data-sets': 'variables',
  straighten: 'straighten',
  count: 'count',
  'color-samples': 'color_samples',
  'record-measurements': 'measurements',
  'scale-bar': 'measurements',
  slices: 'slices',
  swatches: 'swatches',
  recolor: 'recolor',
  'color-guide': 'swatches',
  'brush-presets': 'swatches',
  'custom-shapes': 'swatches',
  'develop-presets': 'copy_to_all_photos',
  libraries: 'libraries',
  'font-files': 'open_image',
  'installed-fonts': 'installed_fonts',
  'variable-font': 'font_axes',
  'tab-stops': 'text_style',
  'touch-type': 'text_style',
  'assisted-culling': 'cull',
  'camera-raw': 'add_layer',
  'pick-white-balance': 'pick_white_balance',
  'focus-blur': 'focus_blur',
  actions: 'actions',
  'capture-time': 'set_metadata',
  people: 'people',
  'keyword-list': 'keywords',
  'metadata-presets': 'metadata_presets',
  guides: 'guides',
  grid: 'guides',
  'perspective-grid': 'guides',
  'attach-to-perspective': 'reshape',
  mockup: 'reshape',
  'document-settings': 'guides',
  'color-settings': 'color_settings',
  'select-rect': 'select_area',
  'select-ellipse': 'select_area',
  'select-lasso': 'select_area',
  'magnetic-lasso': 'select_area',
  'quick-selection': 'select_area',
  'select-subject': 'select_area',
  'select-sky': 'select_area',
  'select-people': 'select_area',
  'select-object': 'select_area',
  'select-named': 'select_area',
  'depth-range': 'select_area',
  'select-focus': 'select_area',
  'select-color': 'select_area',
  'select-all': 'select_area',
  'live-mask': 'select_area',
  perspective: 'reshape',
  warp: 'reshape',
  appearance: 'set_values',
  'text-to-shapes': 'layer',
  'text-on-path': 'layer',
  'area-type': 'layer',
  'area-type-options': 'set_values',
  'thread-text': 'layer',
  'to-path': 'layer',
  'edit-points': 'edit_path',
  'outline-stroke': 'path_ops',
  'offset-path': 'path_ops',
  'add-anchor-points': 'path_ops',
  'average-points': 'edit_path',
  'split-into-grid': 'path_ops',
  'divide-objects-below': 'path_ops',
  'clean-up': 'path_ops',
  'simplify-path': 'path_ops',
  'smooth-path': 'path_ops',
  'live-effects': 'set_values',
  'text-effects': 'set_values',
  'expand-appearance': 'path_ops',
  'create-gradient-mesh': 'path_ops',
  'envelope-distort': 'set_values',
  'vector-puppet-warp': 'reshape',
  'three-d': 'set_values',
  'video-clip': 'timeline',
  'clip-speed': 'timeline',
  'clip-sound': 'timeline',
  'detach-sound': 'timeline',
  'split-clip': 'timeline',
  'close-gaps': 'timeline',
  transition: 'timeline',
  keyframe: 'timeline',
  motion: 'timeline',
  'pan-and-zoom': 'timeline',
  'merge-down': 'layer',
  rasterize: 'layer',
  'fit-background': 'layer',
  'real-size': 'real_size',
  clip: 'clip',
  'opacity-mask': 'clip',
  frame: 'layer',
  'select-same': 'select',
  'pass-through': 'layer',
  'release-clip': 'clip',
  flip: 'reshape',
  skew: 'reshape',
  'fill-area': 'selection',
  'stroke-area': 'selection',
  'path-from-area': 'selection',
  'retouch-area': 'retouch',
  'delete-area': 'selection',
  'mask-from-area': 'selection',
  'copy-area': 'selection',
  'feather-area': 'selection',
  'modify-selection': 'selection',
  'transform-selection': 'selection',
  'invert-area': 'selection',
  'save-selection': 'channels',
  'saved-selections': 'channels',
  'crop-to-selection': 'selection',
  'history-brush': 'snapshots',
  'pattern-brush': 'add_layer',
  'heal-blemishes': 'heal_blemishes',
  'heal-dust': 'dust',
  'open-eyes': 'open_eyes',
  'photo-text': 'text_to_layer',
  'visualize-spots': 'spots',
  deselect: 'selection',
  align: 'align',
  'transform-each': 'transform',
  'transform-again': 'transform',
  arrange: 'arrange',
  combine: 'combine_shapes',
  'make-live-paint': 'combine_shapes',
  'make-with-top-object': 'combine_shapes',
  merge: 'layer',
  'copy-to-all': 'copy_to_all_photos',
  'sync-settings': 'copy_to_all_photos',
  'match-exposure': 'copy_to_all_photos',
  'auto-settings': 'copy_to_all_photos',
  'lens-profile': 'copy_to_all_photos',
  'white-paper': 'copy_to_all_photos',
  'auto-sync': 'copy_to_all_photos',
  'export-all': 'export',
  'export-photos': 'export_photos',
  print: 'print_photos',
  slideshow: 'slideshow_photos',
  'work-video': 'work_video',
  book: 'book_photos',
  'web-gallery': 'web_gallery',
  'before-after': 'before_after',
  'graphic-style': 'swatches',
  'global-light': 'guides',
  'make-pattern': 'swatches',
  curvature: 'paint',
  'find-replace': 'find_text',
  'check-spelling': 'find_text',
  'change-case': 'find_text',
  'smart-punctuation': 'find_text',
  'find-font': 'find_text',
  'magnetic-pen': 'paint',
  'line-tools': 'paint',
  'stroke-path': 'paint',
  decontaminate: 'set_values',
  pencil: 'paint',
  'path-eraser': 'paint',
  'smooth-tool': 'paint',
  'join-tool': 'paint',
  'live-blend': 'blend',
  'objects-on-path': 'arrange',
  'liquify-tools': 'paint',
  shaper: 'paint',
  'spray-symbols': 'paint',
  symbolism: 'paint',
  'blob-brush': 'paint',
  'erase-shapes': 'paint',
  knife: 'shape_builder',
  'shape-builder': 'shape_builder',
  'part-in-front': 'shape_builder',
  'layer:clone': 'retouch',
  'layer:heal': 'retouch',
  'layer:dodge': 'retouch',
  'layer:rub': 'retouch',
  'layer:inpaint': 'retouch',
  'layer:patch': 'retouch',
  'layer:liquify': 'liquify',
};
