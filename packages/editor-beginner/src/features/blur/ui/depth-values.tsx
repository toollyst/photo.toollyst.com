'use client';

import {
  depthFocusOf,
  depthFocusProps,
  editStepProps,
  type Step,
} from '@photo/doc';
import { type Photo, usePhotoStore, useT } from '@photo/editor';
import type { DepthFocus } from '@photo/engine';
import { Switch } from '@photo/ui/components/switch';
import { HelpTip, NumberInput } from '@photo/ui-fields';
import { BrushIcon, FocusIcon, LayersIcon, ScanFaceIcon } from 'lucide-react';
import { useEffect, useId, useRef } from 'react';

import { BLUR_BRUSH, BLUR_FOCUS } from '../../../shared/model/stage/blur';
import {
  toggleDepthView,
  useDepthOf,
  useDepthView,
} from '../../../shared/model/stage/depth-view';
import {
  type Handle,
  HandleNumbers,
  HandleTrack,
} from '../../../shared/ui/stage/handle-track';
import { type End, endsOf, movedBy, withEnd } from '../lib/range';
import { pickFocus } from '../model/focus';
import { TOOL_NAMES } from '../model/names';
import { useBlurTools } from '../model/options';
import { PartButton, ToolButton } from './tool-button';

const WHOLE = { near: 0, far: 100 };

/** What is in focus of the depths that show: two ends and all of it between, on a bar in the colors the photo shows its depths in. */
function FocusRange({ photo, step }: { photo: Photo; step: Step }) {
  const t = useT();
  const held = useDepthView((s) => s.held);
  const span = useDepthOf(step.id)?.span ?? WHOLE;
  const now = held ?? depthFocusOf(step);
  /** As it is at each move of a drag. */
  const under = useRef<DepthFocus | null>(null);
  useEffect(() => () => useDepthView.setState({ held: null }), []);

  const look = (next: DepthFocus) => {
    under.current = next;
    useDepthView.setState({ held: next });
  };
  /** By the keys, steps of one press go together; a drag is an undo of its own. */
  const write = (next: DepthFocus, dragged = false) =>
    usePhotoStore.getState().edit(photo.id, (now) => {
      const edit = editStepProps(now, step.id, depthFocusProps(next));
      return edit && dragged ? { ...edit, key: undefined } : edit;
    });
  const release = (done: boolean) => {
    const next = under.current;
    under.current = null;
    if (next && done) write(next, true);
    useDepthView.setState({ held: null });
  };
  const { low, high } = endsOf(now, span);
  const names: Record<End, string> = {
    low: t('Nearest in focus'),
    high: t('Farthest in focus'),
  };
  const handle = (end: End, ends: [number, number], first: boolean): Handle => {
    const value = end === 'low' ? low : high;
    return {
      key: `focus-${end}`,
      label: names[end],
      at: value / 100,
      value,
      ends,
      fill: end === 'low' ? 'fill-depth-near' : 'fill-depth-far',
      first,
      onDrag: (at) => look(withEnd(now, span, end, at * 100)),
      onStep: (by) => write(withEnd(now, span, end, value + by)),
      onPress: () => release,
    };
  };
  return (
    <div className="grid grid-cols-1 gap-1 px-1.5">
      <HandleTrack
        className="h-5 pointer-coarse:h-11"
        handles={[
          {
            key: 'focus-middle',
            label: t('What is in focus'),
            at: (low + high) / 200,
            value: Math.round((low + high) / 2),
            ends: [0, 100],
            fill: 'fill-transparent stroke-transparent',
            onDrag: (at) =>
              look(movedBy(now, span, at * 100 - (low + high) / 2)),
            onStep: (by) => write(movedBy(now, span, by)),
            onPress: () => release,
          },
        ]}
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-3.5 overflow-hidden rounded-md bg-linear-to-r from-depth-near to-depth-far ring-1 ring-border pointer-coarse:top-2 pointer-coarse:h-7"
        >
          <span
            className="absolute inset-y-0 min-w-0.5 rounded-xs bg-depth-sharp"
            style={{ left: `${low}%`, width: `${high - low}%` }}
          />
        </span>
      </HandleTrack>
      <HandleTrack
        handles={[
          handle('low', [0, high], low > 50),
          handle('high', [low, 100], high <= 50),
        ]}
      />
      <HandleNumbers>
        {(['low', 'high'] as const).map((end) => (
          <NumberInput
            key={end}
            label={names[end]}
            value={end === 'low' ? low : high}
            min={end === 'low' ? 0 : low}
            max={end === 'low' ? high : 100}
            onChange={(to) => write(withEnd(now, span, end, to))}
            className="[&>input]:pointer-coarse:h-11"
          />
        ))}
      </HandleNumbers>
    </div>
  );
}

/** What a blur by depth has in focus: picked on the photo, set on the bar, looked at, and painted where the depth is wrong. */
export function DepthValues({ photo, step }: { photo: Photo; step: Step }) {
  const t = useT();
  const id = useId();
  const shown = useDepthView((s) => s.on === step.id);
  const widen = useBlurTools((s) => s.widen);
  return (
    <fieldset
      aria-label={t('What is in focus')}
      className="m-0 grid min-w-0 grid-cols-1 gap-2 border-0 p-0"
    >
      <div className="grid grid-cols-2 gap-1.5">
        <ToolButton
          photoId={photo.id}
          tool={BLUR_FOCUS}
          name={TOOL_NAMES.focus}
          icon={FocusIcon}
        />
        <PartButton
          icon={ScanFaceIcon}
          onClick={() => void pickFocus(photo.id, null)}
        >
          {t('Fit the subject')}
        </PartButton>
        <PartButton
          icon={LayersIcon}
          pressed={shown}
          onClick={() => toggleDepthView(step.id)}
        >
          {t('Show depth')}
        </PartButton>
        <ToolButton
          photoId={photo.id}
          tool={BLUR_BRUSH}
          name={TOOL_NAMES.brush}
          icon={BrushIcon}
        />
      </div>
      <div className="flex h-7 items-center gap-2 pointer-coarse:h-11">
        <span className="flex-1 text-(length:--text-ui) whitespace-nowrap">
          {t('In focus')}
        </span>
        <label
          htmlFor={`${id}-widen`}
          className="text-xs whitespace-nowrap text-muted-foreground"
        >
          {t('Widen')}
        </label>
        <Switch
          id={`${id}-widen`}
          checked={widen}
          onCheckedChange={(on) => useBlurTools.setState({ widen: on })}
        />
        <HelpTip label={t('What Widen does')}>
          <p className="m-0">
            {t(
              'A press on the photo then keeps what was in focus and adds what is there. Holding ⇧ does it once.',
            )}
          </p>
        </HelpTip>
      </div>
      <FocusRange photo={photo} step={step} />
    </fieldset>
  );
}
