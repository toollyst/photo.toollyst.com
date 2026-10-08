'use client';

import {
  type AnyTool,
  boundKey,
  getLayerSpec,
  layerSchema,
  materialize,
  type ToolRequest,
} from '@photo/engine';
import { Button } from '@photo/ui/components/button';
import { toast } from '@photo/ui/components/toast';
import { ClipboardCopyIcon, FlaskConicalIcon } from 'lucide-react';
import { clipboard } from '../../../shared/platform';
import { toolSnippet } from '../lib/snippet';
import { PropControl } from './prop-control';

type LayerInspectorProps = {
  tool: AnyTool;
  request: ToolRequest;
  idPrefix: string;
  onEdit: (path: string, value: unknown) => void;
};

export async function copyToolSnippet(
  steps: { tool: AnyTool; request: ToolRequest }[],
) {
  try {
    await clipboard().writeText(toolSnippet(steps));
    toast.add({
      type: 'success',
      title: 'Tool code copied',
      description: 'Paste it into tools/<slug>/index.ts and add fields.',
    });
  } catch {
    toast.add({
      type: 'error',
      title: 'Couldn’t copy',
      description: 'The browser blocked clipboard access.',
    });
  }
}

/** Lab only: every prop of every layer the step renders, editable. */
export function LayerInspector({
  tool,
  request,
  idPrefix,
  onEdit,
}: LayerInspectorProps) {
  const layers = materialize(tool, request);
  return (
    <section
      aria-label="Layers (lab)"
      className="grid grid-cols-1 gap-4 border-t border-dashed px-4 py-4"
    >
      <header className="flex items-center gap-2">
        <FlaskConicalIcon className="size-4 text-warning" />
        <h3 className="flex-1 text-xs font-semibold tracking-[0.08em] text-muted-foreground uppercase">
          Layers · lab
        </h3>
        <Button
          type="button"
          variant="outline"
          size="xs"
          onClick={() => void copyToolSnippet([{ tool, request }])}
        >
          <ClipboardCopyIcon data-icon="inline-start" />
          Copy as tool
        </Button>
      </header>
      {layers.map((layer) => {
        const spec = getLayerSpec(layer.kind);
        if (!spec) return null;
        return (
          <div
            key={layer.id}
            className="grid grid-cols-1 gap-4 rounded-2xl border bg-background p-3"
          >
            <p className="flex items-baseline gap-2 text-sm font-medium">
              {spec.label}
              <code className="font-mono text-[11px] text-muted-foreground">
                {layer.id} · {spec.role}
              </code>
            </p>
            {Object.entries(layerSchema(spec)).map(([key, propSpec]) => {
              if (propSpec.visible && !propSpec.visible(layer.props)) {
                return null;
              }
              const path = `${layer.id}.${key}`;
              const bound = boundKey(tool, path) !== undefined;
              return (
                <PropControl
                  key={key}
                  id={`${idPrefix}-lab-${layer.id}-${key}`}
                  spec={propSpec}
                  value={layer.props[key]}
                  onChange={(value) => onEdit(path, value)}
                  values={layer.props}
                  badge={
                    bound ? (
                      <span className="rounded bg-brand/10 px-1 font-mono text-[10px] text-brand">
                        field
                      </span>
                    ) : null
                  }
                />
              );
            })}
          </div>
        );
      })}
    </section>
  );
}
