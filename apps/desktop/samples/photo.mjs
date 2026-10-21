#!/usr/bin/env node
// The agent's hands while recording a sample (docs/samples.md): calls the
// app's MCP tools on the session that session.spec.ts holds open, and keeps
// what each step did for the web's replay.
//
//   node photo.mjs call <tool> [json]              call a tool, print what it says
//   node photo.mjs begin <sample> --request "…"     start a sample's record
//   node photo.mjs step <sample> --name "…" --say "…" <tool> [json]
//                                                  one step: call, then picture it
//                                                  (--show <photoId>: picture that photo,
//                                                  a sheet of several, say)
//   node photo.mjs drop <sample>                   forget the last step's record
//   node photo.mjs compare <sample> before|after --show <photoId>
//                                                  one photo of several as it was
//                                                  or as it is, for the before and
//                                                  after (the same photo, the same size)
//
// Pictures come back as files (their paths are printed) so the agent can
// look at them. Plain Node, no dependencies.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const SESSION = resolve(process.env.SAMPLES_SESSION ?? join(here, 'out'));
const STEP_SIDE = 2160;

const sessionFile = join(SESSION, 'session.json');
const { url, token } = existsSync(sessionFile)
  ? JSON.parse(readFileSync(sessionFile, 'utf8'))
  : {};

let nextId = 1;
let headers = null;

async function post(message) {
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      ...headers,
    },
    body: JSON.stringify(message),
  });
  const text = await response.text();
  const json = text.startsWith('{')
    ? text
    : text
        .split('\n')
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.slice(5))
        .join('');
  return { response, body: json ? JSON.parse(json) : null };
}

async function connect() {
  headers = { Authorization: `Bearer ${token}` };
  const { response } = await post({
    jsonrpc: '2.0',
    id: nextId++,
    method: 'initialize',
    params: {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'photo-samples', version: '1.0.0' },
    },
  });
  const session = response.headers.get('mcp-session-id');
  if (!session) throw new Error(`initialize: ${response.status}`);
  headers = {
    ...headers,
    'Mcp-Session-Id': session,
    'MCP-Protocol-Version':
      response.headers.get('mcp-protocol-version') ?? '2025-06-18',
  };
  await post({ jsonrpc: '2.0', method: 'notifications/initialized' });
}

async function callTool(name, args) {
  if (!headers) await connect();
  const { body } = await post({
    jsonrpc: '2.0',
    id: nextId++,
    method: 'tools/call',
    params: { name, arguments: args },
  });
  if (!body?.result) throw new Error(`${name}: ${JSON.stringify(body?.error)}`);
  return body.result;
}

const extension = (mimeType) =>
  ({ 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' })[
    mimeType
  ] ?? 'bin';

/** Saves the result's pictures; gives their paths and its words. */
function unpack(result, stem) {
  const pictures = [];
  const words = [];
  for (const part of result.content ?? []) {
    if (part.type === 'image') {
      const path = `${stem}${pictures.length || ''}.${extension(part.mimeType)}`;
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, Buffer.from(part.data, 'base64'));
      pictures.push(path);
    } else if (part.type === 'resource') {
      // An exported file: kept beside the pictures, by its own name.
      const { blob, text, uri } = part.resource;
      const path = `${stem}-${uri.split('/').pop()}`;
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, blob ? Buffer.from(blob, 'base64') : text);
      words.push(`[file: ${path}]`);
    } else if (part.type === 'text') words.push(part.text);
    else words.push(`[${part.type}]`);
  }
  return { pictures, words: words.join('\n') };
}

function options(argv) {
  const named = {};
  const rest = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) named[argv[i].slice(2)] = argv[++i];
    else rest.push(argv[i]);
  }
  return { named, rest };
}

const recordOf = (sample) => join(SESSION, 'samples', sample, 'replay.json');
const readRecord = (sample) =>
  JSON.parse(readFileSync(recordOf(sample), 'utf8'));
const writeRecord = (sample, record) =>
  writeFileSync(recordOf(sample), `${JSON.stringify(record, null, 2)}\n`);

/** "add_layer · text": the tool, and the layer kind when it adds one. */
const toolLabel = (tool, args) => {
  const kind =
    typeof args.toolId === 'string' ? args.toolId.replace(/^layer:/, '') : null;
  return kind ? `${tool} · ${kind}` : tool;
};

const photoIdIn = (words) => /"photoId":"([^"]+)"/.exec(words)?.[1] ?? null;

const [command, ...argv] = process.argv.slice(2);
const { named, rest } = options(argv);

if (command === 'call') {
  const [tool, json] = rest;
  const result = await callTool(tool, json ? JSON.parse(json) : {});
  const { pictures, words } = unpack(
    result,
    join(SESSION, 'look', `${Date.now()}`),
  );
  if (result.isError) console.log('ERROR');
  console.log(words);
  for (const path of pictures) console.log(`picture: ${path}`);
} else if (command === 'begin') {
  const [sample] = rest;
  if (!named.request) throw new Error('--request is needed');
  mkdirSync(dirname(recordOf(sample)), { recursive: true });
  writeRecord(sample, {
    id: sample,
    request: named.request,
    photoId: null,
    steps: [],
  });
  console.log(`began ${sample}`);
} else if (command === 'step') {
  const [sample, tool, json] = rest;
  if (!named.name || !named.say) throw new Error('--name and --say are needed');
  const record = readRecord(sample);
  const args = json ? JSON.parse(json) : {};
  const result = await callTool(tool, args);
  const said = unpack(result, join(SESSION, 'look', `${Date.now()}`));
  console.log(said.words);
  if (result.isError) {
    console.log('ERROR: not recorded');
    process.exit(1);
  }
  const photoId =
    named.show ?? args.photoId ?? photoIdIn(said.words) ?? record.photoId;
  if (!photoId) throw new Error('No photo to picture: give photoId');
  record.photoId = photoId;
  const n = String(record.steps.length + 1).padStart(2, '0');
  const stem = join(dirname(recordOf(sample)), 'steps', n);
  // The whole photo after the step, at one size for every step.
  const shown = await callTool('render_photo', {
    photoId,
    longestSide: STEP_SIDE,
    region: null,
  });
  const picture = unpack(shown, stem).pictures[0];
  record.steps.push({
    name: named.name,
    say: named.say,
    tool: toolLabel(tool, args),
    args,
    image: picture.slice(dirname(recordOf(sample)).length + 1),
  });
  writeRecord(sample, record);
  for (const path of said.pictures) console.log(`looked at: ${path}`);
  console.log(`step ${n} recorded, picture: ${picture}`);
} else if (command === 'compare') {
  const [sample, which] = rest;
  if (which !== 'before' && which !== 'after') {
    throw new Error('compare <sample> before|after --show <photoId>');
  }
  if (!named.show) throw new Error('--show <photoId> is needed');
  const record = readRecord(sample);
  const shown = await callTool('render_photo', {
    photoId: named.show,
    longestSide: STEP_SIDE,
    region: null,
  });
  const picture = unpack(shown, join(dirname(recordOf(sample)), which))
    .pictures[0];
  record.compare = {
    ...record.compare,
    [which]: picture.slice(dirname(recordOf(sample)).length + 1),
  };
  writeRecord(sample, record);
  console.log(`${which}: ${picture}`);
} else if (command === 'drop') {
  const [sample] = rest;
  const record = readRecord(sample);
  const dropped = record.steps.pop();
  writeRecord(sample, record);
  console.log(dropped ? `dropped: ${dropped.name}` : 'nothing to drop');
} else {
  console.log(
    readFileSync(fileURLToPath(import.meta.url), 'utf8')
      .split('\n')
      .slice(1, 15)
      .join('\n'),
  );
  if (!existsSync(join(SESSION, 'session.json')))
    console.log('No session: start session.spec.ts first.');
}
