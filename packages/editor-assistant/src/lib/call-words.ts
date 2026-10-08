import type { LoggedCall } from '../model/call-log';

/** What a call did, in the person's words, when its tool says enough. */
const WORDS: Record<string, string> = {
  render_photo: 'Looked at the photo',
  capture_window: 'Looked at the window',
  check: 'Checked the layout',
  export: 'Made the file',
  open_file: 'Opened a file',
  save_file: 'Saved a file',
  open_image: 'Opened a picture',
  new_canvas: 'Started a canvas',
  duplicate_photo: 'Duplicated the photo',
  rename_photo: 'Renamed the photo',
  close_photo: 'Closed a photo',
  save_recipe: 'Saved a recipe',
  undo: 'Undid a change',
  show: 'Showed you a photo',
  select: 'Selected a layer',
};

/**
 * Reading to find its way (the list of photos, a layer's values, help),
 * and the script that makes the other calls: not worth a line.
 */
const QUIET = new Set([
  'list_photos',
  'get_photo',
  'list_tools',
  'get_tool',
  'list_recipes',
  'help',
  'get_workspace',
  'set_window',
  'recipe_link',
  'run',
]);

/** "add_ready_made" → "Add ready made". */
const plain = (tool: string) => {
  const words = tool.replace(/_/g, ' ');
  return `${words.charAt(0).toUpperCase()}${words.slice(1)}`;
};

/**
 * A call as the person reads it ("Add Blur", "Looked at the photo"), or
 * null for one that is not worth a line.
 */
export function callWords(call: Pick<LoggedCall, 'tool' | 'did'>) {
  if (call.did) return call.did;
  if (QUIET.has(call.tool)) return null;
  return WORDS[call.tool] ?? plain(call.tool);
}
