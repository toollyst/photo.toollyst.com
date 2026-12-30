'use client';

import { type BrushArtKey, layBrushArt, type Step } from '@photo/doc';
import { msg, type Photo, usePhotoStore, useT } from '@photo/editor';
import { getLayerSpec, isAutoCorner } from '@photo/engine';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@photo/ui/components/select';

import type { LayerValues } from '../model/layer-values';
import { LayerPick } from './layer-pick';

const ONE: readonly (readonly [BrushArtKey, string])[] = [
  ['brushArt', msg('Its picture')],
];
/** What each kind of brush draws of other layers. */
const ART: Readonly<
  Record<string, readonly (readonly [BrushArtKey, string])[]>
> = {
  scatter: ONE,
  art: ONE,
  pattern: [
    ['brushArt', msg('Along it')],
    ['brushStartTile', msg('At its start')],
    ['brushEndTile', msg('At its end')],
    ['brushOuterCorner', msg('On outer corners')],
    ['brushInnerCorner', msg('On inner corners')],
  ],
};

/** The brush an outline is drawn with, and the layers that draws. */
export function LineBrush({
  photo,
  step,
  layer,
}: {
  photo: Photo;
  step: Step;
  layer: LayerValues;
}) {
  const t = useT();
  const spec = getLayerSpec(step.toolId.slice('layer:'.length))?.props
    .brushType;
  if (spec?.type !== 'select') return null;
  const now = String(layer.values.brushType ?? 'none');
  return (
    <div data-line-brush={now} className="grid grid-cols-1">
      <div className="flex min-h-9 items-center justify-between gap-2 pointer-coarse:min-h-11">
        <span className="text-(length:--text-ui) whitespace-nowrap">
          {t('Drawn with')}
        </span>
        <Select
          items={spec.options.map(({ value, label }) => ({
            value,
            label: t(label, undefined, 'line brush'),
          }))}
          value={now}
          onValueChange={(brushType) => layer.set({ brushType })}
        >
          <SelectTrigger
            aria-label={t('Drawn with')}
            className="h-8! w-40 min-w-0 shrink pointer-coarse:h-11!"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {spec.options.map(({ value, label }) => (
              <SelectItem key={value} value={value}>
                {t(label, undefined, 'line brush')}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {(ART[now] ?? []).map(([key, name]) => {
        const id = String(layer.values[key] ?? '');
        return (
          <LayerPick
            key={key}
            photo={photo}
            step={step}
            at={key}
            name={name}
            // A corner made of the side tile is no layer.
            now={isAutoCorner(id) ? '' : id}
            onPick={(next) =>
              usePhotoStore
                .getState()
                .edit(photo.id, (doc) => layBrushArt(doc, step.id, key, next))
            }
          />
        );
      })}
    </div>
  );
}
