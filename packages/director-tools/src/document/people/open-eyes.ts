// Someone who blinked: their open eyes from another photo of them. The
// window finds the photos (its library, the models on the device) and makes
// the eyes ready; the edit goes to it as every other edit does.

import { jsonResult, type Tool, tool } from '@photo/director-mcp';
import { type FoundFace, orderFaces } from '@photo/doc';
import { z } from 'zod';

import type { Editing, Library, OpenEyesFound, WindowPorts } from '../deps';
import { editHelpers, preparedOr } from '../hand-over';
import { PhotoId, photoOf } from '../target';

const AMISS: Readonly<Record<OpenEyesFound['amiss'][number], string>> = {
  turned: 'their head is turned another way',
  lit: 'lit from another side',
  small: 'few pixels',
  closed: 'eyes closed',
};

export function openEyesTools(deps: Editing & WindowPorts & Library): Tool[] {
  const { edit } = editHelpers(deps);
  return [
    tool({
      name: 'open_eyes',
      title: 'Open closed eyes',
      description:
        'Someone blinked: their open eyes from another photo of the same person, met with the skin round them; only the eyes change, nothing is drawn. Without `from`, lists the photos of them with open eyes, the best first, `may` telling what may show: let the person say which. With `from`, puts those eyes on the face, in place of those before. Returns the layer’s stepId.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          photoId: PhotoId,
          face: z
            .number()
            .int()
            .min(1)
            .describe('Which face, from get_scene: 1 is the leftmost.'),
          from: z
            .string()
            .nullish()
            .describe('The photo the eyes come from: an id it listed.'),
          eyes: z
            .enum(['left', 'right'])
            .nullish()
            .describe('One alone, as the picture shows it; null: those shut.'),
          all: z
            .boolean()
            .nullish()
            .describe(
              'Look through all of the library, not only what is known.',
            ),
        })
        .describe('Whose eyes, and from where.'),
      run: async ({ photoId, face, from, eyes, all }, context) => {
        const { photo } = photoOf(deps, context, photoId);
        const faces = orderFaces(await deps.ports(context, photo.id).faces());
        const whose: FoundFace | undefined = faces[face - 1];
        if (!whose) {
          throw new Error(
            faces.length
              ? `There is no face ${face}: ${faces.length} found. get_scene lists them.`
              : 'No face was found in this photo.',
          );
        }
        const seen = await deps.findOpenEyes(
          context,
          photo.id,
          whose,
          from ? { ids: [from] } : { all: !!all },
        );
        if ('unknown' in seen) {
          throw new Error(
            'This face is too small to look for in other photos.',
          );
        }
        if (!from) {
          return jsonResult({
            photoId: photo.id,
            photos: seen.found.map((one) => ({
              photo: one.photo,
              name: one.name,
              ...(one.amiss.length
                ? { may: one.amiss.map((each) => AMISS[each]) }
                : {}),
            })),
            ...(seen.left
              ? {
                  note: `${seen.left} photos of the library weren’t looked through; \`all\` does.`,
                }
              : {}),
          });
        }
        const [one] = seen.found;
        if (!one) {
          throw new Error(
            'That photo doesn’t have this person with their eyes open.',
          );
        }
        const flow = await deps.openEyes(
          context,
          { photoId: photo.id, document: photo.document },
          whose,
          one,
          eyes ? [eyes] : undefined,
        );
        if ('problem' in flow && flow.problem === 'lost') {
          throw new Error('That photo can’t be read now.');
        }
        const ready = preparedOr(
          flow as Exclude<typeof flow, { problem: 'lost' }>,
          () => 'The eyes could not be put there.',
        );
        return edit(context, photo.id, ready.make, (_after, made) => ({
          stepId: made.result.stepId,
          ...(made.result.edge > 30
            ? {
                note: 'Its edge may show (hair or glasses cross it, or the light is another): look at it close up.',
              }
            : {}),
        }));
      },
    }),
  ];
}
