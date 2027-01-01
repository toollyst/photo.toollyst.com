'use client';

import {
  type Photo,
  type StageCompare,
  shortenMiddle,
  useEscape,
  useIsPhone,
  useKeyLabels,
  useT,
} from '@photo/editor';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@photo/ui/components/dropdown-menu';
import {
  ArrowLeftRightIcon,
  ChevronDownIcon,
  Columns2Icon,
  type LucideIcon,
  PinIcon,
  SquareSplitHorizontalIcon,
  XIcon,
} from 'lucide-react';

import { showHistory } from '../../../shared/model/column';
import {
  compare,
  endCompare,
  useComparing,
} from '../../../shared/model/stage/compare';
import {
  momentWords,
  nowMoment,
  pickMoment,
  swapWithMoment,
  useMoment,
} from '../../../shared/model/stage/moments';
import {
  BarChip,
  BarSeparator,
  BarTile,
  GlassBar,
} from '../../../shared/ui/glass';
import { MomentItems } from '../../../shared/ui/moment-menu';
import { COMPARE_KEYS } from '../model/keys';

/** A finger's 44 px, past a bar that keeps clear of the photo: more of them below it, as a phone has no more room over it. */
const FINGER =
  'relative pointer-coarse:after:absolute pointer-coarse:after:-top-1.75 pointer-coarse:after:-bottom-2.75 pointer-coarse:after:inset-x-0 pointer-coarse:min-w-11 pointer-coarse:min-h-0';

/** A name in the bar this long at the most, and on a phone: it is whole on the picture and in the menu. */
const NAME = 22;
const PHONE_NAME = 14;

/**
 * Over the photo while it is compared: the two ways, what it is compared
 * with, and the end of it. Said, too, as it comes on.
 */
export function CompareBar({ photo }: { photo: Photo }) {
  const t = useT();
  const keyOf = useKeyLabels();
  const { id: photoId } = photo;
  const phone = useIsPhone();
  const how = useComparing(photoId);
  const moment = useMoment('compare', photoId);
  useEscape('tool', () => endCompare(photoId));
  const name = momentWords(photo, moment, t);
  const way = (
    to: StageCompare['how'],
    label: string,
    Icon: LucideIcon,
    shortcut?: string,
  ) => (
    <BarTile
      label={label}
      shortcut={shortcut}
      pressed={how === to}
      onClick={() => compare(photoId, to)}
      icon={<Icon className="size-4" />}
      className={`size-7 ${FINGER}`}
    />
  );
  return (
    <>
      <p role="status" className="sr-only">
        {how ? t('Compared with how it was: {name}', { name }) : ''}
      </p>
      {how ? (
        <GlassBar
          label={t('Compare')}
          data-compare-bar
          className="gap-0.5 rounded-[10px] p-1"
        >
          {way('split', t('In one, by a line'), SquareSplitHorizontalIcon)}
          {way(
            'beside',
            t('Side by side'),
            Columns2Icon,
            keyOf(COMPARE_KEYS.beside.id),
          )}
          <BarSeparator />
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <BarChip
                  aria-label={t('Compared with: {name}', { name })}
                  title={name}
                  className={`h-7 px-2 text-xs ${FINGER}`}
                />
              }
            >
              {shortenMiddle(name, phone ? PHONE_NAME : NAME)}
              <ChevronDownIcon className="size-3.5" />
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="center"
              className="max-h-[min(24rem,60vh)] w-64 max-w-[90vw]"
            >
              <DropdownMenuItem
                onClick={() =>
                  pickMoment('compare', photoId, nowMoment(photoId))
                }
                className="pointer-coarse:min-h-11"
              >
                <PinIcon />
                {t('As it is now')}
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => swapWithMoment(photoId)}
                className="pointer-coarse:min-h-11"
              >
                <ArrowLeftRightIcon />
                {t('Swap before and after')}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <MomentItems
                photo={photo}
                moment={moment}
                onPick={(picked) => pickMoment('compare', photoId, picked)}
                onHistory={showHistory}
              />
            </DropdownMenuContent>
          </DropdownMenu>
          <BarSeparator />
          <BarTile
            label={t('Stop comparing')}
            onClick={() => endCompare(photoId)}
            icon={<XIcon className="size-4" />}
            className={`size-7 ${FINGER}`}
          />
        </GlassBar>
      ) : null}
    </>
  );
}
