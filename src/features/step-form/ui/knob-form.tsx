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
import { getTool } from '@photo/tools';

import { PropControl } from './prop-control';

export type KnobStep = { id: string; request: ToolRequest; knobs?: Knobs };

/**
 * Only the pinned settings of a recipe's steps, under the names beginners
 * see. `onChange` gets the step's place in the list and its new form.
 */
export function KnobForm({
  steps,
  onChange,
}: {
  steps: KnobStep[];
  onChange: (index: number, values: FormValues) => void;
}) {
  const controls = steps.flatMap(({ id, request, knobs }, index) => {
    const tool = getTool(request.toolId);
    if (!tool || !knobs) return [];
    const values = valuesOf(tool, request);
    const layers = materialize(tool, request);
    return Object.entries(knobs)
      .filter(
        ([key]) =>
          key in tool.fields && isFieldVisible(tool, key, values, layers),
      )
      .map(([key, knob]) => {
        const base = fieldSpec(tool, key);
        const field = tool.fields[key];
        const ends = base.type === 'number' ? knob.ends : undefined;
        return (
          <PropControl
            key={`${id}-${key}`}
            id={`knob-${id}-${key}`}
            spec={{ ...base, label: knob.label ?? base.label, hint: undefined }}
            value={isBound(field) ? readPath(layers, field.bind) : values[key]}
            onChange={(value) => onChange(index, { ...values, [key]: value })}
            footer={
              ends ? (
                <span
                  aria-hidden="true"
                  className="-mt-0.5 flex justify-between gap-3 text-[11px] whitespace-nowrap text-muted-foreground"
                >
                  <span>{ends[0]}</span>
                  <span>{ends[1]}</span>
                </span>
              ) : null
            }
          />
        );
      });
  });

  if (!controls.length) {
    return (
      <p className="text-sm text-muted-foreground">
        Nothing to adjust. It applies as it is.
      </p>
    );
  }
  return <div className="grid grid-cols-1 gap-5">{controls}</div>;
}
