'use client';

import {
  flipStage,
  isTurned,
  putDown,
  saidTurn,
  turnStage,
  UPRIGHT,
  uprightStage,
  useHeldTool,
  useStageView,
  useT,
} from '@photo/editor';
import { FlipHorizontal2Icon, XIcon } from 'lucide-react';

import { BarSeparator, BarTile, GlassBar } from '../../../shared/ui/glass';
import { SettledNumber } from '../../../shared/ui/settled-number';
import { turnTool } from '../model/turn-tool';

/** As the other bars over the photo: a finger's 44 px past the bar itself. */
const FINGER =
  'relative size-7 pointer-coarse:after:absolute pointer-coarse:after:-top-1.75 pointer-coarse:after:-bottom-2.75 pointer-coarse:after:inset-x-0 pointer-coarse:min-w-11 pointer-coarse:min-h-0';

/**
 * Over the photo while the view is turned or mirrored, or is being: how far,
 * typed too, mirrored or not, and upright again. It says the photo itself is
 * not.
 */
export function TurnBar({ photoId }: { photoId: string }) {
  const t = useT();
  const turn = useStageView((s) => s.views[photoId]?.turn ?? UPRIGHT.turn);
  const flipped = useStageView(
    (s) => s.views[photoId]?.flipped ?? UPRIGHT.flipped,
  );
  const held = useHeldTool(photoId) === turnTool.id;
  const turned = isTurned({ turn, flipped });
  if (!turned && !held) return null;
  return (
    <GlassBar
      label={t('The view, not the photo')}
      data-turn-bar
      className="gap-0.5 rounded-[10px] p-1"
    >
      <SettledNumber
        label={t('Turned by, in degrees')}
        mark="°"
        value={turn}
        min={-360}
        max={360}
        onChange={(next) => turnStage(photoId, saidTurn(next))}
        className="w-18"
      />
      <BarTile
        label={t('Mirror the view')}
        pressed={flipped}
        onClick={() => flipStage(photoId)}
        icon={<FlipHorizontal2Icon className="size-4" />}
        className={FINGER}
      />
      <BarSeparator />
      <BarTile
        label={t('Stand the view upright')}
        onClick={() => {
          uprightStage(photoId);
          if (held) putDown(photoId);
        }}
        icon={<XIcon className="size-4" />}
        className={FINGER}
      />
    </GlassBar>
  );
}
