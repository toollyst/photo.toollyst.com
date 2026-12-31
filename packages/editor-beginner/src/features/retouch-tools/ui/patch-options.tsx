'use client';

import { cn, layerFrame, msg, usePieces, useT } from '@photo/editor';
import { HelpTip } from '@photo/ui-fields';
import { BarChip } from '../../../shared/ui/glass';
import { BrushSizeLine } from '../../../shared/ui/px-brush-size';
import { RetouchAimLine } from '../../../shared/ui/stage/aim-line';
import { usePatchMode } from '../model/lifted';
import { areaOfPatch, areaOfPieces, patchIn, usePatches } from '../model/patch';
import { planeIn, planeNow, setPatchPlane } from '../model/plane';
import { PATCH, useRetouch } from '../model/settings';
import { LiftLines, ModeMenu, ModeSwitch } from './lift-options';
import { usePhotoOf } from './options';
import { PaintOrBack, PlaneSwitch, ToolMenu, ToolSwitch } from './parts';

const OPS = [
  { op: 'replace', name: msg('New') },
  { op: 'add', name: msg('Add') },
  { op: 'subtract', name: msg('Subtract') },
] as const;

/** What going round does: a place of its own, or more or less of the one there. */
function Ops({ className, row }: { className?: string; row?: boolean }) {
  const t = useT();
  const op = usePatches((s) => s.op);
  return (
    <fieldset
      aria-label={t('What going round does')}
      className={cn(
        'm-0 flex min-w-0 gap-1 border-0 p-0',
        // As wide as it is: a phone's row goes sideways.
        row && 'min-w-fit shrink-0',
      )}
    >
      {OPS.map(({ op: each, name }) => (
        <BarChip
          key={each}
          data-patch-op={each}
          pressed={op === each}
          onClick={() => usePatches.setState({ op: each })}
          className={className}
        >
          {t(name)}
        </BarChip>
      ))}
    </fieldset>
  );
}

/** What to do next with the tool. */
function useNext(photoId: string, lifts: boolean): string {
  const t = useT();
  const photo = usePhotoOf(photoId);
  const up = usePatches((s) => s.up[photoId]);
  const pieces = usePieces(photoId);
  if (lifts) {
    return up
      ? t('Drag it again, or size and turn it by its box.')
      : pieces.length || photo?.area
        ? t('Drag it to where it should be.')
        : t('Go round what should be moved, or select it first.');
  }
  return up
    ? t('Drag inside it, or its mark, to take it from somewhere else.')
    : pieces.length || photo?.area
      ? t('Drag what you went round to where it looks right.')
      : t('Go round what should be covered.');
}

/** The patch tool's options. */
export function PatchOptions({ photoId }: { photoId: string }) {
  const t = useT();
  const photo = usePhotoOf(photoId);
  const back = useRetouch((s) => s.back);
  const lifts = usePatchMode(photo) !== 'patch';
  const next = useNext(photoId, lifts);
  const up = usePatches((s) => s.up[photoId]);
  const pieces = usePieces(photoId);
  if (!photo) return null;
  const step = patchIn(photo, up);
  return (
    <div className="grid grid-cols-1 gap-3">
      <ToolSwitch photoId={photoId} tool={PATCH} />
      <ModeSwitch photo={photo} />
      <div className="flex min-w-0 items-start gap-1.5">
        <div className="min-w-0 flex-1">
          <RetouchAimLine photo={photo} />
        </div>
        <HelpTip label={t('How it works')}>
          <p className="m-0">
            {lifts
              ? t(
                  'What you go round, or selected, goes where you drag it, and where it was is filled from around it; a copy leaves it there too.',
                )
              : t(
                  'What you go round is covered with the picture from where you drag it, its light and color met.',
                )}
          </p>
          <p className="m-0">
            {t('⇧ adds to what you went round, ⌥ takes away.')}
          </p>
        </HelpTip>
      </div>
      <p
        role="status"
        data-patch-next
        className="m-0 text-xs text-muted-foreground [overflow-wrap:anywhere]"
      >
        {next}
      </p>
      <Ops className="min-w-0 flex-1" />
      {lifts ? (
        <LiftLines
          photo={photo}
          step={step}
          area={
            step
              ? areaOfPatch(step)
              : (areaOfPieces(pieces) ?? photo.area ?? null)
          }
        />
      ) : (
        <>
          <PlaneSwitch
            photoId={photoId}
            of={planeIn(step)}
            onSwitch={() => {
              if (step) setPatchPlane(photo, step, planeNow(photoId) ?? null);
            }}
          />
          <PaintOrBack tool={PATCH} paints={t('Go round')} />
          {back ? (
            <BrushSizeLine frame={layerFrame(photo)} tool={PATCH} />
          ) : null}
        </>
      )}
    </div>
  );
}

/** The same in a phone's row. */
export function PatchRow({ photoId }: { photoId: string }) {
  const photo = usePhotoOf(photoId);
  if (!photo) return null;
  return (
    <>
      <ToolMenu photoId={photoId} tool={PATCH} />
      <ModeMenu photo={photo} />
      <Ops className="h-11 min-w-11 px-2" row />
    </>
  );
}
