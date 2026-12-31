'use client';

import { useT } from '@photo/editor';
import { useId } from 'react';

import { SHAPE_KINDS } from '../../../shared/model/shape-kinds';
import { PaintColors } from '../../../shared/ui/color/paint-colors';
import { BarChip, BarTile } from '../../../shared/ui/glass';
import { LineWidth } from '../../../shared/ui/path-look';
import { ValueLine } from '../../../shared/ui/px-slider';
import { Says } from '../../../shared/ui/ways';
import { hasFill, hasRound, useShapes } from '../model/shape';

/** Which it draws, side by side. */
function Kinds({ className }: { className: string }) {
  const t = useT();
  const now = useShapes((s) => s.shape);
  return SHAPE_KINDS.map(({ shape, name, icon: Icon }) => (
    <BarTile
      key={shape}
      data-shape={shape}
      label={t(name)}
      pressed={shape === now}
      onClick={() => useShapes.setState({ shape })}
      icon={<Icon className="size-4" />}
      className={className}
    />
  ));
}

function Line({
  name,
  value,
  least,
  most,
  unit,
  onChange,
}: {
  name: string;
  value: number;
  least: number;
  most: number;
  unit?: string;
  onChange: (value: number) => void;
}) {
  const id = useId();
  return (
    <ValueLine
      id={id}
      name={name}
      value={value}
      unit={unit}
      least={least}
      most={most}
      toSlider={(at) => (at - least) / (most - least)}
      fromSlider={(at) => Math.round(least + at * (most - least))}
      onChange={onChange}
    />
  );
}

/** What each has of its own. */
function Own() {
  const t = useT();
  const { shape, sides, points, depth, round } = useShapes();
  return (
    <>
      {shape === 'polygon' ? (
        <Line
          name={t('Sides')}
          value={sides}
          least={3}
          most={24}
          onChange={(sides) => useShapes.setState({ sides })}
        />
      ) : null}
      {shape === 'star' ? (
        <>
          <Line
            name={t('Points')}
            value={points}
            least={3}
            most={24}
            onChange={(points) => useShapes.setState({ points })}
          />
          <Line
            name={t('Star depth')}
            value={depth}
            unit="%"
            least={0}
            most={100}
            onChange={(depth) => useShapes.setState({ depth })}
          />
        </>
      ) : null}
      {hasRound(shape) ? (
        <Line
          name={t('Round corners')}
          value={round}
          unit="%"
          least={0}
          most={50}
          onChange={(round) => useShapes.setState({ round })}
        />
      ) : null}
    </>
  );
}

/** What a drag draws, how it looks, and what is that one's own. */
export function ShapeOptions({ photoId }: { photoId: string }) {
  const t = useT();
  const { shape, filled } = useShapes();
  const line = !hasFill(shape);
  return (
    <div className="grid grid-cols-1 gap-3">
      <div
        role="toolbar"
        aria-label={t('What a drag draws')}
        className="grid grid-cols-7"
      >
        <Kinds className="w-full max-w-9 justify-self-center pointer-coarse:h-11 pointer-coarse:max-w-11" />
      </div>
      <Says>
        {line || shape === 'arrow'
          ? t('Drag from one end to the other. Hold ⇧ for an eighth of a turn.')
          : t(
              'Drag a box, or press for one as large as the last. Hold ⇧ for as wide as high, ⌥ from its middle.',
            )}
      </Says>
      <div className="flex flex-wrap items-center gap-y-1.5">
        <PaintColors photoId={photoId} label={t('Color of the shape')} />
      </div>
      {line ? null : (
        <div className="flex flex-wrap items-center gap-1">
          <BarChip
            pressed={filled}
            onClick={() => useShapes.setState({ filled: true })}
          >
            {t('Filled')}
          </BarChip>
          <BarChip
            pressed={!filled}
            onClick={() => useShapes.setState({ filled: false })}
          >
            {t('Line')}
          </BarChip>
        </div>
      )}
      <LineWidth photoId={photoId} off={!line && filled} />
      <Own />
    </div>
  );
}

/** The same in a phone's row, the numbers in the sheet. */
export function ShapeRow({ photoId }: { photoId: string }) {
  const t = useT();
  return (
    <>
      <Kinds className="shrink-0 pointer-coarse:size-11" />
      <PaintColors photoId={photoId} label={t('Color of the shape')} />
    </>
  );
}
