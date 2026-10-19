// Adding to a photo: an element (one engine layer) on a layer of its own or
// the one given. It goes on top unless told where, as an agent means it.

import { type Tool, tool } from '@photo/director-mcp';
import { addLayer, type PhotoDocument } from '@photo/doc';
import type { FormValues } from '@photo/engine';
import { layerMenu } from '@photo/engine-tools';
import { z } from 'zod';

import type { Editing } from './deps';
import { editHelpers } from './hand-over';
import { PhotoId, unselected } from './target';
import { checked, toolOf, Values } from './values';

const LayerId = z.string().min(1).nullable();

/** The photo with a layer (a board) selected: what is added goes on it. */
function onLayer(photo: PhotoDocument, layerId: string): PhotoDocument {
  if (!photo.groups[layerId]?.board) {
    throw new Error(
      `The photo has no layer ${layerId}. get_photo shows its layers (groups of kind "layer").`,
    );
  }
  return { ...photo, selection: { kind: 'group', groupId: layerId } };
}

export function addTools(deps: Editing): Tool[] {
  const { edit, added } = editHelpers(deps);
  return [
    tool({
      name: 'add_layer',
      title: 'Add an element on a layer',
      description:
        'Adds an element (help("elements"): text, a shape, a fill, an image, an adjustment …) by hand, as in Photoshop. Text, shapes, fills and images go on a layer: the one given, or a new one of their own. Adjustments and effects change everything under them unless put on a layer. "layer:board" adds an empty layer. Returns its stepId, its layerId and what changed.',
      scope: 'propose',
      readOnly: false,
      strict: false,
      input: z
        .object({
          photoId: PhotoId,
          toolId: z
            .string()
            .min(1)
            .describe(
              'Id of the element, "layer:<kind>": "layer:text" … (help("elements")).',
            ),
          values: Values,
          layerId: LayerId.describe(
            'groupId of the layer to put it on, from get_photo; null for a new layer (or, for an adjustment, the whole picture).',
          ),
        })
        .describe('The element, how it is set and where it goes.'),
      run: async ({ photoId, toolId, values, layerId }, context) => {
        const found = toolOf(toolId);
        const given = checked(found, values);
        // Named as the menu names what it is: a star is a Star, not the
        // first shape in the menu. An entry whose values differ is not it;
        // the one sharing the most is.
        const shared = (entry: { values?: FormValues }) => {
          let count = 0;
          for (const [key, value] of Object.entries(entry.values ?? {})) {
            if (!(key in given)) continue;
            if (given[key] !== value) return -1;
            count += 1;
          }
          return count;
        };
        const item = layerMenu
          .flatMap((group) => group.items)
          .filter((each) => each.toolId === toolId && shared(each) > 0)
          .sort((a, b) => shared(b) - shared(a))[0];
        return edit(
          context,
          photoId,
          (photo, others) =>
            addLayer(
              layerId ? onLayer(photo, layerId) : unselected(photo),
              { toolId, values: given, name: item?.name ?? found.name },
              others,
            ),
          added,
        );
      },
    }),
  ];
}
