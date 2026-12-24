'use client';

import {
  CURVE_CHANNELS,
  type Curve,
  type CurveChannel,
  type CurveProp,
  isLinearCurve,
  LINEAR_POINTS,
} from '@photo/engine';
import {
  ToggleGroup,
  ToggleGroupItem,
} from '@photo/ui/components/toggle-group';
import { IconButton } from '@photo/ui-fields';
import { RotateCcwIcon } from 'lucide-react';
import { useState } from 'react';

import { useT } from '../../../shared/i18n';
import { withChannel } from '../lib/curve-points';
import { CHANNEL_NAMES, CurveGraph, CurvePointFields } from './curve-graph';

/**
 * A tone curve as a setting of any layer's form: a channel at a time, its
 * graph and the numbers of the point picked. The curves of a photo have
 * more round the same graph (the develop panel's own part).
 */
export function CurveControl({
  id,
  spec,
  value,
  onChange,
}: {
  id: string;
  spec: CurveProp;
  value: Curve;
  onChange: (value: Curve) => void;
}) {
  const t = useT();
  const [channel, setChannel] = useState<CurveChannel>('rgb');
  const [active, setActive] = useState<number | null>(null);
  const points = value[channel];
  const write = (next: readonly number[]) =>
    onChange(withChannel(value, channel, next));

  return (
    <div className="grid grid-cols-1 gap-2">
      <div className="flex items-center gap-1.5">
        <ToggleGroup
          aria-label={t('{name} channel', { name: t(spec.label) })}
          variant="outline"
          size="sm"
          spacing={0}
          className="min-w-0 flex-1"
          value={[channel]}
          onValueChange={(next) => {
            const picked = CURVE_CHANNELS.find((c) => c === next[0]);
            if (picked) {
              setChannel(picked);
              setActive(null);
            }
          }}
        >
          {CURVE_CHANNELS.map((option) => (
            <ToggleGroupItem
              key={option}
              value={option}
              className="flex-auto whitespace-nowrap aria-pressed:bg-brand/10 aria-pressed:text-brand"
            >
              {t(CHANNEL_NAMES[option])}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <IconButton
          label={t('Reset the {channel} curve', {
            channel: t(CHANNEL_NAMES[channel]),
          })}
          icon={<RotateCcwIcon />}
          disabled={isLinearCurve(points)}
          className="shrink-0"
          onClick={() => {
            write(LINEAR_POINTS);
            setActive(null);
          }}
        />
      </div>
      <CurveGraph
        id={id}
        value={value}
        channel={channel}
        active={active}
        onActive={setActive}
        onChange={onChange}
      />
      <CurvePointFields points={points} active={active} onChange={write} />
    </div>
  );
}
