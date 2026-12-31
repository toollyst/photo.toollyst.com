'use client';

import { changedEffects, type EffectsChange } from '@photo/doc';
import { msg, type Photo, useT } from '@photo/editor';
import {
  type AppearanceEntry,
  CANVAS_BLEND_MODES,
  MAX_APPEARANCE_LENGTH,
} from '@photo/engine';
import { CopyIcon, Trash2Icon } from 'lucide-react';
import { GradientBar } from '../../../shared/ui/color/gradient-bar';
import { FillKinds, PAINT_KINDS } from '../../../shared/ui/fill-part';
import { BarChip } from '../../../shared/ui/glass';
import {
  CORNERS,
  ENDS,
  Picks,
  PLACES,
  PROFILES,
  STYLES,
} from '../../../shared/ui/outline-part';
import type { Unit } from '../model/unit';
import { EffectList } from './effect-list';
import { ChoiceLine, LengthLine, NumberLine } from './lines';

const KIND_OF = { color: 'solid', linear: 'gradient', radial: 'radial' };
const PAINT_OF: Record<string, AppearanceEntry['paint']> = {
  solid: 'color',
  gradient: 'linear',
  radial: 'radial',
};
const BLENDS = CANVAS_BLEND_MODES.map(
  ({ value, label }) => [value, label] as const,
);

/** What one fill or line of a layer's look is set by. */
export function EntryValues({
  photo,
  stepId,
  index,
  entry,
  unit,
  set,
  onDuplicate,
  onRemove,
}: {
  photo: Photo;
  stepId: string;
  /** Its place in the list. */
  index: number;
  entry: AppearanceEntry;
  unit: Unit;
  set: (values: Partial<AppearanceEntry>) => void;
  onDuplicate: () => void;
  onRemove: () => void;
}) {
  const t = useT();
  const varies = entry.profile !== 'uniform';
  const changeEffects = (change: EffectsChange) => {
    const made = changedEffects(entry.effects, change);
    if (!made) return null;
    set({ effects: made.list });
    return made.index;
  };
  return (
    <div className="grid grid-cols-1 gap-1 pr-2 pb-2">
      <FillKinds
        kinds={PAINT_KINDS}
        value={KIND_OF[entry.paint]}
        onPick={(kind) =>
          set({
            paint: PAINT_OF[kind],
            // To a color that is seen beside its own.
            ...(entry.end === entry.color
              ? { end: entry.color === '#ffffff' ? '#000000' : '#ffffff' }
              : {}),
          })
        }
      />
      {entry.paint === 'color' ? null : (
        <GradientBar photo={photo} where={{ stepId, of: index }} />
      )}
      {entry.paint === 'linear' ? (
        <NumberLine
          name={msg('Angle')}
          unit="°"
          value={entry.angle}
          from={0}
          to={360}
          onChange={(angle) => set({ angle })}
        />
      ) : null}
      {entry.type === 'stroke' ? (
        <>
          <LengthLine
            name={msg('Outline width')}
            value={entry.width}
            unit={unit}
            from={0}
            to={25}
            onChange={(width) =>
              set({ width: Math.min(MAX_APPEARANCE_LENGTH, width) })
            }
          />
          <Picks
            name={msg('Style')}
            glyphs={STYLES}
            value={varies ? 'solid' : entry.dash}
            disabled={varies}
            onPick={(dash) => set({ dash: dash as AppearanceEntry['dash'] })}
          />
          <Picks
            name={msg('Position')}
            glyphs={PLACES}
            value={varies ? 'center' : entry.align}
            disabled={varies}
            onPick={(align) =>
              set({ align: align as AppearanceEntry['align'] })
            }
          />
          <Picks
            name={msg('Ends')}
            glyphs={ENDS}
            value={entry.cap}
            onPick={(cap) => set({ cap: cap as AppearanceEntry['cap'] })}
          />
          <Picks
            name={msg('Corners')}
            glyphs={CORNERS}
            value={entry.join}
            onPick={(join) => set({ join: join as AppearanceEntry['join'] })}
          />
          <Picks
            name={msg('Width')}
            glyphs={PROFILES}
            value={entry.profile}
            onPick={(profile) =>
              set({ profile: profile as AppearanceEntry['profile'] })
            }
          />
        </>
      ) : null}
      <NumberLine
        name={msg('Opacity')}
        unit="%"
        value={entry.opacity}
        from={0}
        to={100}
        onChange={(opacity) => set({ opacity })}
      />
      <ChoiceLine
        name={msg('Blend mode')}
        value={entry.blend}
        options={BLENDS}
        onChange={(blend) => set({ blend: blend as AppearanceEntry['blend'] })}
      />
      <LengthLine
        name={msg('Moved across')}
        value={entry.x}
        unit={unit}
        from={-20}
        to={20}
        onChange={(x) => set({ x })}
      />
      <LengthLine
        name={msg('Moved down')}
        value={entry.y}
        unit={unit}
        from={-20}
        to={20}
        onChange={(y) => set({ y })}
      />
      <EffectList
        effects={entry.effects}
        unit={unit}
        onChange={changeEffects}
      />
      <div className="flex flex-wrap gap-1 border-t pt-1">
        <BarChip onClick={onDuplicate}>
          <CopyIcon className="size-4" />
          {t('Duplicate')}
        </BarChip>
        <BarChip onClick={onRemove}>
          <Trash2Icon className="size-4" />
          {t('Remove')}
        </BarChip>
      </div>
    </div>
  );
}
