# SOLID audit (2026-10-08)

A read-only review after cycle 2 merged six branches (30f33ab..bed6bd3), done
for the rule in AGENTS.md "설계 원칙: SOLID, 조합과 재사용". Line numbers are
as of `5bb2194`. Each refactor item says which branch does it; when one is
done, mark it here.

## Duplication

- **A. A path into a path layer, six times** (measure `pathExtent`, a minimum
  box, `pathInto`, a placement): engine-director `paths.ts:203-232` (`THIN`
  :194), `area.ts:469-489` (own `THIN` :453), `text-path.ts:78`
  (`turnedPlacement`, `MIN_SIDE` :71), `svg-import.ts:148-158` (`MIN_SIDE`
  :29), `path-points.ts:137-165` (`refit`), editor
  `features/add-layer/lib/draw.ts:96-130` (`drawPath`, a third `THIN`).
- **B. Mapping every point of a path, eight times**: `area.ts:210`,
  `paths.ts:172`, `path-points.ts:150,174,271`, `svg-import.ts:133`, engine
  `svg/import/geometry.ts:103`, `core/vector-path.ts:149`.
- **C. Affine math twice** (done, A): `svg/import/geometry.ts:15-35` (`Matrix`,
  `multiply`, `applyMatrix`) and `core/placement.ts:17,183,189` (`Affine`,
  `applyAffine`, `invertAffine`).
- **D. Bounds of a turned box, four times**: only `transform.ts:36`
  `turnedBounds` (via `placementBounds`) knows skew, corners and warp;
  `layout.ts:93` and director-providers `check/provider.ts:103` use rotation
  only. Two `placedItems`: engine-director `layout.ts:37` and editor
  `canvas-handles/lib/placed-items.ts` (`drawnPlacement`, which fits the box to
  the drawn picture or text: `check` measures the stored box instead).
- **E. "Draw one layer alone" jobs, three times**: `jobs.ts:76` `clipJobs`,
  `area.ts:597` `drawnAlone`, `bake.ts:266-292`; `bake.ts:231` `shown` repeats
  `jobs.ts:85-88`; helpers `loose` (`area.ts:513`, `bake.ts:240`, `jobs.ts:105`),
  `unmixed` (`area.ts:516`, `bake.ts:206`), `indexOf` (`area.ts:524`,
  `bake.ts:125`).
- **F. Carrying opacity/blend/mask to another layer, three ways**:
  `paths.ts:80` `pathValues`, `text-path.ts:56` `shared`, `bake.ts:200-229`
  `MIX_KEYS`/`mixOf`. Step replace dropping knobs/overrides: `paths.ts:113,234`,
  `text-path.ts:151`. Removing a board an edit empties: `paths.ts:238`,
  `path-points.ts:216`.
- **G. One region, three types**: `area.ts:315` `AreaMask`, `area.ts:448`
  `AreaFill`, `retouch.ts:93-107` `FillArea` + its own `areaMask()` beside
  `area.ts:396` `maskValues` (private). Root of `fillArea`/`contentAwareFill`.
- **H. Raster work in the worker**: drawing on clear `worker.ts:777`
  `drawAlone`, `:1197` `svgPicture` (re-implements `compose`), the `clear`
  branch of `:1497` `bake`; crop-to-drawn + PNG `worker.ts:1385` `cutOut` =
  `render/svg.ts:68` `pictureMarkup`; mask drawing `render/mask.ts:129-148,
  164-200` = `render/area.ts:58-137`.
- **I. Paint geometry twice** (done, A): `layers/paint.ts:12-45` (gradient, dashes) and
  `svg/vectors.ts:59-100`.
- **J. MCP providers**: edit-and-diff four times (`document/write.ts:205`,
  `retouch.ts:59`, `vectors.ts:51`, `areas.ts:117`; `distort.ts:37` takes
  write.ts's helpers as `EditHelpers`, the right shape); stroke schemas
  `retouch.ts:46`, `distort.ts:233` instead of `propInput('strokes')`
  (`schema.ts:244`); the catalogue formatted twice (`read.ts:90-170`,
  `run/help.ts:94-150`); svg-import assembled twice (`vectors.ts:93`, editor
  `open-svg.ts:107-145`).
- **K. "Is it heavy?" copied, all ignore clips**: `editor-samples/…/
  samples-gallery.tsx:39` = `editor-quick/…/recipes.ts:80`, and
  `describe.ts:42`; `layers/refs.ts:7` `isHeavyLayer` sees only the layer's
  own mask.
- **L. Test fixtures**: `const EMPTY: PhotoDocument` in 13 engine-director
  tests, `add()`/`tools()` in 6; `connect()` redeclared in director-providers
  `run.test.ts:27`, `providers.test.ts:39`, `inventory.test.ts:88` although
  `test/connect.ts` exists.

## Open/closed

`VECTOR_KINDS` (`svg/vectors.ts:22`: shape, path, fill) disagrees with
`drawsVectors` (`jobs.ts:112-118`: shape, path). Hard-coded kind lists:
`PICTURE_KINDS` (`core/placement.ts:44`), `RETOUCH_KINDS` (`retouch.ts:22`),
`CONTENT` (`layers.ts:9`), `SHAPE`/`PATH` in `paths.ts:31`, `text-path.ts:28`,
`path-points.ts:35`. Kind chains: `vectorMarkup` (`svg/vectors.ts:~290`),
`outlineOf` (`paths.ts:43`), `svgVectors` (`worker.ts:1247`). These belong on
`LayerSpec` as capabilities, like `renderers.ts` is a registry.

## Single responsibility

`render/worker.ts`, 1,775 lines, seven jobs: pins and trim (170-335), sources
(336-447), assets (448-486), steps and boards (487-927), previews and
tile/PDF/SVG encoding (928-1303), bake and area (1304-1680), dispatch.
`linked()` (:265, for trim) misses clips that `jobRefs` (:650) walks.
director-providers `document/write.ts`, 1,000 lines, 15 tools; `layer` alone
614-787.

## Dependencies

`DocumentDeps` (`document/deps.ts:51-176`) has 17 methods and every provider
takes all. Window services wired twice (`AreaTools` `area.ts:338` in editor
`area-selection/lib/area.ts:112` and in `areas.ts` `toolsFor` +
`editor-assistant/src/model/director.ts:191,207,257`; `combinePaths(await
loadPaper(), …)` in both editor `area.ts:115` and `combine.ts:25`).
Orchestration (document → port → pure edit) is written in the editor and in
MCP (`to_path`: `write.ts:691-724` and editor `combine-shapes/lib/
vectors.ts:31-119`, `combine.ts:42`). `chained` (`distort.ts:49`) is a pure
edit combinator outside engine-director.

## Plan

| # | What | Files | Guards | After |
| --- | --- | --- | --- | --- |
| C | **Done** (see "C, done" below). engine-director core: `mapPath` in `core/vector-path.ts`; one `placePath(path, frame, turn?)` → `{ path, placement }` for A1–A6; `withoutSteps(ids)` dropping emptied boards; one step-replace helper; `mixValues` from `COMMON_PIXEL_PROPS` + `MASK_PROPS`; `aloneJobs(doc, id, { unmixed })` in `jobs.ts` for E; export `maskValues`, `contentAwareFill` and `fillArea` take `AreaMask` (drop `FillArea`); `chained` into `edit.ts`; `layout.ts` uses `turnedBounds`; one `stepsAreHeavy` walking clips; shared test fixtures | engine-director src and tests, engine `core/vector-path.ts`, `layers/refs.ts`, editor `add-layer/lib/draw.ts`, the `isHeavy` call sites | engine-director Vitest; director-providers inventory/tokens; e2e quick/samples | — |
| B | **Done** (the export loop is `render/export/vector-file.ts`: `writeVectorFile` + a `VectorWriter`; `drawOnClear` in `pipeline.ts`, `cropToDrawn` in `drawn.ts`, `fillBox`/`softenAndInvert` in `mask.ts`). Split the worker: `render/cache.ts` (pins, trim using `jobRefs`), `render/pipeline.ts` (`compose`, `computeBoard`, `drawOnClear`), `render/export/{svg,pdf,tiles}.ts`, `render/bake.ts`; one `cropToDrawn()`; shared mask shapes for `mask.ts` and `area.ts` | engine `src/render/*` only | engine render/svg tests; e2e bake, svg, areas | — |
| A ✅ | Done: `core/affine.ts` (`Affine`, `multiplyAffine`, `applyAffine`/`affinePoint`, `invertAffine`, translate/rotate/scale/skew, `decomposeAffine`) replaced `Matrix` in `svg/import` and the copy in `placement.ts` (which re-exports the three `vector-path.ts` reads); `core/paint-geometry.ts` (`fillOf`, `gradientLine`, `dashPattern`) feeds `layers/paint.ts` and `svg/vectors.ts`, with a radial fill; SVG import keeps clip paths (vector masks) and radial gradients | engine `core/placement.ts`, `svg/import/*`, `layers/paint.ts`, `svg/vectors.ts` (not `core/vector-path.ts`) | engine svg and placement tests | — |
| D | MCP seam: one edit-and-diff helper; strokes via `propInput`; write.ts split by concern; `DocumentDeps` split; `check` on `turnedBounds` and one `placedItems`; one catalogue view for JSON and help; window ports implemented once with async orchestrators in engine-director for editor and MCP; `arrange` (grid, circle, center) as a tool | director-providers, `testing/index.ts`, editor-assistant `model/director.ts`, editor `area-selection`, `combine-shapes`, `canvas-handles/lib/placed-items.ts`, engine-director | director-providers tests; e2e agent | C |
| F | **Done** (see "F, done" below). Capabilities on `LayerSpec` (`vector`, `picture`, `content`, `retouch`) replacing the kind lists and chains | `layers/define.ts`, kind specs, `svg/*`, engine-director | svg tests, engine-director, locale-ko | A, C |
| F4b | **Done** (see "F4b, done" below). Vector PDF: a `VectorWriter` over `vectorPlan` (done in F) whose `vectors` writes each `DrawnPart`'s marks, `PdfPathWriter implements VectorTracer`, B's export loop and `cropToDrawn`, A's paint geometry | engine | engine tests; e2e | A, B, F |
| F4a | PSD import/export: rasters by `drawOnClear` + `cropToDrawn`, boards by `aloneJobs`, values by `mixValues`, masks by `AreaMask`, one `Edit` like `importSvgLayers`, `bitmapStep`, `placePath` | engine, engine-director, editor, director-providers | new tests; e2e | B, C |

Gaps that fall out: board bent like a picture (F + B; left in F, see below), SVG import radial
gradients and clip paths (done in A; its point mapping now uses C's
`mapPath`), trim through clips (B, done), heaviness through clips (C, done),
`check` on slanted boxes (D).

## C, done (2026-10-08)

What each shared piece replaced (B, A, F, E, G, K, L and part of D above):

- **B**: engine `mapPath` (and `mapPoint`) in `core/vector-path.ts`, used by
  `pathInto`, `area.ts`, `paths.ts`, `path-points.ts` (three), and
  `svg-import.ts`.
- **A**: `placePath(path, frame, turn?)` and `turnedPlacement` in
  engine-director `place.ts` with one `MIN_SIDE` (clampPlacement's 1%):
  Combine shapes, text to shapes, SVG import, `refit`, `fillArea` and the
  editor's `drawPath` (frame 1 × 1). The old `THIN` (0.2%) boxes were
  clamped to 1% from their top edge, which moved flat paths; they now grow
  about the middle.
- **F**: `mixValues` (from `COMMON_PIXEL_PROPS` + `MASK_PROPS`),
  `replaceStep` and `withoutSteps` in `edit.ts`. `pathValues` stays in
  `paths.ts` as the shape's paint (the path spec's own props) plus
  `mixValues`.
- **E**: `aloneJobs(doc, id, { unmixed, seen })` in `jobs.ts` (with `loose`)
  for clips, Rasterize, Delete and Copy in selection; `stepIndex` in
  `read.ts`. A hidden layer or recipe now draws alone in every case.
- **G**: `AreaMask` gained `brush` and `subject`/`background`; `maskValues`
  is exported; `fillArea(doc, { color, mask })` and `contentAwareFill(doc,
  mask, …)` take it (its edge at least `FILL_FEATHER`); `areaFillFor`
  returns one. `FillArea`, `AreaFill` and retouch's `areaMask` are gone.
- `chained` moved from director-providers `distort.ts` to `edit.ts`.
- **D (part)**: `layout.ts` measures by `turnedBounds` (skew, corners, warp).
- **K**: `isHeavyJob` and `stepsAreHeavy(steps, groups?)` in `jobs.ts` walk
  the jobs with their clips and leave out hidden ones; Samples, Quick and
  `describe.ts` `isHeavyTool` use it (the editor re-exports it).
- **L**: `packages/engine-director/test/fixtures.ts` (`EMPTY`, `after`,
  `layered`, `add`, `tools`).

Left, and why:

- engine `svg/import/geometry.ts:103` still maps points itself: branch A
  owns the file and switches to `mapPath`.
- `check/provider.ts` rotation-only bounds and the editor's second
  `placedItems`, and director-providers' `connect()` copies in tests: D.
- `eraseInArea` keeps a board it empties (Photoshop keeps an empty layer);
  `withoutSteps` is there if that should change.
- editor `canvas-handles/ui/path-handles.tsx` shifts a point's handles
  itself; it keeps `null` handles, a UI concern left alone.

## F, done (2026-10-08)

What a kind can do is on its spec (`layers/define.ts`); code asks the spec:

- `vector?: VectorLayer` (`layers/vector.ts`): `draw(props, image, loaded?)`
  → `VectorDrawing { place, marks }`, each mark a `trace(VectorTracer)`
  with `fill` (`Fill`), `fillRule`, `stroke` (`VectorStroke`, dashes
  resolved) and `shadow`; `can(props)` and `load(props, image)` for text,
  whose outlines load. Declared in `shape/`, `path/`, `fill/`, `text/`
  `vector.ts`. Replaced `VECTOR_KINDS`, `vectorMarkup`'s kind chain
  (`shapeMarkup`, `pathMarkup`, `textMarkup`, the fill `<rect>`, now a
  path), the plan's `VECTOR_KINDS`/`isOutlinable` checks and the worker's
  `layer.kind === 'text'` load in `svgVectors`.
- `outline?: LayerOutline` (`(props, box) → { path, fillRule }`, 0–1 of
  the box) on shape and path: replaced `SHAPE`/`PATH` and `outlineOf` in
  `paths.ts` (`isShapeStep`, `isCombinable`, `shapeOutlines`' rule) and
  the kinds in `drawsVectors`. The tools a conversion makes are
  `PATH_TOOL`/`SHAPE_TOOL` in `read.ts` (`text-path.ts`, `path-points.ts`).
- Flags `picture`, `content`, `retouch`, looked up by `layerIs`,
  `kindsWith` and the type `KindWith<F>` (defineLayer keeps declared
  types): replaced `PICTURE_KINDS` (`distort.ts`, editor `step-handles.ts`),
  `CONTENT` (engine-director `layers.ts`; the audit said engine-tools) and
  `RETOUCH_KINDS`/`RetouchKind` (now derived, still exported).
- `drawsVectors` vs `fill`: kinds with an `outline` (shape, path). A fill
  stays a vector in the file, but alone it is a tint and the file would be
  the photo plus a rectangle, so it is not offered (unchanged behaviour,
  tested).
- Format-neutral: `svg/plan.ts` → `vector/plan.ts` (`vectorPlan`,
  `PlanPart`, `VectorPart`, `VectorClip`); `vector/drawing.ts`
  (`layerDrawing`, `drawPart` → `DrawnPart`) loads and draws each part, so
  `VectorWriter.vectors(part: DrawnPart, image)` only writes marks and is
  no longer async or nullable (the loop falls back to a picture).
- Tests: engine `test/layers/capabilities.test.ts` registers a kind and
  engine-director `test/capabilities.test.ts` patches specs, showing each
  capability alone switches it on.

Left, and why:

- **Board bent like a picture**: not clean here. A board has no props of
  its own and no box; bending one needs a stored corners/warp (a new prop
  kind or a hidden `prop.transform`, shown in Properties, MCP schemas and
  locale-ko), the box to bend from (what is drawn, which changes as items
  move), canvas handles on `GroupHandles`, `vectorPlan` treating a bent
  board as a picture, and `reshape` reaching boards (D's providers). The
  worker part is small: in `computeBoard`, `drawDistorted(buffer, box,
  size)` before `blendOver`.
- `bitmap` is not `content`, as before (`CONTENT` left it out): Pixels come
  from baking or import, already on a board. Declaring it is one line.
- `textStepProps` (`kind === 'text'`) and `svg-import.ts`'s tool ids name
  one kind on purpose; `layout.ts`, director-providers and the editor's
  `draw.ts`/`draw-overlay.tsx` kind checks are D's or UI.

## F4b, done (2026-10-08)

Vector PDF is a second `VectorWriter` over the same plan and loop; nothing
in the plan or the kinds changed.

- **Reused**: `vectorPlan`, `drawPart`/`DrawnPart`, `writeVectorFile` (B),
  each kind's `vector` (F), `fillOf`/`gradientLine`/`dashPattern` through
  the marks (A), `placementLinear` for the box, `tracePath` for vector
  masks, `drawOnClear` + `cutToDrawn` for pictures.
- **Extracted, now shared**: `core/arcs.ts` (`arcCubics`, `cornerArc`,
  `traceRoundRect`) from `PathRecorder`, used by it, `PdfPathWriter` and
  `SvgPathWriter`'s round rectangle; `basePicture` (plain color, JPEG or
  lossless) from the SVG writer; `cutToDrawn` under `cropToDrawn`;
  `photoPageScale` from the `pdf` output.
- **Extended, not duplicated**: `render/export/pdf-file.ts` became the one
  PDF byte writer (`PdfFile` objects and xref, `PdfResources`, `pdfImage`,
  `pdfCatalog`, `rgbaPlanes`); `writePdf` (the `pdf` output) runs on it.
- **New**: `pdf/path-writer.ts` (`PdfPathWriter implements VectorTracer`),
  `pdf/vectors.ts` (`PdfVectors`: marks, shadings, soft masks, groups,
  clips, pictures, the page), `render/export/vector-pdf.ts` (worker:
  pictures as Flate/JPEG XObjects), worker request `vector-pdf`,
  `renderEngine.vectorPdf`, editor `exportedFile(…, 'pdf')`.
- **Open/closed**: `VectorWriter.writes?(part)` lets a format send a part
  it can't say to a picture; PDF uses it for shadows (no blur in PDF).

Left, and why:

- MCP `export`/`save_file` `format: "pdf"`: director-providers was being
  reshaped on another branch; one enum value and its description.
- `apps/web/test-e2e/vector-pdf.spec.ts` uses that MCP format, so it runs
  once the enum has `pdf`.
- A transparent gradient end fades the color to black as SVG and the
  canvas do (`rgba(0,0,0,0)`); content streams are not compressed.
