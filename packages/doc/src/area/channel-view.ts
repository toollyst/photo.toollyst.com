import { defaultValues } from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import type { PhotoDocument, Step } from '../document';
import { inZoneOrder } from '../read';

/*
 * Photoshop's Channels panel as a view: one color channel or the
 * transparency in gray, a saved selection (an alpha channel) white on
 * black, or the selection over the picture as Quick Mask shows it (red
 * where it is not). Layers the engine has, put on top of a copy of the
 * document to draw; the photo itself is not changed. The masks add no
 * softness of their own (a layer's mask has some by default): the edge
 * shows as soft as the selection is.
 */

/** The color channels and transparency a view shows in gray. */
export const CHANNEL_VIEWS = [
  'red',
  'green',
  'blue',
  'alpha',
  'selection',
] as const;

const step = (
  id: string,
  toolId: string,
  values: Record<string, unknown>,
): Step => {
  const tool = getTool(toolId);
  return {
    id,
    toolId,
    enabled: true,
    values: { ...(tool ? defaultValues(tool) : {}), ...values },
  };
};

/**
 * The document drawn as a channel shows: `view` is red, green, blue or
 * alpha (the transparency), luminosity (how light it is), selection (Quick
 * Mask), or a saved channel's id or name. Null when there is no such channel, or no selection.
 */
export function channelView(
  photo: PhotoDocument,
  view: string,
): PhotoDocument | null {
  let added: Step[];
  if (view === 'selection') {
    if (!photo.area) return null;
    added = [
      step('view-quick-mask', 'layer:fill', {
        color: '#ff0000',
        opacity: 50,
        mask: 'area',
        maskSelection: structuredClone(photo.area),
        maskFeather: 0,
        maskInvert: true,
      }),
    ];
  } else if (
    view === 'luminosity' ||
    (CHANNEL_VIEWS as readonly string[]).includes(view)
  ) {
    added = [
      step('view-channel', 'layer:apply-image', {
        source: 'below',
        channel: view === 'luminosity' ? 'gray' : view,
        invert: false,
        blend: 'source-over',
        opacity: 100,
      }),
    ];
  } else {
    const key = view.trim().toLowerCase();
    const saved = (photo.channels ?? []).find(
      (channel) => channel.id === view || channel.name.toLowerCase() === key,
    );
    if (!saved) return null;
    added = [
      step('view-black', 'layer:fill', { color: '#000000' }),
      step('view-white', 'layer:fill', {
        color: '#ffffff',
        mask: 'area',
        maskSelection: structuredClone(saved.area),
        maskFeather: 0,
      }),
    ];
  }
  return { ...photo, steps: inZoneOrder([...photo.steps, ...added]) };
}
