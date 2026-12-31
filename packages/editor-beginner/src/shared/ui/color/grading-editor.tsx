'use client';

import {
  cn,
  HELD_CLASS,
  ResetButton,
  SettingRows,
  useHeldName,
  useT,
  type Without,
} from '@photo/editor';
import { fieldSpec } from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import {
  ToggleGroup,
  ToggleGroupItem,
} from '@photo/ui/components/toggle-group';
import { NumberInput } from '@photo/ui-fields';
import type { ReactNode } from 'react';
import type { LayerValues } from '../../model/layer-values';
import {
  GRADES,
  GRADING_TOOL,
  type GradeRange,
  useColorView,
} from '../../model/stage/color-view';
import { LayerRow } from '../layer-row';
import { HandleNumbers } from '../stage/handle-track';
import { GRADE_COLORS, GradeWheel, tintIn, tintPaint } from './grade-wheel';

/** How the three ranges meet: nothing of the whole picture's own color. */
const MEET = ['blending', 'balance'] as const;

/** The values of Color grading this shows, for a form beside it to leave out. */
export const GRADING_SHOWN: readonly string[] = [
  ...GRADES.flatMap((range) => [
    `${range}Hue`,
    `${range}Saturation`,
    `${range}Luminance`,
  ]),
  ...MEET,
];

const NAMES: Record<GradeRange, string> = {
  shadows: 'Shadows',
  midtones: 'Midtones',
  highlights: 'Highlights',
  global: 'Global',
};

/**
 * As wide as the column, but no taller than what is seen of it with the
 * line over it (`--over`: what stays on top of it as it scrolls).
 */
const SIZE =
  'w-[min(100cqw,max(7rem,calc(100cqh-var(--over,0px)-3.25rem)))] pointer-coarse:w-[min(100cqw,max(7rem,calc(100cqh-var(--over,0px)-4rem)))]';

/** One of the ranges: pressed it is graded, held the photo is seen without what it is graded by. */
function RangeItem({
  range,
  name,
  without,
  children,
}: {
  range: GradeRange;
  name: string;
  without: Without;
  children: ReactNode;
}) {
  const held = useHeldName(without, name);
  return (
    <ToggleGroupItem
      {...held}
      value={range}
      className={cn(
        'relative flex-auto text-2xs whitespace-nowrap group-data-[spacing=0]/toggle-group:px-1 aria-pressed:bg-brand/10 aria-pressed:text-brand pointer-coarse:h-11',
        HELD_CLASS,
      )}
    >
      {children}
    </ToggleGroupItem>
  );
}

/** Color grading: a color for the shadows, the midtones, the highlights or all of it, on one wheel, and how light each becomes. */
export function GradingEditor({ of }: { of: LayerValues }) {
  const t = useT();
  const { grade } = useColorView();
  const tool = getTool(GRADING_TOOL);
  if (!tool) return null;
  const [hue, saturation] = [`${grade}Hue`, `${grade}Saturation`];
  const both = [hue, saturation];
  const tint = tintIn(of, grade);
  const labelOf = (key: string) => t(fieldSpec(tool, key).label);
  const whole = grade === 'global';
  return (
    <div data-grading className="grid grid-cols-1 gap-2.5">
      <ToggleGroup
        aria-label={t('What is graded')}
        variant="outline"
        size="sm"
        spacing={0}
        className="w-full"
        value={[grade]}
        onValueChange={(next) => {
          const picked = GRADES.find((each) => each === next[0]);
          if (picked) useColorView.setState({ grade: picked });
        }}
      >
        {GRADES.map((range) => {
          const own = tintIn(of, range);
          return (
            <RangeItem
              key={range}
              range={range}
              name={t(NAMES[range])}
              without={of.without([
                `${range}Hue`,
                `${range}Saturation`,
                `${range}Luminance`,
              ])}
            >
              {t(NAMES[range])}
              {own.saturation ? (
                <span
                  aria-hidden="true"
                  style={{ background: tintPaint(own) }}
                  className="absolute inset-x-1/4 bottom-0.5 h-0.5 rounded-full"
                />
              ) : null}
            </RangeItem>
          );
        })}
      </ToggleGroup>
      <div className="[container-type:inline-size]">
        <GradeWheel of={of} className={SIZE} />
      </div>
      <HandleNumbers
        reset={
          both.some(of.changed) ? (
            <ResetButton
              label={t(
                'Reset {name}',
                { name: t(GRADE_COLORS[grade]).toLowerCase() },
                'setting',
              )}
              onClick={() => of.reset(both)}
            />
          ) : null
        }
      >
        <NumberInput
          label={labelOf(hue)}
          value={tint.hue}
          min={0}
          max={360}
          unit="°"
          onChange={(to) => of.set({ [hue]: to })}
          className="pointer-coarse:[&_input]:h-11"
        />
        <NumberInput
          label={labelOf(saturation)}
          value={tint.saturation}
          min={0}
          max={100}
          unit="%"
          onChange={(to) => of.set({ [saturation]: to })}
          className="pointer-coarse:[&_input]:h-11"
        />
      </HandleNumbers>
      <SettingRows inset>
        <LayerRow
          key={grade}
          of={of}
          toolId={GRADING_TOOL}
          field={`${grade}Luminance`}
          short="Luminance"
        />
      </SettingRows>
      {/* Where they are, whatever is graded: dimmed and still for the whole picture. */}
      <SettingRows inset>
        {MEET.map((key, index) => (
          <div key={key} className="relative col-span-2 grid grid-cols-subgrid">
            <div
              inert={whole}
              className={cn(
                'contents',
                whole && '*:opacity-40',
                // What is said stands where the slider is, and in the
                // narrowest form its number.
                whole &&
                  !index &&
                  '**:data-[slot=slider]:invisible @max-[240px]:[&_input]:invisible @max-[240px]:[&_input+span]:invisible',
              )}
            >
              <LayerRow of={of} toolId={GRADING_TOOL} field={key} />
            </div>
            {whole && !index ? (
              <p
                data-grading-whole
                className="absolute inset-x-0 -bottom-1 m-0 flex h-4 items-center text-xs whitespace-nowrap text-muted-foreground @max-[240px]:bottom-0 @max-[240px]:h-8"
              >
                {t('These two don’t change Global.')}
              </p>
            ) : null}
          </div>
        ))}
      </SettingRows>
    </div>
  );
}
