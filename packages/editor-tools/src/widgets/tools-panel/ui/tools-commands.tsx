'use client';

import {
  addLayer,
  addLayerPreset,
  applyPreset,
  insertionIndex,
  msg,
  type RunCommand,
  showNewStep,
  usePhotoStore,
  usePresetStore,
  useT,
} from '@photo/editor';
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
import { useStarredStore } from '../../../features/starred';

/** Tools in the order of the Tools window, so starred ones line up with its Starred section. */
const toolsInPanelOrder = TOOL_CATEGORIES.flatMap((category) =>
  listedTools.filter((tool) => tool.category === category.id),
);

/** What the Tools window adds, in ⌘K: tools, elements, ready-made layers and recipes. Starred ones come first. */
export function ToolsCommands({ run }: { run: RunCommand }) {
  const t = useT();
  const photo = usePhotoStore((s) =>
    s.activeId ? s.photos[s.activeId] : undefined,
  );
  const userPresets = usePresetStore((s) => s.userPresets);
  const starredTools = useStarredStore((s) => s.tools);
  const starredPresets = useStarredStore((s) => s.presets);

  const addTool = (toolId: string) => {
    if (!photo) {
      toast.add({
        title: t('Open a photo first'),
        description: t('Tools are added to the photo you have open.'),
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
        title: t('Open a photo first'),
        description: t('Layers are added to the photo you have open.'),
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

  // What is searched: the English as it was, and the reader's words next to
  // it when they differ, so "resize" finds a tool in any language.
  const both = (text: string) => {
    const said = t(text);
    return said === text ? text : `${text} ${said}`;
  };
  const starredWords = `${both(msg('starred'))} `;

  const toolItem = (tool: AnyTool, keywords = '') => (
    <CommandItem
      key={tool.id}
      value={`${keywords}${both(tool.name)} ${tool.category} ${tool.slug} ${tool.keywords?.join(' ') ?? ''}`}
      onSelect={run(() => addTool(tool.id))}
    >
      <tool.icon />
      {photo ? t('Add {name}', { name: t(tool.name) }) : t(tool.name)}
    </CommandItem>
  );

  const presetItem = (preset: (typeof allPresets)[number], keywords = '') => (
    <CommandItem
      key={preset.id}
      value={`${keywords}${both(msg('preset'))} ${both(preset.name)}`}
      onSelect={run(() => applyPreset(preset))}
    >
      {'icon' in preset ? <preset.icon /> : <BookmarkIcon />}
      {photo ? t('Apply {name}', { name: t(preset.name) }) : t(preset.name)}
    </CommandItem>
  );

  return (
    <>
      {starred.tools.length || starred.presets.length ? (
        <CommandGroup heading={t('Starred')}>
          {starred.tools.map((tool) => toolItem(tool, starredWords))}
          {starred.presets.map((preset) => presetItem(preset, starredWords))}
        </CommandGroup>
      ) : null}

      {otherTools.length ? (
        <CommandGroup heading={t('Tools')}>
          {otherTools.map((tool) => toolItem(tool))}
        </CommandGroup>
      ) : null}

      <CommandGroup heading={t('Elements')}>
        {layerMenu.flatMap((group, i) =>
          group.items.map((item) => (
            <CommandItem
              key={item.id}
              // Submenu names help ("shape", "effect"); the top group's doesn't.
              value={`${both(item.name)} ${both(msg('layer'))}${i ? ` ${both(group.label)}` : ''}`}
              onSelect={run(() => addHandMade(item))}
            >
              <item.icon />
              {photo
                ? t('Add {name} layer', { name: t(item.name) })
                : t('{name} layer', { name: t(item.name) })}
            </CommandItem>
          )),
        )}
      </CommandGroup>

      <CommandGroup heading={t('Ready-made layers')}>
        {layerPresets.map((preset) => (
          <CommandItem
            key={preset.id}
            value={`${both(preset.name)} ${both(msg('ready-made layer'))}`}
            onSelect={run(() => {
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
            })}
          >
            <preset.icon />
            {photo ? t('Add {name}', { name: t(preset.name) }) : t(preset.name)}
          </CommandItem>
        ))}
      </CommandGroup>

      {otherPresets.length ? (
        <CommandGroup heading={t('Recipes')}>
          {otherPresets.map((preset) => presetItem(preset))}
        </CommandGroup>
      ) : null}
    </>
  );
}
