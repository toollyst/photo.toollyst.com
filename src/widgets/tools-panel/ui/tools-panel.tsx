'use client';

import { type AnyTool, TOOL_CATEGORIES } from '@photo/engine';
import { labTools, listedTools } from '@photo/tools';
import { WrenchIcon } from 'lucide-react';
import {
  insertionIndex,
  type Photo,
  usePhotoStore,
} from '@/src/entities/photo';
import { endStepDrag, startStepDrag } from '@/src/features/edit-steps';
import { PresetList } from '@/src/features/presets';
import { useLabMode } from '@/src/shared/lib/lab';
import { Panel } from '@/src/shared/ui/panel';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/src/shared/ui/shadcn/empty';
import { toast } from '@/src/shared/ui/shadcn/toast';

type ToolsPanelProps = {
  className?: string;
  style?: React.CSSProperties;
  /** Called after a tool is added, e.g. to show its settings on phones. */
  onToolAdded?: () => void;
};

type ToolSectionProps = {
  label: string;
  items: readonly AnyTool[];
  photo: Photo | undefined;
  selectedTool: string | undefined;
  onAdd: (toolId: string) => void;
};

function ToolSection({
  label,
  items,
  photo,
  selectedTool,
  onAdd,
}: ToolSectionProps) {
  if (!items.length) return null;
  return (
    <section aria-label={label}>
      <h3 className="px-2 pt-2 pb-1 text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
        {label}
      </h3>
      <ul className="grid grid-cols-1 gap-0.5">
        {items.map((tool) => {
          const uses =
            photo?.steps.filter((step) => step.toolId === tool.id).length ?? 0;
          return (
            <li
              key={tool.id}
              draggable
              onDragStart={(event) =>
                startStepDrag(event, {
                  kind: 'tool',
                  toolId: tool.id,
                })
              }
              onDragEnd={endStepDrag}
            >
              <button
                type="button"
                title={
                  photo
                    ? `Add ${tool.name} after the selected step, or drag it into Steps`
                    : tool.description
                }
                aria-current={tool.id === selectedTool}
                onClick={() => onAdd(tool.id)}
                className="flex min-h-8 w-full cursor-grab items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-left text-sm transition-colors outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/40 aria-[current=true]:bg-brand/10 aria-[current=true]:font-semibold aria-[current=true]:text-brand"
              >
                <tool.icon className="size-4 shrink-0" />
                <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                  {tool.name}
                </span>
                {uses ? (
                  <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10.5px] text-muted-foreground">
                    ×{uses}
                  </span>
                ) : null}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** The tool library. Click adds after the selected step; drag places it anywhere in Steps. */
export function ToolsPanel({ className, style, onToolAdded }: ToolsPanelProps) {
  const photo = usePhotoStore((s) =>
    s.activeId ? s.photos[s.activeId] : undefined,
  );
  const lab = useLabMode();
  const selection = photo?.selection;
  const selectedTool =
    selection?.kind === 'step'
      ? photo?.steps.find((step) => step.id === selection.stepId)?.toolId
      : undefined;

  const add = (toolId: string) => {
    if (!photo) {
      toast.add({
        title: 'Open a photo first',
        description: 'Tools are added to the photo you have open.',
      });
      return;
    }
    usePhotoStore
      .getState()
      .insertStep(photo.id, toolId, insertionIndex(photo));
    onToolAdded?.();
  };

  return (
    <Panel
      title="Tools"
      meta={
        listedTools.length ? (
          <span className="font-mono text-xs text-muted-foreground">
            {listedTools.length}
          </span>
        ) : null
      }
      className={className}
      style={style}
    >
      {listedTools.length ? (
        <div className="grid grid-cols-1 gap-1">
          <PresetList onApplied={onToolAdded} />
          {TOOL_CATEGORIES.map((category) => (
            <ToolSection
              key={category.id}
              label={category.label}
              items={listedTools.filter(
                (tool) => tool.category === category.id,
              )}
              photo={photo}
              selectedTool={selectedTool}
              onAdd={add}
            />
          ))}
          {lab ? (
            <ToolSection
              label="Engine layers · lab"
              items={labTools}
              photo={photo}
              selectedTool={selectedTool}
              onAdd={add}
            />
          ) : null}
        </div>
      ) : (
        <Empty className="p-6">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <WrenchIcon />
            </EmptyMedia>
            <EmptyTitle>Tools are on the way</EmptyTitle>
            <EmptyDescription>
              New photo tools are added here regularly.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
    </Panel>
  );
}
