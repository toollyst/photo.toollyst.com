import { msg } from '@photo/editor';

/**
 * What Photoshop, Illustrator and Lightroom call in their menus what is here
 * by another name (docs/menus), commas between, by a command's id: said in
 * Korean as their Korean menus say it. Beside `FOUND_WORDS`, which has what
 * people call it themselves.
 */
export const THEIR_NAMES: Readonly<Record<string, string>> = {
  // Tools.
  brush: msg('define brush preset'),
  'text-onto': msg('type on a path, area type'),
  mask: msg(
    'adjustment brush, radial filter, graduated filter, linear gradient, radial gradient, masking, vector mask',
  ),
  crop: msg('crop overlay, image rotation, rotate canvas'),
  clone: msg('clone source'),
  planes: msg('vanishing point'),
  warp: msg('warp text, split warp, envelope distort'),
  corners: msg('distort, perspective'),
  'shape-builder': msg('pathfinder, intertwine'),
  'edit-points': msg('convert point, add anchor point, delete anchor point'),
  'line-width': msg('width tool, variable width profile'),
  'perspective-lines': msg('guided upright'),
  'point-pick': msg('replace color'),
  mockup: msg('convert to mockup'),
  profiles: msg('adobe color, adobe standard'),
  'turn-view': msg('rotate view'),
  'view.mirror': msg('flip canvas'),
  'view.upright': msg('reset view'),
  'view.full': msg('screen mode, full screen, presentation mode'),
  'view.lights': msg('lights out, lights dim'),
  'view.second': msg('secondary display'),
  'view.two': msg('reference view, new window, arrange documents, tile'),

  // Values of the photo.
  'value:light': msg('shadows/highlights, brightness/contrast'),
  'value:color': msg('hue/saturation, vibrance'),
  'value:lens': msg('lens profile, lens corrections, remove defringe'),
  'value:sharpness': msg('smart sharpen, unsharp mask'),
  'value:noise': msg('enhance, reduce noise'),

  // What is done.
  'auto-settings': msg('auto tone, auto contrast, auto color'),
  merge: msg('flatten image, merge visible, merge shapes'),
  stamp: msg('merge visible, flatten image, copy merged'),
  rasterize: msg('rasterize type, rasterize smart object'),
  clip: msg('create clipping mask, make clipping mask'),
  'copy-area': msg('layer via copy, layer via cut, float'),
  'linked-copy': msg(
    'smart object, convert to smart object, symbol, place linked',
  ),
  'replace-contents': msg('relink, replace contents, edit contents'),
  'make-pattern': msg('define pattern'),
  'custom-shapes': msg('define custom shape'),
  'text-to-shapes': msg('create outlines, convert to shape, create work path'),
  'text-effects': msg('warp text'),
  'make-with-top-object': msg('envelope distort, make with top object'),
  'part-in-front': msg('intertwine'),
  'clean-up': msg('stray points, delete all empty layers'),
  'select-same': msg('global edit, similar layers, same appearance'),
  'graphic-style': msg('graphic styles, styles panel'),
  'layer-effects': msg(
    'layer style, drop shadow, inner shadow, outer glow, inner glow, bevel and emboss, satin, stroke, color overlay, gradient overlay, blending options',
  ),
  decontaminate: msg('defringe, matting'),
  guides: msg('new guide, new guide layout'),
  'document-settings': msg('document setup'),
  'saved-selections': msg('calculations, load selection, alpha channels'),
  'layer:upscale': msg('super resolution, generative upscale'),
  'metadata-presets': msg('file info, metadata, copyright, IPTC'),
  'keyword-list': msg('keywords, keywording'),
  'layer-comps': msg('snapshots, artboard states'),
  'assisted-culling': msg('refine photos, reject, pick, flag'),
  'data-sets': msg('data merge, variables, data sets'),
  'web-gallery': msg('web module'),
  flip: msg('flip horizontal, flip vertical, reflect'),
  'select-focus': msg('focus area'),
  'invert-area': msg('inverse'),
  'modify-selection': msg('expand, contract, similar, grow'),
  recolor: msg('edit colors, recolor'),

  // By a key.
  'edits.gray': msg('desaturate, grayscale, black and white'),
  'edits.export': msg('watermark, export presets, export with previous'),
  'edits.copy': msg('copy settings'),
  'edits.paste': msg('sync settings, paste settings, synchronize'),
  'edits.merge': msg('HDR, panorama, photomerge, focus stack, image stack'),
  'view.beside': msg('before/after, quick compare'),
  'view.print': msg('soft proofing, proof colors, proof setup'),
  'view.clipping': msg('show clipping, vectorscope, histogram'),
  'layer.group': msg('new group, group from layers'),
  'layer.lock': msg('lock all layers'),
  'photo.open': msg('import photos, place embedded'),

  // The app.
  'app:export': msg('save for web, quick export, export for screens'),
  'app:duplicate': msg('duplicate image, create virtual copy'),
  'app:home': msg('collections, keywords, catalog, folders, bridge'),
  'app:settings': msg('preferences'),
  'settings:work': msg('preferences, catalog settings'),
  'settings:about': msg('preferences, about, check for updates'),
};
