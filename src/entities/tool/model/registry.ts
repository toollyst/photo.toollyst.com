import type { AnyTool } from './types';

/*
 * Tools live in the features layer, which entities cannot import. The app layer
 * registers them once at startup (see src/app/tools).
 */
let tools: readonly AnyTool[] = [];

export function registerTools(list: readonly AnyTool[]): void {
  tools = list;
}

export const getTools = (): readonly AnyTool[] => tools;

export const getTool = (id: string): AnyTool | undefined =>
  tools.find((tool) => tool.id === id);
