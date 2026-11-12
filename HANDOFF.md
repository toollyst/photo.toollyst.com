# HANDOFF — photo.toollyst.com (do not commit this file)

For the next Claude session (maybe another account; memory is not shared).
Only what is true now and what comes next: finished work is in `git log`,
the plan and its progress in `docs/ai-and-platform.md`, the rules in
`AGENTS.md`. Rewrite this file each time; do not append to it.

## Now (2026-10-26): tech only; editor and homepage parked

**User, 2026-10-26 (relayed by the red team): "아직 에디터쪽은 건들지마 나중에
바꿀거야 지금은 기술과 홈페이지에 주력할거야"**: no editor screen work (editor-*,
widgets, settings panes) until the editor is redone; privacy and data bugs in
editor code still get fixed. The site (packages/site, distribution-web) is in
focus again. Replaces the 2026-10-23 "engine only" (memory `engine-focus-now`).
Later the same day: "홈페이지관련된건 지금 하지마 나중에 기술 이랑 이런거 기반으로 내가
다시 설계할거야": the homepage is parked too, so tech only. Bundle-size, privacy
and data bugs in editor or site code still count as tech.
Held because of this: Home scroll on Back (branch agent-ab097c88, 87ae5e29;
desktop history.spec:51 fails on every run on main until it lands; its E2E not yet
run: desktop history ×3, first-paint, web navigation/layout-shift/editor mobile+tablet
(name test-e2e/home.spec.ts by path, a bare home.spec.ts also picks the site's)).
**User, 2026-10-24: "최적 최선이 뭐임 항상 포토샵보다 더 나은 수준으로"**:
decide product behaviour yourself at a better-than-Photoshop level. Ask
(AskUserQuestion, in Korean) only about budgets, ceilings, removals and
anything outward-facing (memory `pick-the-best-beyond-photoshop`).

The engine moves to WebGPU **32-bit float in one switch** (P7, `packages/engine/src/
render/gpu/`), only once every layer passes G1–G11; the 8-bit path is then
deleted. Photoshop is the floor for every limit. Nothing has shipped, so there
is no back-compat. All of the user's decisions are in docs/releases.md (the
2026-10-23 and 10-24 rows) and in memory `engine-precision-decisions`.

### Merged this cycle (all on main, E2E checked)
- RT-126 memory budget (70% RAM + disk scratch), 27 blend modes, tone past
  0–1, RT-133 stale-edit guards, RT-98 snapshots, float TIFF assets on file
  workers, every count cap gone (RT-139/150/152; kept only where the editor
  has the same limit, high-bit-pipeline §3), RT-151, RT-153.
- GPU engine: P1, P4, P5, model layers on the GPU, Panorama/stack past RAM
  spilling to disk (RT-154), model views per run (RT-155).
- **P2** high-bit input (PNG16, TIFF 16/32, PSD 16/32 as float assets, EXR
  read/write). **P6** output depth Auto·8·16·32, ICC in deep PNG/TIFF, EXR in
  a wide space as linear + `chromaticities`, `export_photos`/`save_file`
  `bits`, every cut depth says so.
- RT-156 actions in the FileStore (failed change rolls back), RT-158 pen
  samples uncapped, RT-159 shared library in the FileStore with its styles'
  files, RT-160. Grid/polar/spiral caps lifted.
- **P7 WP0** harness: gate constants in `test-e2e/engine/gpu-gates.ts`, G3
  goldens recorded (`pnpm test:e2e:g3-record`), gate specs for G8/G9/G11-lite,
  SwiftShader project (`pnpm test:e2e:swiftshader`).

### P7 decisions (user, 2026-10-25)
- Switch once G1–G10 pass; Surface type, box readers and per-renderer reach
  are built inside P7; G11 tiles right after.
- No usable GPU → software WebGPU (SwiftShader), one slow notice, no refusal.

### State (2026-10-26 17:05, main d6c5f10d, not pushed)
- **User, 2026-10-26: "너도 이제 서브에이전트하지말고 네가 그냥 순차적으로 진행해"**:
  no subagents; the main session does each task itself, in order (memory
  `no-subagents-sequential`).
- **User, 2026-10-26, on heavy settings over 1 s: "1초 안이 가능하다면 왜 처음부터
  그렇게안짬?" / "만들때 잘만들어라"**: every layer and setting under 1 s at 24 MP
  (denoise the only exception), built to the budget from the start; never offer
  "long-running" as the way out (memory `build-to-budget-first`).
- Main has RT-187/188/189 (2.2 GB save in 64 MB parts passed in 10 s).
- desktop history.spec:51 fails on main until the held Home scroll fix lands.
- Known, not built: replaceFile/startReplacing give a new inode (Finder tags,
  xattrs lost); needs a native xattr call.
- **P7 branch = worktree agent-ab60e058** (not merged). Today on it:
  - 511a3ff8 shape golden re-recorded (pixels the same, settings hash only).
  - 6198df90 extrude on the GPU to the bit (tiles `extrude-tiles.ts`, map
    `extrude-map.ts`; gates `extrude-map`, `extrude-tiles` in
    gpu-extrude.spec.ts). 24 MP: 2 px 7815 → 209 ms, pyramids 2 px depth 255
    530 ms.
  - 69bf6ecb content-aware fill ~3× faster (hole found on the GPU, workgroup
    tiles, new schedule: no full-size search, 3 middle rounds, jumps from 8,
    random tries on the last pass; checked on bricks, a sky and two replay
    photos). 24 MP (load ~110): straighten 11.25° + fill 3526 → 569 ms,
    inpaint large hole 1225 → 433 ms; 45° + fill measured 1351 ms under that
    load (fill alone 0.82-0.95 s at low load): re-measure quiet.
- **Working now: stack × 16 at 24 MP** (2.6 s; hdr default, align on).
  Uncommitted temporary profiling on P7: marks in `layers/stack/gpu.ts` and
  `merge-gpu.ts`, a `stack-profile` gate in `bench-performance.ts` (raises the
  budget to 20 GB), spec `test-e2e/engine/gpu-tmp-stack.spec.ts`. Clean copies
  in the scratchpad (`stack-gpu.keep.ts`, `merge-gpu.keep.ts`,
  `bench-performance.keep.ts`); restore them before committing. Leads: each
  shot is warped twice (weights, then pyramid); 16 `rows.range` readbacks;
  focus box blurs read every tap (~100 per pixel per shot); alignment on the
  CPU (ALIGN_SIDE 768). The machine was at load ~100 (other projects), so no
  timing was trusted yet.

### Next (no user needed), tech first
1. Stack × 16 under 1 s (above), then settle <= 250 ms (fused full-size pass).
2. P7 merge gate: the per-layer 24 MP bench on a quiet machine (load < ~20),
   all of layerTools + HEAVY_SETTINGS (now with extrude pyramids 2 px, extrude
   255 px, transform 45° + fill), 3 runs, median, into docs/high-bit-pipeline.md.
   Near the line last time: gallery cutout 30 (938), sharpen lens 4 px (839),
   cutout (822), median (817). Then merge P7.
3. RT-190 + RT-191 together after P7 merges (told the red team): deep exports
   (PNG16, EXR, TIFF, layered PSD) read the picture in bands and write Blob
   parts; TIFF past 4 GiB as BigTIFF; until then refuse before allocating.
   Also fix docs/high-bit-pipeline.md:96 (PSB now written; left: RT-190).
4. Denoise: measure the real SCUNet 2048 px preview quiet, then ask the user.
5. Median radius to 500 (RT-180b), then G11 tiles.
6. End of cycle: `pnpm verify`, both E2E suites (batched), RT-120 deps.

### Screen work that waits (engine focus)
- RT-161 long layer names over Lock/Hide; RT-162 /ko site loads the whole
  Korean set; eye icon differs phone vs desktop.

### Flaky under load (pass alone)
- Vitest: test-director bundle, vector-accuracy, inventory, doc path-menu/
  auto-align/brushes/snapshot/three-d/trace, engine inpaint-parts,
  deep-file, seam-maps, editor zip.
- E2E: beginner paste, navigation work address, high-bit G1 under repeat.

### Needs the user
- Soft-light formula: a Photoshop reference export would settle W3C vs √b.
- Never run `pnpm assets:publish` unasked; never push.

### Red team (after the 2026-10-26 restart probably photo-toollyst-com-e3; check ListAgents)
Checks work against the user's decisions, decides nothing; never stop for it.
- **Open:** RT-169 (with P7), RT-172 leak (files, branch agent-a7d4bfcd, E2E running), RT-177/178 (models, agent), RT-179 (releases rows ca1cf919; AGENTS/library marker after RT-172 merges).
- **Parked:** RT-161, RT-162, RT-69/70/103, RT-120, RT-71/73/76/62, RT-134.

## State (2026-10-23)

- Branch `main`, far ahead of `origin/main` (the user pushes; never push).
  Other sessions leave uncommitted files (site, samples docs, beginner
  editor, `apps/web/AGENTS.md`/`CLAUDE.md`); commit only your own paths.
- Desktop `csp.spec.ts` passes on paper 0.16.0 (run it after a build:
  `env -u ELECTRON_RUN_AS_NODE pnpm test:e2e --filter=@photo/desktop --
  test-e2e/csp.spec.ts`).
- Web engine E2E before tonight's merges: 567 passed, 4 failed (see Next 1).
- turbo caches `test:e2e` results: pass `--force` when re-measuring.
- Rules (user): **subagents never run E2E**; at most 4 subagents. Check
  only what a change reaches; `pnpm verify` + both E2E suites at the end of
  a cycle.
- MCP: new optional params are `.nullish()`; each new action/param gets a
  line in director-tools `test/inventory.test.ts`.
- **Before any web deploy the user must set Vercel Root Directory to `apps/web`.**

## Try it

```bash
pnpm --filter @photo/desktop dev        # Next dev + Electron
# or: pnpm --filter @photo/desktop build && pnpm --filter @photo/desktop start
pnpm --filter @photo/desktop package    # unsigned macOS build in apps/desktop/release
```

In the app: Home → Start with AI (or menu Agents › Connections…) → Claude
Code → mode → Connect → copy the `claude mcp add …` line.

## Standing decisions

- **The web is a product site** (user, 2026-10-19): Home = the Mac app page,
  sample replays at `/samples/<id>`; the editor runs on the web only in the
  E2E build. Download says "Coming soon" until
  `siteConfig.desktopDownload.mac` is set.
- **Photo is separate from video.toollyst.com.** Never wait on or sync with
  it; its `docs/next-steps.md` saying photo waits on it is stale.
- Outside MCP exists only in the desktop app; the web has none.
- An agent's mode is chosen **when it is paired** (Settings › AI), not on its
  first call: Claude Code would time out waiting. Pairing shows what goes
  where first; that is the consent.
- The user dislikes stalls: if a step is blocked, do the next unblocked
  thing or say plainly what is needed.

## Korean (2026-10-06, rules in AGENTS.md "언어")

The web is English at `/` and Korean at `/ko/...` (user: static `/ko`
routes, everything translated). Code stays English and the English text is
the key (`t('Download')`); Korean is `packages/locale-ko`, registered only
on the Korean pages. A new text, layer or feature needs its Korean
(`locale-ko/src/features.ts` for features) or `pnpm test` fails.

Still English in Korean pages, on purpose for now: Undo tooltips' edit
names (`doc` labels), texts the render worker builds with
numbers in them (fit-to-size notes, too-large image, LUT file errors),
default text put into a photo ("Your text"), and the whole desktop app.
Not read by a native reviewer end to end: worth one pass by the user.

## Desktop strategy (docs/desktop-strategy.md, user 2026-10-08)

The desktop app is to be Photoshop + Illustrator that people drive in plain
language through an outside AI (Claude first, GPT later). Three rules from
the user: few tokens (not a raw tool-per-action MCP), one UX that
non-experts can use, and every feature growing out of one structure.
Decisions: the `run` sandbox tool is allowed; Claude Desktop connects
through a .mcpb extension; **no per-feature UI on today's screens** — the
user designs screens as a whole (Quick and Pro were retired in release 1), so new capabilities
ship as engine, pure edits, worker, platform and MCP, with the functions
exported for the screens designed later.
Parallel work runs in worktrees; subagents never run E2E, the main session
runs it once after a whole cycle.

### Done so far (merged into main)

- Cycle 1 (C0 + F1): `run`, `check`, `get_photo` `detail`, diffs as edit
  results, `render_photo` 512 px + `region`, the Claude Desktop extension;
  Convert to path, Combine shapes, pixel assets and merge/rasterize/stamp,
  `.toollyst` project files, zoom/pan, moving several items together.
- Cycle 2: C1 (short tool list, `run`/`help`, `inventory.test.ts`), F2a
  (clipping/vector/pixel masks, area selections), F2b (text to outlines, SVG
  import/export), F3a (retouch layers), F3b (flip/skew/perspective/warp,
  liquify), B1 (the token benchmark).
- SOLID cycle (user: compose and reuse, never duplicate; AGENTS.md "설계
  원칙"): `docs/solid-audit.md` A–F done (layer capabilities on the spec,
  worker split into modules, `writeVectorFile` + writers, `flows.ts` ports,
  narrow provider deps). F4a PSD import/export (ag-psd from the CDN), F4b
  vector PDF export.
- Cycle 3 (user chose: measure first, then layer styles + multi-color
  gradients, artboards/pages, AI fill/expand, then my call; sequential):
  - Benchmark twice (`docs/bench/README.md`): 10/10, input tokens 1,326k
    (baseline) → 739k (C1) → 549k (after SOLID) → **472k (0.36×)** after
    shortening `help` pages (mask places folded into `help("masks")`,
    enum labels only when they say more), scripts taking a result object
    for an `…Id`, and boxes down to 0.1% (`MIN_PLACEMENT`) for hairlines.
  - Layer styles on boards (`layers/style.ts` `STYLE_PROPS`, pure alpha math
    in `engine/src/style/`, worker `render/style.ts` between the board's
    buffer and `blendOver`; PSD effects both ways; `help("styles")`).
  - Gradients through up to 16 colors (`fillStops`, `prop.stops`, canvas/
    SVG/PDF stitching functions, SVG import keeps stops; All settings
    `StopsControl`).
- Most of this has no buttons yet (by decision; Export's PDF, PSD and
  Project do). The functions new screens will call are exported from
  `@photo/editor` and listed in AGENTS.md and `docs/desktop-strategy.md`.

### Next in the strategy

Stages 4–5 (artboards, AI fill/expand), text on a path, PDF import and image
trace are done. Still open: try the .mcpb in the real Claude.app (it changes
the user's Claude); measure tokens again (`docs/bench/README.md`) after big
changes; screens are the user's to design, then wire the exported functions.

## Next (needs the user)

1. **Apple Developer ID** for signing and notarization. Without it macOS
   auto-update does not work and Gatekeeper warns. Then create the public
   repo `toollyst/photo-desktop` (the source repo is private), publish the
   first release, and set `siteConfig.desktopDownload.mac` to
   `https://github.com/toollyst/photo-desktop/releases/latest/download/Toollyst-Photo.dmg`.
2. Claude Desktop: Settings › AI makes a .mcpb extension (Install in Claude
   Desktop); the bridge is tested over stdio but not inside Claude.app.
3. PWA: `file_handlers` is done; the offline cache (a service worker) is
   for later (user, 2026-10-08).
4. **Push**: the user pushes git themselves; never push.

## Later (user, 2026-10-02)

- Branding and marketing (a proper landing page, screenshots, a demo video,
  a share image) come later, one thing at a time. `photo.toollyst.com` itself
  is the product's home; no separate site.

## Next (no user needed)

- `Resources` (CDN addresses as a platform interface) if the desktop app
  should bundle models and decoders (today it needs the network for HEIC and
  background removal, like the web).

## Easy to get wrong


- **A plain web build ships no Director.** After touching
  `distribution-web`: `pnpm build`, then `grep -rl list_photos
  apps/web/out/_next` must find nothing.
- Desktop: the window code (`apps/desktop/app`, `src`) never imports Node or
  Electron; the main process (`electron/`) never imports the editor. Biome
  enforces both. Channels live in `electron/channels.ts`.
- Session messages go main → window over IPC; if the window reloads, main
  ends every session and agents re-initialize (404 → new session).
- Editor copy never says "this browser"/"this tab" directly: `hostWords()`.
- E2E: web tests act as the agent with `callTool`; desktop tests pair in the
  UI and use `connectHttp` (`@photo/director-mcp-http/testing`). Each desktop
  test has its own data folder and port (`PHOTO_DESKTOP_USER_DATA`,
  `PHOTO_DESKTOP_MCP_PORT`).
- The machine is often heavily loaded (load average 50+). Run E2E on its own
  port: `E2E_PORT=4319 pnpm test:e2e -- --workers=4` (or
  `pnpm test:e2e:engine --workers=4`; extra args go to Playwright).
- A new package must fit the naming table and get its `ALLOWED` line in
  `scripts/check-packages.mjs`, or `pnpm verify` fails. A test that reads
  another package declares it (dev dependency) and imports it by its
  entry point, never `../../`. A desktop launch that
  times out under load passes alone: `cd apps/desktop && pnpm exec
  playwright test --repeat-each=5`.

## Left open on purpose

- The proposal preview covers the whole stage, not a ghost in the canvases.
- A field's `visible` condition is not in the layer schema descriptions.
- The desktop CSP keeps 'unsafe-eval': the HEIC decoder (heic-to) needs it.
