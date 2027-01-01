'use client';

import {
  type ColorStop,
  colorAt,
  type GradientStop,
  gradientStops,
} from '@photo/engine';
import { Button } from '@photo/ui/components/button';
import { IconButton, NumberInput } from '@photo/ui-fields';
import { PlusIcon, XIcon } from 'lucide-react';
import { useContext } from 'react';
import { useT } from '../../../shared/i18n';
import { ColorPlaceContext } from '../../../shared/ui/color-picker';
import { ColorControl } from './color-control';

/** A gradient as CSS, left to right: it mixes as the canvas does. */
const cssGradient = (stops: readonly GradientStop[]) =>
  `linear-gradient(to right, ${stops
    .map(
      (stop) =>
        `${stop.color === 'transparent' ? 'rgb(0 0 0 / 0)' : stop.color} ${(stop.at * 100).toFixed(1)}%`,
    )
    .join(', ')})`;

/** The middle of the widest gap between the stops and the ends, in %. */
function freePlace(stops: readonly ColorStop[]): number {
  const places = [0, ...stops.map((stop) => stop.at).sort((a, b) => a - b)];
  places.push(100);
  let best = { at: 50, gap: -1 };
  for (let i = 1; i < places.length; i++) {
    const gap = places[i] - places[i - 1];
    if (gap > best.gap) best = { at: (places[i] + places[i - 1]) / 2, gap };
  }
  return Math.round(best.at * 10) / 10;
}

/**
 * The colors a gradient passes through between its ends: a preview of the
 * whole gradient (with `ends`, the colors at its start and end), and a row
 * per color with its place along it. A new color goes in the widest gap,
 * in the color the gradient has there, so adding one changes nothing yet.
 */
export function StopsControl({
  id,
  value,
  ends,
  between,
  onChange,
}: {
  id: string;
  value: ColorStop[];
  ends?: readonly [string, string];
  /** How its colors are mixed (`Between`). */
  between?: string;
  onChange: (value: ColorStop[]) => void;
}) {
  const t = useT();
  const place = useContext(ColorPlaceContext);
  const [from, to] = ends ?? [
    value[0]?.color ?? 'transparent',
    value.at(-1)?.color ?? 'transparent',
  ];
  const stops = gradientStops(from, value, to, between);
  const set = (index: number, stop: ColorStop) =>
    onChange(value.map((each, i) => (i === index ? stop : each)));
  const add = () => {
    const at = freePlace(value);
    const there = colorAt(stops, at / 100);
    const stop = {
      at,
      color: there && there !== 'transparent' ? there : '#ffffff',
    };
    // In order of place, so the list reads along the gradient.
    const index = value.findIndex((each) => each.at > at);
    onChange(
      index < 0
        ? [...value, stop]
        : [...value.slice(0, index), stop, ...value.slice(index)],
    );
  };
  return (
    <div className="grid grid-cols-1 gap-2">
      {/* The field's label names the gradient itself, so every color and
          the Add button keep their own names. */}
      <output
        id={id}
        className="relative block h-6 overflow-hidden rounded-lg border bg-checkerboard"
      >
        <div
          className="absolute inset-0"
          style={{ backgroundImage: cssGradient(stops) }}
        />
        {value.map((stop, index) => (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: stops have no id; the list is theirs
            key={index}
            className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-background ring-1 ring-foreground/40"
            style={{ left: `${stop.at}%` }}
          />
        ))}
      </output>
      {value.length ? (
        <ul className="grid grid-cols-1 gap-1.5">
          {value.map((stop, index) => {
            const name = t('Color {number}', { number: index + 1 });
            return (
              <li
                // biome-ignore lint/suspicious/noArrayIndexKey: stops have no id; the list is theirs
                key={index}
                className="flex min-w-0 items-center gap-1.5"
              >
                <div className="min-w-0 flex-1">
                  <ColorPlaceContext
                    value={place && { ...place, at: `${place.at}.${index}` }}
                  >
                    <ColorControl
                      id={`${id}-${index}`}
                      spec={{ label: name }}
                      value={stop.color}
                      onChange={(color) => set(index, { at: stop.at, color })}
                    />
                  </ColorPlaceContext>
                </div>
                <NumberInput
                  label={t('Place of color {number}', { number: index + 1 })}
                  value={stop.at}
                  min={0}
                  max={100}
                  step={1}
                  unit="%"
                  onChange={(at) => set(index, { ...stop, at })}
                  className="w-20 shrink-0"
                />
                <IconButton
                  label={t('Remove color {number}', { number: index + 1 })}
                  icon={<XIcon />}
                  className="shrink-0"
                  onClick={() => onChange(value.filter((_, i) => i !== index))}
                />
              </li>
            );
          })}
        </ul>
      ) : null}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="justify-self-start"
        onClick={add}
      >
        <PlusIcon />
        {t('Add color')}
      </Button>
    </div>
  );
}
