'use client';

import {
  listedAs,
  mixedKeys,
  onlyThingOn,
  ownStepOf,
  type PaintingOf,
  paintingKey,
  paintingOf,
  paintLayers,
  type Step,
} from '@photo/doc';
import {
  layerFrame,
  msg,
  type Photo,
  SettingRows,
  setTogether,
  ToolForm,
  usePhotoStore,
  useT,
  ValueRow,
} from '@photo/editor';
import {
  getLayerSpec,
  layerKindOf,
  layerSchema,
  type PropSpec,
} from '@photo/engine';
import { useEffect } from 'react';

import { LookPart } from '../../../features/look-part';
import { ownPartFor } from '../../../shared/lib/own-parts';

/*
 * The values of several layers picked together. Those of one kind have all
 * of that kind's, as one layer has them: what is set goes on all of them
 * (`setTogether`), and what they don't have the same is named. Those of
 * several kinds have what they are painted with.
 */

/** The things picked: a layer with one thing on it is that thing, one with more is itself. */
const thingsOf = (photo: Photo, ids: readonly string[]): Step[] =>
  ids.flatMap((id) => {
    const listed = listedAs(photo, id);
    return (
      (photo.groups[listed]
        ? (onlyThingOn(photo, listed) ?? ownStepOf(photo, listed))
        : photo.steps.find((step) => step.id === listed)) ?? []
    );
  });

/** Which of them has its values shown, and what is set goes on all. */
function useTogether(photo: Photo, steps: readonly Step[]) {
  const [lead] = steps;
  const ids = steps.map(({ id }) => id).join(' ');
  const { id: photoId } = photo;
  useEffect(() => {
    if (!ids) return;
    const all = ids.split(' ');
    setTogether({ photoId, lead: all[0], ids: all });
    return () => setTogether(null);
  }, [photoId, ids]);
  return lead;
}

/** The names of the values that aren't the same on all of them, a few at most. */
function Mixed({ steps }: { steps: readonly Step[] }) {
  const t = useT();
  const [lead, ...others] = steps;
  const spec = getLayerSpec(layerKindOf(lead.toolId) ?? '');
  const schema = spec ? layerSchema(spec) : {};
  const names = [
    ...new Set(
      mixedKeys(lead, others)
        .filter((key) => !key.startsWith('mask'))
        .flatMap((key) => schema[key]?.label ?? []),
    ),
  ];
  if (!names.length) return null;
  const said = names.slice(0, MOST).map((name) => t(name));
  return (
    <p
      data-mixed
      className="m-0 text-xs text-muted-foreground [overflow-wrap:anywhere]"
    >
      {names.length > MOST
        ? t('Not the same on all: {names} and {count} more', {
            names: said.join(', '),
            count: names.length - MOST,
          })
        : t('Not the same on all: {names}', { names: said.join(', ') })}
    </p>
  );
}
const MOST = 4;

const PAINTS: readonly { of: PaintingOf; name: string }[] = [
  { of: 'fill', name: msg('Fill') },
  { of: 'line', name: msg('Line') },
  { of: 'width', name: msg('Line width') },
];

/** What several of any kinds are filled and drawn with. */
function Paints({ photo, steps }: { photo: Photo; steps: readonly Step[] }) {
  const t = useT();
  const ids = steps.map(({ id }) => id);
  const rows = PAINTS.flatMap(({ of, name }) => {
    const now = paintingOf(photo, ids, of);
    const first = steps.find((step) => paintingKey(step, of));
    const key = first && paintingKey(first, of);
    const spec = getLayerSpec(layerKindOf(first?.toolId ?? '') ?? '');
    const own = key && spec ? layerSchema(spec)[key] : undefined;
    // One alone has its own part, once it is selected.
    return now && own && now.count > 1
      ? [{ of, name, now, spec: { ...own, label: name } as PropSpec }]
      : [];
  });
  if (!rows.length) return null;
  const put = (of: PaintingOf, value: unknown) =>
    usePhotoStore
      .getState()
      .edit(photo.id, (now) =>
        paintLayers(now, ids, of, value as string | number, layerFrame(now)),
      );
  return (
    <div data-many-paints className="pt-2 pb-4">
      <SettingRows inset>
        {rows.map(({ of, name, now, spec }) => (
          <ValueRow
            key={of}
            id={`many-${of}`}
            field={of}
            spec={spec}
            short={
              now.mixed ? t('{name} · several', { name: t(name) }) : undefined
            }
            value={now.value}
            onChange={(value) => put(of, value)}
            onReset={() => put(of, spec.default)}
          />
        ))}
      </SettingRows>
    </div>
  );
}

export function ManyValues({
  photo,
  ids,
  omit,
}: {
  photo: Photo;
  ids: readonly string[];
  /** What the form of one leaves out. */
  omit: (step: Step) => readonly string[];
}) {
  const t = useT();
  const steps = thingsOf(photo, ids);
  const alike =
    steps.length === ids.length &&
    steps.length > 1 &&
    steps.every(({ toolId }) => toolId === steps[0].toolId);
  const lead = useTogether(photo, alike ? steps : []);
  if (!alike || !lead) {
    return <Paints photo={photo} steps={steps} />;
  }
  const own = ownPartFor(lead, photo);
  return (
    <section aria-label={t('Values of all of them')} data-many-values>
      <div className="grid grid-cols-1 gap-3 pt-2 pr-6 pb-4 pointer-coarse:pr-11">
        <Mixed steps={steps} />
        {own ? (
          <div data-own-part>
            <own.Part photo={photo} step={lead} />
          </div>
        ) : null}
        <LookPart key={lead.id} photo={photo} step={lead} />
      </div>
      <ToolForm
        key={lead.id}
        photo={photo}
        step={lead}
        idPrefix="column"
        omit={omit(lead)}
      />
    </section>
  );
}
