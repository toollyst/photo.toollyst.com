// The LUTs the person keeps on the device as a tool: found by their names
// and folders, and one put on as a press on it does (doc's putLut): the
// photo's own LUT, changed by the next, or on top of an empty canvas.

import {
  type JsonObject,
  jsonResult,
  type Tool,
  tool,
} from '@photo/director-mcp';
import { hasBlankBottom, lutPlace, putLut } from '@photo/doc';
import { z } from 'zod';

import type { Editing, KeptLuts, KeptLutView, WindowPorts } from './deps';
import { editHelpers } from './hand-over';
import { PhotoId, photoOf } from './target';

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** Whether every word is in its name, title or folders. */
const isFound = ({ name, title = '', folder }: KeptLutView, find: string) => {
  const text = `${name}\n${title}\n${folder}`.toLowerCase();
  return find
    .toLowerCase()
    .split(/\s+/)
    .every((word) => text.includes(word));
};

/** Their names by folder, and those starred. */
function listed(luts: readonly KeptLutView[]): JsonObject {
  const folders: Record<string, string[]> = {};
  for (const { name, folder } of luts) {
    folders[folder] ??= [];
    folders[folder].push(name);
  }
  const starred = luts.filter(({ star }) => star).map(({ name }) => name);
  return { ...(starred.length ? { starred } : {}), folders };
}

/** The one of a name, in a folder when two have it; throws what to say instead. */
function lutNamed(
  luts: readonly KeptLutView[],
  name: string | null,
  folder: string | null,
): KeptLutView {
  if (!name) throw new Error('use takes the `name` of a LUT: list says them.');
  const named = luts.filter(
    (lut) =>
      same(lut.name, name) && (folder === null || same(lut.folder, folder)),
  );
  if (!named.length) {
    throw new Error(
      `There is no LUT named “${name}”${folder ? ` in “${folder}”` : ''} on this device. list says those there are; one from elsewhere goes on with add_layer (layer:lut).`,
    );
  }
  const others = new Set(named.map((lut) => lut.folder));
  if (others.size > 1) {
    throw new Error(
      `${named.length} LUTs are named “${name}”: say which \`folder\`: ${[...others].map((each) => `“${each}”`).join(', ')}.`,
    );
  }
  return named[0];
}

export function lutTools(deps: Editing & WindowPorts & KeptLuts): Tool[] {
  const { edit, added } = editHelpers(deps);
  return [
    tool({
      name: 'luts',
      title: 'LUTs',
      description:
        'The LUTs (.cube) the person keeps on this device. "list" gives their names by folder (“V-Log / Film”; "" for those added one by one), those with every word of `find` in the name, title or folder. "use" puts the one of `name` (and `folder`, when two have it) on the photo as a press on it does: its own LUT (layer:lut), the next one in its place at the same strength (its opacity), or on top of all on an empty canvas. An edit; returns its stepId. "from_photo" makes the photo’s color corrections a LUT of `name`, `points` a side (33 or 64), kept with them or, with `file`, saved for the person as a .cube; `left` names those that can’t be in one: what goes by where a pixel is or by all of the photo (a mask, grain, clarity, automatic levels, a RAW’s development).',
      scope: 'read',
      readOnly: false,
      input: z.object({
        photoId: PhotoId,
        action: z.enum(['list', 'use', 'from_photo']),
        find: z.string().nullable(),
        name: z.string().nullable(),
        folder: z.string().nullable(),
        points: z.union([z.literal(33), z.literal(64)]).default(33),
        file: z.boolean().default(false),
      }),
      run: async (
        { photoId, action, find, name, folder, points, file },
        context,
      ) => {
        const luts = await deps.keptLuts();
        if (action === 'list') {
          const words = find?.trim();
          return jsonResult(
            listed(words ? luts.filter((lut) => isFound(lut, words)) : luts),
          );
        }
        if (!context.caller.scopes.includes('propose')) {
          throw new Error(
            'Not allowed: this needs permission to propose changes (Propose or Auto), which this connection does not have.',
          );
        }
        const { photo } = photoOf(deps, context, photoId);
        if (action === 'from_photo') {
          if (!name) throw new Error('from_photo takes the `name` it gets.');
          const left = await deps.lutFromPhoto(photo.id, {
            name,
            points,
            to: file ? 'file' : 'luts',
          });
          if (!left) {
            throw new Error(
              'The photo has no color correction a LUT can hold.',
            );
          }
          return jsonResult({ made: name, ...(left.length ? { left } : {}) });
        }
        const lut = lutNamed(luts, name, folder);
        const opened = await deps.openKeptLut(context, lut.id);
        if (!opened) {
          throw new Error(
            `The file of “${lut.name}” isn’t where it was: the person can find it again from its cell in the LUTs, or add its folder again.`,
          );
        }
        const blank = await hasBlankBottom(
          photo.document,
          deps.ports(context, photo.id),
        );
        const result = await edit(
          context,
          photo.id,
          (now) => {
            const put = putLut(now, opened.lut, lutPlace(now, blank));
            return put && { ...put, assets: opened.assets };
          },
          added,
          {
            unchanged:
              'Nothing changed: it has that LUT already, or its LUT is locked.',
          },
        );
        deps.lutUsed(lut.id);
        return result;
      },
    }),
  ];
}
