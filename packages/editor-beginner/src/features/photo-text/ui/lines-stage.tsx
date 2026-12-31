'use client';

import {
  cn,
  type ToolStageProps,
  useDelayed,
  useStageView,
  useT,
} from '@photo/editor';
import type { WordLine } from '@photo/engine';
import { LoaderCircleIcon } from 'lucide-react';

import { pictureUnder, pixelAt } from '../../../shared/lib/stage/drag-on-stage';
import { useFrame } from '../../../shared/lib/use/use-frame';
import { PhotoSurface } from '../../../shared/ui/stage/photo-surface';
import { makeTexts, useLines } from '../model/lines';
import { useLinesLeft, useLooking, useMaking } from '../model/use-lines';

/** Room between a line and its box, in shares of how tall it is. */
const ROOM = 0.16;

/** A box round each line of the photo's text: a press makes it a text to edit. */
export function LinesStage({ photoId }: ToolStageProps) {
  const t = useT();
  const frame = useFrame(photoId);
  const view = useStageView((s) => s.views[photoId]);
  const lines = useLinesLeft(photoId) ?? [];
  const making = useMaking(photoId);
  const looking = useLooking(photoId);
  const slow = useDelayed(making.length > 0);
  const over = useLines((s) => s.over);
  const of = (part: number, whole: number) => `${(part / whole) * 100}%`;
  const box = ({ x, y, width, height, angle }: WordLine) => {
    const room = 2 * ROOM * height;
    return {
      left: of(x, frame.width),
      top: of(y, frame.height),
      width: of(width + room, frame.width),
      height: of(height + room, frame.height),
      rotate: `${angle}deg`,
    };
  };
  return (
    <PhotoSurface
      photoId={photoId}
      frame={frame}
      view={view}
      cursor="default"
      onPress={() => {}}
      onHover={() => {}}
      words={{
        label: t('Text in the photo'),
        about: t('Tab goes to its lines, Enter makes one a text to edit.'),
      }}
    >
      <div
        data-photo-lines={lines.length}
        className="pointer-events-none absolute inset-0 select-none"
      >
        {lines.map((line, i) => (
          <button
            key={`${line.x} ${line.y} ${line.text}`}
            type="button"
            data-photo-line={line.text}
            data-over={over === line || undefined}
            aria-label={t('Line {number}, “{text}”: edit', {
              number: i + 1,
              text: line.text,
            })}
            aria-busy={making.includes(line)}
            disabled={making.length > 0}
            onPointerEnter={() => useLines.setState({ over: line })}
            onPointerLeave={() => useLines.setState({ over: null })}
            onClick={(event) => {
              const picture = pictureUnder(event.currentTarget);
              // From the keyboard, there is no place it was pressed at.
              const at = event.detail
                ? pixelAt(picture.getBoundingClientRect(), frame, {
                    x: event.clientX,
                    y: event.clientY,
                  })
                : null;
              void makeTexts(photoId, [line], at);
            }}
            style={box(line)}
            className="group pointer-events-auto absolute flex -translate-1/2 cursor-text appearance-none items-center justify-center bg-transparent outline-none before:absolute before:-inset-1 pointer-coarse:before:-inset-y-2.5"
          >
            <span
              aria-hidden="true"
              className={cn(
                'absolute inset-0 rounded-xs border border-white shadow-[0_0_0_1px_rgb(0_0_0/0.45)] group-focus-visible:ring-3 group-focus-visible:ring-ring',
                'group-hover:border-brand group-hover:bg-brand/15 group-data-over:border-brand group-data-over:bg-brand/15',
              )}
            />
            {slow && looking === line ? (
              <span className="relative rounded-full bg-background p-1 text-foreground shadow-md">
                <LoaderCircleIcon className="size-4 animate-spin motion-reduce:animate-none" />
              </span>
            ) : null}
          </button>
        ))}
      </div>
    </PhotoSurface>
  );
}
