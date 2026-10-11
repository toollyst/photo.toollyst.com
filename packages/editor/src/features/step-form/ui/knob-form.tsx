'use client';

import {
  type FormValues,
  fieldSpec,
  isBound,
  isFieldVisible,
  type Knobs,
  materialize,
  readPath,
  type ToolRequest,
  valuesOf,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import { MoveIcon } from 'lucide-react';
import { useT } from '../../../shared/i18n';

import { KnobEnds } from './knob-ends';
import { FORM_GRID, PropControl } from './prop-control';

export type KnobStep = { id: string; request: ToolRequest; knobs?: Knobs };

/**
 * Only the pinned settings of a recipe's steps, under the names beginners
 * see. `onChange` gets the step's place in the list and the setting that
 * changed. `onPhoto` names a setting given by dragging on the photo instead:
 * it shows as a note, not as numbers.
 */
export function KnobForm({
  steps,
  onChange,
  onPhoto,
}: {
  steps: KnobStep[];
  onChange: (index: number, changes: FormValues) => void;
  onPhoto?: { stepId: string; key: string };
}) {
  const t = useT();
  const controls = steps.flatMap(({ id, request, knobs }, index) => {
    const tool = getTool(request.toolId);
    if (!tool || !knobs) return [];
    const values = valuesOf(tool, request);
    const layers = materialize(tool, request);
    return Object.entries(knobs)
      .filter(
        ([key]) =>
          key in tool.fields &&
          // Text in a fixed spot has a box to drag too, before it is placed.
          ((onPhoto?.stepId === id && onPhoto.key === key) ||
            isFieldVisible(tool, key, values, layers)),
      )
      .map(([key, knob]) => {
        const base = fieldSpec(tool, key);
        const field = tool.fields[key];
        const ends = base.type === 'number' ? knob.ends : undefined;
        if (onPhoto?.stepId === id && onPhoto.key === key) {
          return (
            <div key={`${id}-${key}`} className="col-span-2 grid gap-1.5">
              <span className="min-w-0 text-xs font-medium [overflow-wrap:anywhere]">
                {t(knob.label ?? base.label)}
              </span>
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <MoveIcon className="size-3.5 shrink-0" />
                {base.type === 'rect'
                  ? t('Drag the frame on the photo.')
                  : t('Drag the box on the photo.')}
              </p>
            </div>
          );
        }
        return (
          <PropControl
            key={`${id}-${key}`}
            id={`knob-${id}-${key}`}
            spec={{ ...base, label: knob.label ?? base.label, hint: undefined }}
            value={isBound(field) ? readPath(layers, field.bind) : values[key]}
            onChange={(value) => onChange(index, { [key]: value })}
            footer={ends ? <KnobEnds ends={ends} /> : null}
          />
        );
      });
  });

  if (!controls.length) {
    return (
      <p className="text-sm text-muted-foreground">
        {t('Nothing to adjust. It applies as it is.')}
      </p>
    );
  }
  // Two columns, names and controls; each control lines up in them.
  return <div className={FORM_GRID}>{controls}</div>;
}
