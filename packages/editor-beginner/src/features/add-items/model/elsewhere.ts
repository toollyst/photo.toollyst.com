/**
 * The layers the Add sheet leaves out, by the plan's item whose screen adds
 * them (docs/build): each needs a brush, a point, an area or a thing picked
 * first, so laying it over the photo alone would do nothing. Every engine
 * layer is here or in the sheet, never both (test/add-items.test.ts).
 */
export const ELSEWHERE: Readonly<Record<string, readonly string[]>> = {
  // The crop's tools: the frame, the turn beside it, the four corners.
  'S-15': ['crop', 'transform', 'perspective-crop'],
  'S-22': ['decontaminate', 'matting'],
  'S-30': ['clone', 'heal', 'inpaint', 'patch', 'dodge'],
  'S-31': ['liquify', 'puppet', 'perspective-warp'],
  'S-32': ['face', 'body', 'red-eye'],
  'S-33': [
    'light-wrap',
    'harmonize',
    'cast-shadow',
    'match-grain',
    'match-focus',
  ],
  // Inside Image size, beside the resize its tile stands for.
  'S-34': ['upscale'],
  'S-35': ['stack', 'panorama', 'collage'],
  'S-45': ['encode', 'split', 'pdf', 'convert-profile'],
  'S-50': ['path'],
  'S-54': ['gradient-mesh'],
  'S-55': ['live-paint'],
  'S-56': ['instance', 'symbols', 'repeat'],
  'S-59': ['dimension'],
  'S-70': ['bitmap'],
  'S-80': ['canvas', 'artboards'],
  'S-95': ['assign-profile'],
  'N-11': ['animation', 'timeline'],
  'N-12': ['video', 'audio'],
  'N-24': ['rub'],
};

const KINDS = new Set(Object.values(ELSEWHERE).flat());

/** Whether another screen adds this layer, not the Add sheet. */
export const isElsewhere = (kind: string) => KINDS.has(kind);
