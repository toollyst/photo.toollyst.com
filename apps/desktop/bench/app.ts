// What the bench itself asks the app over MCP: setting a task up and
// reading the result for the checkers. The bench is an agent too, on its
// own session with the same pairing. This is the one file that names the
// app's MCP tools; when they are renamed or folded into others, adapt here.
import type { JsonObject, ToolResult } from '@photo/director-mcp';
import type { HttpClient } from '@photo/director-mcp-http/testing';
import type { Page } from '@playwright/test';

/** One step of a photo, wherever it sits (in a layer, a recipe, alone). */
export type Item = {
  stepId: string;
  toolId: string;
  summary: string;
  /** The values that differ from the tool's defaults. */
  values: JsonObject;
  /** The group (a layer, a recipe) it is in; null when on its own. */
  groupId: string | null;
  hidden: boolean;
};

export type PhotoLine = {
  photoId: string;
  name: string;
  width: number;
  height: number;
  steps: number;
};

type Finding = { issue: string; id?: string; ids?: string[] };

export type Checked = {
  size: { width: number; height: number };
  findings: Finding[];
};

const structured = (result: ToolResult, tool: string): JsonObject => {
  if (result.isError) {
    const said = result.content
      .map((part) => ('text' in part ? part.text : part.type))
      .join(' ');
    throw new Error(`${tool}: ${said}`);
  }
  if (result.structuredContent) return result.structuredContent;
  const text = result.content.find((part) => part.type === 'text');
  if (text && 'text' in text) return JSON.parse(text.text) as JsonObject;
  throw new Error(`${tool}: no result`);
};

const call = async (agent: HttpClient, tool: string, args: JsonObject = {}) =>
  structured(await agent.callTool(tool, args), tool);

export async function listPhotos(agent: HttpClient): Promise<PhotoLine[]> {
  const listed = await call(agent, 'list_photos');
  return listed.photos as unknown as PhotoLine[];
}

/** Every step on the layers of a photo, flattened, with its values. */
export async function itemsOf(
  agent: HttpClient,
  photoId: string,
): Promise<{ items: Item[]; canvas: Item[]; output: Item[] }> {
  const photo = await call(agent, 'get_photo', { photoId, detail: 'layers' });
  const items: Item[] = [];
  const walk = (rows: JsonObject[], groupId: string | null, off: boolean) => {
    for (const row of rows) {
      if (Array.isArray(row.contains)) {
        walk(
          row.contains as JsonObject[],
          String(row.groupId),
          off || row.hidden === true,
        );
      } else items.push(item(row, groupId, off));
    }
  };
  const item = (row: JsonObject, groupId: string | null, off: boolean) => ({
    stepId: String(row.stepId),
    toolId: String(row.toolId),
    summary: String(row.summary ?? ''),
    values: (row.values ?? {}) as JsonObject,
    groupId,
    hidden: off || row.hidden === true,
  });
  walk((photo.layers ?? []) as JsonObject[], null, false);
  return {
    items,
    canvas: ((photo.canvas ?? []) as JsonObject[]).map((row) =>
      item(row, null, false),
    ),
    output: ((photo.export ?? []) as JsonObject[]).map((row) =>
      item(row, null, false),
    ),
  };
}

/** The photo's output size and what is wrong with its layout and text. */
export async function checkPhoto(
  agent: HttpClient,
  photoId: string,
): Promise<Checked> {
  return (await call(agent, 'check', { photoId })) as unknown as Checked;
}

/** The finished file, as Download saves it (or an SVG, or a project). */
export async function exportPhoto(
  agent: HttpClient,
  photoId: string,
  saveFor: 'original' | 'instagram' | 'small' = 'small',
  format: 'svg' | 'project' | null = null,
): Promise<{ mimeType: string; data: string }> {
  const result = await agent.callTool('export', { photoId, saveFor, format });
  structured(result, 'export');
  const file = result.content.find((part) => part.type === 'resource');
  if (!file || !('resource' in file)) throw new Error('export: no file');
  const { mimeType, blob } = file.resource as {
    mimeType: string;
    blob: string;
  };
  return { mimeType, data: blob };
}

/** Opens a file (in a folder the agent may use) as a new photo. */
export async function openFile(agent: HttpClient, path: string) {
  const opened = await call(agent, 'open_file', { path });
  return String(opened.photoId);
}

/** Adds an element (text, a shape …) on a layer of its own; gives its step id. */
export async function addElement(
  agent: HttpClient,
  photoId: string | null,
  toolId: string,
  values: JsonObject,
) {
  const added = await call(agent, 'add_layer', {
    photoId,
    toolId,
    values,
    layerId: null,
  });
  return String(added.stepId);
}

export type SceneFace = {
  face: number;
  box: { x: number; y: number; width: number; height: number };
  stepId?: string;
  settings?: Record<string, number>;
};

/** The faces the app finds on a photo, left to right, with how each is reshaped. */
export async function facesOf(
  agent: HttpClient,
  photoId: string,
): Promise<SceneFace[]> {
  const scene = await call(agent, 'get_scene', { photoId });
  return scene.faces as unknown as SceneFace[];
}

/* ---------- pixels, measured by the app's window ---------- */

export type Pixels = {
  width: number;
  height: number;
  /** Mean red, green, blue, 0–255. */
  mean: [number, number, number];
  /** Luminance (0–255) at the 10th and 90th percentile. */
  p10: number;
  p90: number;
};

/** Decodes an image file (base64) in the window and measures it. */
export async function measure(
  page: Page,
  file: { mimeType: string; data: string },
): Promise<Pixels> {
  return page.evaluate(async ({ mimeType, data }) => {
    const bytes = Uint8Array.from(atob(data), (char) => char.charCodeAt(0));
    const bitmap = await createImageBitmap(
      new Blob([bytes], { type: mimeType }),
    );
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('No 2D context.');
    context.drawImage(bitmap, 0, 0);
    const { data: rgba } = context.getImageData(
      0,
      0,
      bitmap.width,
      bitmap.height,
    );
    const sum = [0, 0, 0];
    const levels = new Array<number>(256).fill(0);
    const count = rgba.length / 4;
    for (let i = 0; i < rgba.length; i += 4) {
      sum[0] += rgba[i];
      sum[1] += rgba[i + 1];
      sum[2] += rgba[i + 2];
      const y = Math.round(
        0.2126 * rgba[i] + 0.7152 * rgba[i + 1] + 0.0722 * rgba[i + 2],
      );
      levels[y] += 1;
    }
    const at = (share: number) => {
      let seen = 0;
      for (let level = 0; level < 256; level++) {
        seen += levels[level];
        if (seen >= share * count) return level;
      }
      return 255;
    };
    return {
      width: bitmap.width,
      height: bitmap.height,
      mean: sum.map((value) => value / count) as [number, number, number],
      p10: at(0.1),
      p90: at(0.9),
    };
  }, file);
}
