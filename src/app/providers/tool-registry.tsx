'use client';

import { registerTools } from '@/src/entities/tool';

import { tools } from '../tools';

// Runs when the client bundle loads (and during prerendering), before any tool is looked up.
registerTools(tools);

export function ToolRegistry({ children }: { children: React.ReactNode }) {
  return children;
}
