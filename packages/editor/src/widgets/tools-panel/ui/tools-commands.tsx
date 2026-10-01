'use client';

import { type AnyTool, TOOL_CATEGORIES } from '@photo/engine';
import {
  type LayerChoice,
  layerMenu,
  layerPresets,
  listedTools,
  presets,
} from '@photo/engine-tools';
import { CommandGroup, CommandItem } from '@photo/ui/components/command';
import { toast } from '@photo/ui/components/toast';
import { BookmarkIcon } from 'lucide-react';
import { insertionIndex, usePhotoStore } from '../../../entities/photo';
import { addLayer, addLayerPreset } from '../../../features/add-layer';
import { applyPreset, usePresetStore } from '../../../features/presets';
import { useStarredStore } from '../../../features/starred';
import { showNewStep } from '../../../features/workspace-layout';
import type { RunCommand } from '../../../shared/panels';

/** Tools in the order of the Tools window, so starred ones line up with its Starred section. */
const toolsInPanelOrder = TOOL_CATEGORIES.flatMap((category) =>
  listedTools.filter((tool) => tool.category === category.id),
);

/** What the Tools window adds, in ⌘K: tools, elements, ready-made layers and recipes. Starred ones come first. */
export function ToolsCommands({ run }: { run: RunCommand }) {
  const photo = usePhotoStore((s) =>
    s.activeId ? s.photos[s.activeId] : undefined,
  );
  const userPresets = usePresetStore((s) => s.userPresets);
  const starredTools = useStarredStore((s) => s.tools);
  const starredPresets = useStarredStore((s) => s.presets);

  const addTool = (toolId: string) => {
    if (!photo) {
      toast.add({
        title: 'Open a photo first',
        description: 'Tools are added to the photo you have open.',
      });
      return;
    }
    showNewStep(
      usePhotoStore
        .getState()
        .insertStep(photo.id, toolId, insertionIndex(photo)),
    );
  };

  const addHandMade = (item: LayerChoice) => {
    if (!photo) {
      toast.add({
        title: 'Open a photo first',
        description: 'Layers are added to the photo you have open.',
      });
      return;
    }
    showNewStep(addLayer(photo, item));
  };

  const allPresets = [...userPresets, ...presets];
  // Starred ones show only in the Starred group, so a search never lists them twice.
  const starred = {
    tools: toolsInPanelOrder.filter((tool) => starredTools.includes(tool.id)),
    presets: allPresets.filter((preset) => starredPresets.includes(preset.id)),
  };
  const otherTools = listedTools.filter(
    (tool) => !starredTools.includes(tool.id),
  );
  const otherPresets = allPresets.filter(
    (preset) => !starredPresets.includes(preset.id),
  );

  const toolItem = (tool: AnyTool, keywords = '') => (
    <CommandItem
      key={tool.id}
      value={`${keywords}${tool.name} ${tool.category} ${tool.slug} ${tool.keywords?.join(' ') ?? ''}`}
      onSelect={run(() => addTool(tool.id))}
    >
      <tool.icon />
      {photo ? `Add ${tool.name}` : tool.name}
    </CommandItem>
  );

  const presetItem = (preset: (typeof allPresets)[number], keywords = '') => (
    <CommandItem
      key={preset.id}
      value={`${keywords}preset ${preset.name}`}
      onSelect={run(() => applyPreset(preset))}
    >
      {'icon' in preset ? <preset.icon /> : <BookmarkIcon />}
      {photo ? `Apply ${preset.name}` : preset.name}
    </CommandItem>
  );

  return (
    <>
      {starred.tools.length || starred.presets.length ? (
        <CommandGroup heading="Starred">
          {starred.tools.map((tool) => toolItem(tool, 'starred '))}
          {starred.presets.map((preset) => presetItem(preset, 'starred '))}
        </CommandGroup>
      ) : null}

      {otherTools.length ? (
        <CommandGroup heading="Tools">
          {otherTools.map((tool) => toolItem(tool))}
        </CommandGroup>
      ) : null}

      <CommandGroup heading="Elements">
        {layerMenu.flatMap((group, i) =>
          group.items.map((item) => (
            <CommandItem
              key={item.id}
              // Submenu names help ("shape", "effect"); the top group's doesn't.
              value={`${item.name} layer${i ? ` ${group.label}` : ''}`}
              onSelect={run(() => addHandMade(item))}
            >
              <item.icon />
              {photo ? `Add ${item.name} layer` : `${item.name} layer`}
            </CommandItem>
          )),
        )}
      </CommandGroup>

      <CommandGroup heading="Ready-made layers">
        {layerPresets.map((preset) => (
          <CommandItem
            key={preset.id}
            value={`${preset.name} ready-made layer`}
            onSelect={run(() => {
              if (!photo) {
                toast.add({
                  title: 'Open a photo first',
                  description: 'Layers are added to the photo you have open.',
                });
                return;
              }
              addLayerPreset(photo, preset);
            })}
          >
            <preset.icon />
            {photo ? `Add ${preset.name}` : preset.name}
          </CommandItem>
        ))}
      </CommandGroup>

      {otherPresets.length ? (
        <CommandGroup heading="Recipes">
          {otherPresets.map((preset) => presetItem(preset))}
        </CommandGroup>
      ) : null}
    </>
  );
}
