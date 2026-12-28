'use client';

import {
  defaultValues,
  type FormValues,
  fieldSpec,
  sameData,
} from '@photo/engine';
import { getTool, settingGroups } from '@photo/engine-tools';

import { SettingRows } from './setting-group';
import { ValueRow } from './setting-row';

const noReset = () => {};

/**
 * Values of a layer that is on no photo (a step of an action): those of
 * `keys`, else the ones that aren't as the layer starts, in the order its
 * form has them.
 */
export function ValuesForm({
  idPrefix,
  toolId,
  values,
  keys,
  onChange,
}: {
  idPrefix: string;
  toolId: string;
  values: Record<string, unknown>;
  keys?: readonly string[];
  onChange: (key: string, value: unknown) => void;
}) {
  const tool = getTool(toolId);
  if (!tool) return null;
  const props = { ...defaultValues(tool), ...values } as FormValues;
  const start = defaultValues(tool);
  const groups = settingGroups(toolId.replace('layer:', ''));
  const isIn = (key: string) =>
    keys ? keys.includes(key) : !sameData(props[key], start[key]);
  const all = groups.flatMap((group) =>
    group.keys.filter(isIn).map((key) => ({ key, group })),
  );
  // As it starts, all of it: what its own group has.
  const rows = all.length
    ? all
    : (groups[0]?.keys ?? []).map((key) => ({ key, group: groups[0] }));
  return (
    <div className="@container">
      <SettingRows>
        {rows.map(({ key }) => (
          <ValueRow
            key={key}
            id={`${idPrefix}-${key}`}
            field={key}
            spec={fieldSpec(tool, key)}
            value={props[key]}
            values={props}
            onChange={(value) => onChange(key, value)}
            onReset={noReset}
          />
        ))}
      </SettingRows>
    </div>
  );
}
