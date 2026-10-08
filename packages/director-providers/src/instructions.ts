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
  'Edits the photos and designs open in the Toollyst Photo editor. A person is watching the same window.',
  'Start with list_photos, then get_photo for the layers of one. photoId may be null for the photo the person is editing.',
  'Everything else the editor does is a method of `photo` in a run script: tools, elements and ready-made layers, recipes, any value or prop, hiding, order, grouping, align, transform, combining shapes, merging, undo, new canvases, windows, files. help() lists the methods; help("addLayer"), help("blur-image") or help("<words>") give exact arguments and fields. One script can do many edits; only its result comes back.',
  'Prefer a recipe (photo.applyRecipe) or a ready-made layer (photo.addReadyMade) over building the same step by step, then adjust with photo.setValues.',
  'The person decides how much you may do. With Propose changes, edits wait over the photo until the person accepts or discards them; later reads see them, and undo is the person’s. With Change directly they apply at once, and each can be undone. With Look only, nothing changes. A refused call says which.',
  'Read before you render: get_photo answers most questions in text, and check finds overflowing, clipped, overlapping or hard-to-read text in numbers. render_photo returns a picture: look after a series of edits, or at a region. export gives the finished file.',
  'Results carry the photo and step ids: reuse them rather than reading again.',
].join('\n');
