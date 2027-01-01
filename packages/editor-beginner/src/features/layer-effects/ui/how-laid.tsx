'use client';

import { editStepProps } from '@photo/doc';
import {
  cn,
  msg,
  type Photo,
  SettingRows,
  usePhotoStore,
  useT,
  ValueRow,
} from '@photo/editor';
import { STYLE_PROPS, sameData } from '@photo/engine';
import { ChevronDownIcon } from 'lucide-react';
import { useId, useState } from 'react';

import {
  type Handle,
  HandleTrack,
} from '../../../shared/ui/stage/handle-track';

/** The ends of the range a layer shows in: of its own light, and of what is under it. */
const RANGES = [
  { of: 'Self', name: msg('This layer') },
  { of: 'Under', name: msg('What is under it') },
] as const;

type EndKey =
  `styleBlendIf${'Self' | 'Under'}${'Black' | 'BlackFade' | 'WhiteFade' | 'White'}`;

const ENDS = [
  { end: 'Black', name: msg('Hidden below'), fill: 'fill-black' },
  { end: 'BlackFade', name: msg('Whole from'), fill: 'fill-neutral-500' },
  { end: 'WhiteFade', name: msg('Whole to'), fill: 'fill-neutral-300' },
  { end: 'White', name: msg('Hidden above'), fill: 'fill-white' },
] as const;

const PAINT: Record<string, string> = {
  gray: 'from-black to-white',
  red: 'from-black to-[red]',
  green: 'from-black to-[lime]',
  blue: 'from-black to-[blue]',
};

type Values = Readonly<Record<string, unknown>>;

/** The tones of one of the two, with its four ends under them: an end's two parts go together until they are pulled apart. */
function Range({
  of,
  name,
  values,
  onChange,
}: {
  of: 'Self' | 'Under';
  name: string;
  values: Values;
  onChange: (changed: Record<string, number>) => void;
}) {
  const t = useT();
  const keyOf = (end: (typeof ENDS)[number]['end']): EndKey =>
    `styleBlendIf${of}${end}`;
  const at = (end: (typeof ENDS)[number]['end']) =>
    Number(values[keyOf(end)] ?? STYLE_PROPS[keyOf(end)].default);
  const ends = ENDS.map(({ end }) => at(end));
  const put = (index: number, value: number) => {
    const next = [...ends];
    next[index] = Math.round(Math.max(0, Math.min(255, value)));
    // None goes past the next one: it takes that along.
    for (let i = index + 1; i < 4; i++)
      next[i] = Math.max(next[i], next[i - 1]);
    for (let i = index - 1; i >= 0; i--)
      next[i] = Math.min(next[i], next[i + 1]);
    onChange(
      Object.fromEntries(ENDS.map(({ end }, i) => [keyOf(end), next[i]])),
    );
  };
  const handles: Handle[] = ENDS.map(({ end, name: said, fill }, index) => ({
    key: end,
    label: `${name}: ${t(said)}`,
    at: ends[index] / 255,
    value: ends[index],
    ends: [0, 255],
    fill,
    // Where the two parts of an end are one: both come in from the far end,
    // and from there on the inner one is pulled out, for a soft end.
    first:
      (index === 1 && ends[0] > 0) ||
      (index === 2 && ends[3] < 255) ||
      (index === 0 && ends[0] === 0) ||
      (index === 3 && ends[3] === 255),
    onDrag: (to) => put(index, to * 255),
    onStep: (steps) => put(index, ends[index] + steps),
  }));
  return (
    <div className="grid grid-cols-1 gap-1" data-blend-range={of}>
      <p className="flex items-baseline justify-between text-(length:--text-ui) whitespace-nowrap">
        {name}
        <span className="text-2xs text-muted-foreground tabular-nums">
          {ends[0] === ends[1] ? ends[0] : `${ends[0]}/${ends[1]}`}
          {' – '}
          {ends[2] === ends[3] ? ends[3] : `${ends[2]}/${ends[3]}`}
        </span>
      </p>
      <div
        className={cn(
          'h-3 rounded-sm bg-linear-to-r',
          PAINT[String(values.styleBlendIfChannel ?? 'gray')],
        )}
      />
      <HandleTrack handles={handles} />
    </div>
  );
}

type LaidKey =
  | 'styleFill'
  | 'styleKnockout'
  | 'styleInside'
  | 'styleBlendIfChannel';

/** How a layer is laid but for its blend and opacity: how much of what is on it shows, what it cuts through, and where it shows by how light things are. */
export function HowLaid({ photo, holder }: { photo: Photo; holder: string }) {
  const t = useT();
  const id = useId();
  const step = photo.steps.find((each) => each.id === holder);
  const values: Values = step?.values ?? {};
  const now = (key: LaidKey) => values[key] ?? STYLE_PROPS[key].default;
  const isOnAnother = !!photo.groups[step?.groupId ?? '']?.parent;
  const conditions = values.styleBlendIf === true;
  const changed =
    now('styleFill') !== 100 ||
    now('styleKnockout') !== 'none' ||
    now('styleInside') === true ||
    conditions;
  const [open, setOpen] = useState(changed);
  if (!step) return null;
  const put = (next: Record<string, unknown>) =>
    usePhotoStore.getState().edit(photo.id, (doc) =>
      editStepProps(
        doc,
        holder,
        Object.entries(next).map(([key, value]) => [`layer.${key}`, value]),
      ),
    );
  const row = (key: LaidKey) => {
    const spec = STYLE_PROPS[key];
    return (
      <ValueRow
        key={key}
        id={`${id}-${key}`}
        field={key}
        spec={spec}
        value={now(key)}
        changed={sameData(now(key), spec.default) ? undefined : 'value'}
        onChange={(value) => put({ [key]: value })}
        onReset={() => put({ [key]: spec.default })}
      />
    );
  };
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex h-9 w-full items-center gap-2 rounded-md text-left text-(length:--text-ui) whitespace-nowrap text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-11"
      >
        {t('How it is laid')}
        <ChevronDownIcon
          className={cn(
            'ml-auto size-3.5 transition-transform motion-reduce:transition-none',
            open && 'rotate-180',
          )}
        />
      </button>
      {open ? (
        <div className="grid grid-cols-1 gap-3 pb-3">
          <SettingRows inset>
            {row('styleFill')}
            {row('styleKnockout')}
            {isOnAnother || now('styleInside') ? row('styleInside') : null}
            <ValueRow
              id={`${id}-styleBlendIf`}
              field="styleBlendIf"
              spec={STYLE_PROPS.styleBlendIf}
              short={msg('Only where it is so light')}
              value={conditions}
              changed={conditions ? 'value' : undefined}
              onChange={(value) => put({ styleBlendIf: value })}
              onReset={() => put({ styleBlendIf: false })}
            />
            {conditions ? row('styleBlendIfChannel') : null}
          </SettingRows>
          {conditions
            ? RANGES.map(({ of, name }) => (
                <Range
                  key={of}
                  of={of}
                  name={t(name)}
                  values={values}
                  onChange={put}
                />
              ))
            : null}
        </div>
      ) : null}
    </div>
  );
}
