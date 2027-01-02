'use client';

import {
  type FillBy,
  type FillMargin,
  marginOf,
  NEW_FILL,
  type Step,
  stepHoles,
  USUAL_MARGIN,
  withMargin,
} from '@photo/doc';
import {
  itemsOf,
  modelsHere,
  msg,
  type Photo,
  useT,
  withThing,
} from '@photo/editor';

import type { OwnPart } from '../../../shared/lib/own-parts';
import { selectedLayer } from '../../../shared/model/layer-values';
import { BarChip } from '../../../shared/ui/glass';
import { MarginLine } from '../../../shared/ui/stage/margin-line';
import { ThingCard } from '../../../shared/ui/thing-card';
import { nextShot } from '../lib/next-shot';

const BY: { fill: FillBy; name: string }[] = [
  { fill: 'texture', name: msg('From around') },
  { fill: 'smooth', name: msg('Smooth') },
  { fill: 'model', name: msg('Remove model') },
  { fill: 'photo', name: msg('Another photo') },
  { fill: 'reflection', name: msg('Less reflection') },
];

/**
 * What a fill shows first: what it is filled by, and how far past what was
 * selected it reaches. The model is asked for first where it isn't here.
 */
function InpaintPart({ photo, step }: { photo: Photo; step: Step }) {
  const t = useT();
  const { values, set } = selectedLayer(photo, step);
  const margin = marginOf(step.values);
  const painted = !!stepHoles(step)?.strokes.some(({ erase }) => !erase);
  const setMargin = (next: FillMargin) => {
    const mask = withMargin(step.values, next);
    if (mask) set(mask);
  };
  const fillBy = async (fill: FillBy) => {
    if (fill === values.fill) return;
    if (fill === 'photo') {
      const has = (values.photos as string[] | undefined)?.length;
      set({ fill, ...(has ? {} : { photos: nextShot(photo.id) }) });
    } else if (fill !== 'model') set({ fill });
    else if (await modelsHere(itemsOf('erase'))) {
      set({ ...NEW_FILL, fill });
    } else void withThing(photo.id, 'erase', () => set({ ...NEW_FILL, fill }));
  };
  return (
    <div className="grid grid-cols-1 gap-2">
      <div
        role="toolbar"
        aria-label={t('Fill with')}
        className="flex flex-wrap gap-1"
      >
        {BY.map(({ fill, name }) => (
          <BarChip
            key={fill}
            data-fill-by={fill}
            pressed={fill === values.fill}
            onClick={() => void fillBy(fill)}
          >
            {t(name)}
          </BarChip>
        ))}
      </div>
      <ThingCard photoId={photo.id} things={['erase']} />
      {margin === null ? null : (
        <>
          <MarginLine
            photo={photo}
            value={margin === 'brush' ? USUAL_MARGIN : margin}
            onChange={setMargin}
          />
          {painted ? (
            <BarChip
              data-margin-brush
              pressed={margin === 'brush'}
              onClick={() => setMargin('brush')}
              className="justify-self-start"
            >
              {t('As wide as each brush')}
            </BarChip>
          ) : null}
        </>
      )}
    </div>
  );
}

const SAMPLING = ['sampling', 'samplingStrokes'];

export const inpaintPart: OwnPart = {
  id: 'inpaint',
  when: (step) => step.toolId === 'layer:inpaint',
  Part: InpaintPart,
  // Where it takes its texture from is painted by an agent alone (US
  // 10,706,509): said where one did.
  omit: ({ values }) => [
    'fill',
    ...(values.sampling && values.sampling !== 'auto' ? [] : SAMPLING),
  ],
};
