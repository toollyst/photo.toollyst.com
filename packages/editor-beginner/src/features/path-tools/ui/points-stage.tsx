'use client';

import {
  isModKey,
  isTypingTarget,
  type ToolStageProps,
  useEscape,
  useStageView,
  useT,
} from '@photo/editor';
import { shiftPoints } from '@photo/engine';
import {
  type KeyboardEvent as ReactKeyboardEvent,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from 'react';

import { crossCursor } from '../../../shared/lib/stage/cross-cursor';
import { pictureUnder } from '../../../shared/lib/stage/drag-on-stage';
import { REACH } from '../../../shared/lib/stage/reach';
import { useFrame } from '../../../shared/lib/use/use-frame';
import { ARROWS } from '../../../shared/ui/key-cross';
import {
  type Over,
  PhotoSurface,
} from '../../../shared/ui/stage/photo-surface';
import { pointIn } from '../lib/hit';
import {
  doWithPoints,
  letPointsGo,
  putLine,
  stepPoint,
  turnPoint,
} from '../model/points';
import { usePointPress } from './use-point-press';

const CURSOR = {
  none: 'default',
  point: 'move',
  handle: 'grab',
  line: crossCursor('M22 18v8M18 22h8'),
};

/** What takes the arrow keys itself. */
const OWN_ARROWS =
  '[role="slider"], [role="tablist"], [role="radiogroup"], [role="toolbar"], [role="menu"]';
/** With ⇧ an arrow goes this many times as far. */
const FAR = 10;

/**
 * The points of the path or shape selected, edited by hand
 * (`usePointPress`) and by key: `,` and `.` go from one to the next, the
 * arrows move those picked a pixel of the photo or of the screen, whichever
 * is more, Enter makes a corner smooth or a smooth point a corner, and ⌫
 * takes them away, never the layer.
 */
export function PointsStage({ photoId }: Pick<ToolStageProps, 'photoId'>) {
  const t = useT();
  const frame = useFrame(photoId);
  const view = useStageView((s) => s.views[photoId]);
  const { line, picked, press, under, marks } = usePointPress(photoId);
  const [cursor, setCursor] = useState<keyof typeof CURSOR>('none');
  const root = useRef<HTMLSpanElement>(null);

  useEscape('work', letPointsGo);
  useEffect(() => () => void letPointsGo(), []);

  const nudge = (event: KeyboardEvent) => {
    const by = ARROWS[event.key];
    if (!by || !line || !picked.length || !root.current) return false;
    const box = pictureUnder(root.current).getBoundingClientRect();
    const px =
      Math.max(1, frame.width / box.width) * (event.shiftKey ? FAR : 1);
    putLine(
      photoId,
      line,
      shiftPoints(line.path, picked, by.x * px, by.y * px),
      { key: `points:nudge:${line.stepId}` },
    );
    return true;
  };
  // Before the layer's own keys: it isn't the layer that is worked on.
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.altKey || isModKey(event) || isTypingTarget(event.target)) return;
    const { target, key } = event;
    if (key === 'Backspace' || key === 'Delete') {
      if (!event.repeat) doWithPoints(photoId, 'delete');
    } else if (key === ',' || key === '.') {
      stepPoint(photoId, key === '.' ? 1 : -1);
    } else if (
      (target instanceof Element && target.closest(OWN_ARROWS)) ||
      !nudge(event)
    ) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
  });
  useEffect(() => {
    const heard = (event: KeyboardEvent) => onKey(event);
    window.addEventListener('keydown', heard, true);
    return () => window.removeEventListener('keydown', heard, true);
  }, []);

  const onHover = (over: Over | null) => {
    const hit = over && under(over.at, REACH.mouse * over.px);
    setCursor(hit?.kind ?? 'none');
  };
  const onEnter = (event: ReactKeyboardEvent) => {
    if (event.key !== 'Enter' || !line || event.repeat) return;
    event.preventDefault();
    event.stopPropagation();
    for (const place of picked.slice(0, 1)) turnPoint(photoId, line, place);
  };

  const now =
    picked.length === 1 && line ? pointIn(line.path, picked[0]) : null;
  return (
    <PhotoSurface
      photoId={photoId}
      frame={frame}
      view={view}
      cursor={CURSOR[cursor]}
      onPress={press}
      onHover={onHover}
      onKeyDown={onEnter}
      words={{
        label: t('The path’s points'),
        about: t(
          'The comma and period keys go from point to point. The arrow keys move a point, Enter makes it a corner or smooth, Delete takes it away.',
        ),
      }}
    >
      {marks}
      <span
        ref={root}
        className="sr-only"
        role="status"
        data-path-points={line?.path.reduce(
          (sum, { points }) => sum + points.length,
          0,
        )}
        data-picked={picked.length}
      >
        {now && line
          ? t('Point {number} of {count}', {
              number: picked[0].point + 1,
              count: line.path[picked[0].subpath].points.length,
            })
          : null}
      </span>
    </PhotoSurface>
  );
}
