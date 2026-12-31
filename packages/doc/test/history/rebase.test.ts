import { describe, expect, it } from 'vitest';

import { addGuides, type PhotoDocument, rebaseDraft } from '../../src';
import { after, EMPTY, layered } from '../fixtures';

/*
 * A draft (an agent's proposal) made on a document, brought onto that
 * document as it is now (RT-111): what the draft changed comes in, what
 * changed since stays, and a draft whose ground moved under what it
 * changed no longer stands.
 */

const guided = (photo: PhotoDocument, at: number) =>
  after(photo, addGuides(photo, [{ axis: 'x', at }]));

describe('rebaseDraft', () => {
  const base = EMPTY;
  const draft = layered(base, 'layer:adjust').photo;

  it('is the draft when nothing changed since', () => {
    expect(rebaseDraft(base, draft, base)).toEqual(draft);
  });

  it('keeps what changed since beside what the draft changed', () => {
    const now = guided(base, 40);
    const merged = rebaseDraft(base, draft, now);
    expect(merged?.steps).toEqual(draft.steps);
    expect(merged?.layout).toEqual(now.layout);
  });

  it('keeps an area and a selection the draft left as they were', () => {
    const now = {
      ...base,
      area: { op: 'replace', shapes: [] } as never,
    };
    const merged = rebaseDraft(base, guided(base, 10), now);
    expect(merged?.area).toEqual(now.area);
  });

  it('no longer stands when the layers or what the draft changed moved', () => {
    const layered2 = layered(base, 'layer:vignette').photo;
    expect(rebaseDraft(base, draft, layered2)).toBeNull();
    const agentGuide = guided(base, 10);
    expect(rebaseDraft(base, agentGuide, guided(base, 70))).toBeNull();
  });
});
