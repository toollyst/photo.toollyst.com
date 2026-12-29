'use client';

import {
  INSTANCE_TOOL,
  instanceParts,
  layerName,
  overrideInstance,
  overridesOf,
  resetInstance,
  type Step,
  setNineSlice,
} from '@photo/doc';
import {
  ColorButton,
  msg,
  type Photo,
  selectOne,
  usePhotoStore,
  useT,
} from '@photo/editor';
import { NINE_SLICE_GUIDES, type Rect, valuesOf } from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import { Button } from '@photo/ui/components/button';
import { Switch } from '@photo/ui/components/switch';
import { IconButton } from '@photo/ui-fields';
import { Link2Icon, RotateCcwIcon } from 'lucide-react';
import { useId } from 'react';

import type { OwnPart } from '../../../shared/lib/own-parts';
import { ValueLine } from '../../../shared/ui/px-slider';
import { Says } from '../../../shared/ui/ways';

const HEX = /^#[0-9a-f]{6}$/i;

/** The colors one part of the original shows, by the value each is kept in. */
function colorsShown(part: Step): { key: string; name: string }[] {
  const tool = getTool(part.toolId);
  const values: Record<string, unknown> = tool ? valuesOf(tool, part) : {};
  const isColor = (key: string) => HEX.test(String(values[key]));
  if (part.toolId === 'layer:text') {
    return isColor('color') ? [{ key: 'color', name: msg('Fill color') }] : [];
  }
  return [
    ...(isColor('fill') && (values.fillStyle ?? 'solid') === 'solid'
      ? [{ key: 'fill', name: msg('Fill color') }]
      : []),
    ...(isColor('stroke') && Number(values.strokeWidth) > 0
      ? [{ key: 'stroke', name: msg('Outline color') }]
      : []),
  ];
}

/** One part of the original with its colors here, and back to the original's. */
function PartColors({
  photo,
  step,
  part,
}: {
  photo: Photo;
  step: Step;
  part: Step;
}) {
  const t = useT();
  const colors = colorsShown(part);
  if (!colors.length) return null;
  const tool = getTool(part.toolId);
  const own = overridesOf(step).find(({ id }) => id === part.id)?.values;
  const values = {
    ...(tool ? valuesOf(tool, part) : {}),
    ...own,
  } as Record<string, unknown>;
  const name = t(layerName(photo, part));
  const { edit } = usePhotoStore.getState();
  return (
    <li className="flex min-h-9 items-center gap-2 pointer-coarse:min-h-11">
      <span className="min-w-0 flex-1 text-(length:--text-ui) [overflow-wrap:anywhere]">
        {name}
      </span>
      <IconButton
        label={t('Follow the original again: {name}', { name })}
        disabled={!own}
        onClick={() =>
          edit(photo.id, (now) => resetInstance(now, step.id, part.id))
        }
        icon={<RotateCcwIcon className="size-3.5" />}
        className={own ? 'size-7 pointer-coarse:size-11' : 'invisible size-7'}
      />
      {colors.map((color) => (
        <ColorButton
          key={color.key}
          label={`${name}, ${t(color.name)}`}
          value={String(values[color.key])}
          onChange={(value) =>
            edit(photo.id, (now) => {
              const made = overrideInstance(now, {
                stepId: step.id,
                part: part.id,
                values: { [color.key]: value },
              });
              return made && { ...made, live: true };
            })
          }
        />
      ))}
    </li>
  );
}

/** How far in the guides are, of half of what is drawn. */
const insetOf = ({ x }: Rect) => Math.round(x * 100);
const guidesAt = (inset: number): Rect => {
  const at = Math.min(49, Math.max(1, inset)) / 100;
  return { x: at, y: at, width: 1 - 2 * at, height: 1 - 2 * at };
};

/** What a linked copy is of, its own colors, and its corners kept as it is sized. */
function CopyPart({ photo, step }: { photo: Photo; step: Step }) {
  const t = useT();
  const id = useId();
  const of = String(step.values.of ?? '');
  const group = photo.groups[of];
  const parts = instanceParts(photo, step.id);
  const original = group ? null : parts[0];
  const name = group?.name ?? (original ? layerName(photo, original) : null);
  const sliced = step.values.nineSlice === true;
  const guides = (step.values.slices as Rect | undefined) ?? NINE_SLICE_GUIDES;
  const slice = (next: Rect | null, live = false) =>
    usePhotoStore.getState().edit(photo.id, (now) => {
      const made = setNineSlice(now, step.id, next);
      return made && { ...made, live, key: `nine-slice:${step.id}` };
    });
  if (name === null) return <Says>{t('Its original is gone.')}</Says>;
  return (
    <div className="grid grid-cols-1 gap-2">
      <Button
        variant="outline"
        data-original={of}
        onClick={() =>
          selectOne(
            photo.id,
            group
              ? { kind: 'group', groupId: of }
              : { kind: 'step', stepId: of },
          )
        }
        className="h-auto min-h-9 w-full justify-start gap-2 rounded-lg px-2.5 py-1.5 text-left text-(length:--text-ui) font-normal whitespace-normal [overflow-wrap:anywhere] pointer-coarse:min-h-11"
      >
        <Link2Icon className="size-4 text-muted-foreground" />
        {t('Original: {name}', { name: t(name) })}
      </Button>
      <ul
        aria-label={t('Colors of this copy')}
        className="m-0 grid list-none grid-cols-1 p-0"
      >
        {parts.map((part) => (
          <PartColors key={part.id} photo={photo} step={step} part={part} />
        ))}
      </ul>
      <div className="flex min-h-9 items-center justify-between gap-2 pointer-coarse:min-h-11">
        <label
          htmlFor={`${id}-slice`}
          className="text-(length:--text-ui) whitespace-nowrap"
        >
          {t('Keep the corners as it is sized')}
        </label>
        <Switch
          id={`${id}-slice`}
          data-nine-slice
          checked={sliced}
          onCheckedChange={(on) => slice(on ? guides : null)}
        />
      </div>
      {sliced ? (
        <ValueLine
          id={`${id}-inset`}
          name={t('Corners')}
          unit="%"
          value={insetOf(guides)}
          least={1}
          most={49}
          toSlider={(inset) => inset / 49}
          fromSlider={(at) => Math.max(1, Math.round(at * 49))}
          onChange={(inset) => slice(guidesAt(inset), true)}
        />
      ) : null}
    </div>
  );
}

export const copyPart: OwnPart = {
  id: 'linked-copy',
  when: ({ toolId }) => toolId === INSTANCE_TOOL,
  Part: CopyPart,
  omit: ['nineSlice', 'slices'],
};
