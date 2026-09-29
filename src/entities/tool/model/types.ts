import type { LucideIcon } from 'lucide-react';
import type { ComponentType } from 'react';

import type { ImageAsset } from '@/src/shared/lib/image';

export type ToolCategory = 'edit' | 'adjust' | 'combine' | 'convert' | 'info';

export const TOOL_CATEGORIES: { id: ToolCategory; label: string }[] = [
  { id: 'edit', label: 'Edit' },
  { id: 'adjust', label: 'Adjust' },
  { id: 'combine', label: 'Combine' },
  { id: 'convert', label: 'Convert' },
  { id: 'info', label: 'Info' },
];

export type ToolParams = Record<string, unknown>;

export type ToolRunContext<P extends ToolParams> = {
  /** The image coming into this step. */
  input: ImageAsset;
  params: P;
  /** Latest output of another photo, for tools that combine photos. */
  getPhotoOutput: (photoId: string) => ImageAsset | null;
};

/**
 * What a tool hands back. Return a canvas and the pipeline encodes it
 * (keeping the input format unless `type` is set), or return a finished blob.
 */
export type ToolOutput =
  | {
      canvas: HTMLCanvasElement | OffscreenCanvas;
      type?: string;
      quality?: number;
    }
  | { blob: Blob; width: number; height: number };

export type ToolSettingsProps<P extends ToolParams> = {
  params: P;
  onChange: (next: P) => void;
  input: ImageAsset;
  photoId: string;
};

/**
 * The contract every tool implements. A tool is a pure step: image + params in,
 * image out. Ordering, undo, recalculation and history are handled for it.
 */
export type ToolDefinition<P extends ToolParams = ToolParams> = {
  id: string;
  /** Route segment for the tool page: /tools/<slug>. */
  slug: string;
  name: string;
  /** One or two sentences, shown in help tips and on the tool page. */
  description: string;
  category: ToolCategory;
  icon: LucideIcon;
  defaults: P;
  /** Short text shown under the step name, e.g. "50% → 1200×800". */
  summarize: (params: P) => string;
  run: (context: ToolRunContext<P>) => Promise<ToolOutput>;
  Settings: ComponentType<ToolSettingsProps<P>>;
  /** Other photos this step reads, so it reruns when they change. */
  dependencies?: (params: P) => string[];
};

export type AnyTool = ToolDefinition<ToolParams>;

/** Keeps the params type inside the tool while the registry stores tools uniformly. */
export function defineTool<P extends ToolParams>(
  tool: ToolDefinition<P>,
): AnyTool {
  return tool as unknown as AnyTool;
}
