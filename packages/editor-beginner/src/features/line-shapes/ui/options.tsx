'use client';

import { msg, useT } from '@photo/editor';
import { Switch } from '@photo/ui/components/switch';
import { useId } from 'react';

import { PaintColors } from '../../../shared/ui/color/paint-colors';
import { LineWidth, LookChips } from '../../../shared/ui/path-look';
import { ValueLine } from '../../../shared/ui/px-slider';
import { Says, Ways } from '../../../shared/ui/ways';
import { LINE_SHAPE_WAYS, setLineShape, useLineShapes } from '../model/ways';

const ShapeWays = () => (
  <Ways
    ways={LINE_SHAPE_WAYS}
    now={useLineShapes((s) => s.way)}
    onPick={(way) => useLineShapes.setState({ way })}
  />
);

/** A whole number between two. */
function Count({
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
  const t = useT();
  const id = useId();
  return (
    <ValueLine
      id={id}
      name={t(name)}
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

function On({
  name,
  on,
  onChange,
}: {
  name: string;
  on: boolean;
  onChange: (on: boolean) => void;
}) {
  const t = useT();
  const id = useId();
  return (
    <div className="flex min-h-9 items-center gap-2 pointer-coarse:min-h-11">
      <label
        htmlFor={id}
        className="flex-1 text-(length:--text-ui) whitespace-nowrap"
      >
        {t(name)}
      </label>
      <Switch id={id} checked={on} onCheckedChange={onChange} />
    </div>
  );
}

/** What each has of its own. */
function Own() {
  const { way, arc, spiral, grid, polar } = useLineShapes();
  if (way === 'arc') {
    return (
      <>
        <Count
          name={msg('How bent')}
          value={arc.slope}
          least={-100}
          most={100}
          onChange={(slope) => setLineShape('arc', { slope })}
        />
        <On
          name={msg('Closed, as a slice')}
          on={arc.closed}
          onChange={(closed) => setLineShape('arc', { closed })}
        />
        <On
          name={msg('Bend the other way')}
          on={arc.alongY}
          onChange={(alongY) => setLineShape('arc', { alongY })}
        />
      </>
    );
  }
  if (way === 'spiral') {
    return (
      <>
        <Count
          name={msg('Quarter turns')}
          value={spiral.segments}
          least={2}
          most={60}
          onChange={(segments) => setLineShape('spiral', { segments })}
        />
        <Count
          name={msg('Tightness')}
          value={spiral.decay}
          unit="%"
          least={50}
          most={99}
          onChange={(decay) => setLineShape('spiral', { decay })}
        />
        <On
          name={msg('Clockwise')}
          on={spiral.clockwise}
          onChange={(clockwise) => setLineShape('spiral', { clockwise })}
        />
      </>
    );
  }
  if (way === 'grid') {
    return (
      <>
        <Count
          name={msg('Lines across')}
          value={grid.rows}
          least={0}
          most={50}
          onChange={(rows) => setLineShape('grid', { rows })}
        />
        <Count
          name={msg('Lines down')}
          value={grid.columns}
          least={0}
          most={50}
          onChange={(columns) => setLineShape('grid', { columns })}
        />
        <Count
          name={msg('Closer at the top')}
          value={grid.rowSkew}
          least={-100}
          most={100}
          onChange={(rowSkew) => setLineShape('grid', { rowSkew })}
        />
        <Count
          name={msg('Closer at the left')}
          value={grid.columnSkew}
          least={-100}
          most={100}
          onChange={(columnSkew) => setLineShape('grid', { columnSkew })}
        />
      </>
    );
  }
  return (
    <>
      <Count
        name={msg('Rings')}
        value={polar.rings}
        least={0}
        most={50}
        onChange={(rings) => setLineShape('polar', { rings })}
      />
      <Count
        name={msg('Spokes')}
        value={polar.spokes}
        least={0}
        most={72}
        onChange={(spokes) => setLineShape('polar', { spokes })}
      />
      <Count
        name={msg('Closer in the middle')}
        value={polar.ringSkew}
        least={-100}
        most={100}
        onChange={(ringSkew) => setLineShape('polar', { ringSkew })}
      />
    </>
  );
}

/** What a drag draws, how it looks, and what is that one's own. */
export function LineShapeOptions({ photoId }: { photoId: string }) {
  const t = useT();
  const way = useLineShapes((s) => s.way);
  const says = LINE_SHAPE_WAYS.find((each) => each.way === way)?.says ?? '';
  return (
    <div className="grid grid-cols-1 gap-3">
      <div
        role="toolbar"
        aria-label={t('What a drag draws')}
        className="flex flex-wrap gap-1"
      >
        <ShapeWays />
      </div>
      <Says>{t(says)}</Says>
      <div className="flex flex-wrap items-center gap-y-1.5">
        <PaintColors photoId={photoId} label={t('Line color')} />
      </div>
      <div className="flex flex-wrap items-center gap-1">
        <LookChips />
      </div>
      <LineWidth photoId={photoId} />
      <Own />
    </div>
  );
}

/** The same in a phone's row, the numbers in the sheet. */
export function LineShapeRow({ photoId }: { photoId: string }) {
  const t = useT();
  return (
    <>
      <ShapeWays />
      <PaintColors photoId={photoId} label={t('Line color')} />
    </>
  );
}
