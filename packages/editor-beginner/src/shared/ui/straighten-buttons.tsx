'use client';

import { canStand, type LensBy } from '@photo/doc';
import {
  msg,
  straightWords,
  useHeldTool,
  usePhotoStore,
  useT,
} from '@photo/editor';
import { getTool } from '@photo/engine-tools';
import { Button } from '@photo/ui/components/button';
import { Spinner } from '@photo/ui/components/spinner';
import {
  Building2Icon,
  Grid2x2Icon,
  type LucideIcon,
  MoveHorizontalIcon,
  WandSparklesIcon,
} from 'lucide-react';
import {
  middleLine,
  PERSPECTIVE_LINES,
  perspectiveLines,
  putPerspectiveLines,
  without,
} from '../model/tools/line-tools';
import {
  lensNow,
  straightenBy,
  useStraightening,
} from '../model/tools/straighten';
import { DrawLinesButton } from './draw-lines-button';
import { LineList } from './line-list';

const WAYS: Record<LensBy, { name: string; title: string; icon: LucideIcon }> =
  {
    auto: {
      name: msg('Auto'),
      title: msg('Straightens the photo as far as leaves enough of it'),
      icon: WandSparklesIcon,
    },
    level: {
      name: msg('Horizon'),
      title: msg('Turns the photo so its horizon is level'),
      icon: MoveHorizontalIcon,
    },
    vertical: {
      name: msg('Upright'),
      title: msg('Stands the photo’s walls upright'),
      icon: Building2Icon,
    },
    full: {
      name: msg('Full'),
      title: msg(
        'Stands its walls up and lays the one you face level, all the way',
      ),
      icon: Grid2x2Icon,
    },
  };

const NOTE = 'm-0 text-xs text-muted-foreground [overflow-wrap:anywhere]';

/**
 * The buttons that make a photo straight by themselves, on its own lens's
 * sliders or on those of `lens`, and what the last one pressed found; for
 * the photo's own, the lines that can be drawn instead (`draws`).
 */
export function StraightenButtons({
  photoId,
  lens,
  ways,
  draws,
}: {
  photoId: string;
  lens?: string;
  ways: readonly LensBy[];
  draws: boolean;
}) {
  const t = useT();
  const now = useStraightening((s) =>
    s.now?.photoId === photoId && s.now.lens === lens ? s.now : null,
  );
  const step = usePhotoStore((s) => {
    const photo = s.photos[photoId];
    return photo ? lensNow(photo, lens) : undefined;
  });
  const said = now?.said && now.of === step ? now.said : null;
  const words =
    !said || !now || said === 'done'
      ? null
      : said === 'held'
        ? t('Hidden or locked: {layers}. The values stay as they are.', {
            layers: t(getTool(step?.toolId ?? '')?.name ?? ''),
          })
        : t(straightWords(said, now.by) ?? '');
  return (
    <>
      <div className="flex flex-wrap gap-1.5">
        {ways.map((by) => {
          const { name, title, icon: Icon } = WAYS[by];
          const looking = now?.by === by && now.said === null;
          return (
            <Button
              key={by}
              size="sm"
              variant="outline"
              aria-busy={looking}
              title={t(title)}
              onClick={() => void straightenBy(photoId, by, lens)}
              className="h-8 px-2.5 text-xs pointer-coarse:h-11"
            >
              {looking ? (
                <Spinner aria-hidden className="motion-reduce:animate-none" />
              ) : (
                <Icon />
              )}
              {t(name)}
            </Button>
          );
        })}
        {draws ? (
          <DrawLinesButton photoId={photoId} tool={PERSPECTIVE_LINES} />
        ) : null}
      </div>
      {draws ? <DrawnLines photoId={photoId} /> : null}
      <p role="status" className={words ? NOTE : 'sr-only'}>
        {words ?? (said === 'done' ? t('The photo is straightened.') : null)}
      </p>
    </>
  );
}

/** What to draw, and what is drawn, while the lines' tool is in hand. */
function DrawnLines({ photoId }: { photoId: string }) {
  const t = useT();
  const photo = usePhotoStore((s) => s.photos[photoId]);
  const drawing = useHeldTool(photoId) === PERSPECTIVE_LINES;
  if (!photo || !drawing) return null;
  const lines = perspectiveLines(photo);
  return (
    <>
      <p className={NOTE}>
        {canStand(photo, photo.source)
          ? t(
              'Draw up to four lines along walls or the horizon. They come out upright or level.',
            )
          : t(straightWords('moved', 'vertical') ?? '')}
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
  );
}
