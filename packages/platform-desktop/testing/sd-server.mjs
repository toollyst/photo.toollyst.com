#!/usr/bin/env node
// A stand-in for stable-diffusion.cpp's server, for tests: the same native
// API on the port it is given, its "model" a few files it checks are there.
// Each job takes two steps and answers with the first reference picture as
// it came (a PNG), or a 1 × 1 PNG of the prompt's first letter's color when
// there is none. Every request it got is written to SD_STAND_IN_LOG.
import { appendFileSync, existsSync } from 'node:fs';
import { createServer } from 'node:http';

const args = process.argv.slice(2);
const arg = (name) => args[args.indexOf(name) + 1];
for (const flag of ['--diffusion-model', '--llm', '--vae']) {
  if (!existsSync(arg(flag))) {
    process.stderr.write(`no model file for ${flag}\n`);
    process.exit(2);
  }
}
const log = process.env.SD_STAND_IN_LOG;
// A 1 × 1 opaque red PNG.
const RED = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==',
  'base64',
);
const jobs = new Map();
let next = 0;

createServer((request, response) => {
  const send = (status, body) => {
    response.writeHead(status, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify(body));
  };
  if (request.url === '/sdcpp/v1/capabilities') return send(200, { ok: true });
  if (request.method === 'POST' && request.url === '/sdcpp/v1/img_gen') {
    let text = '';
    request.on('data', (chunk) => {
      text += chunk;
    });
    request.on('end', () => {
      const body = JSON.parse(text);
      if (log) {
        appendFileSync(
          log,
          `${JSON.stringify({ ...body, ref_images: body.ref_images.length })}\n`,
        );
      }
      const id = `job_${next++}`;
      jobs.set(id, { body, polls: 0 });
      send(202, { id, status: 'queued' });
    });
    return;
  }
  const found = /^\/sdcpp\/v1\/jobs\/([\w]+)(\/cancel)?$/.exec(
    request.url ?? '',
  );
  const job = found && jobs.get(found[1]);
  if (!job) return send(404, {});
  if (found[2]) {
    job.cancelled = true;
    return send(200, {});
  }
  job.polls++;
  if (job.cancelled) {
    return send(200, { status: 'cancelled', error: { message: 'cancelled' } });
  }
  if (job.polls <= 2) {
    return send(200, { status: 'generating', preview: { step: job.polls } });
  }
  const [first] = job.body.ref_images;
  send(200, {
    status: 'completed',
    result: { images: [{ b64_json: first ?? RED.toString('base64') }] },
  });
}).listen(Number(arg('--listen-port')), arg('--listen-ip'));
