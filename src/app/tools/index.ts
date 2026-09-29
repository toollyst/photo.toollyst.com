import type { AnyTool } from '@/src/entities/tool';

/**
 * Every tool in the app, in library order. To add one, build it as a feature
 * slice (features/tool-<slug>) with `defineTool` and list it here.
 */
export const tools: readonly AnyTool[] = [];
