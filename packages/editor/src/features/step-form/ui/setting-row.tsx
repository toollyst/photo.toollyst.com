'use client';

import type { ChangedValue } from '@photo/doc';
import { fieldSpec, sameData } from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import { memo, useEffect, useRef } from 'react';

import { useT } from '../../../shared/i18n';
import { focusAfterEdit } from '../../../shared/lib/keyboard';
import { changeSetting, resetSettings } from '../model/change';
import { PropControl } from './prop-control';
import { ResetButton } from './reset-button';

type SettingRowProps = {
  id: string;
  photoId: string;
  stepId: string;
  toolId: string;
  /** The setting: the tool's field. */
  field: string;
  /** Its name in its group. */
  short?: string;
  value: unknown;
  /** The values it draws with its own (`PropControl`). */
  values?: Record<string, unknown>;
  /** How it differs from the layer's default, when it does. */
  changed?: ChangedValue;
};

/** The first thing to use in a setting's control. */
const firstControl = (row: HTMLElement | null, id: string) => {
  const named = document.getElementById(id);
  return named?.matches('input, select, textarea, button')
    ? named
    : (row?.querySelector<HTMLElement>(
        `[id="${CSS.escape(id)}"] :is(input, select, button), :is(input, select, textarea)`,
      ) ?? null);
};

/**
 * One setting of a layer: its control, a line on its left while it differs
 * from the layer's default, and then a button that puts it back. Drawn
 * again only when something of its own changes, so a slider of a long form
 * draws one row.
 */
export const SettingRow = memo(
  function SettingRow({
    id,
    photoId,
    stepId,
    toolId,
    field,
    short,
    value,
    values,
    changed,
  }: SettingRowProps) {
    const t = useT();
    const row = useRef<HTMLDivElement>(null);
    const noteId = `${id}-changed`;
    // Every kind of control, the numbers of a box too: said where it is used.
    useEffect(() => {
      const control = firstControl(row.current, id);
      if (!changed || !control) return;
      control.setAttribute('aria-describedby', noteId);
      return () => control.removeAttribute('aria-describedby');
    });
    const tool = getTool(toolId);
    if (!tool) return null;
    const spec = fieldSpec(tool, field);
    return (
      <PropControl
        ref={row}
        id={id}
        spec={spec}
        short={short}
        value={value}
        values={values}
        onChange={(next) => changeSetting(photoId, stepId, field, next)}
        aside={
          changed ? (
            <>
              <span
                aria-hidden="true"
                data-changed={field}
                className="absolute inset-y-0.5 -left-2 row-start-1 row-end-2 w-0.5 rounded-full bg-brand"
              />
              <span id={noteId} className="sr-only">
                {t('Changed')}
              </span>
              <ResetButton
                label={
                  changed === 'turn'
                    ? t('Reset rotation')
                    : t(
                        'Reset {name}',
                        { name: t(spec.label).toLowerCase() },
                        'setting',
                      )
                }
                onClick={() => {
                  // The button goes: the keyboard stays with the setting.
                  const control = firstControl(row.current, id);
                  if (control) focusAfterEdit(control);
                  resetSettings(photoId, stepId, { keys: [field] });
                }}
              />
            </>
          ) : null
        }
      />
    );
  },
  (a, b) =>
    a.id === b.id &&
    a.photoId === b.photoId &&
    a.toolId === b.toolId &&
    a.short === b.short &&
    a.changed === b.changed &&
    sameData(a.value, b.value) &&
    sameData(a.values, b.values),
);
