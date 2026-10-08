import { create } from 'zustand';

/** What a press on the canvas does, as in Photoshop's toolbar. */
export type CanvasTool =
  | 'move'
  | 'text'
  | 'brush'
  | 'eraser'
  | 'pen'
  | 'rect'
  | 'ellipse'
  | 'line'
  /** Drags the picture when zoomed in. */
  | 'hand'
  /** Click zooms in, Alt-click out, a drag sideways zooms smoothly. */
  | 'zoom';

export const SHAPE_TOOLS = ['rect', 'ellipse', 'line'] as const;
export type ShapeTool = (typeof SHAPE_TOOLS)[number];

export const isShapeTool = (tool: CanvasTool): tool is ShapeTool =>
  (SHAPE_TOOLS as readonly string[]).includes(tool);

/** Brush size in % of the photo's short side. */
export const BRUSH_SIZES = { min: 0.3, max: 30 } as const;

type ToolsState = {
  tool: CanvasTool;
  /** The last shape tool picked, for the shape button. */
  shape: ShapeTool;
  color: string;
  size: number;
  /** 0–100: hard to soft edge. */
  soft: number;
  /** Fill of new rectangles and ellipses; the stroke of lines. */
  shapeColor: string;
  /** Space is held: the hand, for as long as it is. */
  spaceHand: boolean;
  setTool: (tool: CanvasTool) => void;
  setSpaceHand: (held: boolean) => void;
  set: (
    values: Partial<Pick<ToolsState, 'color' | 'size' | 'soft' | 'shapeColor'>>,
  ) => void;
};

export const useCanvasTools = create<ToolsState>((set) => ({
  tool: 'move',
  shape: 'rect',
  color: '#ef4444',
  size: 2,
  soft: 0,
  shapeColor: '#ffffff',
  spaceHand: false,
  setSpaceHand: (held) => set({ spaceHand: held }),
  setTool: (tool) =>
    set((state) => ({
      tool,
      shape: isShapeTool(tool) ? tool : state.shape,
    })),
  set: (values) => set(values),
}));
