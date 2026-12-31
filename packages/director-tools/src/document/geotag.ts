// Lightroom's Auto-Tag Photos as a tool: a GPX tracklog places photos where
// it was when each was taken, as what is said about them (never in their
// files). Not an edit of a photo: done at once.

import { jsonResult, type Tool, tool } from '@photo/director-mcp';
import { geotagItems, readTrack, trackClock } from '@photo/doc';
import { z } from 'zod';

import type { Library, PlaceSharing, RecentWorks } from './deps';
import { itemOf } from './library';
import { PLACE_KEPT } from './places';

export function geotagTools(
  deps: Library & RecentWorks & PlaceSharing,
): Tool[] {
  return [
    tool({
      name: 'geotag',
      title: 'Place photos by a tracklog',
      description:
        'Lightroom’s Auto-Tag Photos: a GPX tracklog (its text) places works in Recent where the track was when each was taken, kept as their location (set_metadata’s; never in their files). Photos placed already stay unless `replace`. Returns each placed workId and where.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          gpx: z.string().min(1).describe('The GPX file’s text.'),
          offsetMinutes: z
            .number()
            .int()
            .min(-840)
            .max(840)
            .nullable()
            .describe(
              'How far the camera’s clock was ahead of UTC (Korea: 540); null finds it: what the files say, else the clock where the track was.',
            ),
          workIds: z
            .array(z.string().min(1))
            .nullable()
            .describe('Only these; null for every work.'),
          replace: z
            .boolean()
            .nullable()
            .describe('Place photos placed already too.'),
        })
        .describe('The track, the clock, and which photos.'),
      run: async ({ gpx, offsetMinutes, workIds, replace }, context) => {
        // Which photos are placed already, and where each goes, would say it.
        if (!deps.sharesLocation(context)) throw new Error(PLACE_KEPT);
        const track = readTrack(gpx);
        if (!track.length) {
          throw new Error(
            'The file has no timed track points (<trkpt> with <time>).',
          );
        }
        const items = (await deps.recentWorks(context))
          .map(itemOf)
          .filter((item) => !workIds || workIds.includes(item.id));
        const clock = offsetMinutes ?? trackClock(items, track);
        const placed = geotagItems(items, track, clock, !!replace);
        for (const [id, location] of placed) {
          await deps.setInfo(context, [id], { location });
        }
        return jsonResult({
          offsetMinutes: clock,
          placed: [...placed].map(([workId, at]) => ({ workId, ...at })),
          ...(placed.size
            ? {}
            : {
                note: 'None was taken while the track was on: check offsetMinutes against the camera’s clock.',
              }),
        });
      },
    }),
  ];
}
