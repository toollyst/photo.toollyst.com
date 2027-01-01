'use client';

import {
  layerFrame,
  msg,
  type Photo,
  usePhotoStore,
  useT,
} from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import { HelpTip } from '@photo/ui-fields';
import { SlidersHorizontalIcon, Undo2Icon } from 'lucide-react';
import { useFrame } from '../../../shared/lib/use/use-frame';
import { openOptions } from '../../../shared/model/column';
import { useFillBy } from '../../../shared/model/tools/area-work';
import { BarTile } from '../../../shared/ui/glass';
import { InsideSwitch } from '../../../shared/ui/inside-switch';
import { BrushSizeRow } from '../../../shared/ui/px-brush-size';
import { RetouchAimLine } from '../../../shared/ui/stage/aim-line';
import { isSourceOut } from '../lib/marks';
import { usePickedStroke } from '../model/marks';
import { eraseItInstead, LARGE } from '../model/paint';
import {
  type BrushTool,
  CLONE,
  DODGE,
  HEAL,
  isCopyTool,
  type PaintTool,
  RUB,
  takesBack,
  useRetouch,
} from '../model/settings';
import {
  BrushLines,
  PaintOrBack,
  PaintPlane,
  RubLines,
  RubMenu,
  ScopeSwitch,
  SetSource,
  SourceLine,
  SpotsLines,
  ToneLines,
  ToneMenu,
  ToolMenu,
  ToolSwitch,
} from './parts';

export const usePhotoOf = (photoId: string) =>
  usePhotoStore((s) => s.photos[photoId]);

/** What there is to know of the stroke just painted: where it copies from is gone, or it is better erased. */
function StrokeNotes({ photo }: { photo: Photo }) {
  const t = useT();
  const frame = useFrame(photo.id);
  const picked = usePickedStroke(photo);
  const fill = useFillBy(photo.id);
  if (!picked) return null;
  const { stroke, kind, on, plane, elsewhere } = picked;
  const large =
    kind === HEAL && (!stroke.from || !!stroke.found) && stroke.size > LARGE;
  const out = !elsewhere && isSourceOut(stroke, frame, plane);
  if (!large && !out) return null;
  return (
    <div
      role="status"
      className="grid grid-cols-1 gap-2 rounded-xl border border-border p-2.5 text-xs text-muted-foreground"
    >
      {out ? (
        <p data-source-out className="m-0 [overflow-wrap:anywhere]">
          {t('What it copies is outside the picture now.')}
        </p>
      ) : null}
      {large ? (
        <div className="flex items-center gap-2">
          <p className="m-0 min-w-0 flex-1 [overflow-wrap:anywhere]">
            {t('Something large is better erased.')}
          </p>
          <Button
            size="sm"
            variant="outline"
            data-erase-instead
            className="shrink-0 pointer-coarse:h-11"
            onClick={() => void eraseItInstead(photo.id, on, fill)}
          >
            {t('Erase it instead')}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

const ABOUT: Readonly<Record<PaintTool, readonly string[]>> = {
  [HEAL]: [
    msg(
      'Click a spot: it is covered from a place round it that fits, its color met.',
    ),
    msg(
      'Drag the mark to copy from somewhere else, or press R for the next place.',
    ),
  ],
  [CLONE]: [
    msg('Hold ⌥ and click where to copy from, then paint.'),
    msg('What is painted is the same as there, its color too.'),
  ],
  [DODGE]: [
    msg('Paint over the same place again and it builds up.'),
    msg('Hold ⌥ for the opposite.'),
  ],
  [RUB]: [
    msg('Smudge drags what is under the brush along, as a finger in paint.'),
    msg('Hold ⌥ to blur instead of sharpen, or to smudge with a color.'),
  ],
};

/** The options of a tool that heals, copies, dodges or rubs. */
export function PaintOptions({
  photoId,
  tool,
}: {
  photoId: string;
  tool: PaintTool;
}) {
  const t = useT();
  const photo = usePhotoOf(photoId);
  if (!photo) return null;
  return (
    <div className="grid grid-cols-1 gap-3">
      <ToolSwitch photoId={photoId} tool={tool} />
      <div className="flex min-w-0 items-start gap-1.5">
        <div className="min-w-0 flex-1">
          <RetouchAimLine photo={photo} />
        </div>
        <HelpTip label={t('How it works')}>
          {ABOUT[tool].map((each) => (
            <p key={each} className="m-0">
              {t(each)}
            </p>
          ))}
        </HelpTip>
      </div>
      {isCopyTool(tool) ? (
        <div className="grid grid-cols-1 gap-1">
          <SourceLine photo={photo} tool={tool} />
          <PaintPlane photo={photo} tool={tool} />
        </div>
      ) : null}
      <StrokeNotes photo={photo} />
      {isCopyTool(tool) ? <SpotsLines /> : null}
      <ScopeSwitch photo={photo} tool={tool} />
      {tool === DODGE ? <ToneLines photo={photo} /> : null}
      {tool === RUB ? <RubLines photo={photo} /> : null}
      <BrushLines photo={photo} tool={tool} />
      <InsideSwitch photo={photo} />
      <PaintOrBack tool={tool} paints={t('Paint')} />
    </div>
  );
}

/** The same in a phone's row. */
export function PaintRow({
  photoId,
  tool,
}: {
  photoId: string;
  tool: PaintTool;
}) {
  const photo = usePhotoOf(photoId);
  if (!photo) return null;
  return (
    <>
      <ToolMenu photoId={photoId} tool={tool} />
      <BrushSizeRow frame={layerFrame(photo)} tool={tool} />
      {tool === DODGE ? (
        <ToneMenu />
      ) : tool === RUB ? (
        <RubMenu />
      ) : (
        <SetSource photoId={photoId} tool={tool} brief />
      )}
    </>
  );
}

/** What stays beside Done: take back, and the rest of the options. */
export function RetouchMore({
  photoId,
  tool,
}: {
  photoId: string;
  tool: BrushTool;
}) {
  const t = useT();
  const back = useRetouch((s) => takesBack(tool, s));
  return (
    <>
      <BarTile
        data-retouch-back
        label={t('Take back')}
        pressed={back}
        onClick={() => useRetouch.setState({ back: !back })}
        icon={<Undo2Icon className="size-4" />}
        className="shrink-0 pointer-coarse:size-11"
      />
      <BarTile
        label={t('Options')}
        onClick={() => openOptions(photoId)}
        icon={<SlidersHorizontalIcon className="size-4" />}
        className="shrink-0 pointer-coarse:size-11"
      />
    </>
  );
}
