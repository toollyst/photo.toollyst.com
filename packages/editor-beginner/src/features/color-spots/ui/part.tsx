'use client';

import type { OwnPart } from '../../../shared/lib/own-parts';
import { ToolButton } from '../../../shared/ui/tool-button';
import { COLOR_SPOTS, COLORIZE_TOOL } from '../model/spots';

/** Colorize shows first the way to put colors on the photo by hand. */
export const colorizePart: OwnPart = {
  id: 'colorize',
  when: ({ toolId }) => toolId === COLORIZE_TOOL,
  Part: ({ photo }) => <ToolButton photoId={photo.id} id={COLOR_SPOTS} />,
  omit: ['points'],
};
