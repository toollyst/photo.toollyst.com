'use client';

import { cn, msg, useT } from '@photo/editor';
import {
  type GraphType,
  graphLayout,
  graphSheetText,
  parseGraphData,
} from '@photo/engine';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@photo/ui/components/tooltip';
import { useMemo } from 'react';

import { pathD } from '../../../shared/lib/path-svg';
import { type Graph, putGraphType } from '../model/sheet';

const NAMES: readonly { type: GraphType; name: string }[] = [
  { type: 'column', name: msg('Column') },
  { type: 'stacked-column', name: msg('Stacked column') },
  { type: 'bar', name: msg('Bar') },
  { type: 'stacked-bar', name: msg('Stacked bar') },
  { type: 'line', name: msg('Line') },
  { type: 'area', name: msg('Area') },
  { type: 'pie', name: msg('Pie') },
  { type: 'scatter', name: msg('Scatter') },
  { type: 'radar', name: msg('Radar') },
];

const TILE = { width: 44, height: 30 };
/** A tile has room for so many rows of a long sheet. */
const ROWS = 8;

const LOOK = {
  legend: 'none',
  labels: false,
  values: false,
  prefix: '',
  suffix: '',
  thousands: false,
  axis: { auto: true, min: 0, max: 0, divisions: 4 },
  grid: false,
  columnWidth: 90,
  clusterWidth: 84,
  lineWidth: 1.6,
  connect: true,
  sort: 'none',
  wedgeNames: false,
  fontPx: 1,
  textColor: '#000000',
  gridColor: '#000000',
  background: 'transparent',
  outline: 'transparent',
  outlineWidth: 0,
} as const;

/** What a graph draws of its first rows, without its axes and words. */
function pictureOf({ sheet, colors, type: now }: Graph, type: GraphType) {
  const rows = type === 'pie' && now !== 'pie' ? 1 : ROWS;
  const table = parseGraphData(
    graphSheetText({ ...sheet, rows: sheet.rows.slice(0, rows) }),
  );
  return graphLayout(
    table,
    { ...LOOK, type, markers: type === 'scatter', colors: colors.join(' ') },
    TILE,
  ).items.filter(({ role }) => role !== 'axis' && role !== 'grid');
}

/** The kinds of graph, each drawn of the numbers there are. */
export function TypeTiles({
  photoId,
  stepId,
  graph,
}: {
  photoId: string;
  stepId: string;
  graph: Graph;
}) {
  const t = useT();
  const pictures = useMemo(
    () => NAMES.map(({ type }) => pictureOf(graph, type)),
    [graph],
  );
  return (
    <div
      role="toolbar"
      aria-label={t('Graph type')}
      className="grid grid-cols-[repeat(auto-fill,minmax(3rem,1fr))] gap-1"
    >
      {NAMES.map(({ type, name }, at) => (
        <Tooltip key={type}>
          <TooltipTrigger
            render={
              <button
                type="button"
                data-graph-type={type}
                aria-label={t(name, undefined, 'graph')}
                aria-pressed={graph.type === type}
                onClick={() => putGraphType(photoId, stepId, type)}
                className={cn(
                  'grid h-10 place-items-center rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:h-11',
                  graph.type === type
                    ? 'bg-accent'
                    : 'hover:bg-accent/60 hover:opacity-100',
                )}
              />
            }
          >
            <svg
              aria-hidden="true"
              viewBox={`0 0 ${TILE.width} ${TILE.height}`}
              className="h-7.5 w-11"
            >
              {pictures[at].map(({ path, fill, stroke }, i) => (
                <path
                  // biome-ignore lint/suspicious/noArrayIndexKey: told by its place in the picture
                  key={i}
                  d={pathD(path)}
                  fill={fill ?? 'none'}
                  stroke={stroke?.color}
                  strokeWidth={stroke?.width}
                  strokeLinejoin="round"
                />
              ))}
            </svg>
          </TooltipTrigger>
          <TooltipContent>{t(name, undefined, 'graph')}</TooltipContent>
        </Tooltip>
      ))}
    </div>
  );
}
