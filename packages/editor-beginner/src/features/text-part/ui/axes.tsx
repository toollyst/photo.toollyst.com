'use client';

import type { Step } from '@photo/doc';
import { msg, useT } from '@photo/editor';
import {
  changeVariations,
  type FontAxes,
  parseVariations,
  variationsText,
} from '@photo/engine';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@photo/ui/components/select';

import { putStyle, shownStyle } from '../../../shared/model/tools/letters';
import type { Typing } from '../../../shared/model/tools/typing';
import { ValueLine } from '../../../shared/ui/px-slider';

/** Names the registered axes are known by; a font's own say what they are. */
const KNOWN: Readonly<Record<string, string>> = {
  wght: msg('Weight'),
  wdth: msg('Width'),
  slnt: msg('Slant'),
  ital: msg('Italic'),
  opsz: msg('Optical size'),
};

/** A variable font's named shapes, and an axis a line. */
export function Axes({
  photoId,
  step,
  typing,
  font,
}: {
  photoId: string;
  step: Step;
  typing: Typing | null;
  font: FontAxes;
}) {
  const t = useT();
  const shown = shownStyle(step, typing, 'variations');
  const now = parseVariations(shown.value);
  const at = (tag: string, base: number) => now[tag] ?? base;
  const instance = font.instances.find(({ axes }) =>
    font.axes.every(
      (axis) =>
        Math.abs(
          at(axis.tag, axis.default) - (axes[axis.tag] ?? axis.default),
        ) < 0.01,
    ),
  );
  return (
    <div className="grid grid-cols-1 gap-1" data-font-axes>
      {font.instances.length ? (
        <Select
          value={instance?.name ?? ''}
          onValueChange={(name) => {
            const found = font.instances.find((each) => each.name === name);
            if (found) {
              putStyle(photoId, step.id, {
                variations: variationsText(found.axes) || null,
              });
            }
          }}
        >
          <SelectTrigger
            size="sm"
            aria-label={t('Shape of the font')}
            className="w-full"
          >
            <SelectValue>
              {() =>
                shown.mixed ? t('Several') : (instance?.name ?? t('Your own'))
              }
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {font.instances.map(({ name }) => (
              <SelectItem key={name} value={name}>
                {name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : null}
      {font.axes.map((axis) => {
        const span = axis.max - axis.min || 1;
        const known = KNOWN[axis.tag];
        return (
          <ValueLine
            key={axis.tag}
            id={`axis-${axis.tag}`}
            name={known ? t(known) : axis.name || axis.tag}
            value={Math.round(at(axis.tag, axis.default) * 10) / 10}
            least={axis.min}
            most={axis.max}
            toSlider={(value) => (value - axis.min) / span}
            fromSlider={(place) =>
              Math.round((axis.min + place * span) * 10) / 10
            }
            onChange={(value) =>
              putStyle(
                photoId,
                step.id,
                {
                  variations:
                    variationsText(
                      changeVariations(now, { [axis.tag]: value }),
                    ) || null,
                },
                true,
              )
            }
          />
        );
      })}
    </div>
  );
}
