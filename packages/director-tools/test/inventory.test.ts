// What an agent can do, all of it, through the small surface
// (docs/desktop-strategy.md §1, item 2): "complete control, and short as a
// result". The listed tools are a few; everything else is a method of
// run's `photo` and is described by help. This file holds both ends:
//
// - CAPABILITIES: what an agent could do on 2026-10-08, tool by tool, with
//   the choices each offers. None may be lost, unless the screen it moved
//   is gone (release 1's studio has no docked windows, Start or Samples
//   page: set_window went, and show takes Home).
//   The tool catalogue, recipes, ready-made layers and ID photos went with
//   the tool concept (2026-10-19): what can be added is the engine's layers.
// - The sweeps: every tool any provider has, every engine layer and prop,
//   every element is reachable and described. A tool or layer added later
//   joins by itself, and fails here if it can't be reached.

import {
  type JsonObject,
  jsonResult,
  type Mode,
  type Provider,
  tool,
} from '@photo/director-mcp';
import {
  BRUSH_KEYS,
  DASH_KEYS,
  getLayerSpec,
  layerSchema,
  layerSpecs,
  MASK_PROPS,
  PATTERN_FILL_KEYS,
  RADIAL_FILL_KEYS,
  STYLE_PROPS,
  THREE_D_KEYS,
  WRAP_PROPS,
} from '@photo/engine';
import { getTool, layerMenu, layerTools } from '@photo/engine-tools';
import { describe, expect, test, vi } from 'vitest';
import { z } from 'zod';

import { propInput, toolFields } from '../src';
import { createMemoryWindow, type MemoryWindow } from '../testing';
import { connectAgent } from './connect';

// This file sweeps every tool, every engine layer and every field of them
// through run and help: one to five seconds a test alone, many times that
// when turbo runs every package's tests at once on a loaded machine, so
// its tests may take a minute rather than Vitest's five seconds.
vi.setConfig({ testTimeout: 60_000 });

/**
 * An agent of the window as served (by default changing photos directly),
 * whose scripts throw what fails and give back what they did.
 */
async function connect(
  window: MemoryWindow,
  {
    desktop = false,
    mode = 'auto',
    more = [],
  }: { desktop?: boolean; mode?: Mode; more?: Provider[] } = {},
) {
  const agent = await connectAgent(window, mode, { desktop, more });
  const run = async (code: string) => {
    const { result, data } = await agent.run(code, 60);
    if (result.isError) throw new Error(String(data.error));
    return data as JsonObject;
  };
  return { ...agent, run };
}

/** `add_layer` → `addLayer`. */
const camel = (name: string) =>
  name.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase());

/**
 * Everything an agent could do on 2026-10-08, by tool, with the choices
 * (actions, formats, ways) its help must still name. A tool's behaviour is
 * tested in providers.test.ts; here, that each is still there to reach.
 */
const CAPABILITIES: {
  what: string;
  tool: string;
  names?: string[];
  desktop?: boolean;
}[] = [
  { what: 'see the open photos', tool: 'list_photos' },
  {
    what: 'see what a photo offers now, by what is selected',
    tool: 'get_features',
    names: ['select', 'picked'],
  },
  {
    what: 'read a photo’s steps, at any detail',
    tool: 'get_photo',
    names: ['detail'],
  },
  {
    what: 'add any engine layer, on a layer or alone',
    tool: 'add_layer',
    names: ['toolId', 'values', 'layerId'],
  },
  {
    what: 'set any field, and any prop of a step’s layers',
    tool: 'set_values',
    names: ['values', 'props'],
  },
  {
    what: 'put fields, or all of a layer’s own, back to their defaults',
    tool: 'set_values',
    names: ['reset', '"all"'],
  },
  {
    what: 'set a layer’s style: shadows, glows, stroke, color overlay',
    tool: 'set_values',
    names: ['help("styles")'],
  },
  {
    what: 'an outline’s ends, corners, dashes, place and arrowheads',
    tool: 'set_values',
    names: ['help("strokes")'],
  },
  {
    what: 'Illustrator’s brushes on an outline: calligraphic, scatter, art, pattern, bristle',
    tool: 'set_values',
    names: ['help("brushes")'],
  },
  {
    what: 'recolor parts of a symbol in one instance alone (dynamic symbols: its overrides)',
    tool: 'set_values',
    names: ['values', 'props'],
  },
  {
    what: 'keep a scaled instance’s corners their size (9-slice scaling: its nineSlice and slices)',
    tool: 'set_values',
    names: ['values', 'props'],
  },
  {
    what: 'Photoshop’s paint symmetry: a paint layer’s strokes mirrored or turned round a center (its symmetry)',
    tool: 'set_values',
    names: ['values', 'props'],
  },
  { what: 'hide and show', tool: 'set_hidden', names: ['hidden'] },
  { what: 'remove', tool: 'remove' },
  {
    what: 'move up and down, or to a place',
    tool: 'move',
    names: ['"up"', '"down"', '"over"', '"under"', '"in"', 'of'],
  },
  {
    what: 'put steps on one layer',
    tool: 'group_into_layer',
    names: ['stepIds'],
  },
  {
    what: 'put layers in a layer, in a layer given (layers in layers)',
    tool: 'group_into_layer',
    names: ['layerId'],
  },
  {
    what: 'move a step or a layer into a layer, or out of every layer',
    tool: 'move_into_layer',
    names: ['layerId'],
  },
  {
    what: 'what a layer’s menu does to one step or group',
    tool: 'layer',
    names: [
      '"lock"',
      '"unlock"',
      '"link"',
      '"unlink"',
      '"reset_transform"',
      '"duplicate"',
      '"copy_to"',
      '"css"',
      '"flatten_effects"',
      '"flatten_masks"',
      '"effects_to_layers"',
      '"tidy"',
      '"ungroup"',
      '"rename"',
      '"mark"',
      '"to_path"',
      '"on_path"',
      '"in_shape"',
      '"thread"',
      '"unthread"',
      '"merge"',
      '"rasterize"',
      '"stamp"',
      '"break"',
      '"frame"',
      '"replace"',
    ],
  },
  { what: 'use a photo’s layers on all photos', tool: 'copy_to_all_photos' },
  {
    what: 'sync chosen settings to chosen photos, as Lightroom does',
    tool: 'copy_to_all_photos',
    names: [
      'to',
      'only',
      '"white-balance"',
      '"tone"',
      '"masks"',
      '"crop"',
      '"layers"',
    ],
  },
  {
    what: 'sync chosen settings into works in Recent that aren’t open',
    tool: 'copy_to_all_photos',
    names: ['workId', 'list_recent'],
  },
  {
    what: 'match other photos’ exposure to one’s brightness, as Lightroom does',
    tool: 'copy_to_all_photos',
    names: ['action', '"match_exposures"'],
  },
  {
    what: 'Lightroom’s Auto white balance and tone, each photo measured',
    tool: 'copy_to_all_photos',
    names: ['"auto"'],
  },
  {
    what: 'values moved a little from where each photo has them',
    tool: 'copy_to_all_photos',
    names: ['"nudge"', 'by'],
  },
  {
    what: 'the white balance dropper: a place that should be gray, a RAW’s on its camera data',
    tool: 'pick_white_balance',
    names: ['at', 'camera data'],
  },
  {
    what: 'a blur by depth focused on a place, a box, or the subject',
    tool: 'focus_blur',
    names: ['at', 'widen', 'box', 'depthRange'],
  },
  {
    what: 'auto sync a photo’s changes onto others, as Lightroom does',
    tool: 'copy_to_all_photos',
    names: ['"auto_sync_on"', '"auto_sync_off"', '"profile"'],
  },
  { what: 'undo and redo', tool: 'undo', names: ['redo'] },
  {
    what: 'the history: every edit, straight to any of them, and what was undone and left',
    tool: 'history',
    names: ['"list"', '"go"', '"bring_back"', '"clear"', 'entryId', 'leftId'],
  },
  {
    what: 'align and distribute',
    tool: 'align',
    names: [
      '"left"',
      '"center"',
      '"right"',
      '"top"',
      '"middle"',
      '"bottom"',
      '"distribute-horizontal"',
      '"distribute-vertical"',
      '"distribute-centers"',
      'spacing',
    ],
  },
  {
    what: 'combine shapes',
    tool: 'combine_shapes',
    names: ['"unite"', '"subtract"', '"intersect"', '"exclude"'],
  },
  {
    what: 'the rest of the Pathfinder: pieces of shapes',
    tool: 'combine_shapes',
    names: [
      '"divide"',
      '"trim"',
      '"merge"',
      '"crop"',
      '"minus_back"',
      '"outline"',
    ],
  },
  {
    what: 'outline stroke, offset path, simplify and smooth',
    tool: 'path_ops',
    names: ['"outline_stroke"', '"offset"', '"simplify"', '"smooth"'],
  },
  {
    what: 'live effects and Envelope Distort on a shape or path, and Expand Appearance',
    tool: 'path_ops',
    names: ['"expand"', 'live effects'],
  },
  {
    what: 'Create Gradient Mesh on a shape or path, its points then set as values',
    tool: 'path_ops',
    names: ['"mesh"', 'highlight', 'rows'],
  },
  {
    what: 'Add Anchor Points, Split Into Grid, Divide Objects Below and Clean Up',
    tool: 'path_ops',
    names: [
      '"add_points"',
      '"split_grid"',
      '"divide_below"',
      '"clean_up"',
      'guides',
      '"trim_marks"',
      'japanese',
    ],
  },
  {
    what: 'Average points of one path or several',
    tool: 'edit_path',
    names: ['"average"', 'points', 'axis'],
  },
  {
    what: 'Auto-Align and Auto-Blend Layers by what they show',
    tool: 'align',
    names: ['"content"', '"blend-stack"', '"blend-panorama"'],
  },
  {
    what: 'Make and Release Compound Path',
    tool: 'combine_shapes',
    names: ['"compound"', 'path_ops release'],
  },
  {
    what: 'Make Live Paint from shapes and paths',
    tool: 'combine_shapes',
    names: ['"live_paint"'],
  },
  {
    what: 'Envelope Distort: Make with Top Object',
    tool: 'combine_shapes',
    names: ['"envelope"'],
  },
  {
    what: 'the Live Paint Bucket on faces and edges, Expand and Release',
    tool: 'path_ops',
    names: ['"paint_face"', '"paint_edge"', '"release"', 'width', 'fill'],
  },
  {
    what: 'move, scale and turn several together',
    tool: 'transform',
    names: [
      'to',
      'by',
      'scale',
      'rotate',
      'each',
      'origin',
      'random',
      'pixels',
    ],
  },
  {
    what: 'lay several out in a grid, a row, a column or a circle, or center them',
    tool: 'arrange',
    names: [
      '"path"',
      '"release"',
      '"grid"',
      '"row"',
      '"column"',
      '"circle"',
      '"center"',
      'within',
      'gap',
    ],
  },
  {
    what: 'flip, skew, perspective and warp; puppet pins on shapes',
    tool: 'reshape',
    names: ['flip', 'skew', 'corners', 'warp', 'pins'],
  },
  {
    what: 'Photoshop’s Perspective Warp: planes, moved corners, near upright and level edges straightened',
    tool: 'reshape',
    names: ['straighten', '"vertical"', '"both"'],
  },
  {
    what: 'a mockup: a layer’s art on something in the photo, shaded and bent by its folds, found by a place on it, slid and taken off',
    tool: 'reshape',
    names: ['mockup', 'strength', 'at', 'face', 'size', '"screen"', 'off'],
  },
  {
    what: 'liquify',
    tool: 'liquify',
    names: ['"push"', '"bloat"', '"pucker"', '"twirl"', '"restore"', 'stepId'],
  },
  {
    what: 'paint with a brush: tip, dynamics, pressure, texture, wet edges, blend',
    tool: 'paint',
    names: [
      'spacing',
      'flow',
      'sizeJitter',
      'scatter',
      'hueJitter',
      'pressure',
      'texture',
      'wetEdges',
      'aliased',
      '"behind"',
    ],
  },
  {
    what: 'find the faces',
    tool: 'get_scene',
    names: ['photoId'],
  },
  {
    what: 'find the people (Select People numbers them alike)',
    tool: 'get_scene',
    names: ['people'],
  },
  {
    what: 'fix the red a flash leaves in eyes, or a pet’s shine',
    tool: 'red_eye',
    names: ['at', '"person"', '"pet"', 'pupil', 'darken', 'catchlight'],
  },
  {
    what: 'heal the blemishes of faces together, moles and freckles left',
    tool: 'heal_blemishes',
    names: ['sensitivity', 'own'],
  },
  {
    what: 'open closed eyes from another photo of the person',
    tool: 'open_eyes',
    names: ['face', 'from', '"left"', '"right"', 'all'],
  },
  { what: 'read the text in a photo', tool: 'read_text', names: [] },
  {
    what: 'write the text in a photo anew, as text layers',
    tool: 'text_to_layer',
    names: ['lines', '"texture"', '"model"'],
  },
  {
    what: 'reshape a face, smooth its skin',
    tool: 'reshape_face',
    names: [
      'face',
      'set',
      'by',
      'width',
      'jawline',
      'chin',
      'forehead',
      'head',
      'eyeSize',
      'eyeHeight',
      'eyeWidth',
      'eyeTilt',
      'eyeDistance',
      'eyesApart',
      'rightEyeSize',
      'rightEyeHeight',
      'rightEyeWidth',
      'rightEyeTilt',
      'noseHeight',
      'noseWidth',
      'smile',
      'upperLip',
      'lowerLip',
      'mouthWidth',
      'mouthHeight',
      'skin',
      'texture',
    ],
  },
  {
    what: 'find the bodies',
    tool: 'get_scene',
    names: ['bodies'],
  },
  {
    what: 'reshape a body',
    tool: 'reshape_body',
    names: [
      'body',
      'set',
      'by',
      'shoulders',
      'arms',
      'waist',
      'hips',
      'thighs',
      'legs',
    ],
  },
  { what: 'see the on-device models', tool: 'models' },
  {
    what: 'download, update or remove a model',
    tool: 'manage_model',
    names: ['item', '"download"', '"update"', '"remove"'],
  },
  {
    what: 'trace a picture into vector shapes (Image Trace)',
    tool: 'trace',
    names: [
      '"logo"',
      '"sketch"',
      '"photo"',
      'colors',
      'detail',
      'speck',
      'from',
    ],
  },
  {
    what: 'edit a path’s points',
    tool: 'edit_path',
    names: [
      '"add_point"',
      '"delete_point"',
      '"cut"',
      '"join"',
      '"reverse"',
      '"close"',
      '"open"',
      '"smooth"',
      '"corner"',
    ],
  },
  {
    what: 'select an area, and add to it, take from it or cross it',
    tool: 'select_area',
    names: [
      '"rect"',
      '"ellipse"',
      '"linear"',
      '"radial"',
      '"lasso"',
      '"subject"',
      '"color"',
      '"range"',
      '"focus"',
      '"quick"',
      '"paint"',
      '"channel"',
      '"luminosity"',
      '"layer"',
      '"all"',
      '"add"',
      '"subtract"',
      '"intersect"',
    ],
  },
  {
    what: 'select things by what they are called, all of them or some',
    tool: 'select_area',
    names: ['"named"', 'words', 'which'],
  },
  {
    what: 'find where the things called so are',
    tool: 'find_things',
    names: ['words'],
  },
  {
    what: 'Photoshop’s Anti-alias, off: an ellipse’s or a lasso’s edge all in or all out',
    tool: 'select_area',
    names: ['antialias'],
  },
  {
    what: 'Photoshop’s Magnetic Lasso: along the edges near the points',
    tool: 'select_area',
    names: ['"magnetic"'],
  },
  {
    what: 'Lightroom’s AI masks: Select Sky, People (and their parts), Objects, Depth Range',
    tool: 'select_area',
    names: [
      '"sky"',
      '"people"',
      '"object"',
      '"depth"',
      'person',
      'parts',
      '"face-skin"',
      '"body-skin"',
      '"hair"',
      '"clothes"',
      '"eyebrows"',
      '"sclera"',
      '"iris"',
      '"lips"',
      '"teeth"',
      'sampleAll',
    ],
  },
  {
    what: 'recolor layers by a map or a hue shift',
    tool: 'recolor',
    names: ['map', 'tolerance', 'hue', 'saturation', 'lightness'],
  },
  {
    what: 'Calculations: two channels blended into a channel or the selection',
    tool: 'calculations',
    names: ['source', 'onto', 'blend', 'opacity', 'into'],
  },
  {
    what: 'Select › Same, and Global Edit: pick everything alike',
    tool: 'select',
    names: ['same', '"fill"', '"shape"', '"font"'],
  },
  {
    what: 'shape builder: merge and erase regions of overlapping shapes',
    tool: 'shape_builder',
    names: ['ids', 'merge', 'erase', 'knife', 'intertwine'],
  },
  {
    what: 'blend steps between two shapes',
    tool: 'blend',
    names: ['from', 'to', 'count'],
  },
  {
    what: 'Illustrator’s live Blend: spacing, spine, release and expand',
    tool: 'blend',
    names: [
      'live',
      '"smooth"',
      '"distance"',
      'spine',
      '"path"',
      '"release"',
      '"expand"',
      '"reverse"',
    ],
  },
  {
    what: 'define a pattern from the selection or a layer',
    tool: 'define_pattern',
    names: ['from', 'into'],
  },
  {
    what: 'save selections as channels and load them back',
    tool: 'channels',
    names: ['"save"', '"load"', '"rename"', '"delete"', 'how'],
  },
  {
    what: 'change the selection and use it',
    tool: 'selection',
    names: [
      '"feather"',
      '"expand"',
      '"contract"',
      '"border"',
      '"smooth"',
      '"grow"',
      '"similar"',
      '"refine"',
      'box',
      'layer',
      '"transform"',
      'transform',
      '"invert"',
      '"deselect"',
      '"mask"',
      '"fill"',
      '"stroke"',
      'location',
      'pattern',
      'blend',
      'opacity',
      '"delete"',
      '"copy"',
      '"new_layer"',
      '"clean_edge"',
    ],
  },
  {
    what: 'the parts of a layer’s mask: switched off, combined another way, found again, taken out; the mask as the selection',
    tool: 'selection',
    names: [
      '"off"',
      '"on"',
      '"change_part"',
      '"find_again"',
      '"take_out"',
      '"select"',
      'part',
      'how',
      'values',
    ],
  },
  { what: 'clipping masks', tool: 'clip', names: ['by', 'brightness'] },
  {
    what: 'retouch: clone, heal, remove (model) or fill (texture), dodge and burn',
    tool: 'retouch',
    names: [
      '"clone"',
      '"heal"',
      '"spot"',
      '"remove"',
      '"fill"',
      '"dodge"',
      '"burn"',
      '"desaturate"',
      '"saturate"',
      '"smudge"',
      '"blur"',
      '"sharpen"',
      'from',
      'box',
      'stepId',
    ],
  },
  {
    what: 'Vanishing Point: clone and heal along a plane',
    tool: 'retouch',
    names: ['plane'],
  },
  {
    what: 'the Clone Source panel: the source scaled, flipped and turned',
    tool: 'retouch',
    names: ['fromTransform'],
  },
  {
    what: 'the Clone Source panel: a source on another open photo',
    tool: 'retouch',
    names: ['fromPhoto'],
  },
  {
    what: 'the Patch tool and Content-Aware Move (move or extend)',
    tool: 'retouch',
    names: ['"patch"', '"move"', '"extend"', 'by'],
  },
  {
    what: 'what is moved or copied put down larger, turned, mirrored, its light matched, and what fills where it was',
    tool: 'retouch',
    names: ['put', 'width', 'angle', 'light', 'fill', 'margin'],
  },
  {
    what: 'Image › Crop: the canvas cut to the selection',
    tool: 'selection',
    names: ['"crop"'],
  },
  {
    what: 'Content-Aware Fill or Move of the selection',
    tool: 'retouch',
    names: ['the selection'],
  },
  {
    what: 'a blank canvas',
    tool: 'new_canvas',
    names: ['width', 'height', 'background'],
  },
  {
    what: 'a document of several pages at once',
    tool: 'new_canvas',
    names: ['pages', 'gap'],
  },
  {
    what: 'a design’s pages (artboards)',
    tool: 'artboards',
    names: ['"list"', '"add"', '"remove"', '"change"', 'which', 'rect', 'gap'],
  },
  {
    what: 'pages moved, copied and laid out with what is on them',
    tool: 'arrange_artboards',
    names: ['"move"', '"copy"', '"rows"', 'by', 'columns', 'art'],
  },
  {
    what: 'frame animation, saved as an animated GIF or PNG',
    tool: 'animation',
    names: [
      '"add"',
      '"set"',
      '"tween"',
      '"settings"',
      'delay',
      'clear',
      'apng',
    ],
  },
  {
    what: 'a video timeline: clips, fades, keyframes, pan and zoom, saved as an MP4',
    tool: 'timeline',
    names: [
      '"track"',
      '"key"',
      '"motion"',
      '"settings"',
      'fadeIn',
      'opacity',
      'zoom-in',
      '"moves"',
      'from-left',
      'drift-up',
      'mp4',
    ],
  },
  {
    what: 'character and paragraph styles on parts of one text, and editing it',
    tool: 'text_style',
    names: [
      '"characters"',
      '"paragraphs"',
      '"edit"',
      '"touch"',
      'find',
      'occurrence',
      'superscript',
      'underline',
      'justify-all',
      'indentFirst',
      '"every-line"',
      'hangPunctuation',
      'breaks',
      'wideMarks',
      'latinGap',
      '"rtl"',
      'kashida',
      '"bullet"',
      'listMark',
      'listLevel',
      'listFrom',
    ],
  },
  {
    what: 'layer comps: versions of a design by name',
    tool: 'comps',
    names: ['"save"', '"apply"', '"update"', '"change"', '"remove"', 'uses'],
  },
  {
    what: 'the Ruler, Record Measurements, the Count tool and Straighten',
    tool: 'measure',
    names: ['line', 'selection'],
  },
  {
    what: 'measurements kept with the photo: lines, the selection and each place of it, counts; a real length; as a table',
    tool: 'measurements',
    names: [
      '"line"',
      '"parts"',
      '"counts"',
      '"scale"',
      '"bar"',
      'csv',
      'least',
    ],
  },
  {
    what: 'the Count tool, and a mark on each separate place selected',
    tool: 'count',
    names: ['"add"', '"places"', '"clear"', '"group"', 'marker', 'visible'],
  },
  {
    what: 'Straighten Layer for the canvas; the photo leveled and its walls stood up by its own lines, and turned and mirrored as it is seen',
    tool: 'straighten',
    names: ['from', 'to', '"level"', '"upright"', '"left"', '"flip-vertical"'],
  },
  {
    what: 'slices and assets saved as files of their own, at sizes',
    tool: 'slices',
    names: ['"from_guides"', '"scales"', 'alone', 'suffix', '"slices"'],
  },
  {
    what: 'actions recorded from edits and played on many photos (Batch)',
    tool: 'actions',
    names: ['"record"', '"from_history"', '"play"', 'pixels'],
  },
  {
    what: 'a library on the device: layers whole, swatches and styles saved, used in any photo and followed when they are made anew',
    tool: 'libraries',
    names: ['"save"', '"use"', '"follow"', 'kinds', 'layers'],
  },
  {
    what: 'the LUTs kept on the device, found and put on by name',
    tool: 'luts',
    names: ['"list"', '"use"', '"from_photo"', 'find', 'folder', 'points'],
  },
  {
    what: 'a lens’s measured profile: distortion, fringes and vignetting undone',
    tool: 'copy_to_all_photos',
    names: [
      '"lens_profile"',
      '"lens_off"',
      '"find_lens"',
      '"add_lens"',
      '"remove_lens"',
      'lens',
      'distortion',
      'vignetting',
    ],
  },
  {
    what: 'photos evened by one of plain white paper: the light and the color toward the edges',
    tool: 'copy_to_all_photos',
    names: ['"white_paper"', 'paper', 'light', 'color'],
  },
  {
    what: 'the dust on the camera’s sensor found and healed together',
    tool: 'dust',
    names: ['sensitivity'],
  },
  {
    what: 'the fonts installed on the device, found by name',
    tool: 'installed_fonts',
    names: ['query'],
  },
  {
    what: 'a variable font’s axes and named instances, to set on text or letters',
    tool: 'font_axes',
    names: ['font'],
  },
  {
    what: 'assisted culling: closed eyes and soft focus across the library',
    tool: 'cull',
    names: ['workIds', 'eyes', 'focus'],
  },
  {
    what: 'photos kept twice, smaller or packed again too',
    tool: 'cull',
    names: ['copies'],
  },
  {
    what: 'many photos named at once by a rule',
    tool: 'rename_photos',
    names: ['ids', 'template', 'start', '{n:3}'],
  },
  {
    what: 'guides, the grid, snapping, units and resolution',
    tool: 'guides',
    names: [
      '"add"',
      '"layout"',
      '"from_layers"',
      '"grid"',
      '"settings"',
      'columns',
      'gutter',
      'ppi',
      'units',
    ],
  },
  {
    what: 'color settings: the press for CMYK, intent, black point, proof',
    tool: 'color_settings',
    names: [
      'dotGain',
      '"gcr"',
      'blackGeneration',
      'totalLimit',
      '"perceptual"',
      'blackPoint',
      'paper',
      'profile',
    ],
  },
  {
    what: 'global swatches and named character and paragraph styles',
    tool: 'swatches',
    names: [
      '"swatch"',
      '"character"',
      '"paragraph"',
      '"set"',
      '"remove"',
      '"apply"',
      'global',
      'clear',
      'file',
    ],
  },
  {
    what: 'Lightroom’s Export: sizes, sharpening, watermark, names, metadata, presets',
    tool: 'export_photos',
    names: [
      '"long"',
      '"megapixels"',
      '"glossy"',
      'watermark',
      'names',
      '"copyright"',
      'preset',
      '"adobe-rgb"',
      'screens',
      '"android"',
    ],
  },
  {
    what: 'Lightroom’s Export at 8, 16 or 32 bits a sample, kept by presets',
    tool: 'export_photos',
    names: ['bits'],
  },
  {
    what: 'Illustrator’s Make Pattern: a swatch of artwork, tiled grid, brick or hex; or a picture',
    tool: 'swatches',
    names: [
      '"pattern"',
      'tile',
      '"hex-column"',
      '"brick-row"',
      'offset',
      'gapX',
      'picture',
    ],
  },
  {
    what: 'Lightroom’s Book: sizes, a cover, page layouts in turn, captions, page numbers',
    tool: 'book_photos',
    names: [
      '"small-square"',
      'margin',
      'layouts',
      '"three"',
      '"full"',
      'cover',
      'caption',
      'pageNumbers',
      '"jpeg"',
    ],
  },
  {
    what: 'Lightroom’s Book: spreads, page text, a background graphic',
    tool: 'book_photos',
    names: ['"spread"', 'texts', 'backdrop'],
  },
  {
    what: 'A book for a printer: its bleed and trim, room at the binding, one page’s own layout, the cover apart',
    tool: 'book_photos',
    names: ['bleed', 'TrimBox', 'binding', 'chosen', 'coverApart'],
  },
  {
    what: 'A photo before and after in one picture: beside, stacked, split by a line, words on each',
    tool: 'before_after',
    names: ['"side"', '"stack"', '"split"', 'labels', 'gap', 'long'],
  },
  {
    what: 'Photos merged into a new one: HDR without ghosts, a panorama, a focus stack, one over another',
    tool: 'merge_photos',
    names: [
      '"hdr"',
      '"panorama"',
      '"focus"',
      '"stack"',
      'ghosts',
      'way',
      'layout',
      'edges',
      'turn',
      'reference',
    ],
  },
  {
    what: 'Photos laid out in one new photo: a collage',
    tool: 'collage_photos',
    names: ['"all"', '"grid-9"', '"strip-4"', 'shape', 'gap', 'radius'],
  },
  {
    what: 'A contact sheet: every photo on one page',
    tool: 'print_photos',
    names: ['"all"'],
  },
  {
    what: 'Photoshop’s variables and data sets: visibility, text and picture, a sheet’s rows, applied, a file each',
    tool: 'variables',
    names: [
      '"define"',
      '"picture"',
      '"import"',
      '"apply"',
      '"add_set"',
      'replace',
    ],
  },
  {
    what: 'Lightroom’s Web: a site of thumbnails and a page a photo, captions, colours',
    tool: 'web_gallery',
    names: [
      'grid',
      '"aspect"',
      'columns',
      'thumb',
      'large',
      'caption',
      '"serif"',
      'language',
      'download',
    ],
  },
  {
    what: 'Lightroom’s Slideshow: slides fitted or filling, words, titles, a backdrop, a video or a PDF',
    tool: 'slideshow_photos',
    names: [
      'template',
      'margins',
      '"fill"',
      'backdrop',
      'texts',
      'intro',
      'ending',
      'fade',
      '"video"',
      '"pdf"',
      'fps',
    ],
  },
  {
    what: 'Lightroom’s Print: grids, picture packages, borders, captions, plate, cut guides',
    tool: 'print_photos',
    names: [
      'template',
      '"cells"',
      'repeat',
      '"fill"',
      'rotate',
      'caption',
      'plate',
      'pageNumbers',
      '"marks"',
      '"glossy"',
      '"pdf"',
    ],
  },
  {
    what: 'Illustrator’s Color Guide: a color group by a harmony rule, swatches grouped',
    tool: 'swatches',
    names: ['harmony', '"triad"', '"split-complementary"', 'group'],
  },
  {
    what: 'Photoshop’s brush presets: Define Brush Preset from a layer or what shows, kept, changed, deleted',
    tool: 'swatches',
    names: ['"brush"', 'picture'],
  },
  {
    what: 'Lightroom’s develop presets: chosen parts kept by name, put on photos and works in Recent with an Amount',
    tool: 'copy_to_all_photos',
    names: [
      '"save_preset"',
      '"apply_preset"',
      '"remove_preset"',
      '"list_presets"',
      'amount',
    ],
  },
  {
    what: 'Photoshop’s custom shapes: Define Custom Shape from shapes and paths, drawn again anywhere at any size',
    tool: 'swatches',
    names: ['"shape"', 'strokeWidth'],
  },
  {
    what: 'a sampled tip, a dual brush and flip jitter, and painting with a kept brush',
    tool: 'paint',
    names: ['preset', 'dual', 'dualBlend', 'flipXJitter', '"hard-mix"'],
  },
  {
    what: 'the app’s own brushes, paint symmetry, and painting only inside the selection',
    tool: 'paint',
    names: ['pencil', 'symmetry', '"mandala"', 'inside', 'taperIn', 'tilt'],
  },
  {
    what: 'Auto Mask: strokes that stop at a color edge (Background Eraser, Color Replacement), and the tip flipped',
    tool: 'paint',
    names: ['autoMask', 'sampleOnce', 'contiguous', 'flipX'],
  },
  {
    what: 'Illustrator’s graphic styles: kept, applied, merged, redefined, unlinked',
    tool: 'swatches',
    names: ['"graphic"', '"unlink"', 'merge'],
  },
  {
    what: 'Illustrator’s Pencil, Curvature tool, Blob Brush, Eraser on shapes, Path Eraser, Smooth and Join tools',
    tool: 'paint',
    names: [
      'vector',
      '"pencil"',
      '"curvature"',
      '"blob"',
      '"erase"',
      '"path_erase"',
      '"smooth"',
      '"join"',
    ],
  },
  {
    what: 'Illustrator’s and Photoshop’s Find and Replace and Check Spelling',
    tool: 'find_text',
    names: ['"find"', '"replace"', '"spelling"', '"learn"', '"forget"'],
  },
  {
    what: 'Change Case, Smart Punctuation and Find Font',
    tool: 'find_text',
    names: [
      '"case"',
      '"punctuation"',
      '"digits"',
      '"fill"',
      '"fonts"',
      '"replace_font"',
      'to',
    ],
  },
  {
    what: 'Photoshop’s Magnetic Pen',
    tool: 'paint',
    names: ['"magnetic"'],
  },
  {
    what: 'Illustrator’s Arc, Spiral, Rectangular Grid and Polar Grid tools',
    tool: 'paint',
    names: [
      '"arc"',
      '"spiral"',
      '"grid"',
      '"polar_grid"',
      'lines',
      'slope',
      'decay',
      'spokes',
    ],
  },
  {
    what: 'Lightroom’s Print Adjustment: brightness and contrast for the print',
    tool: 'print_photos',
    names: ['adjust', 'brightness', 'contrast'],
  },
  {
    what: 'How a photo was made as a video of a length (Photoshop’s Timelapse), closer to each edit',
    tool: 'work_video',
    names: ['seconds', 'follow', 'short', 'quality'],
  },
  {
    what: 'Lightroom’s slideshow music, fitted to it or fading out',
    tool: 'slideshow_photos',
    names: ['music', 'musicVolume', 'fitToMusic'],
  },
  {
    what: 'Photoshop’s Stroke Path, pressure simulated',
    tool: 'paint',
    names: ['along', 'simulatePressure'],
  },
  {
    what: 'Illustrator’s Liquify tools on shapes and paths',
    tool: 'paint',
    names: [
      'liquify',
      '"warp"',
      '"twirl"',
      '"pucker"',
      '"bloat"',
      '"scallop"',
      '"crystallize"',
      '"wrinkle"',
      'complexity',
    ],
  },
  {
    what: 'the Symbol Sprayer and the symbolism tools',
    tool: 'paint',
    names: ['symbols', '"spray"', '"scrunch"', '"stain"', '"screen"'],
  },
  {
    what: 'export presets kept on the device',
    tool: 'export_presets',
    names: ['"list"', '"save"', '"remove"'],
  },
  {
    what: 'folders exported to, brought up to date',
    tool: 'export_presets',
    names: ['"folders"', '"keep_up"', 'changedThere', '"leave"'],
  },
  {
    what: 'swatches saved as Adobe Swatch Exchange',
    tool: 'export',
    names: ['"ase"'],
  },
  {
    what: 'the canvas’s size, what is on it kept in place',
    tool: 'canvas_size',
    names: ['width', 'height', 'anchor', 'color', 'fill', '"texture"'],
  },
  {
    what: 'the canvas grown round every layer (Reveal All)',
    tool: 'canvas_size',
    names: ['reveal'],
  },
  {
    what: 'a page fitted to its art or the layers picked',
    tool: 'artboards',
    names: ['"fit"', 'art'],
  },
  {
    what: 'open a picture brought along',
    tool: 'open_image',
    names: ['data', 'image/vnd.adobe.photoshop'],
  },
  { what: 'duplicate a photo', tool: 'duplicate_photo' },
  { what: 'rename a photo', tool: 'rename_photo' },
  {
    what: 'find a work edited before, by name or day',
    tool: 'list_recent',
    names: ['name', 'limit'],
  },
  { what: 'open a work edited before', tool: 'open_recent', names: ['workId'] },
  {
    what: 'import photos into Recent with a develop preset and metadata, duplicates left out',
    tool: 'import_photos',
    names: ['files', 'preset', 'addKeywords', 'duplicates'],
  },
  {
    what: 'find works by stars, flag, label, keywords, camera, days, a collection',
    tool: 'list_recent',
    names: ['filter', 'collection', 'minRating', 'takenFrom', 'shows'],
  },
  {
    what: 'rate, flag, label, tag and title photos',
    tool: 'set_metadata',
    names: [
      'rating',
      'flag',
      'label',
      'keywords',
      'addKeywords',
      'removeKeywords',
      'title',
      'caption',
      'creator',
      'copyright',
    ],
  },
  {
    what: 'read a photo’s camera, exposure, date and place',
    tool: 'get_metadata',
  },
  { what: 'see the collections', tool: 'list_collections' },
  {
    what: 'collections and smart collections',
    tool: 'collection',
    names: [
      '"create"',
      '"rename"',
      '"remove"',
      '"add"',
      '"take_out"',
      '"set_filter"',
      'filter',
      '"put_in"',
      '"order"',
      'set',
      'into',
      'before',
    ],
  },
  {
    what: 'metadata presets: what is often said, kept by name and said of photos',
    tool: 'metadata_presets',
    names: ['"list"', '"save"', '"remove"', '"apply"', 'copyright'],
  },
  {
    what: 'the Keyword List: keywords under others, synonyms, private ones',
    tool: 'keywords',
    names: [
      '"list"',
      '"set"',
      '"remove"',
      'synonyms',
      'private',
      'rename',
      '"bring"',
      '"file"',
    ],
  },
  {
    what: 'snapshots to go back to',
    tool: 'snapshots',
    names: ['"list"', '"take"', '"restore"', '"paint"', '"rename"', '"remove"'],
  },
  {
    what: 'folders whose new photos come in by themselves',
    tool: 'watch_folder',
    names: ['"list"', '"add"', '"change"', '"stop"', 'bring', 'preset'],
  },
  {
    what: 'a virtual copy of a photo, or each photo on a scan',
    tool: 'virtual_copy',
    names: ['"find"', '"split"', 'turn'],
  },
  {
    what: 'other fonts for a text’s Latin, numbers, marks …',
    tool: 'text_style',
    names: ['mix'],
  },
  {
    what: 'a library of photos in one file for another computer',
    tool: 'export_photos',
    names: ['library'],
  },
  {
    what: 'a library of another computer joined to this one',
    tool: 'import_photos',
    names: ['"application/vnd.toollyst.photos+zip"'],
  },
  {
    what: 'a small copy of a photo to edit while its file is away',
    tool: 'virtual_copy',
    names: ['"keep"', '"remove"'],
  },
  {
    what: 'place photos: by hand, by a GPX tracklog, and find them near a place',
    tool: 'geotag',
    names: ['gpx', 'offsetMinutes', 'replace'],
  },
  {
    what: 'stacks of photos, by hand or by capture time',
    tool: 'stacks',
    names: ['"stack"', '"auto"', '"top"', '"expand"', 'seconds'],
  },
  {
    what: 'People view: faces found, named and suggested, photos by who is in them',
    tool: 'people',
    names: ['"find"', '"name"', '"merge"', 'personIds', 'faces'],
  },
  {
    what: 'a picture put on the photo fitted to what is behind it at once',
    tool: 'layer',
    names: ['"fit_background"'],
  },
  {
    what: 'a picture as tall as it is for real where it stands, by the photo’s horizon',
    tool: 'real_size',
    names: ['meters', 'horizon', 'camera'],
  },
  {
    what: 'replace the sky with another photo’s, as layers',
    tool: 'replace_sky',
    names: [
      'sky',
      'shift',
      'fade',
      'lighting',
      'settings',
      'edge',
      'color',
      'mode',
      'scale',
      'flip',
    ],
  },
  {
    what: 'look at a photo, or a part of it',
    tool: 'render_photo',
    names: ['longestSide', 'region'],
  },
  {
    what: 'the photo as it was opened, at a snapshot or at an edit',
    tool: 'render_photo',
    names: ['before'],
  },
  {
    what: 'the finished file, in every format and size',
    tool: 'export',
    names: [
      '"original"',
      '"instagram"',
      '"small"',
      '"svg"',
      '"pdf"',
      '"project"',
      '"psd"',
    ],
  },
  {
    what: 'the finished image at 8, 16 or 32 bits a sample',
    tool: 'export',
    names: ['bits'],
  },
  {
    what: 'a layered Photoshop file at 16 or 32 bits a channel',
    tool: 'export',
    names: ['"psd"', 'bits'],
  },
  { what: 'check by numbers', tool: 'check' },
  {
    what: 'sample colors at points and read the histogram',
    tool: 'sample',
    names: ['points', 'size', 'region', 'upTo', 'pinned', 'selected'],
  },
  {
    what: 'places pinned on the photo whose color is read while values change (Color Sampler)',
    tool: 'color_samples',
    names: ['"add"', '"remove"', '"size"', '"list"', 'points', 'ids'],
  },
  {
    what: 'find dust and specks to heal (Visualize Spots)',
    tool: 'spots',
    names: ['sensitivity', 'most'],
  },
  { what: 'how the editor stands', tool: 'get_workspace' },
  { what: 'show a photo or Home', tool: 'show', names: ['"photo"', '"home"'] },
  {
    what: 'select a layer',
    tool: 'select',
    names: ['"output"', '"source"'],
  },
  { what: 'close a photo', tool: 'close_photo' },
  { what: 'look up anything', tool: 'help' },
  { what: 'many calls in one', tool: 'run' },
  { what: 'see the editor’s window', tool: 'capture_window', desktop: true },
  { what: 'open a file on the computer', tool: 'open_file', desktop: true },
  {
    what: 'import a folder of photos into Recent',
    tool: 'import_folder',
    desktop: true,
  },
  {
    what: 'save the finished file on the computer',
    tool: 'save_file',
    names: ['path', '"svg"', '"pdf"', '"project"', '"psd"'],
    desktop: true,
  },
  {
    what: 'save the finished image on the computer at 8, 16 or 32 bits',
    tool: 'save_file',
    names: ['bits'],
    desktop: true,
  },
  {
    what: 'save a layered Photoshop file on the computer at 16 or 32 bits',
    tool: 'save_file',
    names: ['"psd"', 'bits'],
    desktop: true,
  },
];

describe('the listed tools', () => {
  test('are a few, small on the web and in the desktop app', async () => {
    const web = await connect(createMemoryWindow());
    const desktop = await connect(createMemoryWindow(), { desktop: true });
    const listed = {
      web: await web.client.listTools(),
      desktop: await desktop.client.listTools(),
    };
    expect(listed.desktop.map((each) => each.name)).toEqual([
      'list_photos',
      'get_photo',
      'render_photo',
      'export',
      'check',
      'capture_window',
      'run',
      'help',
    ]);
    // Was 36 tools in 36.5 KB (39 on the desktop) before help and run took the rest.
    expect(JSON.stringify(listed.web).length).toBeLessThan(7_500);
    expect(JSON.stringify(listed.desktop).length).toBeLessThan(8_000);
  });
});

describe('everything an agent could do', () => {
  test.each(CAPABILITIES.map((each) => [each.what, each] as const))(
    '%s: still callable, a method of run, described exactly by help',
    async (_what, capability) => {
      const { server, help } = await connect(createMemoryWindow(), {
        desktop: capability.desktop === true,
      });
      expect(
        server.tools().map((each) => each.name),
        capability.tool,
      ).toContain(capability.tool);
      if (capability.tool !== 'run') {
        expect(await help(null)).toMatch(
          new RegExp(`\n  ${camel(capability.tool)}\\*?\\(`),
        );
        const own = await help(capability.tool);
        expect(own).toContain(`photo.${camel(capability.tool)}(`);
        for (const name of capability.names ?? []) {
          expect(own, `${capability.tool} names ${name}`).toContain(name);
        }
      }
    },
  );
});

describe('every tool any provider has', () => {
  test('is a method of run and has help, listed or not', async () => {
    const { server, help } = await connect(createMemoryWindow(), {
      desktop: true,
    });
    const index = await help(null);
    for (const each of server.tools()) {
      if (each.name === 'run') continue;
      expect(index, each.name).toMatch(
        new RegExp(`\n  ${camel(each.name)}\\*?\\(`),
      );
      expect(await help(camel(each.name))).toContain(each.description);
    }
  });

  test('a tool added to any provider is called, found and described with nothing else changed', async () => {
    const later = tool({
      name: 'weave_shape',
      title: 'Weave into a shape',
      description: 'A tool another branch adds later, to show it plugs in.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          stepId: z.string().min(1).describe('Id of the step to weave.'),
          shapeId: z.string().min(1).nullable().describe('The shape.'),
        })
        .describe('What to weave, into what.'),
      run: async ({ stepId }) => jsonResult({ woven: stepId }),
    });
    const { client, help, run } = await connect(createMemoryWindow(), {
      more: [{ name: 'later', tools: [later] }],
    });
    expect((await client.listTools()).map((each) => each.name)).not.toContain(
      'weave_shape',
    );
    expect(await help(null)).toContain('weaveShape({ stepId, shapeId? })');
    expect(await help('weave')).toContain('method photo.weaveShape');
    expect(await help('weaveShape')).toContain('shapeId?: string — The shape.');
    const done = await run(`return await photo.weaveShape({ stepId: 'a' });`);
    expect(done.value).toEqual({ woven: 'a' });
    expect(done.changed).toEqual([
      expect.objectContaining({ tool: 'weave_shape' }),
    ]);
  });
});

describe('every engine layer', () => {
  test('every value of every element can be set, except an asset’s pixels', () => {
    for (const each of layerTools) {
      const settable = Object.keys(toolFields(each));
      const left = Object.keys(each.fields).filter(
        (key) => !settable.includes(key),
      );
      // Pixels come from merging or rasterizing: the layer tool's merge,
      // rasterize and stamp (above). A pixel mask comes from the selection
      // (selection's mask). A face's or a body's points come from its model
      // (reshape_face, reshape_body). A pattern's picture comes from
      // define_pattern.
      // What text wraps around, from the layers above it (layer's wrap).
      // A video and the frame it shows, from opening its file (open_image).
      // A fill's or a style's pattern picture, from swatches' pattern.picture.
      for (const key of left) {
        if (
          key === 'maskImage' ||
          key === 'wrapAround' ||
          key.endsWith('PatternImage')
        )
          continue;
        if (key === 'image' && each.id === 'layer:pattern') continue;
        if (
          key === 'points' &&
          (each.id === 'layer:face' || each.id === 'layer:body')
        )
          continue;
        // A video's or a sound's file comes from opening it.
        if (each.id === 'layer:video' || each.id === 'layer:audio') continue;
        // A RAW's camera data, from its file (add_layer's layer:raw).
        if (each.id === 'layer:raw') continue;
        // Told by what draws a mask's pixels: where they are.
        if (key === 'maskBounds') continue;
        // A mask switched off as a whole, or let go of its layer: the selection tool's mask.
        if (key === 'maskOff' || key === 'maskStays') continue;
        // All of what is moved, where a crop cut some off: the crop's own.
        // Another photo's pixels, and where they lie: open_eyes puts them.
        if (each.id === 'layer:patch') {
          expect(key).toMatch(/^(whole(Of)?|asset|lies)$/);
          continue;
        }
        // How finely what moves a picture is drawn: that of when it was made.
        if (key === 'sharp') {
          expect(each.id).toMatch(/^layer:(liquify|puppet|perspective-warp)$/);
          continue;
        }
        // Which photo strokes copy from: retouch's `fromPhoto`.
        if (/^photo(s|Size|Lay)$/.test(key)) {
          expect(each.id).toMatch(/^layer:(clone|heal)$/);
          continue;
        }
        // A lens's profile, from the photo's file (copy_to_all_photos's lens_profile).
        if (key === 'profile' && each.id === 'layer:lens-correction') continue;
        // How uneven white paper came out, measured on its photo (copy_to_all_photos's white_paper).
        if (/^flat(Knee)?$/.test(key)) {
          expect(each.id).toBe('layer:lens-correction');
          continue;
        }
        // Where a mockup's art lies: reshape's mockup.
        if (key === 'laid' && each.id === 'layer:board') continue;
        expect(getTool(each.id)?.id, `${each.id}.${key}`).toBe('layer:bitmap');
      }
    }
    for (const kind of Object.keys(layerSpecs)) {
      const spec = getLayerSpec(kind);
      if (!spec) continue;
      for (const [key, prop] of Object.entries(layerSchema(spec))) {
        if (
          ['asset', 'landmarks', 'laid', 'wraps', 'lens', 'flat'].includes(
            prop.type,
          )
        ) {
          continue;
        }
        if (prop.told) continue;
        expect(propInput(prop), `${kind}.${key}`).not.toBeNull();
      }
    }
  });

  test('help gives every field of every element', async () => {
    const { help } = await connect(createMemoryWindow());
    // Where a mask is, a layer's style, an outline's ends, corners and
    // arrowheads, an appearance, live effects and an envelope, a brush, a
    // pattern fill: named on the page, said on help("masks"),
    // help("styles"), help("strokes"), help("appearance"), help("effects"),
    // help("brushes") and help("patterns") (whose many names the page gives
    // as "brush…" and "fillPattern…").
    const topics = {
      masks: await help('masks'),
      styles: await help('styles'),
      strokes: await help('strokes'),
      appearance: await help('appearance'),
      effects: await help('effects'),
      brushes: await help('brushes'),
      patterns: await help('patterns'),
      radial: await help('radial'),
      wrap: await help('wrap'),
      '3d': await help('3d'),
      corners: await help('corners'),
      noise: await help('noise'),
      paragraph: await help('paragraph'),
      opentype: await help('opentype'),
      'area-type': await help('area-type'),
      'type-on-path': await help('type-on-path'),
      vertical: await help('vertical'),
      runs: await help('runs'),
    } as Record<string, string>;
    // Text's own folds (only its page): the paragraph, OpenType, area
    // type, type on a path, vertical type and its ranges.
    const textTopicOf = (key: string) =>
      /^(wordSpacing|letterSpacing(Min|Desired|Max)|glyphScaling|hyphen)|^(tabStops|composer|hangPunctuation|breaks|wideMarks|latinGap|direction|kashida)$/.test(
        key,
      )
        ? 'paragraph'
        : [
              'mix',
              'ligatures',
              'smallCaps',
              'figures',
              'alternates',
              'variations',
            ].includes(key)
          ? 'opentype'
          : key === 'frames' || key.startsWith('area')
            ? 'area-type'
            : ['pathStart', 'pathFlip', 'pathEffect', 'baselineShift'].includes(
                  key,
                )
              ? 'type-on-path'
              : ['upright', 'acrossDigits'].includes(key)
                ? 'vertical'
                : key === 'runs'
                  ? 'runs'
                  : null;
    const textNamed = (key: string) =>
      (
        [
          ['wordSpacing', 'wordSpacing…'],
          ['letterSpacing', 'letterSpacing…'],
          ['glyphScaling', 'glyphScaling…'],
          ['hyphen', 'hyphen…'],
          ['areaPath', '\\bareaPath\\b'],
          ['area', 'area…'],
          ['path', 'path…'],
        ] as const
      ).find(([start]) => key.startsWith(start))?.[1] ?? `\\b${key}\\b`;
    const CORNERS = new Set([
      'corners',
      'radiusTopLeft',
      'radiusTopRight',
      'radiusBottomRight',
      'radiusBottomLeft',
      'cornerType',
      'pieStart',
      'pieEnd',
    ]);
    const EFFECTS = new Set([
      'effects',
      'warp',
      'warpAxis',
      'warpBend',
      'warpHorizontal',
      'warpVertical',
      'warpMesh',
      'warpShape',
      'warpWithin',
      'warpPins',
      'warpPuppet',
      'warpAppearance',
    ]);
    const STROKES = new Set([
      ...DASH_KEYS,
      'dashAlign',
      'cap',
      'join',
      'miterLimit',
      'strokeAlign',
      'arrowStart',
      'arrowEnd',
      'arrowSize',
      'arrowEndSize',
      'strokeGradient',
      'strokeGradientEnd',
      'strokeGradientStops',
      'strokeGradientAngle',
      'strokeGradientBetween',
      'widthProfile',
      'widthPoints',
    ]);
    const topicOf = (key: string) =>
      key !== 'mask' && key in MASK_PROPS
        ? 'masks'
        : key in STYLE_PROPS
          ? 'styles'
          : STROKES.has(key)
            ? 'strokes'
            : key === 'appearance'
              ? 'appearance'
              : EFFECTS.has(key)
                ? 'effects'
                : BRUSH_KEYS.includes(key)
                  ? 'brushes'
                  : PATTERN_FILL_KEYS.includes(key)
                    ? 'patterns'
                    : (RADIAL_FILL_KEYS as readonly string[]).includes(key)
                      ? 'radial'
                      : key in WRAP_PROPS
                        ? 'wrap'
                        : THREE_D_KEYS.includes(key)
                          ? '3d'
                          : CORNERS.has(key)
                            ? 'corners'
                            : key.startsWith('fillGradient')
                              ? 'noise'
                              : null;
    for (const each of layerTools) {
      const said = await help(each.id);
      expect(said, each.id).toContain(`${each.id} — `);
      for (const key of Object.keys(toolFields(each))) {
        const textTopic = each.id === 'layer:text' ? textTopicOf(key) : null;
        if (textTopic) {
          expect(said, `${each.id}.${key}`).toMatch(
            new RegExp(`${textNamed(key)}[^\\n]*help\\("${textTopic}"\\)`),
          );
          expect(topics[textTopic], key).toContain(`  ${key}?: `);
          continue;
        }
        const topic = topicOf(key);
        if (topic) {
          const named =
            topic === 'brushes'
              ? 'brush…'
              : topic === 'patterns'
                ? 'fillPattern…'
                : topic === 'wrap'
                  ? 'textWrap…'
                  : topic === '3d'
                    ? 'threeD…'
                    : topic === 'radial'
                      ? 'fillCenter…'
                      : topic === 'noise'
                        ? 'fillGradient…'
                        : key.startsWith('strokeGradient')
                          ? 'strokeGradient…'
                          : key.startsWith('radius')
                            ? 'radius…'
                            : key.startsWith('pie')
                              ? 'pie…'
                              : `\\b${key}\\b`;
          expect(said, `${each.id}.${key}`).toMatch(
            new RegExp(`${named}[^\\n]*help\\("${topic}"\\)`),
          );
          expect(topics[topic], key).toContain(`  ${key}?: `);
        } else {
          expect(said, `${each.id}.${key}`).toContain(`  ${key}?: `);
        }
      }
    }
    // A page per element: it grows with the engine, and runs beside others.
  }, 30_000);

  test('every engine layer goes on a photo as an element', async () => {
    const window = createMemoryWindow(['beach.jpg', 'logo.png']);
    window.raws.add('beach.jpg');
    const { run } = await connect(window);
    const ids = layerTools.map((each) => each.id);
    expect(ids).toHaveLength(Object.keys(layerSpecs).length);
    const done = await run(`
      const failed = [];
      for (const toolId of ${JSON.stringify(ids)}) {
        try { await photo.addLayer({ toolId }); } catch (error) { failed.push(toolId + ': ' + error.message); }
      }
      return failed;
    `);
    expect(done.value).toEqual([]);
  });

  test('help lists every element and layer, and finds them by words', async () => {
    const { help } = await connect(createMemoryWindow());
    const elements = await help('elements');
    for (const item of layerMenu.flatMap((group) => group.items)) {
      expect(elements, item.name).toContain(`${item.name} = ${item.toolId}`);
    }
    const layers = await help('layers');
    for (const kind of Object.keys(layerSpecs)) {
      expect(layers, kind).toContain(`layer:${kind} — `);
    }
    expect(await help('softens the image')).toContain('element layer:blur');
    expect(await help('layer:blur')).toContain('photo.addLayer');
    expect(await help('zzz qqq')).toContain('Nothing is called');
  });

  test('a search puts what clearly answers it first, in full; several topics come at once', async () => {
    const { help } = await connect(createMemoryWindow());
    // Words like "to" are no match: only what is near the best is listed.
    const blemishes = await help('heal the blemishes on a face');
    expect(blemishes.split('\n')[1]).toContain('method photo.healBlemishes');
    // Its page follows, so no second turn asks for it.
    expect(blemishes).toContain('photo.healBlemishes({');
    const spots = await help('spot heal remove');
    const lines = spots.split('\n');
    expect(lines[1]).toContain('element layer:heal');
    const listed = lines.filter((line) => /^ {2}(element|method) /.test(line));
    expect(listed.length).toBeLessThan(8);
    // Too close to call: the list only.
    expect(await help('resize canvas')).not.toContain('values (left out');
    const both = await help('layer:text, layer:shape, newCanvas');
    expect(both).toContain('toolId: "layer:text"');
    expect(both).toContain('toolId: "layer:shape"');
    expect(both).toContain('photo.newCanvas(');
    const desktop = await connect(createMemoryWindow(), { desktop: true });
    const save = await desktop.help('save file to path');
    expect(save.split('\n')[1]).toContain('method photo.saveFile');
    expect(save).toContain('photo.saveFile({');
  });
});

describe('a design from the listed tools alone', () => {
  test('a poster in one script: canvas, layers, align, a prop, a check', async () => {
    const window = createMemoryWindow([]);
    const { client, run } = await connect(window, { mode: 'propose' });
    const done = await run(`
      const { photoId } = await photo.newCanvas({ width: 1080, height: 1350, background: '#ffffff' });
      const title = await photo.addLayer({ photoId, toolId: 'layer:text', values: { text: 'Summer Sale', position: 'free' } });
      const star = await photo.addLayer({ photoId, toolId: 'layer:shape', values: { shape: 'star' } });
      await photo.addLayer({ photoId, toolId: 'layer:fill', values: { color: '#ffd400' }, layerId: star.layerId });
      await photo.align({ photoId, ids: [title.stepId, star.stepId], how: 'center' });
      await photo.setValues({ photoId, stepId: star.layerId, values: { opacity: 80 } });
      const { findings } = await photo.check({ photoId });
      return { photoId, findings: findings.length };
    `);
    expect(done.calls).toBe(7);
    expect(done.changed).toContainEqual(
      expect.objectContaining({ tool: 'set_values', proposed: true }),
    );
    const { photoId } = done.value as { photoId: string };
    const looked = await client.callTool('export', {
      photoId,
      saveFor: 'small',
      format: null,
    });
    expect(looked.content[0]).toMatchObject({ type: 'resource' });
  });
});
