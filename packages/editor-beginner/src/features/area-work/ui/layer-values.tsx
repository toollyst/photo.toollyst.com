'use client';

import { SettingRows, ValueRow } from '@photo/editor';
import { type FormValues, getLayerSpec, layerSchema } from '@photo/engine';

/** All a layer has, how it mixes too. */
const schemaOf = (kind: string) => {
  const spec = getLayerSpec(kind);
  return spec ? layerSchema(spec) : {};
};

/** What a layer starts with, of some of its values. */
export const startOf = (kind: string, fields: readonly string[]): FormValues =>
  Object.fromEntries(
    fields.map((field) => [field, schemaOf(kind)[field]?.default]),
  );

/**
 * Values of a layer that isn't there yet, as its form will show them once
 * it is: the same names, controls and starts.
 */
export function LayerValues({
  kind,
  fields,
  value,
  onChange,
}: {
  kind: string;
  fields: readonly string[];
  value: FormValues;
  onChange: (value: FormValues) => void;
}) {
  const props = schemaOf(kind);
  return (
    <SettingRows>
      {fields.map((field) => {
        const spec = props[field];
        if (!spec) return null;
        const set = (next: unknown) => onChange({ ...value, [field]: next });
        return (
          <ValueRow
            key={field}
            id={`new-${kind}-${field}`}
            field={field}
            spec={spec}
            value={value[field]}
            changed={value[field] === spec.default ? undefined : 'value'}
            onChange={set}
            onReset={() => set(spec.default)}
          />
        );
      })}
    </SettingRows>
  );
}
