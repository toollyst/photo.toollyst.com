'use client';

import { type Step, setWideLens, WIDE_ANGLE_TOOL, WIDE_WAYS } from '@photo/doc';
import {
  cn,
  type Photo,
  SettingRows,
  toggleTool,
  useHeldTool,
  usePhotoStore,
  useT,
  ValueRow,
} from '@photo/editor';
import { defaultValues, fieldSpec, sameData, valuesOf } from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import { Button } from '@photo/ui/components/button';
import { PencilRulerIcon } from 'lucide-react';

import type { OwnPart } from '../../../shared/lib/own-parts';
import {
  middleLine,
  putWideLines,
  useWideWay,
  WIDE_LINES,
  WIDE_NAMES,
  wideLinesOf,
  without,
} from '../../../shared/model/line-tools';
import { BarChip } from '../../../shared/ui/glass';
import { LineList } from '../../../shared/ui/line-list';

/** What lens is undone: the lines drawn go with it. */
const LENS = ['correction', 'focal', 'scale'] as const;

/** A wide angle correction: the lens it undoes, and the lines to make straight, drawn on the picture that lens took. */
function WideAngle({ photo, step }: { photo: Photo; step: Step }) {
  const t = useT();
  const drawing = useHeldTool(photo.id) === WIDE_LINES;
  const way = useWideWay((s) => s.way);
  const tool = getTool(step.toolId);
  if (!tool) return null;
  const values = valuesOf(tool, step);
  const defaults = defaultValues(tool);
  const lines = wideLinesOf(photo);
  const set = (key: string, value: unknown) =>
    usePhotoStore
      .getState()
      .edit(photo.id, (now) =>
        setWideLens(now, step.id, { [key]: value as never }, now.source),
      );
  return (
    <div className="grid grid-cols-1 gap-3">
      <SettingRows>
        {LENS.map((key) => {
          const spec = fieldSpec(tool, key);
          if (!spec) return null;
          return (
            <ValueRow
              key={key}
              id={`own-${step.id}-${key}`}
              field={key}
              spec={spec}
              value={values[key]}
              changed={
                sameData(values[key], defaults[key]) ? undefined : 'value'
              }
              onChange={(value) => set(key, value)}
              onReset={() => set(key, defaults[key])}
            />
          );
        })}
      </SettingRows>
      <Button
        size="sm"
        variant="outline"
        aria-pressed={drawing}
        onClick={() => toggleTool(photo.id, WIDE_LINES)}
        className={cn(
          'h-8 justify-self-start px-2.5 text-xs pointer-coarse:h-11',
          'aria-pressed:bg-brand/20',
        )}
      >
        <PencilRulerIcon />
        {t('Draw lines')}
      </Button>
      {drawing ? (
        <>
          <p className="m-0 text-xs text-muted-foreground [overflow-wrap:anywhere]">
            {t(
              'Draw along what the lens bent, on the picture it took: a horizon, a wall.',
            )}
          </p>
          <div
            role="toolbar"
            aria-label={t('What a line becomes')}
            className="flex flex-wrap gap-1"
          >
            {WIDE_WAYS.map((each) => (
              <BarChip
                key={each}
                pressed={each === way}
                onClick={() => useWideWay.setState({ way: each })}
              >
                {t(WIDE_NAMES[each])}
              </BarChip>
            ))}
          </div>
        </>
      ) : null}
      {drawing || lines.length ? (
        <LineList
          names={lines.map(
            (line, index) => `${t(WIDE_NAMES[line.way])} ${index + 1}`,
          )}
          onRemove={(index) => putWideLines(photo.id, without(lines, index))}
          onAdd={() =>
            putWideLines(photo.id, [
              ...lines,
              { way, ...middleLine(way !== 'verticals') },
            ])
          }
        />
      ) : null}
    </div>
  );
}

export const wideAnglePart: OwnPart = {
  id: 'wide-angle',
  when: (step) => step.toolId === WIDE_ANGLE_TOOL,
  Part: WideAngle,
  omit: [...LENS, ...WIDE_WAYS],
};
