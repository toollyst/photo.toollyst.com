'use client';

import { type EachTransform, type PlacePoint, transformEach } from '@photo/doc';
import { layerFrame, msg, type Photo, usePicked, useT } from '@photo/editor';
import { Switch } from '@photo/ui/components/switch';
import {
  DicesIcon,
  FlipHorizontal2Icon,
  FlipVertical2Icon,
} from 'lucide-react';
import { useId, useState } from 'react';

import type { FeatureScreen } from '../../../shared/lib/feature-forms';
import { BarTile } from '../../../shared/ui/glass';
import { PointPad } from '../../../shared/ui/point-pad';
import { ValueLine } from '../../../shared/ui/px-slider';
import { useLiveForm } from '../model/live-form';

type Each = {
  size: number;
  turn: number;
  right: number;
  down: number;
  flipX: boolean;
  flipY: boolean;
  point: PlacePoint;
  random: boolean;
  seed: number;
};

const LINES: readonly {
  key: 'turn' | 'right' | 'down';
  name: string;
  unit: string;
}[] = [
  { key: 'turn', name: msg('Turn'), unit: '°' },
  { key: 'right', name: msg('Move right'), unit: 'px' },
  { key: 'down', name: msg('Move down'), unit: 'px' },
];

/** Every one sized, turned and moved about itself, all alike or each by some of it, seen as it is set. */
function EachScreen({ photo }: { photo: Photo }) {
  const t = useT();
  const id = useId();
  const ids = usePicked((s) => s.ids);
  const lay = useLiveForm(photo, 'Transform each');
  const { width, height } = layerFrame(photo);
  const [each, setEach] = useState<Each>({
    size: 100,
    turn: 0,
    right: 0,
    down: 0,
    flipX: false,
    flipY: false,
    point: [0.5, 0.5],
    random: false,
    seed: 1,
  });
  const change = (part: Partial<Each>) => {
    const next = { ...each, ...part };
    setEach(next);
    const how: EachTransform = {
      scaleX: next.size,
      scaleY: next.size,
      rotate: next.turn,
      moveX: next.right / width,
      moveY: next.down / height,
      flipX: next.flipX,
      flipY: next.flipY,
      origin: next.point,
      random: next.random,
      seed: next.seed,
    };
    lay((start) => transformEach(start, ids, how, { width, height }));
  };
  const far = Math.max(20, Math.round(Math.min(width, height) / 2));
  return (
    <div className="grid grid-cols-1 gap-3">
      <ValueLine
        id={`${id}-size`}
        name={t('Size')}
        unit="%"
        value={each.size}
        least={1}
        most={1000}
        // The middle leaves them as they are.
        toSlider={(at) => (at <= 100 ? at / 200 : 0.5 + (at - 100) / 400)}
        fromSlider={(at) =>
          Math.max(1, Math.round(at <= 0.5 ? at * 200 : 100 + (at - 0.5) * 400))
        }
        onChange={(size) => change({ size })}
      />
      {LINES.map(({ key, name, unit }) => {
        const most = key === 'turn' ? 180 : far;
        return (
          <ValueLine
            key={key}
            id={`${id}-${key}`}
            name={t(name)}
            unit={unit}
            value={each[key]}
            least={key === 'turn' ? -360 : -1e5}
            most={key === 'turn' ? 360 : 1e5}
            both
            toSlider={(at) => at / most}
            fromSlider={(at) => Math.round(at * most)}
            onChange={(to) => change({ [key]: to })}
          />
        );
      })}
      <div className="flex items-center gap-2">
        <PointPad
          label={t('Each about its')}
          value={each.point}
          onChange={(point) => change({ point })}
        />
        <BarTile
          label={t('Flip horizontal')}
          pressed={each.flipX}
          onClick={() => change({ flipX: !each.flipX })}
          icon={<FlipHorizontal2Icon className="size-4" />}
          className="size-9 pointer-coarse:size-11"
        />
        <BarTile
          label={t('Flip vertical')}
          pressed={each.flipY}
          onClick={() => change({ flipY: !each.flipY })}
          icon={<FlipVertical2Icon className="size-4" />}
          className="size-9 pointer-coarse:size-11"
        />
      </div>
      <div className="flex min-h-9 items-center gap-2 pointer-coarse:min-h-11">
        <label
          htmlFor={`${id}-random`}
          className="flex-1 text-(length:--text-ui) whitespace-nowrap"
        >
          {t('Each by a different amount')}
        </label>
        <BarTile
          label={t('Other amounts')}
          onClick={() => change({ seed: each.seed + 1 })}
          icon={<DicesIcon className="size-4" />}
          className={
            each.random
              ? 'size-9 pointer-coarse:size-11'
              : 'invisible size-9 pointer-coarse:size-11'
          }
        />
        <Switch
          id={`${id}-random`}
          checked={each.random}
          onCheckedChange={(random) => change({ random })}
        />
      </div>
    </div>
  );
}

export const eachScreen: FeatureScreen = {
  id: 'transform-each',
  Screen: EachScreen,
};
