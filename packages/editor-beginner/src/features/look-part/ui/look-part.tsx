'use client';

import { type Step, takesAppearance, takesEffects } from '@photo/doc';
import { changeEffects, type Photo, useT } from '@photo/editor';
import { normalizeEffects } from '@photo/engine';

import { selectedLayer } from '../../../shared/model/layer-values';
import { unitOf } from '../model/unit';
import { AppearanceList } from './appearance-list';
import { EFFECTS_TITLE, EffectList } from './effect-list';

/** What a layer's form leaves out, for being here. */
export const LOOK_KEYS = ['appearance', 'effects'] as const;

/** What more a shape, a path or a text is painted with, and the effects its outline goes through. Nothing for any other layer. */
export function LookPart({ photo, step }: { photo: Photo; step: Step }) {
  const t = useT();
  const paints = takesAppearance(step);
  const bends = takesEffects(step);
  if (!paints && !bends) return null;
  const unit = unitOf(photo, step);
  const { values } = selectedLayer(photo, step);
  return (
    <div className="grid grid-cols-1 gap-4 pb-4">
      {paints ? <AppearanceList photo={photo} step={step} unit={unit} /> : null}
      {bends ? (
        <section
          aria-label={t(EFFECTS_TITLE)}
          data-effects
          className="grid grid-cols-1 gap-1.5"
        >
          <h3 className="m-0 text-xs font-medium whitespace-nowrap">
            {t(EFFECTS_TITLE)}
          </h3>
          <EffectList
            effects={normalizeEffects(
              Array.isArray(values.effects) ? values.effects : [],
            )}
            unit={unit}
            onChange={(change) => changeEffects(photo.id, step.id, change)}
          />
        </section>
      ) : null}
    </div>
  );
}
