'use client';

import type { ChangedValue } from '@photo/doc';
import { fieldSpec, type PropSpec, sameData } from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import { memo, useEffect, useRef } from 'react';

import { useT } from '../../../shared/i18n';
import { focusAfterEdit } from '../../../shared/lib/keyboard';
import { ColorPlaceContext } from '../../../shared/ui/color-picker';
import { changeSetting, resetSettings } from '../model/change';
import type { Without } from '../model/look-without';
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
 * A setting's control, a line on its left while it differs from what it
 * starts at, and then a button that puts it back.
 */
export function ValueRow({
  id,
  field,
  spec,
  short,
  value,
  values,
  changed,
  track,
  without,
  onChange,
  onReset,
}: {
  id: string;
  /** The value's name. */
  field: string;
  spec: PropSpec;
  /** Its name in its group. */
  short?: string;
  value: unknown;
  /** The values it draws with its own (`PropControl`). */
  values?: Record<string, unknown>;
  /** How it differs from what it starts at, when it does. */
  changed?: ChangedValue;
  /** A slider's band of color (`band-*`). */
  track?: string;
  /** What `onReset` puts back, to look at the photo without it while its name is held. */
  without?: Without;
  onChange: (value: unknown) => void;
  onReset: () => void;
}) {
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
  return (
    <PropControl
      ref={row}
      id={id}
      spec={spec}
      short={short}
      value={value}
      values={values}
      track={track}
      without={without}
      onNameTwice={changed && onReset}
      onChange={onChange}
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
                // The button goes: the keyboard stays with the setting. Not
                // under a finger, where it would bring the keyboard up.
                const control = firstControl(row.current, id);
                if (control && !window.matchMedia(FINGER).matches) {
                  focusAfterEdit(control);
                }
                onReset();
              }}
            />
          </>
        ) : null
      }
    />
  );
}

/** A touch screen's pointer. */
const FINGER = '(pointer: coarse)';

/**
 * One setting of a layer. Drawn again only when something of its own
 * changes, so a slider of a long form draws one row.
 */
export const SettingRow = memo(
  function SettingRow({
    id,
    photoId,
    stepId,
    toolId,
    field,
    ...shown
  }: SettingRowProps) {
    const tool = getTool(toolId);
    if (!tool) return null;
    return (
      <ColorPlaceContext value={{ stepId, at: field }}>
        <ValueRow
          id={id}
          field={field}
          spec={fieldSpec(tool, field)}
          {...shown}
          without={{
            photoId,
            reset: () => ({ stepId, what: { keys: [field] } }),
          }}
          onChange={(next) => changeSetting(photoId, stepId, field, next)}
          onReset={() => resetSettings(photoId, stepId, { keys: [field] })}
        />
      </ColorPlaceContext>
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
