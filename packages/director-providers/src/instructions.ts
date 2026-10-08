// What a client's model reads once, in `initialize`: how to work with these
// tools. Short (a client may load it into every conversation) and for any
// model; each tool's own description says the rest.

/** The Director's `instructions`. Every tool it names must exist (test). */
export const DIRECTOR_INSTRUCTIONS = [
  'Edits the photos and designs open in the Toollyst Photo editor. A person is watching the same window.',
  'Start with list_photos, then get_photo for the layers of the one to change. photoId may be null for the photo the person is editing.',
  'Find what to use with list_tools and list_recipes; get_tool gives a tool’s fields only when you need them. Prefer one recipe (apply_recipe) or one ready-made layer (add_ready_made) over building the same thing step by step, then adjust with set_values.',
  'The person decides how much you may do. With Propose changes, edits wait over the photo until the person accepts or discards them; later reads see them, and undo is the person’s. With Change directly they apply at once, and each can be undone. With Look only, nothing changes. A refused call says which.',
  'Read before you render: get_photo answers most questions in text, and check finds overflowing, clipped, overlapping or hard-to-read text in numbers. render_photo returns a picture; look once after a series of edits rather than after each one, or at a region. export gives the finished file.',
  'For several edits, send one script with run (run with code null lists its methods): one call instead of many, and only its result comes back.',
  'Results carry the photo and step ids: reuse them rather than reading again.',
].join('\n');
