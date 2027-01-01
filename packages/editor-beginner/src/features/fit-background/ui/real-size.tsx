'use client';

import { CAMERA_RANGE, groundOf, layerToFit, TALL_RANGE } from '@photo/doc';
import {
  findGround,
  layerFrame,
  type Photo,
  PointHandles,
  stopFinding,
  useFinding,
  useT,
} from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import { HelpTip } from '@photo/ui-fields';
import { RulerIcon, ScanLineIcon } from 'lucide-react';

import { NamedLine } from '../../../shared/ui/named-line';
import { SettledNumber } from '../../../shared/ui/settled-number';
import { ThingCard } from '../../../shared/ui/thing-card';
import { useDrawnBox } from '../model/drawn-box';
import {
  makeTall,
  putGround,
  readMeters,
  roundMeters,
  showRealSize,
  tallNow,
  unitMeters,
  useRealSize,
} from '../model/real-size';

const BUTTON = 'h-8 px-2.5 text-xs pointer-coarse:h-11';
/** The most a height is off what was said, to be that. */
const SAME = 0.01;

/**
 * How tall a picture put on the photo is for real, where it stands, and as
 * tall as it is said to be. Looked at only when it is opened, with the
 * photo's horizon on it to be put right by hand.
 */
export function RealSize({
  photo,
  layerId,
}: {
  photo: Photo;
  layerId: string;
}) {
  const t = useT();
  const open = useRealSize((s) => s.layerId === layerId);
  return (
    <div data-real-size className="grid grid-cols-1 gap-1">
      <div className="flex min-h-9 items-center justify-between gap-2">
        <span className="flex items-center gap-1 text-(length:--text-ui) whitespace-nowrap">
          {t('Real size')}
          <HelpTip label={t('Real size')}>
            {t(
              'How tall the picture is where it stands, by the ground it is on: put its feet there first. Set its height and it is sized to it.',
            )}
          </HelpTip>
        </span>
        <Button
          size="sm"
          variant="outline"
          aria-expanded={open}
          onClick={() => showRealSize(photo, open ? null : layerId)}
          className={BUTTON}
        >
          <RulerIcon />
          {open ? t('Done') : t('Measure')}
        </Button>
      </div>
      {open ? <Sizes photo={photo} layerId={layerId} /> : null}
    </div>
  );
}

function Sizes({ photo, layerId }: { photo: Photo; layerId: string }) {
  const t = useT();
  const box = useDrawnBox(photo, layerId);
  const asked = useRealSize((s) => s.asked[layerId]);
  const finding = useFinding(
    ({ now }) => now?.photoId === photo.id && now.thing === 'ground',
  );
  const ground = groundOf(photo);
  const card = (
    <ThingCard
      photoId={photo.id}
      things={['ground']}
      without={{
        name: t('Put it by hand'),
        onPress: () => {
          stopFinding();
          putGround(photo, {});
        },
      }}
    />
  );
  if (!ground) return card;
  // Its box is told to a pixel: as tall as it was said to be, it says that.
  const seen = box && tallNow(photo, box);
  const isAsAsked = !!seen && !!asked && Math.abs(seen / asked - 1) <= SAME;
  const tall = isAsAsked ? asked : seen;
  const again = tall && !isAsAsked ? asked : null;
  return (
    <div className="grid grid-cols-1 gap-1 pb-2">
      <NamedLine name={t('Height', undefined, 'tall')}>
        <span className="flex items-center gap-1.5">
          {again && box ? (
            <Button
              size="sm"
              variant="outline"
              onClick={() => makeTall(photo, layerId, box, again)}
              className={BUTTON}
            >
              {t('Back to {height} m', { height: roundMeters(again) })}
            </Button>
          ) : null}
          <SettledNumber
            label={t('Height in meters')}
            mark="m"
            value={tall ? roundMeters(tall) : null}
            min={TALL_RANGE[0]}
            max={TALL_RANGE[1]}
            step={0.01}
            read={readMeters}
            unitOf={unitMeters}
            onChange={(meters) => box && makeTall(photo, layerId, box, meters)}
            className="w-20"
          />
        </span>
      </NamedLine>
      {box && !tall ? (
        <p className="m-0 text-xs text-muted-foreground">
          {t(
            'It stands above the horizon. Put its feet on the ground, or drag the horizon higher.',
          )}
        </p>
      ) : null}
      <NamedLine name={t('Camera height')}>
        <SettledNumber
          label={t('Camera height in meters')}
          mark="m"
          value={roundMeters(ground.camera)}
          min={CAMERA_RANGE[0]}
          max={CAMERA_RANGE[1]}
          step={0.1}
          read={readMeters}
          unitOf={unitMeters}
          onChange={(camera) => putGround(photo, { camera })}
          className="w-20"
        />
      </NamedLine>
      <Button
        size="sm"
        variant="outline"
        aria-disabled={finding}
        onClick={() => !finding && void findGround(photo.id, layerId)}
        className="h-8 w-full text-xs aria-disabled:opacity-50 pointer-coarse:h-11"
      >
        <ScanLineIcon />
        {t('Find the horizon again')}
      </Button>
      {card}
    </div>
  );
}

const inside = (value: number) => Math.min(1, Math.max(0, value));

/** The horizon on the photo while a picture's real size is looked at, to be dragged where it is. */
export function HorizonOver({ photo }: { photo: Photo }) {
  const t = useT();
  const layerId = layerToFit(photo);
  const open = useRealSize((s) => !!layerId && s.layerId === layerId);
  const ground = groundOf(photo);
  const box = useDrawnBox(photo, open ? layerId : null);
  if (!open || !ground) return null;
  const frame = layerFrame(photo);
  const y = ground.horizon / frame.height;
  // On the side the picture isn't.
  const x = box && box.x + box.width / 2 > 0.5 ? 0.06 : 0.94;
  return (
    <>
      <span
        data-horizon
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 h-0.5 -translate-y-1/2 bg-brand shadow-[0_0_0_1px_rgb(255_255_255/0.7)]"
        style={{ top: `${inside(y) * 100}%` }}
      />
      <PointHandles
        image={frame}
        points={[{ id: 'horizon', label: t('Horizon line'), x, y }]}
        shown={(place) => ({ ...place, y: inside(place.y) })}
        onMove={(_, to) => putGround(photo, { horizon: to.y * frame.height })}
      />
    </>
  );
}
