'use client';

import { type Step, setTextWrap, textBoxes } from '@photo/doc';
import { msg, type Photo, usePhotoStore, useT } from '@photo/editor';
import { getLayerSpec, isWrapping, layerKindOf } from '@photo/engine';
import { MinusIcon, SquareIcon, WrapTextIcon } from 'lucide-react';

import { TEXT_TOOL } from '../../../shared/model/tools/typing';
import { ValueLine } from '../../../shared/ui/px-slider';
import { type WayOf, Ways } from '../../../shared/ui/ways';

type Wrap = 'none' | 'round' | 'inside';

const WRAPS: readonly WayOf<Wrap>[] = [
  { way: 'none', name: msg('No'), icon: MinusIcon, says: '' },
  { way: 'round', name: msg('Around it'), icon: WrapTextIcon, says: '' },
  { way: 'inside', name: msg('Inside it'), icon: SquareIcon, says: '' },
];

/** The most a text keeps off, % of the photo's shorter side. */
const FAR = 20;

/** Whether the lines of the photo's texts go round a layer; there while a text has a box for them. */
export function WrapPart({ photo, step }: { photo: Photo; step: Step }) {
  const t = useT();
  const spec = getLayerSpec(layerKindOf(step.toolId) ?? '');
  const flows = photo.steps.some(
    ({ id, toolId }) =>
      id !== step.id && toolId === TEXT_TOOL && textBoxes(photo, id).length,
  );
  if (!spec || !isWrapping(spec) || !flows) return null;
  const { textWrap, textWrapInvert, textWrapOffset } = step.values;
  const now: Wrap =
    textWrap !== true ? 'none' : textWrapInvert === true ? 'inside' : 'round';
  const put = (how: Parameters<typeof setTextWrap>[2], key?: string) =>
    usePhotoStore.getState().edit(photo.id, (doc) => {
      const edit = setTextWrap(doc, [step.id], how);
      return edit && { ...edit, key, live: true };
    });
  return (
    <section
      aria-label={t('Text around it')}
      data-text-wrap
      className="grid grid-cols-1 gap-1 pr-6 pb-3 pointer-coarse:pr-11"
    >
      <h3 className="m-0 flex h-9 items-end pb-1 text-xs font-medium whitespace-nowrap">
        {t('Text around it')}
      </h3>
      <div className="flex flex-wrap gap-1">
        <Ways
          ways={WRAPS}
          now={now}
          onPick={(way) =>
            put({ on: way !== 'none', invert: way === 'inside' })
          }
        />
      </div>
      {now === 'none' ? null : (
        <ValueLine
          id="text-wrap-gap"
          name={t('Room between')}
          value={Math.round(10 * Number(textWrapOffset ?? 0)) / 10}
          unit="%"
          least={0}
          most={FAR}
          toSlider={(value) => Math.sqrt(value / FAR)}
          fromSlider={(place) => Math.round(10 * FAR * place * place) / 10}
          onChange={(offset) =>
            put({ on: true, offset }, `text-wrap:${step.id}`)
          }
        />
      )}
    </section>
  );
}
