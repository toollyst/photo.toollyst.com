import { create } from 'zustand';

import type { XY } from '../../../shared/lib/drag-on-stage';
import type { PaintTool } from './settings';

/*
 * Where a tool copies from, put there by hand (⌥-click, or a finger after
 * its button): places of the photo, 0–1. Each tool has its own on each
 * photo, for this visit.
 */

export type Source = {
  /** Where it was put. */
  at: XY;
  /** How far from the brush it is, once something was painted from it. */
  by: XY | null;
};

type Sources = {
  put: Readonly<Record<string, Source | undefined>>;
  /** The next press puts it, on this photo with this tool. */
  asks: string | null;
};

const useSources = create<Sources>(() => ({ put: {}, asks: null }));

const keyOf = (photoId: string, tool: PaintTool) => `${photoId} ${tool}`;

export const useSource = (photoId: string, tool: PaintTool): Source | null =>
  useSources((s) => s.put[keyOf(photoId, tool)]) ?? null;

export const sourceNow = (photoId: string, tool: PaintTool): Source | null =>
  useSources.getState().put[keyOf(photoId, tool)] ?? null;

export const useAsksSource = (photoId: string, tool: PaintTool): boolean =>
  useSources((s) => s.asks === keyOf(photoId, tool));

export const asksSource = (photoId: string, tool: PaintTool): boolean =>
  useSources.getState().asks === keyOf(photoId, tool);

export const askSource = (photoId: string, tool: PaintTool | null) =>
  useSources.setState({ asks: tool && keyOf(photoId, tool) });

/** Puts the source there; null: a place is found by itself again. */
export const putSource = (photoId: string, tool: PaintTool, at: XY | null) =>
  useSources.setState(({ put }) => ({
    put: {
      ...put,
      [keyOf(photoId, tool)]: at ? { at, by: null } : undefined,
    },
    asks: null,
  }));

/** Where a brush at `at` copies from; `aligned`: as far away as the last stroke did. */
export const copiedFrom = (
  { at: put, by }: Source,
  at: XY,
  aligned: boolean,
): XY => (aligned && by ? { x: at.x + by.x, y: at.y + by.y } : put);

/** A stroke began at `at`: how far away it copies from is kept for the next. */
export const beganAt = (photoId: string, tool: PaintTool, at: XY, from: XY) =>
  useSources.setState(({ put }) => {
    const key = keyOf(photoId, tool);
    const now = put[key];
    if (!now) return {};
    return {
      put: {
        ...put,
        [key]: { ...now, by: { x: from.x - at.x, y: from.y - at.y } },
      },
    };
  });
