'use client';

import { canStand } from '@photo/doc';
import {
  cn,
  type LinesProblem,
  msg,
  toggleTool,
  useHeldTool,
  usePhotoStore,
  useT,
} from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import { Spinner } from '@photo/ui/components/spinner';
import { Building2Icon, PencilRulerIcon } from 'lucide-react';

import {
  middleLine,
  PERSPECTIVE_LINES,
  perspectiveLines,
  putPerspectiveLines,
  without,
} from '../../../shared/model/line-tools';
import { LineList } from '../../../shared/ui/line-list';
import { standWallsUp, useWalls } from '../model/perspective';
import { NoiseLate } from './noise-late';

const SAID: Record<LinesProblem | 'same', string> = {
  none: msg(
    'No walls to go by were found, so nothing changed. Draw lines along them.',
  ),
  moved: msg(
    'Something done after the lens moves the photo, so its lines can’t be placed. Hide the wide angle correction, trim or frame first.',
  ),
  same: msg('The walls stand upright already.'),
  gone: '',
};

const BUTTON = 'h-8 px-2.5 text-xs pointer-coarse:h-11';
const NOTE = 'm-0 text-xs text-muted-foreground [overflow-wrap:anywhere]';

/** What sets the perspective besides its sliders: the walls found in the photo stood up, or lines drawn along them. */
export function PerspectiveLead({ photoId }: { photoId: string }) {
  const t = useT();
  const now = useWalls((s) => (s.now?.photoId === photoId ? s.now : null));
  const looking = !!now && !now.problem;
  const photo = usePhotoStore((s) => s.photos[photoId]);
  const drawing = useHeldTool(photoId) === PERSPECTIVE_LINES;
  if (!photo) return null;
  const lines = drawing ? perspectiveLines(photo) : [];
  const blocked = drawing && !canStand(photo, photo.source);
  return (
    <div className="mb-3 grid grid-cols-1 gap-2">
      <div className="flex flex-wrap gap-1.5">
        <Button
          size="sm"
          variant="outline"
          aria-busy={looking}
          title={t('Stands the photo’s walls upright')}
          onClick={() => void standWallsUp(photoId)}
          className={BUTTON}
        >
          {looking ? (
            <Spinner aria-hidden className="motion-reduce:animate-none" />
          ) : (
            <Building2Icon />
          )}
          {t('Upright')}
        </Button>
        <Button
          size="sm"
          variant="outline"
          aria-pressed={drawing}
          onClick={() => toggleTool(photoId, PERSPECTIVE_LINES)}
          className={cn(BUTTON, 'aria-pressed:bg-brand/20')}
        >
          <PencilRulerIcon />
          {t('Draw lines')}
        </Button>
      </div>
      {drawing ? (
        <>
          <p className={NOTE}>
            {blocked
              ? t(SAID.moved)
              : t(
                  'Draw up to four lines along walls or the horizon. They come out upright or level.',
                )}
          </p>
          <LineList
            names={lines.map((_, index) =>
              t('Line {number}', { number: index + 1 }),
            )}
            onRemove={(index) =>
              putPerspectiveLines(photoId, without(lines, index))
            }
            onAdd={() =>
              putPerspectiveLines(photoId, [...lines, middleLine(false)])
            }
          />
        </>
      ) : null}
      {now?.problem ? (
        <p role="status" className={NOTE}>
          {t(SAID[now.problem])}
        </p>
      ) : null}
      <NoiseLate photoId={photoId} />
    </div>
  );
}
