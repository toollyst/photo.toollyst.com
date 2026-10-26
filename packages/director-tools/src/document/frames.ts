// The canvas a tool reads a photo's layers on (RT-184). The window works
// it out from the document, at full size, before anything is drawn; only a
// step that drawing alone sizes (a Trim) needs the photo drawn first. One
// place: every document tool on a photo waits for that here, so an edit
// that writes pixels (a canvas size, pages, marks) never reads a canvas
// the worker has yet to draw, a script's calls one right after another.

import type { Tool } from '@photo/director-mcp';

import type { PhotoAccess } from './deps';

/** The photo a tool's input names: its `photoId`, or the one being edited for null. */
function photoNamed(
  deps: PhotoAccess,
  input: unknown,
  context: Parameters<PhotoAccess['photos']>[0],
): string | null {
  if (typeof input !== 'object' || input === null || !('photoId' in input)) {
    return null;
  }
  const { photoId } = input;
  if (typeof photoId === 'string') return photoId;
  return photoId === null ? deps.photos(context).activeId : null;
}

/** `tools`, each waiting before it runs until the canvas of the photo it names is settled. */
export function settlingFrames(tools: Tool[], deps: PhotoAccess): Tool[] {
  if (!deps.frameSettled) return tools;
  return tools.map((tool) => ({
    ...tool,
    async run(input, context) {
      const photoId = photoNamed(deps, input, context);
      if (photoId) await deps.frameSettled?.(photoId);
      return tool.run(input, context);
    },
  }));
}
