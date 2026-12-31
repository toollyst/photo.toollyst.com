'use client';

import { SAMPLE_SIZES, samplesOf } from '@photo/doc';
import { type Photo, usePhotoStore, useT } from '@photo/editor';
import type { MeanColor } from '@photo/engine';
import {
  NativeSelect,
  NativeSelectOption,
} from '@photo/ui/components/native-select';
import { IconButton } from '@photo/ui-fields';
import { CopyIcon, Trash2Icon } from 'lucide-react';
import { useId } from 'react';

import {
  hexSaid,
  NOTATION_NAMES,
  NOTATIONS,
  saidIn,
} from '../../../shared/lib/said-color';
import {
  setScopeLook,
  useScopeLook,
} from '../../../shared/model/stage/scope-look';
import { BarChip } from '../../../shared/ui/glass';
import { Says } from '../../../shared/ui/ways';
import {
  clearSamples,
  copyColor,
  dropSample,
  readAt,
  useSampleColors,
} from '../model/samples';

/** One sample: its color, in numbers. */
function Sample({
  photoId,
  id,
  number,
  color,
}: {
  photoId: string;
  id: string;
  number: number;
  color: MeanColor | null | undefined;
}) {
  const t = useT();
  const notation = useScopeLook((s) => s.notation);
  const hex = color ? hexSaid(color) : null;
  return (
    <li
      data-sample-row={number}
      className="flex min-h-9 min-w-0 items-center gap-2 pointer-coarse:min-h-11"
    >
      <span className="w-5 shrink-0 text-right font-mono text-2xs text-muted-foreground tabular-nums">
        {number}
      </span>
      <span
        aria-hidden="true"
        className="size-5 shrink-0 rounded-md ring-1 ring-foreground/15 ring-inset"
        style={{ background: hex ?? undefined }}
      />
      <span
        data-sample-color={hex ?? ''}
        className="grid min-w-0 flex-1 auto-cols-fr grid-flow-col gap-1 text-(length:--text-ui) whitespace-nowrap tabular-nums"
      >
        {color
          ? saidIn(notation, color).map(([letter, value]) => (
              <span key={letter}>
                {letter ? (
                  <span className="text-muted-foreground">{letter} </span>
                ) : null}
                {value}
              </span>
            ))
          : color === null
            ? t('Clear', undefined, 'color')
            : '–'}
      </span>
      <IconButton
        label={t('Copy the color')}
        icon={<CopyIcon />}
        disabled={!hex}
        onClick={() => hex && void copyColor(hex)}
        className="size-8 shrink-0 text-muted-foreground pointer-coarse:size-11"
      />
      <IconButton
        label={t('Remove sample {number}', { number })}
        icon={<Trash2Icon />}
        onClick={() => dropSample(photoId, id)}
        className="size-8 shrink-0 text-muted-foreground pointer-coarse:size-11"
      />
    </li>
  );
}

function Samples({ photo }: { photo: Photo }) {
  const t = useT();
  const id = useId();
  const samples = samplesOf(photo);
  const colors = useSampleColors(photo);
  const notation = useScopeLook((s) => s.notation);
  return (
    <div className="grid grid-cols-1 gap-3">
      {samples.points.length ? (
        <ol
          aria-label={t('Color samples')}
          className="m-0 grid list-none grid-cols-1 p-0"
        >
          {samples.points.map((point, i) => (
            <Sample
              key={point.id}
              photoId={photo.id}
              id={point.id}
              number={i + 1}
              color={colors.get(point.id)}
            />
          ))}
        </ol>
      ) : (
        <Says>
          {t(
            'Press the photo to pin a sample. Its color is here in numbers while you change the photo. Drag one to move it, and press one with ⌥ to take it away.',
          )}
        </Says>
      )}
      <div className="flex flex-wrap gap-1.5">
        {NOTATIONS.map((each) => (
          <BarChip
            key={each}
            data-notation={each}
            pressed={each === notation}
            onClick={() => setScopeLook({ notation: each })}
          >
            {NOTATION_NAMES[each]}
          </BarChip>
        ))}
      </div>
      <div className="flex min-h-9 items-center justify-between gap-2">
        <label
          htmlFor={id}
          className="text-(length:--text-ui) whitespace-nowrap"
        >
          {t('Read from')}
        </label>
        <NativeSelect
          id={id}
          value={String(samples.size)}
          onChange={({ target }) => readAt(photo.id, Number(target.value))}
          className="pointer-coarse:h-11"
        >
          {[...new Set([...SAMPLE_SIZES, samples.size])]
            .sort((a, b) => a - b)
            .map((size) => (
              <NativeSelectOption key={size} value={String(size)}>
                {size === 1 ? t('One pixel') : `${size} × ${size} px`}
              </NativeSelectOption>
            ))}
        </NativeSelect>
      </div>
      <div>
        <BarChip
          data-samples-clear
          disabled={!samples.points.length}
          onClick={() => clearSamples(photo.id)}
        >
          {t('Remove all')}
        </BarChip>
      </div>
    </div>
  );
}

/** The samples pinned, each color in numbers, and how they are read. */
export function SampleOptions({ photoId }: { photoId: string }) {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  return photo ? <Samples photo={photo} /> : null;
}

/** On a phone: the samples' colors side by side. */
export function SampleRow({ photoId }: { photoId: string }) {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  return photo ? <Colors photo={photo} /> : null;
}

function Colors({ photo }: { photo: Photo }) {
  const t = useT();
  const { points } = samplesOf(photo);
  const colors = useSampleColors(photo);
  const notation = useScopeLook((s) => s.notation);
  if (!points.length) {
    return (
      <span className="px-2 text-(length:--text-ui) whitespace-nowrap text-muted-foreground">
        {t('Press the photo to pin a sample')}
      </span>
    );
  }
  return points.map(({ id }, i) => {
    const color = colors.get(id);
    return (
      <span
        key={id}
        data-sample-row={i + 1}
        className="flex h-11 shrink-0 items-center gap-1.5 px-2 text-(length:--text-ui) whitespace-nowrap tabular-nums"
      >
        <span
          aria-hidden="true"
          className="size-4 rounded-sm ring-1 ring-foreground/15 ring-inset"
          style={{ background: color ? hexSaid(color) : undefined }}
        />
        <span className="text-muted-foreground">{i + 1}</span>
        {color
          ? saidIn(notation, color)
              .map(([, value]) => value)
              .join(' ')
          : '–'}
      </span>
    );
  });
}
