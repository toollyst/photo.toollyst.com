'use client';

import { layGraphDesign, type Step } from '@photo/doc';
import { msg, type Photo, usePhotoStore, useT } from '@photo/editor';
import { COLUMN_GRAPHS, designsOf } from '@photo/engine';

import { BarChip } from '../../../shared/ui/glass';
import { LayerPick } from '../../../shared/ui/layer-pick';
import type { Graph } from '../model/sheet';

/** The layers a graph's columns are made of: one for all its series, or one for each. */
export function ColumnDesign({
  photo,
  step,
  graph,
}: {
  photo: Photo;
  step: Step;
  graph: Graph;
}) {
  const t = useT();
  if (!COLUMN_GRAPHS.includes(graph.type)) return null;
  const designs = designsOf(step.values.design);
  const names = graph.sheet.series;
  const apart = designs.length > 1;
  const set = (ids: readonly string[]) =>
    usePhotoStore
      .getState()
      .edit(photo.id, (doc) => layGraphDesign(doc, step.id, ids));
  return (
    <section
      aria-label={t('Columns made of')}
      data-column-design
      className="grid grid-cols-1 gap-1"
    >
      {apart ? (
        names.map((name, series) => (
          <LayerPick
            // biome-ignore lint/suspicious/noArrayIndexKey: a series is its place
            key={`${series} ${name}`}
            photo={photo}
            step={step}
            at={`design ${series}`}
            name={name || t('Series {number}', { number: series + 1 })}
            now={designs[series] ?? ''}
            onPick={(id) =>
              set(names.map((_, i) => (i === series ? id : designs[i]) ?? ''))
            }
          />
        ))
      ) : (
        <LayerPick
          photo={photo}
          step={step}
          at="design"
          name={msg('Columns made of')}
          now={designs[0]}
          onPick={(id) => set([id ?? ''])}
        />
      )}
      {names.length > 1 && designs.some((id) => id) ? (
        <BarChip
          pressed={apart}
          className="justify-self-start"
          onClick={() =>
            set(
              apart
                ? [designs.find((id) => id) ?? '']
                : names.map(() => designs[0]),
            )
          }
        >
          {t('One for each series')}
        </BarChip>
      ) : null}
    </section>
  );
}
