// server/index.js of the extension: Claude Desktop runs this with `node`,
// with the app's address and the pairing's token in its environment (the
// manifest's mcp_config.env). Bundled into one file by the desktop app's
// build (apps/desktop/scripts/build-electron.mjs).
import { startBridge } from './bridge';

const url = process.env.TOOLLYST_PHOTO_URL;
const token = process.env.TOOLLYST_PHOTO_TOKEN;

if (!url || !token) {
  process.stderr.write(
    'Set TOOLLYST_PHOTO_URL and TOOLLYST_PHOTO_TOKEN. Install the extension from Toollyst Photo (Settings › AI).\n',
  );
  process.exit(1);
}

startBridge({
  url,
  token,
  input: process.stdin,
  write: (line) => process.stdout.write(`${line}\n`),
  log: (text) => process.stderr.write(`[toollyst-photo] ${text}\n`),
}).then(() => process.exit(0));
