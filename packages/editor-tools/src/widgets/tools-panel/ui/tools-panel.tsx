'use client';

import {
  addLayer,
  addLayerPreset,
  endStepDrag,
  insertionIndex,
  Panel,
  type Photo,
  PresetList,
  showNewStep,
  startStepDrag,
  useLabMode,
  usePhotoStore,
  usePresetStore,
  useT,
} from '@photo/editor';
import { type AnyTool, TOOL_CATEGORIES } from '@photo/engine';
import {
  type LayerChoice,
  type LayerPreset,
  labTools,
  layerMenu,
  layerPresets,
  listedTools,
  presets,
} from '@photo/engine-tools';
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@photo/ui/components/tabs';
import { toast } from '@photo/ui/components/toast';
import { cn } from '@photo/ui/lib/utils';
import { useEffect, useState } from 'react';
import { StarButton, useStarredStore } from '../../../features/starred';

type ToolsPanelProps = {
  className?: string;
  style?: React.CSSProperties;
};

type ToolSectionProps = {
  label: string;
  items: readonly AnyTool[];
  photo: Photo | undefined;
  selectedTool: string | undefined;
  onAdd: (toolId: string) => void;
  /** Rows carry a star that pins the tool to the top. */
  starrable?: boolean;
  /** The Starred section: it and each row stay hidden until CSS shows the starred ones (see features/starred). */
  starredOnly?: boolean;
};

function ToolSection({
  label,
  items,
  photo,
  selectedTool,
  onAdd,
  starrable,
  starredOnly,
}: ToolSectionProps) {
  const t = useT();
  if (!items.length) return null;
  return (
    <section
      aria-label={label}
      data-starred-section={starredOnly || undefined}
      className={cn(starredOnly && 'hidden')}
    >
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
              data-starred-row={starredOnly ? tool.id : undefined}
              data-current={tool.id === selectedTool || undefined}
              className={cn(
                'group/row flex items-center rounded-xl transition-colors hover:bg-muted data-current:bg-brand/10 data-current:text-brand',
                starredOnly && 'hidden',
              )}
            >
              <button
                type="button"
                title={
                  photo
                    ? t(
                        'Add {name} above the selected layer, or drag it into Layers',
                        { name: t(tool.name) },
                      )
                    : t(tool.description)
                }
                aria-current={tool.id === selectedTool}
                onClick={() => onAdd(tool.id)}
                className="flex min-h-8 min-w-0 flex-1 cursor-grab items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
              >
                <tool.icon className="size-4 shrink-0" />
                <span className="min-w-0 flex-1 whitespace-nowrap">
                  {t(tool.name)}
                </span>
                {uses ? (
                  <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10.5px] text-muted-foreground">
                    ×{uses}
                  </span>
                ) : null}
              </button>
              {starrable ? (
                <StarButton kind="tools" id={tool.id} name={tool.name} />
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** One group of the Elements tab: things to put on a layer, click or drag. */
function LayerSection({
  label,
  items,
  photo,
  onAdd,
}: {
  label: string;
  items: readonly LayerChoice[];
  photo: Photo | undefined;
  onAdd: (item: LayerChoice) => void;
}) {
  const t = useT();
  // English says the name inside the sentence, in lower case.
  const inSentence = (name: string) => {
    const said = t(name);
    return said === name ? said.toLowerCase() : said;
  };
  return (
    <section aria-label={label}>
      <h3 className="px-2 pt-2 pb-1 text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
        {label}
      </h3>
      <ul className="grid grid-cols-1 gap-0.5">
        {items.map((item) => (
          <li
            key={item.id}
            draggable
            onDragStart={(event) =>
              startStepDrag(event, {
                kind: 'tool',
                toolId: item.toolId,
                values: item.values,
              })
            }
            onDragEnd={endStepDrag}
            className="flex items-center rounded-xl transition-colors hover:bg-muted"
          >
            <button
              type="button"
              title={
                photo
                  ? t(
                      'Add a {name} layer above the selected one, or drag it into Layers',
                      { name: inSentence(item.name) },
                    )
                  : undefined
              }
              onClick={() => onAdd(item)}
              className="flex min-h-8 min-w-0 flex-1 cursor-grab items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
            >
              <item.icon className="size-4 shrink-0" />
              <span className="min-w-0 flex-1 whitespace-nowrap">
                {t(item.label)}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

const layerCount =
  layerPresets.length +
  layerMenu.reduce((sum, group) => sum + group.items.length, 0);

/** Ready-made layers: one click puts a whole set-up layer on the photo. */
function ReadyMadeSection({
  photo,
  onAdd,
}: {
  photo: Photo | undefined;
  onAdd: (preset: LayerPreset) => void;
}) {
  const t = useT();
  return (
    <section aria-label={t('Ready-made')} className="grid grid-cols-1 gap-0.5">
      <h3 className="px-2.5 pt-2 pb-1 text-[11px] font-semibold tracking-[0.08em] whitespace-nowrap text-muted-foreground uppercase">
        {t('Ready-made')}
      </h3>
      <ul className="grid grid-cols-1 gap-0.5">
        {layerPresets.map((preset) => (
          <li
            key={preset.id}
            className="rounded-xl transition-colors hover:bg-muted"
          >
            <button
              type="button"
              title={photo ? t(preset.description) : undefined}
              onClick={() => onAdd(preset)}
              className="flex min-h-8 w-full min-w-0 items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
            >
              <preset.icon className="size-4 shrink-0" />
              <span className="min-w-0 flex-1 whitespace-nowrap">
                {t(preset.name)}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

type Tab = 'tools' | 'layers' | 'presets';

/** Square tabs in the style of the window titles: no fill, a line under the active one. */
const tabClass =
  'h-full flex-none gap-1.5 rounded-none px-2 text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase hover:text-foreground data-active:text-foreground after:bg-brand group-data-horizontal/tabs:after:bottom-0';

const countClass =
  'font-mono text-[10.5px] font-normal tracking-normal text-muted-foreground normal-case';

/** Tools, layers and presets, as three tabs. Click adds after the selected step; drag places a tool or layer anywhere in Steps. */
export function ToolsPanel({ className, style }: ToolsPanelProps) {
  const t = useT();
  const photo = usePhotoStore((s) =>
    s.activeId ? s.photos[s.activeId] : undefined,
  );
  const lab = useLabMode();
  // Always opens on Tools, so the first paint never changes after load.
  const [tab, setTab] = useState<Tab>('tools');
  const userPresets = usePresetStore((s) => s.userPresets);
  const starredPresets = useStarredStore((s) => s.presets);
  useEffect(() => useStarredStore.getState().load(), []);
  const presetCount = presets.length + userPresets.length;
  const selection = photo?.selection;
  const selectedTool =
    selection?.kind === 'step'
      ? photo?.steps.find((step) => step.id === selection.stepId)?.toolId
      : undefined;

  const add = (toolId: string) => {
    if (!photo) {
      toast.add({
        title: t('Open a photo first'),
        description: t('Tools are added to the photo you have open.'),
      });
      return;
    }
    usePhotoStore
      .getState()
      .insertStep(photo.id, toolId, insertionIndex(photo));
    // Phones go to where the new layer is edited.
    showNewStep();
  };

  const addHandMade = (item: LayerChoice) => {
    if (!photo) {
      toast.add({
        title: t('Open a photo first'),
        description: t('Layers are added to the photo you have open.'),
      });
      return;
    }
    addLayer(photo, item);
    showNewStep();
  };

  return (
    // `contents`: the Panel stays the item in the workspace layout.
    <Tabs
      value={tab}
      onValueChange={(value) => setTab(value as Tab)}
      className="contents"
    >
      <Panel
        aria-label={t('Tools')}
        title={<span className="sr-only">{t('Tools')}</span>}
        meta={
          <TabsList
            variant="line"
            className="-ml-2 h-10 gap-0 rounded-none p-0"
          >
            <TabsTrigger value="tools" className={tabClass}>
              {t('Tools')}
              <span className={countClass}>{listedTools.length}</span>
            </TabsTrigger>
            <TabsTrigger value="layers" className={tabClass}>
              {t('Elements')}
              <span className={countClass}>{layerCount}</span>
            </TabsTrigger>
            <TabsTrigger value="presets" className={tabClass}>
              {t('Recipes')}
              <span className={countClass}>{presetCount}</span>
            </TabsTrigger>
          </TabsList>
        }
        className={className}
        style={style}
      >
        <TabsContent
          value="tools"
          className="grid grid-cols-1 content-start gap-1"
        >
          {/* Every tool, in panel order; only the starred rows show. */}
          <ToolSection
            label={t('Starred')}
            items={TOOL_CATEGORIES.flatMap((category) =>
              listedTools.filter((tool) => tool.category === category.id),
            )}
            photo={photo}
            selectedTool={selectedTool}
            onAdd={add}
            starrable
            starredOnly
          />
          {TOOL_CATEGORIES.map((category) => (
            <ToolSection
              key={category.id}
              label={t(category.label)}
              items={listedTools.filter(
                (tool) => tool.category === category.id,
              )}
              photo={photo}
              selectedTool={selectedTool}
              onAdd={add}
              starrable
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
        </TabsContent>
        <TabsContent
          value="layers"
          className="grid grid-cols-1 content-start gap-1"
        >
          <p className="px-2 pt-2 text-xs text-muted-foreground">
            {t(
              'A layer holds text, shapes and images. Start from a ready-made one, or add things one by one.',
            )}
          </p>
          <ReadyMadeSection
            photo={photo}
            onAdd={(preset) => {
              if (!photo) {
                toast.add({
                  title: t('Open a photo first'),
                  description: t(
                    'Layers are added to the photo you have open.',
                  ),
                });
                return;
              }
              addLayerPreset(photo, preset);
              showNewStep();
            }}
          />
          {layerMenu.map((group) => (
            <LayerSection
              key={group.label}
              label={t(group.label)}
              items={group.items}
              photo={photo}
              onAdd={addHandMade}
            />
          ))}
        </TabsContent>
        <TabsContent
          value="presets"
          className="grid grid-cols-1 content-start gap-2"
        >
          <p className="px-2 pt-2 text-xs text-muted-foreground">
            {t(
              'A recipe adds several layers at once. Save your own from the Layers window.',
            )}
          </p>
          <PresetList
            onApplied={() => showNewStep()}
            pinned={starredPresets}
            action={(row) => (
              <StarButton kind="presets" id={row.id} name={row.name} />
            )}
          />
        </TabsContent>
      </Panel>
    </Tabs>
  );
}
