import { documentAssets } from './bake';
import type { PhotoDocument } from './document';
import { readDocument, type SavedDocument, savedDocument } from './version';

/*
 * How a photo was made, kept with a sample so people can watch it again and
 * make it their own: a request and the AI's steps, or the layers someone
 * added by hand. Each step keeps the document as it stood after it, so a
 * replay draws exactly that moment (later edits don't leak back). No pixels:
 * the photo and the assets stay where the project keeps them.
 */

/** One moment of the making. */
export type MakingStep = {
  /** What happened, in a few words ("Warm late-afternoon light"). */
  label: string;
  /** The tool an agent called for it, when an agent did. */
  tool?: string;
  /** What the AI said to the person at this step. */
  say?: string;
  /** The photo right after this step. */
  document: PhotoDocument;
};

export type Making = {
  by: 'ai' | 'hand';
  /** The person's request, for a photo made with AI. */
  asked?: string;
  steps: MakingStep[];
};

/** As a file keeps it: each moment's document with its version. */
export type SavedMaking = Omit<Making, 'steps'> & {
  steps: (Omit<MakingStep, 'document'> & { document: SavedDocument })[];
};

/** The longest texts kept, so a damaged or hostile file stays small. */
const MAX_TEXT = 400;
const MAX_STEPS = 200;

export const savedMaking = (making: Making): SavedMaking => ({
  ...making,
  steps: making.steps.map((step) => ({
    ...step,
    document: savedDocument(step.document),
  })),
});

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const text = (value: unknown) =>
  typeof value === 'string' && value.trim()
    ? value.trim().slice(0, MAX_TEXT)
    : undefined;

/**
 * Reads a kept making, each document migrated to this version. Returns null
 * for anything that isn't one: a sample without it still opens.
 */
export function readMaking(kept: unknown): Making | null {
  if (!isObject(kept) || (kept.by !== 'ai' && kept.by !== 'hand')) return null;
  if (!Array.isArray(kept.steps)) return null;
  const steps: MakingStep[] = [];
  for (const raw of kept.steps.slice(0, MAX_STEPS)) {
    if (!isObject(raw)) return null;
    const label = text(raw.label);
    if (!label) return null;
    let document: PhotoDocument;
    try {
      document = readDocument(raw.document);
    } catch {
      return null;
    }
    const tool = text(raw.tool);
    const say = text(raw.say);
    steps.push({
      label,
      ...(tool ? { tool } : {}),
      ...(say ? { say } : {}),
      document,
    });
  }
  const asked = kept.by === 'ai' ? text(kept.asked) : undefined;
  return { by: kept.by, ...(asked ? { asked } : {}), steps };
}

/** Every asset any moment draws, so a file packs what a replay needs. */
export const makingAssets = (making: Making): string[] => [
  ...new Set(making.steps.flatMap((step) => documentAssets(step.document))),
];
