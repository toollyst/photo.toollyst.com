'use client';

import {
  BLEND_MODES,
  clamp,
  getLayerSpec,
  layerKindOf,
  valuesOf,
} from '@photo/engine';
import { getTool } from '@photo/tools';
import { useEffect, useId, useState } from 'react';
import { type Photo, usePhotoStore } from '@/src/entities/photo';
import { HelpTip } from '@/src/shared/ui/help-tip';
import { Input } from '@/src/shared/ui/shadcn/input';
import {
  NativeSelect,
  NativeSelectOption,
} from '@/src/shared/ui/shadcn/native-select';

/** The selected manual layer that mixes onto the photo, if any. */
function blendable(photo: Photo) {
  const { selection } = photo;
  if (selection.kind !== 'step') return null;
  const step = photo.steps.find((s) => s.id === selection.stepId);
  const kind = step ? layerKindOf(step.toolId) : null;
  const tool = step ? getTool(step.toolId) : undefined;
  if (!step || !kind || !tool || getLayerSpec(kind)?.role !== 'pixel') {
    return null;
  }
  const values = valuesOf(tool, step);
  return {
    step,
    blend: String(values.blend),
    opacity: Number(values.opacity),
  };
}

/**
 * Blend mode and opacity of the selected layer, at the top of the Layers
 * view as in Photoshop. Off for steps that aren't a layer you added.
 */
export function BlendBar({ photo }: { photo: Photo }) {
  const layer = blendable(photo);
  const opacityId = useId();
  const opacity = layer?.opacity ?? 100;
  // Typing passes through values like "" before it settles.
  const [draft, setDraft] = useState(String(opacity));
  useEffect(() => setDraft(String(opacity)), [opacity]);

  const edit = (prop: 'blend' | 'opacity', value: string | number) => {
    // Leaving the box re-sends its value; that is not an edit to undo.
    if (!layer || layer[prop] === value) return;
    usePhotoStore
      .getState()
      .editStepProp(photo.id, layer.step.id, `layer.${prop}`, value);
  };

  const settle = (text: string) => {
    const n = Number.parseFloat(text);
    if (Number.isFinite(n)) edit('opacity', Math.round(clamp(n, 0, 100)));
    else setDraft(String(opacity));
  };

  return (
    <div className="flex items-center gap-1.5 px-1 pb-1.5">
      <NativeSelect
        size="sm"
        aria-label="Blend mode"
        className="min-w-0 flex-1"
        disabled={!layer}
        value={layer?.blend ?? 'source-over'}
        onChange={(event) => edit('blend', event.target.value)}
      >
        {BLEND_MODES.map((mode) => (
          <NativeSelectOption key={mode.value} value={mode.value}>
            {mode.label}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <span className="flex shrink-0 items-center gap-1 text-xs whitespace-nowrap text-muted-foreground">
        <label htmlFor={opacityId}>Opacity</label>
        <span className="relative">
          <Input
            id={opacityId}
            type="number"
            inputMode="numeric"
            min={0}
            max={100}
            disabled={!layer}
            value={draft}
            onChange={(event) => {
              setDraft(event.target.value);
              const n = Number.parseFloat(event.target.value);
              if (Number.isFinite(n) && n >= 0 && n <= 100) {
                edit('opacity', Math.round(n));
              }
            }}
            onBlur={(event) => settle(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') settle(event.currentTarget.value);
            }}
            className="h-8 w-[4.5rem] [appearance:textfield] rounded-xl pr-6 pl-2.5 font-mono text-xs tabular-nums md:text-xs [&::-webkit-inner-spin-button]:appearance-none"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 font-mono text-[11px]"
          >
            %
          </span>
        </span>
      </span>
      <HelpTip label="About blend and opacity">
        <p>
          How the selected layer mixes onto the layers under it. For layers you
          add; a tool keeps its own settings.
        </p>
      </HelpTip>
    </div>
  );
}
