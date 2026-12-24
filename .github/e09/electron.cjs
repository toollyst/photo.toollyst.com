const { app, BrowserWindow } = require('electron');
const http = require('node:http');
const { readFileSync } = require('node:fs');
const html = readFileSync(require('node:path').join(__dirname, 'probe.html'));
app.commandLine.appendSwitch('enable-unsafe-webgpu');
app.whenReady().then(async () => {
  http
    .createServer((_, r) => r.setHeader('content-type', 'text/html').end(html))
    .listen(4556);
  const window = new BrowserWindow({ width: 1200, height: 800, show: true });
  await window.loadURL('http://localhost:4556/');
  const said = await Promise.race([
    window.webContents.executeJavaScript('window.done'),
    new Promise((r) => setTimeout(() => r('timed out'), 90000)),
  ]);
  console.log(
    'electron',
    process.versions.chrome,
    JSON.stringify(said, null, 1),
  );
  app.exit(0);
});
