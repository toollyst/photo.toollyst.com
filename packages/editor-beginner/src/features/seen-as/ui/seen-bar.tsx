'use client';

import { layerName, nameWords, stepOf } from '@photo/doc';
import { type Photo, shortenMiddle, usePhotoStore, useT } from '@photo/editor';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@photo/ui/components/dropdown-menu';
import { ChevronDownIcon, ImageIcon, XIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import {
  type Eyes,
  endSeenWay,
  type SeenWay,
  seePixelsAt,
  useOver,
  useSeenAs,
  useSeenWay,
} from '../../../shared/model/stage/seen-as';
import {
  BarChip,
  BarSeparator,
  BarTile,
  GlassBar,
} from '../../../shared/ui/glass';
import { SettledNumber } from '../../../shared/ui/settled-number';
import { insideOf } from '../model/inside';
import { SEEN_KEYS } from '../model/keys';

/** As the other bars over the photo: a finger's 44 px past the bar itself. */
const TILE =
  'relative size-7 pointer-coarse:after:absolute pointer-coarse:after:-top-1.75 pointer-coarse:after:-bottom-2.75 pointer-coarse:after:inset-x-0 pointer-coarse:min-w-11 pointer-coarse:min-h-0';
const WORDS = 'm-0 px-2 text-xs whitespace-nowrap';
/** A name in the bar this long at the most: it is whole among the layers. */
const NAME = 22;

function Only({
  photo,
  way,
}: {
  photo: Photo;
  way: Extract<SeenWay, { of: 'only' }>;
}) {
  const t = useT();
  const [id] = way.ids;
  const step = stepOf(photo, id);
  const only = photo.groups[id]?.name ?? (step && layerName(photo, step));
  const name =
    way.ids.length === 1 && only
      ? shortenMiddle(nameWords(only, t), NAME)
      : t('{count} layers', { count: way.ids.length });
  return (
    <>
      <p className={WORDS}>{t('Only {name}', { name })}</p>
      <BarTile
        label={t('Over the photo')}
        pressed={way.on}
        onClick={() => useSeenAs.setState({ way: { ...way, on: !way.on } })}
        icon={<ImageIcon className="size-4" />}
        className={TILE}
      />
    </>
  );
}

/** At how many pixels the file is seen. */
function Pixels({ side }: { side: number }) {
  const t = useT();
  return (
    <>
      <p className={WORDS}>{t('As pixels of the file')}</p>
      <SettledNumber
        label={t('Longest side, in pixels')}
        mark="px"
        value={side}
        min={16}
        max={16384}
        onChange={(next) => seePixelsAt(Math.round(next))}
        className="w-20"
      />
    </>
  );
}

/** Which photo lies over this one, and how much of it is seen. */
function Over({ photoId }: { photoId: string }) {
  const t = useT();
  const over = useOver(photoId);
  const photos = usePhotoStore((s) => s.photos);
  const tabs = usePhotoStore((s) => s.tabs);
  if (!over) return null;
  const others = tabs.filter((id) => id !== photoId);
  const name = photos[over.photoId]?.name ?? '';
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <BarChip
              aria-label={t('Over it: {name}', { name })}
              title={name}
              className="h-7 px-2 text-xs"
            />
          }
        >
          {shortenMiddle(name, NAME)}
          <ChevronDownIcon className="size-3.5" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="center" className="max-w-80">
          <DropdownMenuRadioGroup
            value={over.photoId}
            onValueChange={(next) =>
              useSeenAs.setState({ over: { ...over, photoId: next as string } })
            }
          >
            {others.map((id) => (
              <DropdownMenuRadioItem
                key={id}
                value={id}
                closeOnClick
                className="[overflow-wrap:anywhere] pointer-coarse:min-h-11"
              >
                {photos[id]?.name}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      <SettledNumber
        label={t('How much of it is seen')}
        mark="%"
        value={over.opacity}
        min={1}
        max={100}
        onChange={(opacity) =>
          useSeenAs.setState({
            over: { ...over, opacity: Math.round(opacity) },
          })
        }
        className="w-16"
      />
    </>
  );
}

const EYES_WORDS: Record<Eyes, string> = {
  protan: SEEN_KEYS.protan.what,
  deutan: SEEN_KEYS.deutan.what,
  tritan: SEEN_KEYS.tritan.what,
};

/** One way it is seen, and the end of that alone. */
type Seen = { id: string; what: ReactNode; end: string; onEnd: () => void };

const said = (words: string) => <p className={WORDS}>{words}</p>;

/** Over the photo while it is seen another way: each way, what can be set of it, and the end of it. */
export function SeenBar({ photo }: { photo: Photo }) {
  const t = useT();
  const way = useSeenWay(photo);
  const { eyes, tiled, marks, inside } = useSeenAs();
  const over = useOver(photo.id);
  const set = (next: Partial<ReturnType<typeof useSeenAs.getState>>) => () =>
    useSeenAs.setState(next);
  const seen: Seen[] = [
    ...(way
      ? [
          {
            id: 'way',
            what:
              way.of === 'only' ? (
                <Only photo={photo} way={way} />
              ) : way.of === 'lines' ? (
                said(t('Lines only'))
              ) : (
                <Pixels side={way.side} />
              ),
            end: t('The whole photo again'),
            onEnd: endSeenWay,
          },
        ]
      : []),
    ...(eyes
      ? [
          {
            id: 'eyes',
            what: said(t(EYES_WORDS[eyes])),
            end: t('All colors again'),
            onEnd: set({ eyes: null }),
          },
        ]
      : []),
    ...(tiled
      ? [
          {
            id: 'tiled',
            what: said(t('Repeated')),
            end: t('Once again'),
            onEnd: set({ tiled: false }),
          },
        ]
      : []),
    ...(over
      ? [
          {
            id: 'over',
            what: <Over photoId={photo.id} />,
            end: t('Take it off'),
            onEnd: set({ over: null }),
          },
        ]
      : []),
    ...(marks
      ? [
          {
            id: 'marks',
            what: said(t('Safe areas')),
            end: t('Hide the safe areas'),
            onEnd: set({ marks: false }),
          },
        ]
      : []),
    ...(inside && insideOf(photo)
      ? [
          {
            id: 'inside',
            what: said(t('As it is cut')),
            end: t('Show what is cut off'),
            onEnd: set({ inside: false }),
          },
        ]
      : []),
  ];
  if (!seen.length) return null;
  return (
    <GlassBar
      label={t('How the photo is seen')}
      data-seen-bar
      className="max-w-[min(56rem,calc(100cqw-1rem))] flex-wrap justify-center gap-x-2 gap-y-0.5 rounded-[10px] p-1"
    >
      {seen.map(({ id, what, end, onEnd }) => (
        <span key={id} data-seen={id} className="flex items-center gap-0.5">
          {what}
          <BarTile
            label={end}
            onClick={onEnd}
            icon={<XIcon className="size-4" />}
            className={TILE}
          />
        </span>
      ))}
    </GlassBar>
  );
}
