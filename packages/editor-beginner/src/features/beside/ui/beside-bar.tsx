'use client';

import {
  shortenMiddle,
  usePhotoStore,
  useStageView,
  useT,
  zoomStage,
} from '@photo/editor';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@photo/ui/components/dropdown-menu';
import {
  ArrowLeftRightIcon,
  ChevronDownIcon,
  Link2Icon,
  Link2OffIcon,
  MaximizeIcon,
  XIcon,
} from 'lucide-react';

import {
  BarChip,
  BarSeparator,
  BarTile,
  GlassBar,
} from '../../../shared/ui/glass';
import {
  BESIDE,
  endBeside,
  linkBeside,
  putBeside,
  SAME,
  swapBeside,
  useBeside,
} from '../model/beside';

const TILE = 'size-7 pointer-coarse:size-11';
const NAME = 22;

/** Over the view beside: which photo it is, whether the two go together, and what swaps them. */
export function BesideBar({ photoId }: { photoId: string }) {
  const t = useT();
  const of = useBeside((s) => s.of) ?? SAME;
  const linked = useBeside((s) => s.linked);
  const photos = usePhotoStore((s) => s.photos);
  const tabs = usePhotoStore((s) => s.tabs);
  const fitted = useStageView((s) => (s.views[BESIDE]?.zoom ?? null) === null);
  const nameOf = (id: string) =>
    id === SAME ? t('This photo once more') : (photos[id]?.name ?? '');
  return (
    <GlassBar
      label={t('The photo beside')}
      className="max-w-full gap-0.5 rounded-[10px] p-1"
    >
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <BarChip
              aria-label={t('Beside: {name}', { name: nameOf(of) })}
              title={nameOf(of)}
              className="h-7 min-w-0 shrink px-2 text-xs"
            />
          }
        >
          {shortenMiddle(nameOf(of), NAME)}
          <ChevronDownIcon className="size-3.5" />
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="center"
          className="max-h-[min(24rem,60vh)] w-64 max-w-[90vw]"
        >
          <DropdownMenuRadioGroup value={of} onValueChange={putBeside}>
            {[...tabs.filter((id) => id !== photoId), SAME].map((id) => (
              <DropdownMenuRadioItem
                key={id}
                value={id}
                className="[overflow-wrap:anywhere] pointer-coarse:min-h-11"
              >
                {nameOf(id)}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      <BarSeparator />
      <BarTile
        label={t('Zoom and move the two together')}
        pressed={linked}
        onClick={() => linkBeside(!linked)}
        icon={
          linked ? (
            <Link2Icon className="size-4" />
          ) : (
            <Link2OffIcon className="size-4" />
          )
        }
        className={TILE}
      />
      <BarTile
        label={t('Fit on screen')}
        disabled={fitted}
        onClick={() => zoomStage(BESIDE, 'fit')}
        icon={<MaximizeIcon className="size-4" />}
        className={TILE}
      />
      <BarTile
        label={t('Work on this one')}
        disabled={of === SAME}
        onClick={() => swapBeside(photoId)}
        icon={<ArrowLeftRightIcon className="size-4" />}
        className={TILE}
      />
      <BarSeparator />
      <BarTile
        label={t('One photo again')}
        onClick={endBeside}
        icon={<XIcon className="size-4" />}
        className={TILE}
      />
    </GlassBar>
  );
}
