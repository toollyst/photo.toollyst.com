'use client';

import { msg, useT } from '@photo/editor';
import { cn } from '@photo/ui/lib/utils';
import { IconButton } from '@photo/ui-fields';
import {
  BrushIcon,
  CircleIcon,
  EraserIcon,
  HandIcon,
  MinusIcon,
  MousePointer2Icon,
  PenToolIcon,
  SquareIcon,
  TypeIcon,
  ZoomInIcon,
} from 'lucide-react';

import { type CanvasTool, useCanvasTools } from '../model/tools';

const TOOLS: {
  tool: CanvasTool;
  label: string;
  shortcut: string;
  icon: React.ReactNode;
}[] = [
  {
    tool: 'move',
    label: msg('Move and select'),
    shortcut: 'V',
    icon: <MousePointer2Icon />,
  },
  {
    tool: 'text',
    label: msg('Text: click to place'),
    shortcut: 'T',
    icon: <TypeIcon />,
  },
  {
    tool: 'brush',
    label: msg('Brush: paint'),
    shortcut: 'B',
    icon: <BrushIcon />,
  },
  {
    tool: 'eraser',
    label: msg('Eraser: take paint away'),
    shortcut: 'E',
    icon: <EraserIcon />,
  },
  {
    tool: 'pen',
    label: msg('Pen: click for corners, drag for curves'),
    shortcut: 'P',
    icon: <PenToolIcon />,
  },
  {
    tool: 'rect',
    label: msg('Rectangle: drag to draw'),
    shortcut: 'U',
    icon: <SquareIcon />,
  },
  {
    tool: 'ellipse',
    label: msg('Ellipse: drag to draw'),
    shortcut: 'U',
    icon: <CircleIcon />,
  },
  {
    tool: 'line',
    label: msg('Line: drag to draw'),
    shortcut: 'U',
    icon: <MinusIcon />,
  },
  {
    tool: 'hand',
    label: msg('Hand: drag to move around'),
    shortcut: 'H',
    icon: <HandIcon />,
  },
  {
    tool: 'zoom',
    label: msg('Zoom: click to zoom in, ⌥-click out'),
    shortcut: 'Z',
    icon: <ZoomInIcon />,
  },
];

/** Photoshop's toolbar, down the side of the canvas: what a press on the photo does. */
export function ToolStrip({ className }: { className?: string }) {
  const t = useT();
  const tool = useCanvasTools((s) => s.tool);
  const setTool = useCanvasTools((s) => s.setTool);
  return (
    <div
      role="toolbar"
      aria-label={t('Canvas tools')}
      data-tour="canvas-tools"
      aria-orientation="vertical"
      className={cn('flex flex-col items-center gap-0.5', className)}
    >
      {TOOLS.map((item) => (
        <IconButton
          key={item.tool}
          label={t(item.label)}
          shortcut={item.shortcut}
          icon={item.icon}
          aria-pressed={tool === item.tool}
          className="aria-pressed:bg-brand/10 aria-pressed:text-brand"
          onClick={() => setTool(item.tool)}
        />
      ))}
    </div>
  );
}
