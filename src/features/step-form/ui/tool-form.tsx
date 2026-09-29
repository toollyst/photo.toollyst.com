'use client';

import {
  type AnyTool,
  type FormValues,
  fieldSpec,
  isBound,
  isFieldVisible,
  materialize,
  readPath,
  type ToolRequest,
  valuesOf,
} from '@photo/engine';

import { PropControl } from './prop-control';

type ToolFormProps = {
  tool: AnyTool;
  request: ToolRequest;
  /** Unique per step, so control ids don't clash. */
  idPrefix: string;
  onChange: (values: FormValues) => void;
};

/** The tool's request form: only the fields the tool exposes, with controls from the engine. */
export function ToolForm({ tool, request, idPrefix, onChange }: ToolFormProps) {
  const values = valuesOf(tool, request);
  const layers = materialize(tool, request);
  const keys = Object.keys(tool.fields).filter((key) =>
    isFieldVisible(tool, key, values, layers),
  );

  if (!keys.length) {
    return (
      <p className="text-sm text-muted-foreground">
        This tool has nothing to set. It applies as it is.
      </p>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-5">
      {keys.map((key) => {
        const field = tool.fields[key];
        return (
          <PropControl
            key={key}
            id={`${idPrefix}-${key}`}
            spec={fieldSpec(tool, key)}
            value={isBound(field) ? readPath(layers, field.bind) : values[key]}
            onChange={(value) => onChange({ ...values, [key]: value })}
          />
        );
      })}
    </div>
  );
}
