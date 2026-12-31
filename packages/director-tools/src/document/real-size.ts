// How tall a picture put on the photo stands on its ground, and as tall as
// it is said to be (doc's realSizeFlow): what the hand does with Real size.
// The depth model finds the horizon in the window; nothing is recommended
// and nothing is sized until it is asked.

import {
  type JsonObject,
  jsonResult,
  type Tool,
  tool,
} from '@photo/director-mcp';
import {
  CAMERA_RANGE,
  fitLayerOf,
  realSizeFlow,
  type Stands,
  TALL_RANGE,
} from '@photo/doc';
import { z } from 'zod';

import type { Editing, WindowPorts } from './deps';
import { editHelpers, preparedOr } from './hand-over';
import { PhotoId, photoOf } from './target';

const round = (n: number) => Math.round(n * 1000) / 1000;

export function realSizeTools(deps: Editing & WindowPorts): Tool[] {
  const { edit } = editHelpers(deps);
  const said = (
    { meters, ground, found }: Stands,
    height: number,
  ): JsonObject => ({
    meters: meters === null ? null : round(meters),
    horizon: round(ground.horizon / height),
    camera: round(ground.camera),
    ...(found
      ? {}
      : { note: 'No ground was found: this horizon is only a start. Say it.' }),
  });
  return [
    tool({
      name: 'real_size',
      title: 'Real size',
      description:
        'How tall (meters) a picture put on the photo stands where its foot is, by the photo’s ground, and with `meters` makes it so, its foot where it is: a person 1.7, a door 2. Put its foot on the ground first; after moving it, ask again. The photo’s horizon and how high its camera was (by who stands there, else 1.6) are found the first time and kept; `horizon` and `camera` set them. Returns meters (null: it stands above the horizon), horizon and camera.',
      scope: 'propose',
      readOnly: false,
      input: z.object({
        photoId: PhotoId,
        id: z.string().min(1).describe('The picture, or the layer it is on.'),
        meters: z
          .number()
          .min(TALL_RANGE[0])
          .max(TALL_RANGE[1])
          .nullable()
          .optional()
          .describe('How tall it is for real; left out, it is only told.'),
        horizon: z
          .number()
          .min(-2)
          .max(3)
          .nullable()
          .optional()
          .describe('0–1 down the photo; it may be out of it.'),
        camera: z
          .number()
          .min(CAMERA_RANGE[0])
          .max(CAMERA_RANGE[1])
          .nullable()
          .optional()
          .describe('Meters over the ground: a drone 50.'),
      }),
      run: async ({ photoId, id, meters = null, horizon, camera }, context) => {
        const { photo } = photoOf(deps, context, photoId);
        const layer = fitLayerOf(photo.document, id);
        if (!layer) {
          throw new Error(
            `real_size takes a layer with a picture on it; ${id} is not one.`,
          );
        }
        const ports = deps.ports(context, photo.id);
        const { height } = ports.frame;
        const flow = await realSizeFlow(
          photo.document,
          layer,
          {
            meters,
            ...(horizon == null ? {} : { horizon: horizon * height }),
            ...(camera == null ? {} : { camera }),
          },
          {
            frame: ports.frame,
            answer: ports.answer,
            areaBounds: ports.areaBounds,
            // Without their model the camera is taken to be at eye level.
            bodies: () => ports.bodies().catch(() => []),
          },
        );
        const { make } = preparedOr(flow, () => 'Nothing is drawn on it.');
        const now = 'now' in flow ? flow.now : null;
        if (now && !make(photo.document, [])) {
          return jsonResult(said(now, height));
        }
        return edit(context, photo.id, make, (_after, made) =>
          said(made.result, height),
        );
      },
    }),
  ];
}
