// The Claude Desktop extension file (.mcpb, "MCP Bundle", formerly .dxt):
// a zip of manifest.json and the bridge as server/index.js. Opening it
// makes Claude Desktop offer to install it, and Claude runs the bridge with
// its own Node, so the person needs nothing else.
//
// Spec: MCPB manifest_version 0.3 (modelcontextprotocol/mcpb MANIFEST.md,
// the default version of @anthropic-ai/mcpb 2.1.2).
//
// The app's address and the token go in mcp_config.env, not user_config:
// the file is made on this computer for this one pairing, so there is
// nothing for the person to fill in, and the install is one click. The
// token works only on 127.0.0.1 and ends when the pairing is removed.
import { crc32, deflateRawSync } from 'node:zlib';

export const MANIFEST_VERSION = '0.3';

/** What the file is called when it is handed to Claude Desktop. */
export const EXTENSION_FILE_NAME = 'Toollyst Photo.mcpb';

/** The environment the bridge reads (src/server.ts). */
export const ENV = {
  url: 'TOOLLYST_PHOTO_URL',
  token: 'TOOLLYST_PHOTO_TOKEN',
} as const;

/** Where Claude Desktop unpacked the extension: filled in when it runs it. */
// biome-ignore lint/suspicious/noTemplateCurlyInString: the manifest's own placeholder, not a template.
export const DIRNAME = '${__dirname}';

export type ExtensionOptions = {
  /** The app's endpoint, `http://127.0.0.1:17468/mcp`. */
  url: string;
  /** The pairing's bearer token. */
  token: string;
  /** The app's version, semver: the extension's version. */
  version: string;
  /** The bridge, bundled into one CommonJS file (server/index.js). */
  server: string;
};

export function extensionManifest({
  url,
  token,
  version,
}: Omit<ExtensionOptions, 'server'>) {
  return {
    manifest_version: MANIFEST_VERSION,
    name: 'toollyst-photo',
    display_name: 'Toollyst Photo',
    version,
    description:
      'Edit the photos and designs open in the Toollyst Photo app: layers, tools, recipes, ready-made layers and exports.',
    long_description:
      'Connects Claude to the Toollyst Photo app on this computer. Claude reads the open photos, adds layers and tools, and exports files. What it may do (look only, propose changes you accept, or change directly) is set in the app, under Connections. Pictures go to Claude only when it asks to look. The app must be open.',
    author: { name: 'Toollyst', url: 'https://photo.toollyst.com' },
    homepage: 'https://photo.toollyst.com/desktop',
    server: {
      type: 'node',
      entry_point: 'server/index.js',
      mcp_config: {
        command: 'node',
        args: [`${DIRNAME}/server/index.js`],
        env: { [ENV.url]: url, [ENV.token]: token },
      },
    },
    // The app lists its tools when Claude connects; they grow with the app.
    tools_generated: true,
    keywords: ['photo', 'image', 'design', 'editor', 'layers'],
    compatibility: { runtimes: { node: '>=18.0.0' } },
  };
}

/** The .mcpb file's bytes. */
export function buildClaudeExtension(options: ExtensionOptions): Uint8Array {
  const manifest = extensionManifest(options);
  return zip([
    {
      name: 'manifest.json',
      data: Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`),
    },
    { name: 'server/index.js', data: Buffer.from(options.server) },
  ]);
}

/* ---------- zip (PKZIP 2.0: deflate, no extras) ---------- */

type Entry = { name: string; data: Uint8Array };

/** 1980-01-01 00:00, zip's first day: the same input makes the same file. */
const DOS_TIME = 0;
const DOS_DATE = (0 << 9) | (1 << 5) | 1;
/** Made on Unix (3), zip 2.0 (20): the external attributes are a file mode. */
const MADE_BY = (3 << 8) | 20;
const FILE_MODE = 0o100644;

function zip(entries: Entry[]): Uint8Array {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.name, 'utf8');
    const packed = deflateRawSync(entry.data);
    const crc = crc32(entry.data);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); // UTF-8 names
    local.writeUInt16LE(8, 8); // deflate
    local.writeUInt16LE(DOS_TIME, 10);
    local.writeUInt16LE(DOS_DATE, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(packed.length, 18);
    local.writeUInt32LE(entry.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    locals.push(local, name, packed);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(MADE_BY, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(DOS_TIME, 12);
    central.writeUInt16LE(DOS_DATE, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(packed.length, 20);
    central.writeUInt32LE(entry.data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt16LE(0, 30); // extra
    central.writeUInt16LE(0, 32); // comment
    central.writeUInt16LE(0, 34); // disk
    central.writeUInt16LE(0, 36); // internal attributes
    central.writeUInt32LE((FILE_MODE << 16) >>> 0, 38);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, name);

    offset += local.length + name.length + packed.length;
  }
  const directory = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...locals, directory, end]));
}
