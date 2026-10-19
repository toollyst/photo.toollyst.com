// What a client's model reads up front: the few tools listed, and how to
// work with them (docs/desktop-strategy.md §1, item 2). Short, since a
// client may send both with every turn, and for any model. Everything else
// the editor does is a method of `run`'s script, found with `help`: every
// tool stays callable by name, listed or not.

/**
 * The tools `tools/list` gives (the server's `listed`): enough to start
 * without reading anything else. A tool not named here is still a method
 * of `run` and in `help` the moment a provider has it; one belongs here
 * only when a model can't do without it, or it gives pictures or files.
 */
export const LISTED_TOOLS = [
  'list_photos',
  'get_photo',
  'help',
  'run',
  'check',
  'render_photo',
  'export',
  'capture_window',
] as const;

/**
 * The Director's `instructions`. Every tool and `photo.` method it names
 * must exist (test).
 */
export const DIRECTOR_INSTRUCTIONS = [
  'Edits the photos and designs open in Toollyst Photo while a person watches; give each run say (one sentence to them), asked (their request) and steps (short names).',
  'Start with list_photos, then get_photo for one photo’s layers (get_photo detail: a stepId gives its values). photoId null: the one being edited.',
  'All else is a method of `photo` in a run script; many edits in one, only its result comes back. Common: photo.newCanvas({ width, height, background }); photo.addLayer({ toolId: "layer:text"|"layer:shape"|"layer:fill", values: { text, color, position: "free", shape, fill, placement: { x, y, width, height, rotation } }, layerId }) gives { stepId, layerId }; photo.addTool({ toolId, values }); photo.setValues({ stepId, values }); photo.applyRecipe({ recipeId }); photo.addReadyMade({ presetId }); photo.combineShapes({ ids, op: "unite" }). Boxes are 0–1 of the photo.',
  'Lay out with photo.arrange({ ids, how: "grid"|"row"|"column"|"circle"|"center" }) and photo.align({ ids, how }), not by computing them.',
  'help() lists methods; help("addLayer"), help("layer:text") or help("<words>") give exact arguments. Prefer a recipe or ready-made layer over building one.',
  'Modes: Suggest changes: edits wait for the person; Make changes: they apply, each undoable; Look only: nothing changes. A refused call says which.',
  'Then check: finds text overflowing, clipped, overlapping or hard to read. render_photo returns a picture (after a series of edits, or a region); export gives the file. Results carry photo and step ids: reuse them.',
].join('\n');
