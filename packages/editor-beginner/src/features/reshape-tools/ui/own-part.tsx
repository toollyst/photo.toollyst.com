'use client';

import type { Step } from '@photo/doc';
import { msg, type Photo, toolOf, useT } from '@photo/editor';
import { Button } from '@photo/ui/components/button';

import type { OwnPart } from '../../../shared/lib/own-parts';
import { pressTool } from '../../../shared/lib/photo-layers';
import { usePart } from '../model/people-parts';
import { BODIES, FACES, LIQUIFY, PINS, PLANES } from '../model/settings';

/** The tool a layer was made with, and what taking it up again is called. */
const MADE_WITH: Readonly<Record<string, { tool: string; name: string }>> = {
  'layer:liquify': { tool: LIQUIFY, name: msg('Go on with the brush') },
  'layer:face': { tool: FACES, name: msg('Go on with the face') },
  'layer:body': { tool: BODIES, name: msg('Go on with the body') },
  'layer:puppet': { tool: PINS, name: msg('Move its pins') },
  'layer:perspective-warp': { tool: PLANES, name: msg('Move its planes') },
};

/** The open eyes of another photo: picked again beside the face they are on. */
const EYES = { tool: FACES, name: msg('Pick another photo’s eyes') };

const madeWith = ({ toolId, values }: Step) =>
  toolId === 'layer:patch' && values.asset ? EYES : MADE_WITH[toolId];

/** A layer that moves the photo by hand shows the way back to its tool first. */
export const reshapePart: OwnPart = {
  id: 'reshape',
  when: (step) => !!madeWith(step),
  // Where they are and who they are: found, not set.
  omit: ['points', 'person'],
  Part: function ReshapePart({ photo, step }: { photo: Photo; step: Step }) {
    const t = useT();
    const { tool, name } = madeWith(step);
    const held = toolOf(tool);
    const Icon = held?.icon;
    return (
      <Button
        variant="outline"
        data-reshape-again={tool}
        onClick={() => {
          if (madeWith(step) === EYES) usePart.setState({ part: 'eyes' });
          pressTool(photo.id, tool);
        }}
        className="mt-1 h-9 w-full justify-start gap-2 rounded-lg px-2.5 text-(length:--text-ui) font-normal pointer-coarse:h-11"
      >
        {Icon ? <Icon className="size-4 text-muted-foreground" /> : null}
        {t(name)}
      </Button>
    );
  },
};
