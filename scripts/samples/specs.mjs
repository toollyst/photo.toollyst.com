// The samples on Home (designs 18–21), as made: each from an Unsplash photo
// (pinned by id, at a working width) or a blank canvas, what was asked when
// an AI made it, and each moment as the run script that did it. Photo edits
// and Illustrator's side (shapes, Pathfinder, type to outlines, Image Trace,
// arranging) take turns, so Home shows both. `pnpm samples:make` makes them
// again; see make.mjs.
//
// An AI sample shows the work, not a plan: each moment is one action (its
// replay names the tool it calls), starting rough and changing it, with a
// `check` whose real findings the next moment fixes. `memo` holds what
// earlier moments returned (ids), as an agent remembers them.

export const SAMPLES = [
  {
    id: 'roastery-logo',
    name: 'Roastery logo',
    made: 'ai',
    canvas: { width: 1200, height: 1200, background: '#f3ebe0' },
    asked:
      'A round logo for my coffee roastery, Ember & Oak, since 2019. It has to print on cups and bags.',
    moments: [
      {
        label: 'Outer circle',
        say: 'A round badge to start: one dark roast circle.',
        code: `const c = await photo.addLayer({ toolId: "layer:shape", values: { shape: "ellipse", fill: "#3b2416", placement: { x: 0.1, y: 0.1, width: 0.8, height: 0.8, rotation: 0 } }, layerId: null }); return { outer: c.stepId, outerLayer: c.layerId };`,
      },
      {
        label: 'Inner circle',
        say: 'A slightly smaller circle on top, where the ring will open.',
        code: `const c = await photo.addLayer({ toolId: "layer:shape", values: { shape: "ellipse", fill: "#c8873a", placement: { x: 0.13, y: 0.13, width: 0.74, height: 0.74, rotation: 0 } }, layerId: memo.outerLayer }); return { inner: c.stepId };`,
      },
      {
        label: 'Cut the ring',
        say: 'Subtracting the small circle from the big one: one ring, as a single path.',
        code: `const r = await photo.combineShapes({ ids: [memo.outer, memo.inner], op: "subtract" }); return { ring: r.stepId };`,
      },
      {
        label: 'Dark center',
        say: 'Inside the ring, a dark disc with a little air around it, for the mark and the name.',
        code: `const c = await photo.addLayer({ toolId: "layer:shape", values: { shape: "ellipse", fill: "#3b2416", placement: { x: 0.155, y: 0.155, width: 0.69, height: 0.69, rotation: 0 } }, layerId: memo.outerLayer }); return { disc: c.stepId };`,
      },
      {
        label: 'Coffee bean',
        say: 'The mark: a coffee bean, an ellipse turned on its side.',
        code: `const b = await photo.addLayer({ toolId: "layer:shape", values: { shape: "ellipse", fill: "#c8873a", placement: { x: 0.415, y: 0.23, width: 0.17, height: 0.25, rotation: 30 } }, layerId: memo.outerLayer }); return { bean: b.stepId };`,
      },
      {
        label: 'Crease',
        say: 'Its crease with the pen: an S-shaped sliver down the middle, in the bean’s own box.',
        code: `const p = (x, y) => ({ x, y }); const c = await photo.addLayer({ toolId: "layer:path", values: { fill: "#f3ebe0", path: [{ closed: true, points: [ { ...p(0.5, 0.02), in: p(0.48, 0.2), out: p(0.39, 0.2) }, { ...p(0.46, 0.5), in: p(0.39, 0.38), out: p(0.53, 0.62) }, { ...p(0.5, 0.98), in: p(0.6, 0.8), out: p(0.68, 0.8) }, { ...p(0.545, 0.5), in: p(0.61, 0.62), out: p(0.48, 0.38) } ] }], placement: { x: 0.415, y: 0.23, width: 0.17, height: 0.25, rotation: 30 } }, layerId: memo.outerLayer }); return { crease: c.stepId };`,
      },
      {
        label: 'Cut the crease',
        say: 'The crease should be a real gap, not cream paint: subtracting it from the bean, so whatever sits behind shows through.',
        code: `const r = await photo.combineShapes({ ids: [memo.bean, memo.crease], op: "subtract" }); return { bean: r.stepId };`,
      },
      {
        label: 'Copper gradient',
        say: 'A roasted-copper gradient across the bean, three colors, light at the top.',
        code: `await photo.setValues({ stepId: memo.bean, values: { fillStyle: "gradient", fill: "#f0b46a", fillStops: [{ at: 50, color: "#c8873a" }], fillEnd: "#8a4f1e", fillAngle: 160 } });`,
      },
      {
        label: 'Name',
        say: 'The name under the bean, in a serif with some warmth.',
        code: `const t = await photo.addLayer({ toolId: "layer:text", values: { text: "EMBER & OAK", font: "g:Playfair Display", weight: 700, color: "#f3ebe0", align: "center", position: "free", placement: { x: 0.22, y: 0.53, width: 0.56, height: 0.09, rotation: 0 } }, layerId: memo.outerLayer }); return { name: t.stepId };`,
      },
      {
        label: 'Roasters line',
        say: 'What they do, small and spaced out, in copper.',
        code: `const t = await photo.addLayer({ toolId: "layer:text", values: { text: "COFFEE ROASTERS", font: "g:Montserrat", weight: 700, letterSpacing: 30, color: "#c8873a", align: "center", position: "free", placement: { x: 0.3, y: 0.655, width: 0.4, height: 0.03, rotation: 0 } }, layerId: memo.outerLayer }); return { roasters: t.stepId, findings: (await photo.check({})).findings };`,
      },
      {
        label: 'Year',
        say: 'The year below, small, in cream.',
        code: `const t = await photo.addLayer({ toolId: "layer:text", values: { text: "EST. 2019", font: "g:Montserrat", weight: 700, letterSpacing: 20, color: "#f3ebe0", align: "center", position: "free", placement: { x: 0.42, y: 0.73, width: 0.16, height: 0.025, rotation: 0 } }, layerId: memo.outerLayer }); return { est: t.stepId };`,
      },
      {
        label: 'Stars beside it',
        say: 'Two small stars, set in a row with the year, not placed by eye.',
        code: `const star = () => photo.addLayer({ toolId: "layer:shape", values: { shape: "star", points: 5, depth: 50, fill: "#c8873a", placement: { x: 0.45, y: 0.73, width: 0.03, height: 0.03, rotation: 0 } }, layerId: memo.outerLayer }); const a = await star(); const b = await star(); await photo.arrange({ ids: [a.stepId, memo.est, b.stepId], how: "row", within: [0.34, 0.715, 0.32, 0.05], gap: 0.02 }); return { stars: [a.stepId, b.stepId] };`,
      },
      {
        label: 'Type to outlines',
        say: 'The name is the part a printer must get exactly right, so it becomes outlines: paths that draw the same with or without the font.',
        code: `const a = await photo.layer({ id: memo.name, action: "to_path" }); return { name: a.pathId, findings: (await photo.check({})).findings };`,
      },
    ],
  },
  {
    id: 'postcard',
    name: 'Alps postcard',
    made: 'ai',
    photo: {
      unsplash: 'z_f2JrBRbOg',
      image: 'https://images.unsplash.com/photo-1603979649806-5299879db16b',
      width: 1400,
      by: 'Ansgar Scheffold',
    },
    photoName: 'coast.jpg',
    asked:
      "Turn my lake photo into a vintage postcard. It's Bachalpsee, in Switzerland.",
    moments: [
      {
        label: 'Richer sunset',
        say: 'It is already postcard-shaped. First the sunset: a little more color in the pink and the grass, the way old postcards were tinted.',
        code: `await photo.addTool({ toolId: "adjust-colors", values: { vibrance: 25, contrast: 8 } });`,
      },
      {
        label: 'ALPS, big',
        say: 'The place name across the middle, as big as the mountains allow, in white.',
        code: `const t = await photo.addLayer({ toolId: "layer:text", values: { text: "ALPS", font: "g:Anton", weight: 400, color: "#ffffff", align: "center", position: "free", placement: { x: 0.06, y: 0.26, width: 0.88, height: 0.46, rotation: 0 } }, layerId: null }); return { name: t.stepId, nameLayer: t.layerId, f: (await photo.check({})).findings };`,
      },
      {
        label: 'Letters as windows',
        say: 'The check gives white over pink sky and snow only 2:1. Rather than fight a busy scene, turn it around, like old large-letter postcards: a cream band with the letters cut out of it, so the lake and the peaks show through them.',
        code: `const b = await photo.addLayer({ toolId: "layer:shape", values: { shape: "rect", fill: "#f3e9d2", placement: { x: -0.01, y: 0.19, width: 1.02, height: 0.46, rotation: 0 } }, layerId: null }); await photo.clip({ ids: [b.stepId], by: memo.name, hide: true }); await photo.setValues({ stepId: b.stepId, values: { maskInvert: true } }); return { band: b.stepId, bandLayer: b.layerId };`,
      },
      {
        label: 'Greetings from',
        say: 'The cream left of the A is the classic spot: Greetings from the, in a red script.',
        code: `const t = await photo.addLayer({ toolId: "layer:text", values: { text: "Greetings\\nfrom the", font: "g:Pacifico", weight: 400, color: "#c2362b", align: "center", position: "free", placement: { x: 0.025, y: 0.3, width: 0.19, height: 0.22, rotation: -8 } }, layerId: memo.bandLayer }); return { hello: t.stepId };`,
      },
      {
        label: 'Where exactly',
        say: 'The right side balances it: which lake, which country, small and in the dusk blue from the sky.',
        code: `const t = await photo.addLayer({ toolId: "layer:text", values: { text: "BACHALPSEE\\nSWITZERLAND", font: "g:Montserrat", weight: 700, color: "#2d3a63", align: "center", position: "free", letterSpacing: 12, lineHeight: 1.5, placement: { x: 0.79, y: 0.37, width: 0.18, height: 0.08, rotation: 0 } }, layerId: memo.bandLayer }); return { where: t.stepId, f: (await photo.check({})).findings };`,
      },
      {
        label: 'Off the edge',
        say: 'The check: Greetings sits 2.8% from the left edge, too close for a card that gets printed. In a little, still clear of the A.',
        code: `await photo.transform({ ids: [memo.hello], by: [0.012, 0] }); return (await photo.check({})).findings;`,
      },
      {
        label: 'Thin frame',
        say: 'A postcard has a border. There is a ready-made thin frame; in cream, it ties the top and bottom of the photo to the band.',
        code: `const made = await photo.addReadyMade({ presetId: "thin-frame" }); return { frame: made.layerId, frameParts: made.added.map(a => [a.stepId, a.toolId]) };`,
      },
      {
        label: 'Frame behind the band',
        say: 'Checking it: the frame’s line cuts right through Greetings and the lake’s name. It goes behind the band, so the banner sits on top like it was pasted over, and turns cream to match it.',
        code: `await photo.move({ id: memo.frame, direction: "down" }); await photo.setValues({ stepId: memo.frameParts[1][0], values: { stroke: "#f3e9d2", strokeWidth: 0.8 } }); return (await photo.check({})).findings;`,
      },
      {
        label: 'Check',
        say: 'The check still counts the frame’s box around the words; its line now runs under the band and touches none of them. Done.',
        code: `return (await photo.check({})).findings;`,
      },
    ],
  },
  {
    id: 'weather-icons',
    name: 'Weather icons',
    made: 'ai',
    canvas: { width: 1600, height: 1000, background: '#eef2f7' },
    asked:
      'A set of weather icons for my app: sunny, cloudy, rain, storm, snow and windy. Flat, all in one style.',
    moments: [
      {
        label: 'Sun rays',
        say: 'Starting with sunny: the rays as one twelve-point star, soft yellow.',
        code: `const box = (x, y, w, h, rotation = 0) => ({ x: x / 1600, y: y / 1000, width: w / 1600, height: h / 1000, rotation }); const s = await photo.addLayer({ toolId: "layer:shape", values: { shape: "star", points: 12, depth: 30, fill: "#ffd166", placement: box(220, 200, 200, 200) }, layerId: null }); return { sunny: s.layerId };`,
      },
      {
        label: 'Sun disc',
        say: 'And the sun itself on top, a deeper yellow.',
        code: `const box = (x, y, w, h, rotation = 0) => ({ x: x / 1600, y: y / 1000, width: w / 1600, height: h / 1000, rotation }); await photo.addLayer({ toolId: "layer:shape", values: { shape: "ellipse", fill: "#f9a826", placement: box(262, 242, 116, 116) }, layerId: memo.sunny });`,
      },
      {
        label: 'Cloud from circles',
        say: 'Cloudy next. A cloud is three circles on a rounded bar.',
        code: `const box = (x, y, w, h, rotation = 0) => ({ x: x / 1600, y: y / 1000, width: w / 1600, height: h / 1000, rotation }); const add = (shape, b, radius = 0) => photo.addLayer({ toolId: "layer:shape", values: { shape, radius, fill: "#a9bccf", placement: b }, layerId: memo.cloudy ?? null }); const bar = await add("rect", box(690, 310, 220, 60), 50); memo.cloudy = bar.layerId; const a = await add("ellipse", box(685, 270, 100, 100)); const b = await add("ellipse", box(740, 215, 140, 140)); const c = await add("ellipse", box(828, 278, 84, 84)); return { cloudy: bar.layerId, cloudParts: [bar.stepId, a.stepId, b.stepId, c.stepId] };`,
      },
      {
        label: 'Unite',
        say: 'Uniting the four into one cloud path, so it can be copied and recolored as one.',
        code: `const r = await photo.combineShapes({ ids: memo.cloudParts, op: "unite" }); return { cloud: r.stepId };`,
      },
      {
        label: 'Copy for rain',
        say: 'Rain uses the same cloud: a copy in the next cell, a shade darker.',
        code: `const d = await photo.layer({ id: memo.cloudy, action: "duplicate" }); const cloud = d.added.find(a => a.stepId).stepId; await photo.transform({ ids: [d.copyId], by: [0.3, 0] }); await photo.setValues({ stepId: cloud, values: { fill: "#8ea3b8" } }); return { rainy: d.copyId };`,
      },
      {
        label: 'Raindrops',
        say: 'Three drops under it, drawn with the pen: a point at the top, round at the bottom.',
        code: `const drop = { closed: true, points: [ { x: 0.5, y: 0, in: null, out: { x: 0.5, y: 0.2 } }, { x: 1, y: 0.68, in: { x: 0.9, y: 0.4 }, out: { x: 1, y: 0.86 } }, { x: 0.5, y: 1, in: { x: 0.78, y: 1 }, out: { x: 0.22, y: 1 } }, { x: 0, y: 0.68, in: { x: 0, y: 0.86 }, out: { x: 0.1, y: 0.4 } } ] }; const ids = []; for (const x of [1210, 1270, 1330]) { const d = await photo.addLayer({ toolId: "layer:path", values: { path: [drop], fill: "#4a90d9", placement: { x: x / 1600, y: 0.39, width: 26 / 1600, height: 0.04, rotation: 15 } }, layerId: memo.rainy }); ids.push(d.stepId); } return { drops: ids };`,
      },
      {
        label: 'Copy for storm',
        say: 'Storm: another copy, on the second row, the darkest of the clouds.',
        code: `const d = await photo.layer({ id: memo.cloudy, action: "duplicate" }); const cloud = d.added.find(a => a.stepId).stepId; await photo.transform({ ids: [d.copyId], by: [-0.3, 0.4] }); await photo.setValues({ stepId: cloud, values: { fill: "#5f7184" } }); return { stormy: d.copyId };`,
      },
      {
        label: 'Lightning bolt',
        say: 'A bolt from under the cloud, a zigzag drawn point by point.',
        code: `const p = (x, y) => ({ x, y, in: null, out: null }); const b = await photo.addLayer({ toolId: "layer:path", values: { path: [{ closed: true, points: [p(0.55, 0), p(0.1, 0.55), p(0.45, 0.55), p(0.3, 1), p(0.9, 0.38), p(0.55, 0.38), p(0.75, 0)] }], fill: "#ffc93c", placement: { x: 300 / 1600, y: 0.735, width: 60 / 1600, height: 0.11, rotation: 0 } }, layerId: memo.stormy }); return { bolt: b.stepId };`,
      },
      {
        label: 'Copy for snow',
        say: 'Snow: a copy beside the storm, light and cold.',
        code: `const d = await photo.layer({ id: memo.cloudy, action: "duplicate" }); const cloud = d.added.find(a => a.stepId).stepId; await photo.transform({ ids: [d.copyId], by: [0, 0.4] }); await photo.setValues({ stepId: cloud, values: { fill: "#b9c8d8" } }); return { snowy: d.copyId };`,
      },
      {
        label: 'Snowflakes',
        say: 'Three flakes: six-point stars with deep cuts, so they read as flakes, not stars.',
        code: `const ids = []; for (const x of [728, 788, 848]) { const f = await photo.addLayer({ toolId: "layer:shape", values: { shape: "star", points: 6, depth: 72, fill: "#6fa8dc", placement: { x: x / 1600, y: 0.785, width: 32 / 1600, height: 0.032, rotation: 0 } }, layerId: memo.snowy }); ids.push(f.stepId); } return { flakes: ids };`,
      },
      {
        label: 'Wind',
        say: 'Windy has no cloud: three strokes of wind, open paths with a curl at the end.',
        code: `const line = (y, len) => ({ closed: false, points: [ { x: 0, y, in: null, out: null }, { x: len, y, in: null, out: { x: len + 0.2, y } }, { x: len + 0.12, y: y - 0.22, in: { x: len + 0.24, y: y - 0.2 }, out: { x: len, y: y - 0.24 } }, { x: len, y: y - 0.12, in: { x: len - 0.02, y: y - 0.2 }, out: null } ] }); const w = await photo.addLayer({ toolId: "layer:path", values: { path: [line(0.3, 0.62), line(0.62, 0.78), line(0.94, 0.5)], fill: "transparent", stroke: "#7f93a8", strokeWidth: 1.2, placement: { x: 1180 / 1600, y: 0.62, width: 200 / 1600, height: 0.16, rotation: 0 } }, layerId: null }); return { windy: w.layerId, wind: w.stepId };`,
      },
      {
        label: 'Bigger details',
        say: 'Looking at all six, the drops and flakes are too fine to read at icon size: scaling each group up by half.',
        code: `await photo.transform({ ids: memo.drops, scale: 1.5 }); await photo.transform({ ids: memo.flakes, scale: 1.5 }); await photo.transform({ ids: [memo.bolt], scale: 1.25 });`,
      },
      {
        label: 'Names',
        say: 'A name under each, small and quiet, on the icon’s own layer.',
        code: `const at = { [memo.sunny]: [320, 0.43, "Sunny"], [memo.cloudy]: [800, 0.43, "Cloudy"], [memo.rainy]: [1280, 0.43, "Rain"], [memo.stormy]: [320, 0.86, "Storm"], [memo.snowy]: [800, 0.86, "Snow"], [memo.windy]: [1280, 0.86, "Windy"] }; for (const [layerId, [x, y, text]] of Object.entries(at)) { await photo.addLayer({ toolId: "layer:text", values: { text, font: "g:Inter", weight: 400, color: "#5b6b7d", align: "center", position: "free", placement: { x: (x - 80) / 1600, y, width: 160 / 1600, height: 0.035, rotation: 0 } }, layerId }); } return { findings: (await photo.check({})).findings };`,
      },
      {
        label: 'Labels lower',
        say: 'The check says a drop sits on “Rain” (the bolt over its cloud is meant). Moving every name down the same amount, so the row still lines up.',
        code: `const p = await photo.getPhoto({}); const names = p.layers.flatMap(l => l.contains ?? []).filter(c => c.toolId === "layer:text").map(c => c.stepId); await photo.transform({ ids: names, by: [0, 0.035] }); return { names, findings: (await photo.check({})).findings };`,
      },
      {
        label: 'Even grid',
        say: 'Placed by eye, the six sit a little unevenly (wind most of all). Arranging them on a true 3 × 2 grid.',
        code: `await photo.arrange({ ids: [memo.sunny, memo.cloudy, memo.rainy, memo.stormy, memo.snowy, memo.windy], how: "grid", columns: 3, within: [0.08, 0.1, 0.84, 0.8], gap: 0.08 });`,
      },
      {
        label: 'Name the layers',
        say: 'Last, each layer named for its icon, so the set is easy to find your way around.',
        code: `const names = { [memo.sunny]: "Sunny", [memo.cloudy]: "Cloudy", [memo.rainy]: "Rain", [memo.stormy]: "Storm", [memo.snowy]: "Snow", [memo.windy]: "Windy" }; for (const [id, name] of Object.entries(names)) await photo.layer({ id, action: "rename", name });`,
      },
      {
        label: 'Names on one line',
        say: 'The grid centered each icon in its cell, and the sun is taller than a cloud, so the names no longer line up. Moving each icon down to the lowest name in its row.',
        code: `const p = await photo.getPhoto({}); const labelOf = async (board) => { const l = p.layers.find(x => (x.id ?? x.groupId) === board); const t = l.contains.find(c => c.toolId === "layer:text"); return (await photo.getPhoto({ detail: t.stepId })).values.placement.y; }; const moved = []; for (const row of [[memo.sunny, memo.cloudy, memo.rainy], [memo.stormy, memo.snowy, memo.windy]]) { const ys = await Promise.all(row.map(labelOf)); const low = Math.max(...ys); for (const [i, board] of row.entries()) if (low - ys[i] > 0.001) { await photo.transform({ ids: [board], by: [0, low - ys[i]] }); moved.push(board); } } return { moved, findings: (await photo.check({})).findings.filter(f => !(f.ids ?? []).includes(memo.bolt)) };`,
      },
    ],
  },
  {
    id: 'festival-lineup',
    name: 'Festival lineup',
    made: 'ai',
    canvas: { width: 1080, height: 1350, background: '#1b1035' },
    asked:
      'A poster for our festival, Sunset Sounds: Maya Rose headlining, with The Night Shift, Koi and Dune Boys. Sat 23 August, Harbour Park. Start from a blank page.',
    moments: [
      {
        label: 'Sunset sky',
        say: 'An empty portrait canvas. First the sky: a sunset gradient from deep violet at the top down to orange.',
        code: `const g = await photo.addLayer({ toolId: "layer:gradient", values: { from: "#2a1250", to: "#ff8a3d", stops: [{ at: 55, color: "#c2367a" }], angle: 0, reach: 100, mix: "source-over", opacity: 100 }, layerId: null }); return { sky: g.stepId };`,
      },
      {
        label: 'Sky the right way up',
        say: 'Looking at it: upside down, the orange is at the top. A sunset glows at the horizon, so the gradient turns around.',
        code: `await photo.setValues({ stepId: memo.sky, values: { angle: 180 } });`,
      },
      {
        label: 'The sun',
        say: 'A big sun sitting low in the middle, yellow fading to pink, the poster’s one image.',
        code: `const s = await photo.addLayer({ toolId: "layer:shape", values: { shape: "ellipse", fillStyle: "gradient", fill: "#ffe066", fillEnd: "#ff4f7b", fillAngle: 180, placement: { x: 0.18, y: 0.1, width: 0.64, height: 0.512, rotation: 0 } }, layerId: null }); return { sun: s.stepId, sunLayer: s.layerId };`,
      },
      {
        label: 'Lit from above',
        say: 'The yellow runs sideways. A setting sun is brightest on top and reddens toward the horizon.',
        code: `await photo.setValues({ stepId: memo.sun, values: { fillAngle: 90 } });`,
      },
      {
        label: 'Retro stripes',
        say: 'Now the look of the poster: the lower half of the sun sliced into bands that thin out toward the horizon. The bands are drawn as shapes, and the sun shows only through them.',
        code: `const rows = [[0.08, 0.3], [0.395, 0.035], [0.442, 0.028], [0.486, 0.024], [0.53, 0.02], [0.574, 0.016]]; let layer = null; for (const [y, h] of rows) { const r = await photo.addLayer({ toolId: "layer:shape", values: { shape: "rect", fill: "#ffffff", placement: { x: 0.15, y, width: 0.7, height: h, rotation: 0 } }, layerId: layer }); layer = r.layerId; } await photo.clip({ ids: [memo.sunLayer], by: layer, hide: true }); return { bands: layer };`,
      },
      {
        label: 'Festival name',
        say: 'The festival’s name right under the sun, as wide as the sun is.',
        code: `const t = await photo.addLayer({ toolId: "layer:text", values: { text: "SUNSET SOUNDS", font: "g:Bebas Neue", weight: 400, color: "#ffffff", align: "center", position: "free", letterSpacing: 6, placement: { x: 0.08, y: 0.63, width: 0.84, height: 0.1, rotation: 0 } }, layerId: null }); return { name: t.stepId };`,
      },
      {
        label: 'The lineup',
        say: 'The lineup in three sizes: the headliner, the rest of the night, then the date and place. Stacked with arrange so the gaps match.',
        code: `const a = await photo.addLayer({ toolId: "layer:text", values: { text: "MAYA ROSE", font: "g:Montserrat", weight: 900, color: "#ffe066", align: "center", position: "free", letterSpacing: 10, placement: { x: 0.2, y: 0.76, width: 0.6, height: 0.05, rotation: 0 } }, layerId: null }); const b = await photo.addLayer({ toolId: "layer:text", values: { text: "THE NIGHT SHIFT  ·  KOI  ·  DUNE BOYS", font: "g:Montserrat", weight: 700, color: "#ffffff", align: "center", position: "free", letterSpacing: 6, placement: { x: 0.15, y: 0.83, width: 0.7, height: 0.03, rotation: 0 } }, layerId: a.layerId }); const c = await photo.addLayer({ toolId: "layer:text", values: { text: "SAT 23 AUGUST  ·  HARBOUR PARK", font: "g:Montserrat", weight: 400, color: "#ffffff", align: "center", position: "free", letterSpacing: 6, placement: { x: 0.2, y: 0.9, width: 0.6, height: 0.022, rotation: 0 } }, layerId: a.layerId }); await photo.arrange({ ids: [a.stepId, b.stepId, c.stepId], how: "column", within: [0.08, 0.76, 0.84, 0.16], gap: 0.03 }); return { head: a.stepId, rest: b.stepId, when: c.stepId, lineup: a.layerId, f: (await photo.check({})).findings };`,
      },
      {
        label: 'Headliner in violet',
        say: 'The check: yellow on the bright end of the sky is 2.8:1, and the headliner is the one name that must read. It takes the violet from the top of the sky instead, dark on light, which ties the top of the poster to the bottom.',
        code: `await photo.setValues({ stepId: memo.head, values: { color: "#2a1250" } }); return (await photo.check({})).findings;`,
      },
      {
        label: 'Glow',
        say: 'Last, the sun should give off light: a soft orange glow around it. It hazes the gaps a little, like heat over water.',
        code: `await photo.setValues({ stepId: memo.sunLayer, values: { styleGlow: true, styleGlowColor: "#ff9a5a", styleGlowOpacity: 70, styleGlowSize: 6, styleGlowSpread: 0 } }); return (await photo.check({})).findings;`,
      },
    ],
  },
  {
    id: 'fox-trace',
    name: 'Fox poster',
    made: 'ai',
    photo: {
      unsplash: 'Powgsxla7Es',
      image: 'https://images.unsplash.com/photo-1742787584125-d94d44334047',
      width: 1400,
      by: 'Cody Boileau',
    },
    photoName: 'fox.jpg',
    asked: 'Turn my fox photo into a flat vector poster I can print big.',
    moments: [
      {
        label: 'Crop 4:5',
        say: 'A tall poster frame around the face, the ears near the top.',
        code: `await photo.addTool({ toolId: "crop-image", values: { aspect: "4:5", area: { x: 0.2, y: 0, width: 0.6, height: 1 } } });`,
      },
      {
        label: 'Trace',
        say: 'Image Trace, as flat art: six colors to start, the fewest that might still read as a fox.',
        code: `const t = await photo.trace({ preset: "logo", colors: 6 }); return { trace: t.layerId, paths: t.paths ?? t.added, raw: Object.keys(t) };`,
      },
      {
        label: 'Trace again, 10 colors',
        say: 'With six, the eyes and nose melt into the grey behind: the face loses its look. Tracing again with ten.',
        code: `await photo.remove({ id: memo.trace }); const t = await photo.trace({ preset: "logo", colors: 10 }); return { trace: t.layerId, paths: t.paths };`,
      },
      {
        label: 'Recolor the ground',
        say: 'The traced background is a dull grey. Each color is its own path, so recoloring it is one fill: a deep teal, the orange’s opposite.',
        code: `const ground = memo.paths[0].stepId; await photo.setValues({ stepId: ground, values: { fill: "#123a40" } }); return { ground };`,
      },
      {
        label: 'Brighter fur',
        say: 'Against teal the fur looks muddy. Pushing the three fur tones toward a clean, printable orange.',
        code: `const by = Object.fromEntries(memo.paths.map(p => [p.fill, p.stepId])); const to = { "#955a1e": "#d2621b", "#986a3a": "#d97b35", "#ba884b": "#f0a24f" }; for (const [from, fill] of Object.entries(to)) await photo.setValues({ stepId: by[from], values: { fill } });`,
      },
      {
        label: 'Title',
        say: 'The name along the bottom, tall and narrow, in the cream of the chest.',
        code: `const t = await photo.addLayer({ toolId: "layer:text", values: { text: "RED FOX", font: "g:Bebas Neue", weight: 400, color: "#f3ead8", letterSpacing: 8, align: "center", position: "free", placement: { x: 0.18, y: 0.84, width: 0.64, height: 0.12, rotation: 0 } }, layerId: null }); return { title: t.stepId, findings: (await photo.check({})).findings };`,
      },
      {
        label: 'Teal band',
        say: 'Cream on the pale chest fur only reaches 1.9:1. A band of the ground’s teal across the bottom, under the name: the fox rises out of it.',
        code: `const p = await photo.getPhoto({}); const layer = p.layers.find(l => (l.contains ?? []).some(c => c.stepId === memo.title)); const b = await photo.addLayer({ toolId: "layer:shape", values: { shape: "rect", fill: "#123a40", placement: { x: -0.01, y: 0.81, width: 1.02, height: 0.2, rotation: 0 } }, layerId: layer.id ?? layer.groupId }); await photo.move({ id: b.stepId, direction: "down" }); return { band: b.stepId, findings: (await photo.check({})).findings.filter(f => f.issue !== "overlap") };`,
      },
    ],
  },
  {
    id: 'flower-card',
    name: 'Thank-you card',
    made: 'hand',
    photo: {
      unsplash: '7K6bBe6eIIQ',
      image: 'https://images.unsplash.com/photo-1589095181425-c038b3871b6a',
      width: 1400,
      by: 'mohsen ameri',
    },
    photoName: 'flowers.jpg',
    moments: [
      {
        label: 'Crop 4:5',
        code: `await photo.addTool({ toolId: "crop-image", values: { aspect: "4:5", area: { x: 0, y: 0.04, width: 1, height: 0.8333 } } });`,
      },
      {
        label: 'Film Effect',
        code: `await photo.addTool({ toolId: "film-effect", values: { look: "golden", amount: 60, grain: 20, vignette: 25 } });`,
      },
      {
        label: 'Thank you',
        code: `await photo.addLayer({ toolId: "layer:text", values: { text: "Thank you", font: "g:Great Vibes", weight: 400, color: "#ffffff", align: "center", position: "free", placement: { x: 0.1, y: 0.05, width: 0.8, height: 0.14, rotation: 0 } }, layerId: null });`,
      },
      {
        label: 'Shop name',
        code: `await photo.addLayer({ toolId: "layer:text", values: { text: "BLOOM & CO  ·  FLOWERS FOR EVERY DAY", font: "g:Montserrat", weight: 700, color: "#ffffff", align: "center", position: "free", letterSpacing: 14, placement: { x: 0.12, y: 0.92, width: 0.76, height: 0.022, rotation: 0 } }, layerId: null }); return (await photo.check({})).findings;`,
      },
      {
        label: 'Leaf green',
        code: `const p = await photo.getPhoto({ photoId: null }); const [title] = p.layers.flatMap(l => l.contains ?? []).filter(c => c.toolId === "layer:text"); await photo.setValues({ stepId: title.stepId, values: { color: "#1f3a2a" } });`,
      },
      {
        label: 'Shade',
        code: `const g = await photo.addLayer({ toolId: "layer:gradient", values: { from: "#0e1a10", to: "transparent", angle: 0, reach: 25, mix: "multiply", opacity: 85, mask: "rect", maskArea: { x: 0, y: 0.82, width: 1, height: 0.18 }, maskFeather: 5 }, layerId: null }); await photo.move({ id: g.layerId, direction: "down" }); return (await photo.check({})).findings;`,
      },
    ],
  },
  {
    id: 'mountain-sunset',
    name: 'Mountain sunset',
    made: 'ai',
    canvas: { width: 1600, height: 900, background: '#ffffff' },
    asked:
      'A flat illustration of mountains at sunset for my blog header. The blog is called Trail Notes.',
    moments: [
      {
        label: 'Sky',
        say: 'A dusk sky first: one rectangle, a gradient through three colors, night blue down to peach.',
        code: `const s = await photo.addLayer({ toolId: "layer:shape", values: { shape: "rect", fillStyle: "gradient", fill: "#2b2d6e", fillStops: [{ at: 55, color: "#e0607e" }], fillEnd: "#f7b267", fillAngle: 90, placement: { x: 0, y: 0, width: 1, height: 1, rotation: 0 } }, layerId: null }); return { sky: s.stepId };`,
      },
      {
        label: 'Sun',
        say: 'A low sun with a soft radial glow, where the ridges will cut it.',
        code: `const s = await photo.addLayer({ toolId: "layer:shape", values: { shape: "ellipse", fillStyle: "radial", fill: "#fff4cf", fillEnd: "#ffb35c", placement: { x: 0.54, y: 0.42, width: 0.16, height: 0.2844, rotation: 0 } }, layerId: null }); return { sun: s.stepId };`,
      },
      {
        label: 'Far ridge',
        say: 'The far ridge with the pen, point by point, in a hazy purple.',
        code: `const ridge = (pts) => [{ closed: true, points: [...pts, [1, 1], [0, 1]].map(([x, y]) => ({ x, y, in: null, out: null })) }]; const r = await photo.addLayer({ toolId: "layer:path", values: { path: ridge([[0, 0.7], [0.12, 0.52], [0.2, 0.6], [0.33, 0.42], [0.45, 0.58], [0.52, 0.5], [0.63, 0.64], [0.75, 0.46], [0.88, 0.6], [1, 0.5]]), fill: "#8a5a8c", placement: { x: 0, y: 0, width: 1, height: 1, rotation: 0 } }, layerId: null }); return { far: r.stepId };`,
      },
      {
        label: 'Near ridge',
        say: 'A nearer ridge in front, darker, its peaks between the far ones.',
        code: `const ridge = (pts) => [{ closed: true, points: [...pts, [1, 1], [0, 1]].map(([x, y]) => ({ x, y, in: null, out: null })) }]; const r = await photo.addLayer({ toolId: "layer:path", values: { path: ridge([[0, 0.8], [0.1, 0.66], [0.22, 0.78], [0.36, 0.6], [0.5, 0.76], [0.6, 0.68], [0.72, 0.8], [0.86, 0.62], [1, 0.74]]), fill: "#4a3466", placement: { x: 0, y: 0, width: 1, height: 1, rotation: 0 } }, layerId: null }); return { near: r.stepId };`,
      },
      {
        label: 'Hill',
        say: 'A smooth hill in the front, curved with handles, almost black.',
        code: `const r = await photo.addLayer({ toolId: "layer:path", values: { path: [{ closed: true, points: [ { x: 0, y: 0.86, in: null, out: { x: 0.2, y: 0.8 } }, { x: 0.45, y: 0.88, in: { x: 0.3, y: 0.86 }, out: { x: 0.65, y: 0.91 } }, { x: 1, y: 0.82, in: { x: 0.85, y: 0.8 }, out: null }, { x: 1, y: 1, in: null, out: null }, { x: 0, y: 1, in: null, out: null } ] }], fill: "#211736", placement: { x: 0, y: 0, width: 1, height: 1, rotation: 0 } }, layerId: null }); return { hill: r.stepId, hillLayer: r.layerId };`,
      },
      {
        label: 'Haze on the far ridge',
        say: 'The far ridge reads as flat as the near one. Far things take the sky’s color: a gradient from sky pink at its peaks into purple.',
        code: `await photo.setValues({ stepId: memo.far, values: { fillStyle: "gradient", fill: "#d06a8a", fillEnd: "#7a4f86", fillAngle: 90 } });`,
      },
      {
        label: 'Pines',
        say: 'A few pines on the hill: tall triangles, set along a row at their own sizes.',
        code: `const sizes = [0.07, 0.1, 0.06, 0.12, 0.08]; const ids = []; for (const h of sizes) { const t = await photo.addLayer({ toolId: "layer:shape", values: { shape: "polygon", points: 3, fill: "#211736", placement: { x: 0.05, y: 0.7, width: h * 0.32, height: h, rotation: 0 } }, layerId: memo.hillLayer }); ids.push(t.stepId); } await photo.arrange({ ids, how: "row", within: [0.06, 0.7, 0.28, 0.17], gap: 0.005, align: "end" }); return { pines: ids };`,
      },
      {
        label: 'Taller pines',
        say: 'Against mountains this big the pines read as grass. Twice the size, their feet kept on the hill.',
        code: `await photo.transform({ ids: memo.pines, to: [0.04, 0.63, 0.316, 0.24] });`,
      },
      {
        label: 'Plant them',
        say: 'Now they float above the hill. Down until their feet sink into it, so they grow out of the same dark.',
        code: `await photo.transform({ ids: memo.pines, by: [0, 0.06] });`,
      },
      {
        label: 'Birds',
        say: 'Three birds over the sun: open paths, two curves each, a stroke and no fill.',
        code: `const bird = (x, y, s) => ({ closed: false, points: [ { x, y, in: null, out: { x: x + s * 0.3, y: y - s * 0.35 } }, { x: x + s, y: y + s * 0.15, in: { x: x + s * 0.7, y: y - s * 0.3 }, out: { x: x + s * 1.3, y: y - s * 0.3 } }, { x: x + s * 2, y, in: { x: x + s * 1.7, y: y - s * 0.35 }, out: null } ] }); const b = await photo.addLayer({ toolId: "layer:path", values: { path: [bird(0.1, 0.35, 0.12), bird(0.45, 0.15, 0.09), bird(0.72, 0.42, 0.07)], fill: "transparent", stroke: "#2b2140", strokeWidth: 0.35, placement: { x: 0.52, y: 0.26, width: 0.14, height: 0.12, rotation: 0 } }, layerId: null }); return { birds: b.stepId, findings: (await photo.check({})).findings };`,
      },
      {
        label: 'Blog name',
        say: 'It’s a header, so the blog’s name in the dark of the sky, top left, away from the sun.',
        code: `const t = await photo.addLayer({ toolId: "layer:text", values: { text: "Trail Notes", font: "g:DM Serif Display", weight: 400, color: "#fbe7d3", align: "left", position: "free", placement: { x: 0.06, y: 0.1, width: 0.3, height: 0.11, rotation: 0 } }, layerId: null }); return { title: t.stepId, findings: (await photo.check({})).findings };`,
      },
    ],
  },
  {
    id: 'magazine-cover',
    name: 'Magazine cover',
    made: 'ai',
    photo: {
      unsplash: 'ZlgTYds2_5M',
      image: 'https://images.unsplash.com/photo-1615125945743-d00475149dca',
      width: 1400,
      by: 'Michał Bińkiewicz',
    },
    photoName: 'portrait.jpg',
    asked:
      'Make this a magazine cover. The magazine is AIR, spring issue, and the main story is about slow mornings.',
    moments: [
      {
        label: 'Crop 3:4',
        say: 'A cover is tall. 3:4 around her, with the sky above her head for the name.',
        code: `await photo.addTool({ toolId: "crop-image", values: { aspect: "3:4", area: { x: 0.3, y: 0, width: 0.513, height: 1 } } });`,
      },
      {
        label: 'Masthead: AIR',
        say: 'The name across the top, wide and white, the way covers do it.',
        code: `const t = await photo.addLayer({ toolId: "layer:text", values: { text: "AIR", font: "g:Playfair Display", weight: 900, color: "#ffffff", align: "center", position: "free", placement: { x: 0.06, y: 0.025, width: 0.88, height: 0.2, rotation: 0 } }, layerId: null }); return { mast: t.stepId, mastLayer: t.layerId };`,
      },
      {
        label: 'Check',
        say: 'Checking it: white on those clouds is only 2.2:1. The name has to read on a shelf.',
        code: `return (await photo.check({})).findings;`,
      },
      {
        label: 'Navy masthead',
        say: 'Navy instead, the deepest blue in her sky, so it still belongs to the picture.',
        code: `await photo.setValues({ stepId: memo.mast, values: { color: "#16264a" } }); return (await photo.check({})).findings;`,
      },
      {
        label: 'Darker sky up top',
        say: '2.8 is still short: half the name sits on bright cloud. Better to change what is behind it: the top of the sky goes deep blue, and the name sits under it in white again.',
        code: `const g = await photo.addLayer({ toolId: "layer:gradient", values: { from: "#0d1a3a", to: "transparent", angle: 180, reach: 24, mix: "multiply", opacity: 80 }, layerId: null }); await photo.move({ id: g.layerId, direction: "down" }); await photo.setValues({ stepId: memo.mast, values: { color: "#ffffff" } }); return { sky: g.stepId };`,
      },
      {
        label: 'Check again',
        say: 'And again: the name reads now.',
        code: `return (await photo.check({})).findings;`,
      },
      {
        label: 'Headline',
        say: 'The story goes low, across the pink of her jacket, in the same navy as her sky.',
        code: `const t = await photo.addLayer({ toolId: "layer:text", values: { text: "Slow mornings", font: "g:Playfair Display", weight: 700, color: "#16264a", align: "left", position: "free", placement: { x: 0.05, y: 0.8, width: 0.62, height: 0.085, rotation: 0 } }, layerId: null }); return { head: t.stepId, headLayer: t.layerId };`,
      },
      {
        label: 'Issue line',
        say: 'Under the name, small: which issue this is.',
        code: `const t = await photo.addLayer({ toolId: "layer:text", values: { text: "THE SPRING ISSUE  ·  No. 14", font: "g:Montserrat", weight: 700, color: "#ffffff", align: "center", position: "free", letterSpacing: 20, placement: { x: 0.2, y: 0.225, width: 0.6, height: 0.03, rotation: 0 } }, layerId: memo.mastLayer }); return { issue: t.stepId };`,
      },
      {
        label: 'Face back in the light',
        say: 'Looking at it whole: the dark sky reaches down over her face, and a cover lives on the face. The blue stops above her hair now.',
        code: `await photo.setValues({ stepId: memo.sky, values: { mask: "rect", maskArea: { x: 0, y: 0, width: 1, height: 0.3 }, maskFeather: 8 } }); return (await photo.check({})).findings;`,
      },
      {
        label: 'Navy band',
        say: 'The check also caught the headline: 1.3:1, the navy vanishes into her black top. It gets its own ground, a navy band along the bottom, and turns white on it.',
        code: `const b = await photo.addLayer({ toolId: "layer:shape", values: { shape: "rect", fill: "#16264a", placement: { x: -0.01, y: 0.855, width: 1.02, height: 0.16, rotation: 0 } }, layerId: memo.headLayer }); await photo.move({ id: b.stepId, direction: "down" }); await photo.setValues({ stepId: memo.head, values: { color: "#ffffff", placement: { x: 0.05, y: 0.868, width: 0.5, height: 0.06, rotation: 0 } } }); return (await photo.check({})).findings;`,
      },
      {
        label: 'Subline',
        say: 'Under the headline, what the story is, smaller, in her pink.',
        code: `const t = await photo.addLayer({ toolId: "layer:text", values: { text: "Twelve people on doing less, better", font: "g:Montserrat", weight: 400, color: "#f2c9cf", align: "left", position: "free", placement: { x: 0.05, y: 0.94, width: 0.62, height: 0.028, rotation: 0 } }, layerId: memo.headLayer }); return { sub: t.stepId, f: (await photo.check({})).findings };`,
      },
      {
        label: 'Page and price',
        say: 'The right end of the band is empty. Where to find the story, and the price, the way the corner of a cover reads.',
        code: `const t = await photo.addLayer({ toolId: "layer:text", values: { text: "P. 48\\n$12", font: "g:Montserrat", weight: 700, color: "#ffffff", align: "right", position: "free", placement: { x: 0.8, y: 0.878, width: 0.15, height: 0.075, rotation: 0 } }, layerId: memo.headLayer }); return (await photo.check({})).findings;`,
      },
    ],
  },
  {
    id: 'lotus-emblem',
    name: 'Yoga emblem',
    made: 'ai',
    canvas: { width: 1200, height: 1200, background: '#f6efe6' },
    asked:
      'An emblem for my yoga studio, Lotus Hall. Geometric, in warm colors.',
    moments: [
      {
        label: 'Eight petals',
        say: 'A lotus from geometry: eight long petals, laid evenly round a circle, each turned to face out.',
        code: `const ids = []; let layer = null; for (let i = 0; i < 8; i++) { const p = await photo.addLayer({ toolId: "layer:shape", values: { shape: "ellipse", fill: "#c4553b", placement: { x: 0.46, y: 0.3, width: 0.09, height: 0.3, rotation: 0 } }, layerId: layer }); layer = p.layerId; ids.push(p.stepId); } await photo.arrange({ ids, how: "circle", radius: 0.14, turn: true, within: [0.2, 0.15, 0.6, 0.6] }); return { petals: ids, flower: layer };`,
      },
      {
        label: 'Exclude',
        say: 'As one flat shape it’s a blob in the middle. Pathfinder’s Exclude: where two petals overlap becomes a hole, so the overlaps draw a pattern.',
        code: `const r = await photo.combineShapes({ ids: memo.petals, op: "exclude" }); return { flowerPath: r.stepId };`,
      },
      {
        label: 'Warm from the middle',
        say: 'One flat red is heavy. A radial gradient instead: saffron at the heart, deep red at the tips.',
        code: `await photo.setValues({ stepId: memo.flowerPath, values: { fillStyle: "radial", fill: "#ef9a3c", fillEnd: "#b5372f" } });`,
      },
      {
        label: 'Seed',
        say: 'A small seed of the same saffron in the open middle.',
        code: `await photo.addLayer({ toolId: "layer:shape", values: { shape: "ellipse", fill: "#ef9a3c", placement: { x: 0.475, y: 0.425, width: 0.05, height: 0.05, rotation: 0 } }, layerId: memo.flower });`,
      },
      {
        label: 'Ring of dots',
        say: 'Sixteen dots round it, evenly, a little away from the tips.',
        code: `const ids = []; for (let i = 0; i < 16; i++) { const d = await photo.addLayer({ toolId: "layer:shape", values: { shape: "ellipse", fill: "#b5372f", placement: { x: 0.49, y: 0.1, width: 0.016, height: 0.016, rotation: 0 } }, layerId: memo.flower }); ids.push(d.stepId); } await photo.arrange({ ids, how: "circle", radius: 0.29, within: [0.2, 0.15, 0.6, 0.6] }); return { dots: ids };`,
      },
      {
        label: 'Dots further out',
        say: 'They landed on the petals: the radius counts against the box they’re laid in, not the canvas. Again, out past the tips.',
        code: `await photo.arrange({ ids: memo.dots, how: "circle", radius: 0.5, within: [0.2, 0.15, 0.6, 0.6] });`,
      },
      {
        label: 'Name',
        say: 'The name under the ring, in a calm serif, the deep red of the tips.',
        code: `const t = await photo.addLayer({ toolId: "layer:text", values: { text: "LOTUS HALL", font: "g:Cormorant Garamond", weight: 700, letterSpacing: 18, color: "#8c2a24", align: "center", position: "free", placement: { x: 0.24, y: 0.8, width: 0.52, height: 0.07, rotation: 0 } }, layerId: null }); return { name: t.stepId };`,
      },
      {
        label: 'Line under it',
        say: 'What it is, small, below.',
        code: `const t = await photo.addLayer({ toolId: "layer:text", values: { text: "YOGA · BREATH · REST", font: "g:Montserrat", weight: 400, letterSpacing: 30, color: "#b5372f", align: "center", position: "free", placement: { x: 0.33, y: 0.895, width: 0.34, height: 0.022, rotation: 0 } }, layerId: null }); return { sub: t.stepId, findings: (await photo.check({})).findings };`,
      },
      {
        label: 'Center it all',
        say: 'With the name under it the whole emblem sits low on the page. Centering everything together, as one.',
        code: `const p = await photo.getPhoto({}); await photo.arrange({ ids: p.layers.map(l => l.id ?? l.groupId), how: "center" });`,
      },
    ],
  },
  {
    id: 'skate-jam',
    name: 'Skate jam poster',
    made: 'ai',
    photo: {
      unsplash: 'fQELbkwlyLM',
      image: 'https://images.unsplash.com/photo-1723236900134-63561e5832b3',
      width: 1400,
      by: 'Ilya Yarmosh',
    },
    photoName: 'skate.jpg',
    asked:
      'A poster for our skate jam: Saturday 15 Nov, Riverside Park. Make it pop.',
    moments: [
      {
        label: 'Crop 4:5',
        say: 'A 4:5 poster frame, keeping all that blue sky above him.',
        code: `await photo.addTool({ toolId: 'crop-image', values: { aspect: '4:5', area: { x: 0, y: 0.02, width: 1, height: 0.8333 } } });`,
      },
      {
        label: 'Title: Skate Jam',
        say: 'The name goes in the empty sky above him, big and yellow against the blue.',
        code: `const t = await photo.addLayer({ toolId: 'layer:text', values: { text: 'SKATE JAM', font: 'g:Anton', weight: 400, color: '#ffd60a', align: 'center', position: 'free', placement: { x: 0.05, y: 0.035, width: 0.9, height: 0.17, rotation: 0 } }, layerId: null }); return { title: t.stepId, titleLayer: t.layerId };`,
      },
      {
        label: 'Sticker outline',
        say: 'It sits flat on the sky. A thick black outline and a hard shadow turn it into a sticker.',
        code: `await photo.setValues({ stepId: memo.titleLayer, values: { styleStroke: true, styleStrokeColor: '#111111', styleStrokeWidth: 1.2, styleStrokePosition: 'outside', styleShadow: true, styleShadowColor: '#111111', styleShadowOpacity: 100, styleShadowAngle: 135, styleShadowDistance: 1.4, styleShadowSize: 0, styleShadowSpread: 100 } });`,
      },
      {
        label: 'Tape strip',
        say: 'The date needs a place of its own down on the ramp. A strip of yellow tape, a little crooked, like it was slapped on.',
        code: `const s = await photo.addLayer({ toolId: "layer:shape", values: { shape: "rect", fill: "#ffd60a", placement: { x: -0.05, y: 0.855, width: 1.1, height: 0.1, rotation: -4 } }, layerId: null }); return { tape: s.stepId, tapeLayer: s.layerId };`,
      },
      {
        label: 'Date on the tape',
        say: 'On the tape: when and where, in black, turned with it.',
        code: `const d = await photo.addLayer({ toolId: "layer:text", values: { text: "SAT 15 NOV · RIVERSIDE PARK", font: "g:Anton", weight: 400, color: "#111111", align: "center", position: "free", placement: { x: 0.08, y: 0.87, width: 0.84, height: 0.07, rotation: -4 } }, layerId: memo.tapeLayer }); return { date: d.stepId };`,
      },
      {
        label: 'Starburst',
        say: 'Still a lot of empty sky on the left. A red starburst there will carry the free-entry line.',
        code: `const s = await photo.addLayer({ toolId: "layer:shape", values: { shape: "star", points: 12, depth: 22, fill: "#ff3b30", strokeWidth: 0.8, stroke: "#111111", placement: { x: 0.04, y: 0.22, width: 0.27, height: 0.216, rotation: -10 } }, layerId: null }); return { burst: s.stepId, burstLayer: s.layerId };`,
      },
      {
        label: 'Free entry',
        say: 'In the burst: free, all levels. White, so it reads on the red.',
        code: `const t = await photo.addLayer({ toolId: "layer:text", values: { text: "FREE\\nALL LEVELS", font: "g:Anton", weight: 400, color: "#ffffff", align: "center", position: "free", placement: { x: 0.105, y: 0.285, width: 0.15, height: 0.085, rotation: -10 } }, layerId: memo.burstLayer }); return { free: t.stepId };`,
      },
      {
        label: 'Check',
        say: 'Checking how it sits: the starburst almost touches the left edge.',
        code: `return (await photo.check({})).findings;`,
      },
      {
        label: 'Burst in, bigger',
        say: 'So it moves in from the edge, and grows a little so its words read from across the street.',
        code: `await photo.transform({ ids: [memo.burst, memo.free], by: [0.035, 0.005], scale: 1.18 });`,
      },
      {
        label: 'Check again',
        say: 'Checking again: bigger, it now bumps into the title, and still sits close to the edge.',
        code: `return (await photo.check({})).findings;`,
      },
      {
        label: 'Nudge down',
        say: 'Down and in a touch, into clear sky between the title and his head.',
        code: `await photo.transform({ ids: [memo.burst, memo.free], by: [0.02, 0.035] }); return (await photo.check({})).findings;`,
      },
    ],
  },
  {
    id: 'sales-chart',
    name: 'Sales chart',
    made: 'ai',
    canvas: { width: 1600, height: 1000, background: '#fbf8f3' },
    asked:
      'A chart for our newsletter. Cups sold, January to June: 120, 180, 150, 240, 310, 280.',
    moments: [
      {
        label: 'Bars from the numbers',
        say: 'Six bars, one per month, each as tall as its number of cups (310 the tallest), standing on one line.',
        code: `const cups = [120, 180, 150, 240, 310, 280]; const ids = []; let layer = null; for (const n of cups) { const b = await photo.addLayer({ toolId: "layer:shape", values: { shape: "rect", fill: "#d9c7b0", radius: 12, placement: { x: 0.1, y: 0.8 - 0.55 * n / 310, width: 0.08, height: 0.55 * n / 310, rotation: 0 } }, layerId: layer }); layer = b.layerId; ids.push(b.stepId); } await photo.arrange({ ids, how: "row", within: [0.1, 0.25, 0.8, 0.55], gap: 0.04, align: "end" }); return { bars: ids, chart: layer };`,
      },
      {
        label: 'May stands out',
        say: 'The point of the chart is May, the best month: its bar in coffee brown, the rest stay sand.',
        code: `await photo.setValues({ stepId: memo.bars[4], values: { fill: "#6f4426" } });`,
      },
      {
        label: 'Months and counts',
        say: 'Under each bar its month, over each its count, read off the bar’s own box so they line up exactly.',
        code: `const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun"]; const cups = [120, 180, 150, 240, 310, 280]; const labels = []; for (const [i, id] of memo.bars.entries()) { const b = (await photo.getPhoto({ detail: id })).values.placement; const text = (t, y, color, weight) => photo.addLayer({ toolId: "layer:text", values: { text: t, font: "g:DM Sans", weight, color, align: "center", position: "free", placement: { x: b.x - 0.02, y, width: b.width + 0.04, height: 0.04, rotation: 0 } }, layerId: memo.chart }); labels.push((await text(months[i], 0.83, "#7a6a58", 400)).stepId); labels.push((await text(String(cups[i]), b.y - 0.06, i === 4 ? "#6f4426" : "#a8957d", 700)).stepId); } return { labels };`,
      },
      {
        label: 'Title',
        say: 'A title that says the finding, not just the subject.',
        code: `const t = await photo.addLayer({ toolId: "layer:text", values: { text: "May was our best month yet", font: "g:DM Serif Display", weight: 400, color: "#3b2416", align: "left", position: "free", placement: { x: 0.1, y: 0.07, width: 0.5, height: 0.07, rotation: 0 } }, layerId: null }); const s = await photo.addLayer({ toolId: "layer:text", values: { text: "Cups sold at the counter, January to June", font: "g:DM Sans", weight: 400, color: "#7a6a58", align: "left", position: "free", placement: { x: 0.1, y: 0.155, width: 0.36, height: 0.032, rotation: 0 } }, layerId: t.layerId }); return { title: t.stepId, findings: (await photo.check({})).findings };`,
      },
      {
        label: 'Darker counts',
        say: 'The check says the sand-colored counts are too faint to read (2.7 to 1). The month labels’ brown instead; May keeps its own.',
        code: `const faint = (await photo.check({})).findings.filter(f => f.issue === "contrast").map(f => f.id); for (const stepId of faint) await photo.setValues({ stepId, values: { color: "#7a6a58" } }); return { findings: (await photo.check({})).findings };`,
      },
      {
        label: 'Room under the title',
        say: 'May’s 310 nearly touches the subtitle. Moving the whole chart down a little, labels and all.',
        code: `await photo.transform({ ids: [memo.chart], by: [0, 0.05] }); return { findings: (await photo.check({})).findings };`,
      },
    ],
  },
  {
    id: 'skyline-title',
    name: 'City of night',
    made: 'hand',
    photo: {
      unsplash: 'LGtJ44QWo_c',
      image: 'https://images.unsplash.com/photo-1500632907344-a073709b2448',
      width: 1400,
      by: 'Kai Pilger',
    },
    photoName: 'skyline.jpg',
    moments: [
      {
        label: 'Crop 16:9',
        code: `await photo.addTool({ toolId: "crop-image", values: { aspect: "16:9", area: { x: 0, y: 0.03, width: 1, height: 0.8437 } } });`,
      },
      {
        label: 'Adjust Light & Color',
        code: `await photo.addTool({ toolId: "adjust-colors", values: { contrast: 14, shadows: -10, saturation: 12 } });`,
      },
      {
        label: 'Letterbox',
        code: `const top = await photo.addLayer({ toolId: "layer:shape", values: { shape: "rect", fill: "#000000", placement: { x: -0.01, y: -0.01, width: 1.02, height: 0.13, rotation: 0 } }, layerId: null }); await photo.addLayer({ toolId: "layer:shape", values: { shape: "rect", fill: "#000000", placement: { x: -0.01, y: 0.88, width: 1.02, height: 0.13, rotation: 0 } }, layerId: top.layerId });`,
      },
      {
        label: 'Title',
        code: `await photo.addLayer({ toolId: "layer:text", values: { text: "C I T Y   O F   N I G H T", font: "g:Montserrat", weight: 400, color: "#ffffff", align: "center", position: "free", placement: { x: 0.2, y: 0.905, width: 0.6, height: 0.04, rotation: 0 } }, layerId: null });`,
      },
      {
        label: 'Credit',
        code: `await photo.addLayer({ toolId: "layer:text", values: { text: "IN CINEMAS THIS WINTER", font: "g:Montserrat", weight: 700, color: "#7fe3e0", align: "center", position: "free", letterSpacing: 30, placement: { x: 0.35, y: 0.045, width: 0.3, height: 0.025, rotation: 0 } }, layerId: null }); return (await photo.check({})).findings;`,
      },
    ],
  },
  {
    id: 'wedding-monogram',
    name: 'Wedding monogram',
    made: 'ai',
    canvas: { width: 1200, height: 1200, background: '#f7f2ea' },
    asked:
      'A monogram stamp for our wedding: Jae & Mina, 18 April 2027. We’ll print it on kraft envelopes.',
    moments: [
      {
        label: 'Disc',
        say: 'A stamp starts as a solid disc, deep green.',
        code: `const d = await photo.addLayer({ toolId: "layer:shape", values: { shape: "ellipse", fill: "#1f3d33", placement: { x: 0.25, y: 0.22, width: 0.5, height: 0.5, rotation: 0 } }, layerId: null }); return { disc: d.stepId, stamp: d.layerId };`,
      },
      {
        label: 'Letters',
        say: 'The initials over it in an elegant serif.',
        code: `const t = await photo.addLayer({ toolId: "layer:text", values: { text: "J&M", font: "g:Playfair Display", weight: 700, color: "#f7f2ea", align: "center", position: "free", placement: { x: 0.32, y: 0.37, width: 0.36, height: 0.2, rotation: 0 } }, layerId: memo.stamp }); return { letters: t.stepId };`,
      },
      {
        label: 'Letters to outlines',
        say: 'To cut letters out of the disc they must be shapes, not type: converting them to outlines.',
        code: `const a = await photo.layer({ id: memo.letters, action: "to_path" }); return { letters: a.pathId };`,
      },
      {
        label: 'Cut them out',
        say: 'Subtracting the letters from the disc: now they are holes, and the paper shows through, as a real stamp prints.',
        code: `const r = await photo.combineShapes({ ids: [memo.disc, memo.letters], op: "subtract" }); return { disc: r.stepId };`,
      },
      {
        label: 'Outer ring',
        say: 'A thin ring around it with a gap, like the edge of a wax seal.',
        code: `await photo.addLayer({ toolId: "layer:shape", values: { shape: "ellipse", fill: "transparent", stroke: "#1f3d33", strokeWidth: 0.4, placement: { x: 0.22, y: 0.19, width: 0.56, height: 0.56, rotation: 0 } }, layerId: memo.stamp });`,
      },
      {
        label: 'Names and date',
        say: 'Their names and the day under the seal, small, spaced out.',
        code: `const t = await photo.addLayer({ toolId: "layer:text", values: { text: "JAE & MINA\\n18 · 04 · 2027", font: "g:Cormorant Garamond", weight: 700, letterSpacing: 25, lineHeight: 1.6, color: "#1f3d33", align: "center", position: "free", placement: { x: 0.3, y: 0.79, width: 0.4, height: 0.08, rotation: 0 } }, layerId: null }); return { names: t.stepId, findings: (await photo.check({})).findings };`,
      },
      {
        label: 'On kraft paper',
        say: 'Trying it where it will be printed, kraft envelopes: a kraft ground underneath. The letters are holes, so they turn kraft too, no repainting.',
        code: `const k = await photo.addLayer({ toolId: "layer:shape", values: { shape: "rect", fillStyle: "radial", fill: "#d9b98c", fillEnd: "#b88f5f", placement: { x: -0.01, y: -0.01, width: 1.02, height: 1.02, rotation: 0 } }, layerId: null }); for (let i = 0; i < 3; i++) await photo.move({ id: k.layerId, direction: "down" }); return { kraft: k.layerId, findings: (await photo.check({})).findings };`,
      },
      {
        label: 'Center the seal',
        say: 'With the names under it the seal sits a little low. Centering the seal and names together on the page, the kraft left as it is.',
        code: `const p = await photo.getPhoto({}); const ids = p.layers.map(l => l.id ?? l.groupId).filter(id => id !== memo.kraft); await photo.arrange({ ids, how: "center" });`,
      },
    ],
  },
  {
    id: 'sneaker-drop',
    name: 'Sneaker drop',
    made: 'ai',
    photo: {
      unsplash: 'a-QH9MAAVNI',
      image: 'https://images.unsplash.com/photo-1525966222134-fcfa99b8ae77',
      width: 1400,
      by: 'Paul Gaudriault',
    },
    photoName: 'sneaker.jpg',
    asked:
      'A post for our sneaker drop: the Oxblood Low, Friday 10 AM, $89. Bold.',
    moments: [
      {
        label: 'Crop 4:5',
        say: 'For the feed, 4:5. The shoe and its shadow stay, a little air on top.',
        code: `await photo.addTool({ toolId: "crop-image", values: { aspect: "4:5", area: { x: 0, y: 0.06, width: 1, height: 0.8575 } } });`,
      },
      {
        label: 'Name in its own red',
        say: 'The name, huge, under the shoe where its shadow falls. In the shoe’s own oxblood, picked from the canvas, not a new color.',
        code: `const t = await photo.addLayer({ toolId: "layer:text", values: { text: "OXBLOOD\\nLOW", font: "g:Anton", weight: 400, color: "#5b1622", align: "left", position: "free", lineHeight: 0.9, placement: { x: 0.06, y: 0.66, width: 0.6, height: 0.3, rotation: 0 } }, layerId: null }); return { name: t.stepId, nameLayer: t.layerId };`,
      },
      {
        label: 'New drop tag',
        say: 'Top left, where the eye starts: a black tag saying this is new.',
        code: `const b = await photo.addLayer({ toolId: "layer:shape", values: { shape: "rect", fill: "#111111", radius: 50, placement: { x: 0.06, y: 0.05, width: 0.3, height: 0.055, rotation: 0 } }, layerId: null }); const t = await photo.addLayer({ toolId: "layer:text", values: { text: "NEW DROP", font: "g:Montserrat", weight: 900, color: "#ffc21a", align: "center", position: "free", letterSpacing: 15, placement: { x: 0.09, y: 0.065, width: 0.24, height: 0.025, rotation: 0 } }, layerId: b.layerId }); return { tag: b.layerId };`,
      },
      {
        label: 'When',
        say: 'Beside LOW, when it lands, in black so the red stays the loudest.',
        code: `const t = await photo.addLayer({ toolId: "layer:text", values: { text: "FRIDAY · 10 AM", font: "g:Montserrat", weight: 900, color: "#111111", align: "left", position: "free", placement: { x: 0.42, y: 0.885, width: 0.36, height: 0.03, rotation: 0 } }, layerId: memo.nameLayer }); return { when: t.stepId };`,
      },
      {
        label: 'Price sticker',
        say: 'The price on a round white sticker, top right, over the heel like it came on the box.',
        code: `const c = await photo.addLayer({ toolId: "layer:shape", values: { shape: "ellipse", fill: "#ffffff", placement: { x: 0.72, y: 0.035, width: 0.22, height: 0.176, rotation: 0 } }, layerId: null }); const t = await photo.addLayer({ toolId: "layer:text", values: { text: "$89", font: "g:Anton", weight: 400, color: "#5b1622", align: "center", position: "free", placement: { x: 0.755, y: 0.08, width: 0.15, height: 0.085, rotation: -12 } }, layerId: c.layerId }); return { sticker: c.stepId, price: t.stepId, stickerLayer: c.layerId };`,
      },
      {
        label: 'Check',
        say: 'Checking: the time sits inside the name’s box. It looks clear now, but one longer word and they collide.',
        code: `return (await photo.check({})).findings;`,
      },
      {
        label: 'Time to the corner',
        say: 'So the time gets the bottom right corner to itself, on two lines, right-aligned to the price sticker’s edge above.',
        code: `await photo.setValues({ stepId: memo.when, values: { text: "FRIDAY\\n10 AM", align: "right", placement: { x: 0.69, y: 0.845, width: 0.25, height: 0.09, rotation: 0 } } }); return (await photo.check({})).findings;`,
      },
    ],
  },
  {
    id: 'ink-to-vector',
    name: 'Ink to vector',
    made: 'ai',
    photo: {
      unsplash: 'SGtsBYRm6NE',
      image: 'https://images.unsplash.com/photo-1789823285320-b545e9ecedf2',
      width: 1400,
      by: 'Usynor',
    },
    photoName: 'moon-drawing.jpg',
    asked: 'Turn my ink drawing into a vector I can print on a tote bag.',
    moments: [
      {
        label: 'Crop to the moon',
        say: 'Just the moon and its flame, square, without the pen and the table.',
        code: `await photo.addTool({ toolId: "crop-image", values: { aspect: "1:1", area: { x: 0.31, y: 0.235, width: 0.47, height: 0.3525 } } });`,
      },
      {
        label: 'Trace the ink',
        say: 'Image Trace for ink: the sketch preset reads black lines on paper into filled vector shapes.',
        code: `const t = await photo.trace({ preset: "sketch" }); return { ink: t.layerId, paths: t.paths };`,
      },
      {
        label: 'Ground under the ink',
        say: 'The trace is one black path, and the photo still shows around it. A solid ground under the ink, so only the drawing is left.',
        code: `const g = await photo.addLayer({ toolId: "layer:shape", values: { shape: "rect", fill: "#f4ede1", placement: { x: -0.01, y: -0.01, width: 1.02, height: 1.02, rotation: 0 } }, layerId: null }); await photo.move({ id: g.layerId, direction: "down" }); return { ground: g.stepId };`,
      },
      {
        label: 'Cut the table away',
        say: 'The dark of the table, top left, traced as ink too. A vector mask along the paper’s edge keeps only the page.',
        code: `const p = (x, y, i = null, o = null) => ({ x, y, in: i, out: o }); await photo.setValues({ stepId: memo.paths[0].stepId, values: { mask: "path", maskFeather: 0, maskPath: [{ closed: true, points: [p(0.25, 0, null, null), p(1, 0), p(1, 1), p(0, 1), p(0, 0.44, null, { x: 0.12, y: 0.3 }), p(0.25, 0, { x: 0.2, y: 0.12 }, null)] }] } });`,
      },
      {
        label: 'Last sliver',
        say: 'A sliver of the table edge is still there at the left. The mask’s lower corner a little further down.',
        code: `const p = (x, y, i = null, o = null) => ({ x, y, in: i, out: o }); await photo.setValues({ stepId: memo.paths[0].stepId, values: { maskPath: [{ closed: true, points: [p(0.25, 0), p(1, 0), p(1, 1), p(0, 1), p(0, 0.5, null, { x: 0.13, y: 0.32 }), p(0.25, 0, { x: 0.2, y: 0.12 }, null)] }] } });`,
      },
      {
        label: 'Tote colors',
        say: 'For a tote bag: night-navy ground, the ink in warm gold, two colors to screen-print.',
        code: `await photo.setValues({ stepId: memo.ground, values: { fill: "#16213e" } }); await photo.setValues({ stepId: memo.paths[0].stepId, values: { fill: "#e9c46a" } });`,
      },
    ],
  },
  {
    id: 'adopt-me',
    name: 'Adopt Otis',
    made: 'ai',
    photo: {
      unsplash: 'DziZIYOGAHc',
      image: 'https://images.unsplash.com/photo-1517423440428-a5a00ad493e8',
      width: 1400,
      by: 'charlesdeluvio',
    },
    photoName: 'pug.jpg',
    asked:
      "An adoption poster for Otis, our pug. He's 4, loves naps, good with kids. Hillside Shelter, Saturdays 10 to 4.",
    moments: [
      {
        label: 'Crop 4:5',
        say: 'A 4:5 poster, with all the red around him left in. That red is the poster.',
        code: `await photo.addTool({ toolId: "crop-image", values: { aspect: "4:5", area: { x: 0, y: 0, width: 1, height: 0.966 } } });`,
      },
      {
        label: 'Adopt me',
        say: 'The bottom left is plain red. ADOPT ME there, stacked, white and heavy.',
        code: `const t = await photo.addLayer({ toolId: "layer:text", values: { text: "ADOPT\\nME", font: "g:Anton", weight: 400, color: "#ffffff", align: "left", position: "free", lineHeight: 0.92, placement: { x: 0.05, y: 0.64, width: 0.3, height: 0.3, rotation: 0 } }, layerId: null }); return { adopt: t.stepId, adoptLayer: t.layerId };`,
      },
      {
        label: 'Ready-made callout',
        say: 'He should say hello himself. There is a ready-made speech bubble; I’ll start from it.',
        code: `const made = await photo.addReadyMade({ presetId: "callout" }); return { bubble: made.layerId, bubbleParts: made.added.map(a => [a.stepId, a.toolId, a.summary]) };`,
      },
      {
        label: 'No arrow',
        say: 'The arrow lands on ADOPT ME and points at nothing. He is the one talking; it goes.',
        code: `await photo.remove({ id: memo.bubbleParts[1][0] }); return { bubbleShape: memo.bubbleParts[2][0], bubbleText: memo.bubbleParts[3][0] };`,
      },
      {
        label: 'Bubble by his nose',
        say: 'The bubble moves up into the red by his nose, its tail toward his mouth, and says what he would say.',
        code: `await photo.setValues({ stepId: memo.bubbleShape, values: { placement: { x: 0.04, y: 0.05, width: 0.42, height: 0.2, rotation: 0 } } }); await photo.setValues({ stepId: memo.bubbleText, values: { text: "HI, I’M OTIS!", placement: { x: 0.08, y: 0.075, width: 0.34, height: 0.1, rotation: 0 } } }); return (await photo.check({})).findings;`,
      },
      {
        label: 'About Otis',
        say: 'Under ADOPT ME, the three things people ask first, small.',
        code: `const t = await photo.addLayer({ toolId: "layer:text", values: { text: "4 years old\\nloves naps\\ngood with kids", font: "g:Montserrat", weight: 700, color: "#ffffff", align: "left", position: "free", lineHeight: 1.3, placement: { x: 0.05, y: 0.875, width: 0.24, height: 0.09, rotation: 0 } }, layerId: memo.adoptLayer }); return { about: t.stepId };`,
      },
      {
        label: 'Where to meet him',
        say: 'Top right, in the open red: where to meet him and when.',
        code: `const t = await photo.addLayer({ toolId: "layer:text", values: { text: "HILLSIDE SHELTER\\nSATURDAYS 10–4", font: "g:Montserrat", weight: 900, color: "#ffffff", align: "right", position: "free", lineHeight: 1.3, letterSpacing: 8, placement: { x: 0.58, y: 0.06, width: 0.37, height: 0.06, rotation: 0 } }, layerId: null }); return { where: t.stepId, f: (await photo.check({})).findings };`,
      },
      {
        label: 'Room under ME',
        say: 'The check: ADOPT ME’s box runs into the first line under it. Up a little, so the facts get their own breath.',
        code: `await photo.transform({ ids: [memo.adopt], by: [0, -0.035] }); return (await photo.check({})).findings;`,
      },
    ],
  },
  {
    id: 'business-card',
    name: 'Business card',
    made: 'hand',
    canvas: { width: 1050, height: 600, background: '#f4efe6' },
    moments: [
      {
        label: 'Green panel',
        code: `await photo.addLayer({ toolId: "layer:shape", values: { shape: "rect", fill: "#24412f", placement: { x: -0.01, y: -0.02, width: 0.38, height: 1.04, rotation: 0 } }, layerId: null });`,
      },
      {
        label: 'Monogram',
        code: `await photo.addLayer({ toolId: "layer:text", values: { text: "MK", font: "g:Playfair Display", weight: 700, color: "#f4efe6", align: "center", position: "free", placement: { x: 0.07, y: 0.3, width: 0.23, height: 0.4, rotation: 0 } }, layerId: null });`,
      },
      {
        label: 'Name',
        code: `await photo.addLayer({ toolId: "layer:text", values: { text: "Mina Kang", font: "g:Playfair Display", weight: 700, color: "#24412f", align: "left", position: "free", placement: { x: 0.45, y: 0.2, width: 0.42, height: 0.13, rotation: 0 } }, layerId: null });`,
      },
      {
        label: 'Role',
        code: `await photo.addLayer({ toolId: "layer:text", values: { text: "LANDSCAPE DESIGNER", font: "g:Montserrat", weight: 700, color: "#b08a4a", align: "left", position: "free", letterSpacing: 20, placement: { x: 0.45, y: 0.37, width: 0.36, height: 0.05, rotation: 0 } }, layerId: null });`,
      },
      {
        label: 'Line',
        code: `await photo.addLayer({ toolId: "layer:shape", values: { shape: "rect", fill: "#b08a4a", placement: { x: 0.45, y: 0.5, width: 0.08, height: 0.008, rotation: 0 } }, layerId: null });`,
      },
      {
        label: 'Contact',
        code: `await photo.addLayer({ toolId: "layer:text", values: { text: "+1 555 014 2297\\nmina@greenroomgardens.com\\ngreenroomgardens.com", font: "g:Montserrat", weight: 400, color: "#24412f", align: "left", position: "free", lineHeight: 1.6, placement: { x: 0.45, y: 0.58, width: 0.42, height: 0.2, rotation: 0 } }, layerId: null }); return (await photo.check({})).findings;`,
      },
      {
        label: 'Deeper gold',
        code: `const p = await photo.getPhoto({ photoId: null }); const role = p.layers.flatMap(l => l.contains ?? []).find(c => c.summary?.includes("LANDSCAPE")); await photo.setValues({ stepId: role.stepId, values: { color: "#7d5f28" } }); return (await photo.check({})).findings;`,
      },
      {
        label: 'Name box',
        code: `const p = await photo.getPhoto({ photoId: null }); const name = p.layers.flatMap(l => l.contains ?? []).find(c => c.summary?.includes("Mina")); await photo.setValues({ stepId: name.stepId, values: { placement: { x: 0.45, y: 0.2, width: 0.37, height: 0.13, rotation: 0 } } });`,
      },
    ],
  },
  {
    id: 'happy-hour',
    name: 'Happy hour story',
    made: 'ai',
    photo: {
      unsplash: 'yLUvnCFI500',
      image: 'https://images.unsplash.com/photo-1566417713940-fe7c737a9ef2',
      width: 1400,
      by: 'Louis Hansel',
    },
    photoName: 'cocktail.jpg',
    asked:
      'A story for our bar, The Velvet: happy hour 5 to 7, half-price cocktails.',
    moments: [
      {
        label: 'Story crop',
        say: 'A story is tall, 9:16. Around the pour: the hand, the stream, the glass.',
        code: `await photo.addTool({ toolId: "crop-image", values: { aspect: "9:16", area: { x: 0.33, y: 0, width: 0.3938, height: 1 } } });`,
      },
      {
        label: 'Darker bar top',
        say: 'The bar top is the quietest part, so the words go there. It gets darker toward the bottom, stopping short of the glass so the drink keeps its glow.',
        code: `const g = await photo.addLayer({ toolId: "layer:gradient", values: { from: "#0b0410", to: "transparent", angle: 0, reach: 30, mix: "multiply", opacity: 90, mask: "rect", maskArea: { x: 0, y: 0.7, width: 1, height: 0.3 }, maskFeather: 6 }, layerId: null }); return { shade: g.stepId };`,
      },
      {
        label: 'Happy Hour',
        say: 'Happy Hour in a flowing script, white for now, across the dark bar top.',
        code: `const t = await photo.addLayer({ toolId: "layer:text", values: { text: "Happy Hour", font: "g:Pacifico", weight: 400, color: "#ffffff", align: "center", position: "free", placement: { x: 0.06, y: 0.755, width: 0.88, height: 0.1, rotation: -4 } }, layerId: null }); return { title: t.stepId, titleLayer: t.layerId };`,
      },
      {
        label: 'Neon',
        say: 'It is a bar at night: the words should glow like a sign. A hot pink glow from the light already in the room.',
        code: `await photo.setValues({ stepId: memo.titleLayer, values: { styleGlow: true, styleGlowColor: "#ff3fd8", styleGlowOpacity: 90, styleGlowSize: 3, styleGlowSpread: 10, styleInnerGlow: true, styleInnerGlowColor: "#ffc4f3", styleInnerGlowOpacity: 80, styleInnerGlowSize: 0.6 } }); return (await photo.check({})).findings;`,
      },
      {
        label: 'The deal',
        say: 'Under the sign, plain and small so the neon stays the star: the hours and the deal.',
        code: `const t = await photo.addLayer({ toolId: "layer:text", values: { text: "5–7 PM  ·  HALF-PRICE COCKTAILS", font: "g:Montserrat", weight: 700, color: "#ffffff", align: "center", position: "free", letterSpacing: 12, placement: { x: 0.1, y: 0.885, width: 0.8, height: 0.025, rotation: 0 } }, layerId: null }); return { deal: t.stepId };`,
      },
      {
        label: 'The Velvet',
        say: 'And whose bar, at the top, small and spaced out, the way a sign over a door reads.',
        code: `const t = await photo.addLayer({ toolId: "layer:text", values: { text: "THE VELVET", font: "g:Montserrat", weight: 700, color: "#ffffff", align: "center", position: "free", letterSpacing: 40, placement: { x: 0.25, y: 0.035, width: 0.5, height: 0.025, rotation: 0 } }, layerId: null }); return { bar: t.stepId, f: (await photo.check({})).findings };`,
      },
      {
        label: 'Check',
        say: 'A last check on a phone-sized story: every line reads against the dark, nothing near the edges.',
        code: `return (await photo.check({})).findings;`,
      },
    ],
  },
  {
    id: 'night-market',
    name: 'Night market',
    made: 'ai',
    photo: {
      unsplash: 'UpvqupPhPeY',
      image: 'https://images.unsplash.com/photo-1589778314823-d1c2bde0a31b',
      width: 1400,
      by: 'Joyanto Joy',
    },
    photoName: 'market.jpg',
    asked:
      'A poster for the night market: every Friday, 6 PM till late, Riverside car park.',
    moments: [
      {
        label: 'Crop 1:1',
        say: 'Square, with him and every bowl in, and the dark on the left kept for words.',
        code: `await photo.addTool({ toolId: "crop-image", values: { aspect: "1:1", area: { x: 0.12, y: 0, width: 0.617, height: 1 } } });`,
      },
      {
        label: 'Night Market',
        say: 'The name in the dark corner, in the yellow of the rice he is serving.',
        code: `const t = await photo.addLayer({ toolId: "layer:text", values: { text: "NIGHT\\nMARKET", font: "g:Anton", weight: 400, color: "#ffc93c", align: "left", position: "free", lineHeight: 0.95, placement: { x: 0.05, y: 0.1, width: 0.4, height: 0.3, rotation: 0 } }, layerId: null }); return { title: t.stepId, titleLayer: t.layerId, f: (await photo.check({})).findings };`,
      },
      {
        label: 'String lights',
        say: 'A night market is strung with bulbs. Eleven warm dots in a row along the top, spaced evenly with arrange rather than by hand.',
        code: `let layer = null; const ids = []; for (let i = 0; i < 11; i++) { const b = await photo.addLayer({ toolId: "layer:shape", values: { shape: "ellipse", fill: "#ffd98a", placement: { x: 0.5, y: 0.03, width: 0.022, height: 0.022, rotation: 0 } }, layerId: layer }); layer = b.layerId; ids.push(b.stepId); } await photo.arrange({ ids, how: "row", within: [0.04, 0.03, 0.92, 0.03] }); return { bulbs: layer, bulbIds: ids };`,
      },
      {
        label: 'Lights on',
        say: 'Flat dots look like stickers. A warm glow on their layer switches them on.',
        code: `await photo.setValues({ stepId: memo.bulbs, values: { styleGlow: true, styleGlowColor: "#ffb547", styleGlowOpacity: 95, styleGlowSize: 2.2, styleGlowSpread: 15 } });`,
      },
      {
        label: 'Spread the lights',
        say: 'Looking at it: the bulbs bunched up in the middle, arrange kept its small default gap. They should run the whole width, edge to edge, like a real string.',
        code: `await photo.arrange({ ids: memo.bulbIds, how: "row", within: [0.03, 0.03, 0.94, 0.03], gap: 0.07 }); return (await photo.check({})).findings;`,
      },
      {
        label: 'When and where',
        say: 'Under the name, in white: when, and where to find the stalls.',
        code: `const t = await photo.addLayer({ toolId: "layer:text", values: { text: "EVERY FRIDAY · 6 PM TILL LATE\\nRiverside car park", font: "g:Montserrat", weight: 700, color: "#ffffff", align: "left", position: "free", lineHeight: 1.5, placement: { x: 0.055, y: 0.37, width: 0.4, height: 0.06, rotation: 0 } }, layerId: memo.titleLayer }); return { info: t.stepId, f: (await photo.check({})).findings };`,
      },
      {
        label: 'Down a little',
        say: 'The check: the details tuck into the title’s box. A little lower, still in the dark.',
        code: `await photo.transform({ ids: [memo.info], by: [0, 0.035] }); return (await photo.check({})).findings;`,
      },
    ],
  },
  {
    id: 'pizza-deal',
    name: 'Pizza deal',
    made: 'ai',
    photo: {
      unsplash: 'XLmhRnV8yuc',
      image: 'https://images.unsplash.com/photo-1611915365928-565c527a0590',
      width: 1400,
      by: 'Tamas Pap',
    },
    photoName: 'pizza.jpg',
    asked: "A post for Nonna's, our pizza place: 2 for 1 slices every Tuesday.",
    moments: [
      {
        label: 'Square crop',
        say: 'A square for the feed, cut from the middle so the slices march off every edge.',
        code: `await photo.addTool({ toolId: "crop-image", values: { aspect: "1:1", area: { x: 0.1, y: 0, width: 0.8, height: 1 } } });`,
      },
      {
        label: 'The deal',
        say: 'The deal goes across the middle, through the gap between the rows of slices, as big as it fits.',
        code: `const t = await photo.addLayer({ toolId: "layer:text", values: { text: "2 FOR 1", font: "g:Anton", weight: 400, color: "#ffffff", align: "center", position: "free", placement: { x: 0.08, y: 0.33, width: 0.84, height: 0.3, rotation: 0 } }, layerId: null }); return { deal: t.stepId, dealLayer: t.layerId, f: (await photo.check({})).findings };`,
      },
      {
        label: 'Deeper orange',
        say: 'The check puts white on this orange at 2.9:1, just short. The white is right; the orange can go a shade deeper under it.',
        code: `const a = await photo.addTool({ toolId: "adjust-colors", values: { exposure: -12, saturation: 10 } }); await photo.move({ id: a.stepId, direction: "down" }); return (await photo.check({})).findings;`,
      },
      {
        label: 'Hard shadow',
        say: 'Now it reads, but it lies flat. A hard shadow in the darkest red of the sauce lifts it off the table.',
        code: `await photo.setValues({ stepId: memo.dealLayer, values: { styleShadow: true, styleShadowColor: "#6e1204", styleShadowOpacity: 100, styleShadowAngle: 135, styleShadowDistance: 1.2, styleShadowSize: 0, styleShadowSpread: 100 } });`,
      },
      {
        label: 'Every Tuesday',
        say: 'When it is on, under the deal: a cream ribbon, tipped a little, the way a chalkboard sign leans.',
        code: `const b = await photo.addLayer({ toolId: "layer:shape", values: { shape: "rect", fill: "#fff3dc", radius: 12, placement: { x: 0.25, y: 0.635, width: 0.5, height: 0.075, rotation: -4 } }, layerId: null }); const t = await photo.addLayer({ toolId: "layer:text", values: { text: "EVERY TUESDAY", font: "g:Anton", weight: 400, color: "#7a1405", align: "center", position: "free", letterSpacing: 8, placement: { x: 0.29, y: 0.648, width: 0.42, height: 0.05, rotation: -4 } }, layerId: b.layerId }); return { ribbon: b.layerId };`,
      },
      {
        label: 'Signed Nonna’s',
        say: 'And whose it is, top left, in a hand-written script, like a signature on the box.',
        code: `const t = await photo.addLayer({ toolId: "layer:text", values: { text: "Nonna’s", font: "g:Pacifico", weight: 400, color: "#ffffff", align: "left", position: "free", placement: { x: 0.05, y: 0.035, width: 0.3, height: 0.08, rotation: -6 } }, layerId: null }); return { sign: t.stepId, f: (await photo.check({})).findings };`,
      },
      {
        label: 'Make room',
        say: 'The check found two things: the ribbon tucks into the deal’s box, and the signature hugs the corner. The ribbon drops a little, the signature steps in.',
        code: `await photo.transform({ ids: [memo.ribbon], by: [0, 0.03] }); await photo.transform({ ids: [memo.sign], by: [0.02, 0.015] }); return (await photo.check({})).findings;`,
      },
    ],
  },
  {
    id: 'just-listed',
    name: 'Just listed',
    made: 'ai',
    photo: {
      unsplash: '0JGRXomKXSw',
      image: 'https://images.unsplash.com/photo-1632119580908-ae947d4c7691',
      width: 1400,
      by: 'Spacejoy',
    },
    photoName: 'living-room.jpg',
    asked:
      'A post for a new listing: 2-bed flat on Elm Street, $1,850 a month, open house Sunday 2 to 4.',
    moments: [
      {
        label: 'Crop 4:5',
        say: 'For a listing post, 4:5, the sofa and the gallery wall in, the empty ceiling out.',
        code: `await photo.addTool({ toolId: "crop-image", values: { aspect: "4:5", area: { x: 0.12, y: 0, width: 0.8, height: 1 } } });`,
      },
      {
        label: 'Warmer, brighter',
        say: 'Rooms sell on light. A touch brighter and warmer, so the afternoon sun reads as cosy, not grey.',
        code: `await photo.addTool({ toolId: "adjust-colors", values: { exposure: 6, shadows: 15, temperature: 10 } });`,
      },
      {
        label: 'Ready-made footer',
        say: 'There is a ready-made footer band. A listing needs its facts in one calm place; I’ll start from it.',
        code: `const made = await photo.addReadyMade({ presetId: "footer-band" }); return { footer: made.layerId, footerSteps: made.added.map(a => a.stepId), parts: made.added.map(a => a.toolId) };`,
      },
      {
        label: 'Band in sofa green',
        say: 'Navy fights the room. The band takes the sofa’s green instead, and grows to hold three lines.',
        code: `await photo.setValues({ stepId: memo.footerSteps[1], values: { fill: "#3d5527", placement: { x: 0, y: 0.8, width: 1, height: 0.2, rotation: 0 } } }); return { band: memo.footerSteps[1], line: memo.footerSteps[2] };`,
      },
      {
        label: 'What and where',
        say: 'Its text becomes the listing: what it is and the street, in a serif that matches the framed prints.',
        code: `await photo.setValues({ stepId: memo.line, values: { text: "2-bed flat on Elm Street", font: "g:Playfair Display", weight: 700, color: "#ffffff", align: "left", placement: { x: 0.06, y: 0.83, width: 0.6, height: 0.05, rotation: 0 } } });`,
      },
      {
        label: 'Price',
        say: 'The price on the right, on the same line, so the eye goes name, then price.',
        code: `const t = await photo.addLayer({ toolId: "layer:text", values: { text: "$1,850/mo", font: "g:Montserrat", weight: 700, color: "#ffffff", align: "right", position: "free", placement: { x: 0.68, y: 0.833, width: 0.26, height: 0.045, rotation: 0 } }, layerId: memo.footer }); return { price: t.stepId };`,
      },
      {
        label: 'Open house',
        say: 'Under them, the open house, smaller, in a pale cream.',
        code: `const t = await photo.addLayer({ toolId: "layer:text", values: { text: "Open house · Sunday 2–4 PM", font: "g:Montserrat", weight: 400, color: "#efe8d4", align: "left", position: "free", placement: { x: 0.06, y: 0.905, width: 0.5, height: 0.03, rotation: 0 } }, layerId: memo.footer }); return { open: t.stepId, f: (await photo.check({})).findings };`,
      },
      {
        label: 'Price apart',
        say: 'Looking at it: the check is clean, but the street and the price run together into one long line. The price drops to the second line, bigger, in warm yellow, so it stands apart.',
        code: `await photo.setValues({ stepId: memo.price, values: { color: "#f4d27a", placement: { x: 0.6, y: 0.892, width: 0.34, height: 0.055, rotation: 0 } } }); return (await photo.check({})).findings;`,
      },
      {
        label: 'Just listed tag',
        say: 'Last, what this post is: a cream tag riding the top edge of the band, JUST LISTED.',
        code: `const b = await photo.addLayer({ toolId: "layer:shape", values: { shape: "rect", fill: "#efe8d4", radius: 20, placement: { x: 0.06, y: 0.772, width: 0.3, height: 0.05, rotation: 0 } }, layerId: memo.footer }); const t = await photo.addLayer({ toolId: "layer:text", values: { text: "JUST LISTED", font: "g:Montserrat", weight: 900, color: "#3d5527", align: "center", position: "free", letterSpacing: 15, placement: { x: 0.085, y: 0.785, width: 0.25, height: 0.024, rotation: 0 } }, layerId: memo.footer }); return { f: (await photo.check({})).findings };`,
      },
      {
        label: 'Check',
        say: 'The check says the tag overlaps the band. That one is on purpose: it rides the edge like a label stuck on. Nothing else is in the way.',
        code: `return (await photo.check({})).findings;`,
      },
    ],
  },
  {
    id: 'rooftop-party-poster',
    name: 'Rooftop party poster',
    made: 'ai',
    photo: { unsplash: 'uOJzVF8SBbw', width: 1200, by: 'Vladyslav Tobolenko' },
    photoName: 'rooftop.jpg',
    asked:
      'Turn this into a poster for our rooftop party, Friday 24 Oct at 7 PM, Saigon.',
    moments: [
      {
        label: 'Crop 4:5',
        say: 'A 4:5 poster frame first, keeping the skyline.',
        code: `await photo.addTool({ toolId: 'crop-image', values: { aspect: '4:5', area: { x: 0, y: 0.06, width: 1, height: 0.8333 } } });`,
      },
      {
        label: 'Golden hour',
        say: 'Warming the evening light with the Golden hour recipe.',
        code: `await photo.applyRecipe({ recipeId: 'golden-hour' });`,
      },
      {
        label: 'Title: Rooftop Sessions',
        say: 'Now the party’s name, big, up in the sky.',
        code: `await photo.addLayer({ toolId: 'layer:text', values: { text: 'ROOFTOP\\nSESSIONS', font: 'g:Bebas Neue', weight: 400, color: '#ffd9a8', align: 'left', lineHeight: 0.86, letterSpacing: 2, position: 'free', placement: { x: 0.07, y: 0.05, width: 0.7, height: 0.3, rotation: 0 } }, layerId: null });`,
      },
      {
        label: 'Check: title on the sky',
        say: 'Checked it: the peach title nearly vanishes into the bright sky.',
        code: `return (await photo.check({})).findings;`,
      },
      {
        label: 'Shade behind the title',
        say: 'A dark shade from the top, under the name, so it reads.',
        code: `
  const shade = await photo.addLayer({ toolId: 'layer:gradient', values: { shape: 'linear', from: '#1a0f2e', to: 'transparent', angle: 180, reach: 55, mix: 'multiply', opacity: 70 }, layerId: null });
  await photo.move({ id: shade.layerId, direction: 'down' });`,
      },
      {
        label: 'Date: Friday 24 Oct',
        say: 'The date under it, small and calm.',
        code: `await photo.addLayer({ toolId: 'layer:text', values: { text: 'FRIDAY 24 OCT · 7 PM', font: 'g:Montserrat', weight: 700, color: '#ffffff', letterSpacing: 18, position: 'free', placement: { x: 0.115, y: 0.37, width: 0.55, height: 0.035, rotation: 0 } }, layerId: null });`,
      },
      {
        label: 'Place: Saigon',
        say: 'And the city, in the title’s color.',
        code: `await photo.addLayer({ toolId: 'layer:text', values: { text: 'SAIGON', font: 'g:Montserrat', weight: 400, color: '#ffd9a8', letterSpacing: 40, position: 'free', placement: { x: 0.115, y: 0.42, width: 0.2, height: 0.025, rotation: 0 } }, layerId: null });`,
      },
    ],
  },
  {
    id: 'portrait-black-and-white',
    name: 'Portrait, black and white',
    made: 'hand',
    photo: { unsplash: 'HlGWFvZOJWY', width: 1200, by: 'Long Chung' },
    photoName: 'portrait.jpg',
    moments: [
      {
        label: 'Crop 4:5',
        code: `await photo.addTool({ toolId: 'crop-image', values: { aspect: '4:5', area: { x: 0, y: 0.1, width: 1, height: 0.8333 } } });`,
      },
      {
        label: 'Black & White',
        code: `await photo.addTool({ toolId: 'black-and-white', values: { look: 'bw' } });`,
      },
      {
        label: 'Adjust Light & Color',
        code: `await photo.addTool({ toolId: 'adjust-colors', values: { contrast: 10, highlights: -45, shadows: 18, whites: -10 } });`,
      },
      {
        label: 'Quote',
        code: `await photo.addLayer({ toolId: 'layer:text', values: { text: 'Light is the first thing I fix.', font: 'g:Playfair Display', weight: 400, color: '#f2f2f2', align: 'right', position: 'free', fit: 'wrap', size: 4.4, lineHeight: 1.2, placement: { x: 0.58, y: 0.08, width: 0.36, height: 0.2, rotation: 0 } }, layerId: null });`,
      },
    ],
  },
  {
    id: 'spring-menu',
    name: 'Spring menu',
    made: 'ai',
    photo: { unsplash: 'yrixrOjBvbE', width: 1600, by: 'Alexander von Schulz' },
    photoName: 'spring-table.jpg',
    asked: 'Make a spring menu card for our café with this table photo.',
    moments: [
      {
        label: 'Brighter, fresher color',
        say: 'The table first: a little more light and fresher greens.',
        code: `await photo.addTool({ toolId: 'adjust-colors', values: { exposure: 12, shadows: 25, vibrance: 22, temperature: 6 } });`,
      },
      {
        label: 'Paper panel',
        say: 'A paper panel on the right, so the menu reads over the photo.',
        code: `
  const panel = await photo.addLayer({ toolId: 'layer:shape', values: { shape: 'rect', fill: '#f7f2e8', opacity: 94, radius: 4, placement: { x: 0.56, y: 0.12, width: 0.38, height: 0.76, rotation: 0 } }, layerId: null });
  return { panel: panel.layerId };`,
      },
      {
        label: 'Title: Spring Menu',
        say: 'The title at the top of the panel.',
        code: `await photo.addLayer({ toolId: 'layer:text', values: { text: 'Spring Menu', font: 'g:Playfair Display', weight: 700, color: '#2f4a2c', align: 'center', position: 'free', placement: { x: 0.6, y: 0.2, width: 0.3, height: 0.11, rotation: 0 } }, layerId: memo.panel });`,
      },
      {
        label: 'Three dishes',
        say: 'Three spring dishes with their prices.',
        code: `
  const dishes = await photo.addLayer({ toolId: 'layer:text', values: { text: 'Pea & mint soup — 9\\nAsparagus tart — 12\\nRhubarb fizz — 6', font: 'g:Lora', weight: 400, size: 6, lineHeight: 1.9, color: '#3b3a33', align: 'center', position: 'free', fit: 'wrap', placement: { x: 0.58, y: 0.41, width: 0.34, height: 0.28, rotation: 0 } }, layerId: memo.panel });
  return { dishes: dishes.stepId };`,
      },
      {
        label: 'Check: dishes overflow',
        say: 'Checked it: the dishes run past their box and break their lines.',
        code: `return (await photo.check({})).findings;`,
      },
      {
        label: 'Dishes a size smaller',
        say: 'Setting the dishes a size smaller, so every line fits.',
        code: `await photo.setValues({ stepId: memo.dishes, values: { size: 4.4 } });`,
      },
      {
        label: 'A short rule',
        say: 'A short line under the title.',
        code: `await photo.addLayer({ toolId: 'layer:shape', values: { shape: 'line', stroke: '#2f4a2c', strokeWidth: 0.25, placement: { x: 0.69, y: 0.355, width: 0.12, height: 0.001, rotation: 0 } }, layerId: memo.panel });`,
      },
      {
        label: 'Hours: 11–3',
        say: 'And when it’s served, at the bottom.',
        code: `await photo.addLayer({ toolId: 'layer:text', values: { text: 'SERVED DAILY · 11–3', font: 'g:Montserrat', weight: 700, size: 2.2, letterSpacing: 20, color: '#56693a', align: 'center', position: 'free', fit: 'wrap', placement: { x: 0.58, y: 0.75, width: 0.34, height: 0.06, rotation: 0 } }, layerId: memo.panel });`,
      },
    ],
  },
  {
    id: 'logo-mark',
    name: 'Logo mark',
    made: 'hand',
    photo: { unsplash: 'nDd3dIkkOLo', width: 1600, by: 'NordWood Themes' },
    photoName: 'mug.jpg',
    moments: [
      {
        label: 'Crop 1:1',
        code: `await photo.addTool({ toolId: 'crop-image', values: { aspect: '1:1', area: { x: 0, y: 0, width: 0.6669, height: 1 } } });`,
      },
      {
        label: 'Ring',
        code: `await photo.addLayer({ toolId: 'layer:shape', values: { shape: 'ellipse', fill: 'transparent', stroke: '#1f2a37', strokeWidth: 0.55, opacity: 88, blend: 'multiply', placement: { x: 0.335, y: 0.585, width: 0.14, height: 0.14, rotation: 0 } }, layerId: null });`,
      },
      {
        label: 'Initials',
        code: `await photo.addLayer({ toolId: 'layer:text', values: { text: 'ts', font: 'g:DM Serif Display', weight: 400, color: '#1f2a37', opacity: 88, blend: 'multiply', position: 'free', placement: { x: 0.37, y: 0.618, width: 0.07, height: 0.06, rotation: 0 } }, layerId: null });`,
      },
      {
        label: 'Name',
        code: `await photo.addLayer({ toolId: 'layer:text', values: { text: 'TIDE STUDIO', font: 'g:Montserrat', weight: 700, letterSpacing: 30, color: '#1f2a37', opacity: 80, blend: 'multiply', position: 'free', placement: { x: 0.33, y: 0.745, width: 0.15, height: 0.014, rotation: 0 } }, layerId: null });`,
      },
    ],
  },
  {
    id: 'autumn-sale',
    name: 'Autumn sale',
    made: 'ai',
    photo: { unsplash: 'nRh6KyiBMQ8', width: 1600, by: 'Susan Jones' },
    photoName: 'leaves.jpg',
    asked: 'An autumn sale post for our shop: 30% off, this weekend only.',
    moments: [
      {
        label: 'Crop 1:1',
        say: 'A square post first.',
        code: `await photo.addTool({ toolId: 'crop-image', values: { aspect: '1:1', area: { x: 0.2, y: 0, width: 0.6667, height: 1 } } });`,
      },
      {
        label: 'Richer leaves',
        say: 'The leaves a little warmer and richer.',
        code: `await photo.addTool({ toolId: 'adjust-colors', values: { contrast: 10, vibrance: 18, temperature: 12 } });`,
      },
      {
        label: 'Dark round',
        say: 'A dark round in the middle to hold the offer.',
        code: `
  const round = await photo.addLayer({ toolId: 'layer:shape', values: { shape: 'ellipse', fill: '#2a1408', opacity: 88, placement: { x: 0.2, y: 0.2, width: 0.6, height: 0.6, rotation: 0 } }, layerId: null });
  return { round: round.layerId };`,
      },
      {
        label: '30%',
        say: 'The number first, as big as it fits.',
        code: `await photo.addLayer({ toolId: 'layer:text', values: { text: '30%', font: 'g:Anton', weight: 400, color: '#ffffff', position: 'free', placement: { x: 0.3, y: 0.39, width: 0.4, height: 0.2, rotation: 0 } }, layerId: memo.round });`,
      },
      {
        label: 'Autumn sale',
        say: 'What it is, above the number.',
        code: `await photo.addLayer({ toolId: 'layer:text', values: { text: 'AUTUMN SALE', font: 'g:Montserrat', weight: 700, letterSpacing: 24, color: '#ffd59e', position: 'free', placement: { x: 0.3, y: 0.32, width: 0.4, height: 0.05, rotation: 0 } }, layerId: memo.round });`,
      },
      {
        label: 'Off everything',
        say: 'And what it’s off, under it.',
        code: `await photo.addLayer({ toolId: 'layer:text', values: { text: 'OFF EVERYTHING', font: 'g:Montserrat', weight: 700, letterSpacing: 16, color: '#ffffff', position: 'free', placement: { x: 0.32, y: 0.6, width: 0.36, height: 0.04, rotation: 0 } }, layerId: memo.round });`,
      },
      {
        label: 'Tag: this weekend only',
        say: 'Then when: a tag for this weekend.',
        code: `
  const tag = await photo.addLayer({ toolId: 'layer:shape', values: { shape: 'rect', fill: '#b8410a', radius: 50, placement: { x: 0.55, y: 0.72, width: 0.3, height: 0.08, rotation: 0 } }, layerId: null });
  await photo.addLayer({ toolId: 'layer:text', values: { text: 'THIS WEEKEND ONLY', font: 'g:Montserrat', weight: 700, letterSpacing: 6, color: '#ffffff', position: 'free', placement: { x: 0.58, y: 0.745, width: 0.24, height: 0.03, rotation: 0 } }, layerId: tag.layerId });
  return { tag: tag.layerId };`,
      },
      {
        label: 'Check: tag on the round',
        say: 'Checked it: the tag covers the round’s edge.',
        code: `return (await photo.check({})).findings;`,
      },
      {
        label: 'Tag moved out, tilted',
        say: 'Nudging the tag out to the corner and tilting it, like a sticker.',
        code: `await photo.transform({ ids: [memo.tag], by: [0.04, 0.05], rotate: -6 });`,
      },
    ],
  },
  {
    id: 'story-cover',
    name: 'Story cover',
    made: 'hand',
    photo: { unsplash: 'HO2C99B7dl4', width: 1200, by: 'Polina Shirokova' },
    photoName: 'city-walk.jpg',
    moments: [
      {
        label: 'Crop 9:16',
        code: `await photo.addTool({ toolId: 'crop-image', values: { aspect: '9:16', area: { x: 0.15, y: 0, width: 0.703, height: 1 } } });`,
      },
      {
        label: 'Film Effect',
        code: `await photo.addTool({ toolId: 'film-effect', values: { look: 'film', amount: 65, grain: 25, vignette: 20 } });`,
      },
      {
        label: 'Issue number',
        code: `await photo.addLayer({ toolId: 'layer:text', values: { text: 'NO. 04', font: 'g:Montserrat', weight: 700, letterSpacing: 30, color: '#ffffff', shadow: true, position: 'free', placement: { x: 0.08, y: 0.05, width: 0.26, height: 0.025, rotation: 0 } }, layerId: null });`,
      },
      {
        label: 'Title',
        code: `await photo.addLayer({ toolId: 'layer:text', values: { text: 'City\\nWalks', font: 'g:DM Serif Display', weight: 400, color: '#fff4e0', align: 'left', lineHeight: 0.95, shadow: true, position: 'free', placement: { x: 0.08, y: 0.72, width: 0.6, height: 0.2, rotation: 0 } }, layerId: null });`,
      },
    ],
  },
  {
    id: 'event-ticket',
    name: 'Event ticket',
    made: 'ai',
    photo: { unsplash: 'NYrVisodQ2M', width: 1600, by: 'Yvette de Wit' },
    photoName: 'concert.jpg',
    asked:
      'A ticket for our concert night: Saturday 8 Nov, doors at 8, Hall 2.',
    moments: [
      {
        label: 'Crop 1:1',
        say: 'Square for a post, with the stage light in the middle.',
        code: `await photo.addTool({ toolId: 'crop-image', values: { aspect: '1:1', area: { x: 0.17, y: 0, width: 0.6669, height: 1 } } });`,
      },
      {
        label: 'Darker crowd',
        say: 'The crowd a touch darker, so the ticket will stand out.',
        code: `await photo.addTool({ toolId: 'adjust-colors', values: { exposure: -12, contrast: 12, highlights: -10 } });`,
      },
      {
        label: 'Ready-made ticket',
        say: 'There’s a ready-made ticket. I’ll start from it.',
        code: `
  const made = await photo.addReadyMade({ presetId: 'ticket' });
  const [, , words] = made.added;
  return { ticket: made.layerId, words: words.stepId };`,
      },
      {
        label: 'Bigger, in the middle',
        say: 'Too small to read in a feed. Making it wider, in the middle.',
        code: `await photo.transform({ ids: [memo.ticket], to: [0.12, 0.3, 0.76, 0.42] });`,
      },
      {
        label: 'Name: Night Sounds',
        say: 'Your night’s name in place of ADMIT ONE.',
        code: `await photo.setValues({ stepId: memo.words, values: { text: 'NIGHT SOUNDS' } });`,
      },
      {
        label: 'Name moved up',
        say: 'Moving the name up to leave room for the details.',
        code: `await photo.setValues({ stepId: memo.words, values: { placement: { x: 0.2, y: 0.435, width: 0.6, height: 0.12, rotation: 0 } } });`,
      },
      {
        label: 'Admit one, small',
        say: 'ADMIT ONE still belongs on a ticket: small, above the name.',
        code: `await photo.addLayer({ toolId: 'layer:text', values: { text: 'ADMIT ONE', font: 'g:Montserrat', weight: 700, letterSpacing: 40, color: '#7c2d12', position: 'free', placement: { x: 0.36, y: 0.39, width: 0.28, height: 0.03, rotation: 0 } }, layerId: memo.ticket });`,
      },
      {
        label: 'Sat 8 Nov · Doors 8 · Hall 2',
        say: 'Then what you told me: Saturday 8 Nov, doors at 8, Hall 2.',
        code: `
  const details = await photo.addLayer({ toolId: 'layer:text', values: { text: 'SAT 8 NOV · DOORS 8 PM · HALL 2', font: 'g:Montserrat', weight: 700, letterSpacing: 8, color: '#ffffff', position: 'free', placement: { x: 0.24, y: 0.6, width: 0.52, height: 0.035, rotation: 0 } }, layerId: memo.ticket });
  return { details: details.stepId };`,
      },
      {
        label: 'Check: details 2.2:1',
        say: 'Checked it: the white details are only 2.2:1 on the amber.',
        code: `return (await photo.check({})).findings;`,
      },
      {
        label: 'Details in dark ink',
        say: 'Setting the details in the name’s dark ink instead.',
        code: `await photo.setValues({ stepId: memo.details, values: { color: '#1f2937' } });`,
      },
      {
        label: 'Tear line',
        say: 'Last, a dashed tear line between the name and the details.',
        code: `await photo.addLayer({ toolId: 'layer:shape', values: { shape: 'line', stroke: '#7c2d12', strokeWidth: 0.3, dash: 'dashed', placement: { x: 0.24, y: 0.58, width: 0.52, height: 0.001, rotation: 0 } }, layerId: memo.ticket });`,
      },
    ],
  },
  {
    id: 'lavender-study',
    name: 'Lavender study',
    made: 'hand',
    photo: { unsplash: 'nD9tEn63suc', width: 1600, by: 'Antony BEC' },
    photoName: 'lavender.jpg',
    moments: [
      {
        label: 'Crop 4:5',
        code: `await photo.addTool({ toolId: 'crop-image', values: { aspect: '4:5', area: { x: 0.25, y: 0, width: 0.5336, height: 1 } } });`,
      },
      {
        label: 'Adjust Light & Color',
        code: `await photo.addTool({ toolId: 'adjust-colors', values: { exposure: 6, contrast: -8, highlights: -20, blacks: 18, vibrance: 14, temperature: -6, tint: 10 } });`,
      },
      {
        label: 'Add Film Grain',
        code: `await photo.addTool({ toolId: 'add-grain', values: { amount: 22, size: 1.5 } });`,
      },
      {
        label: 'Caption',
        code: `await photo.addLayer({ toolId: 'layer:text', values: { text: 'lavender study, no. 2', font: 'g:Cormorant Garamond', weight: 400, color: '#fdf4ff', shadow: true, position: 'free', placement: { x: 0.2, y: 0.88, width: 0.6, height: 0.06, rotation: 0 } }, layerId: null });`,
      },
    ],
  },
  {
    id: 'opening-night',
    name: 'Opening night',
    made: 'ai',
    photo: { unsplash: 'JNTSoyb_bbw', width: 1600, by: 'Jessica Pamp' },
    photoName: 'gallery.jpg',
    asked:
      'An invite for our gallery’s opening night, Thursday 13 Nov, 6–9 PM.',
    moments: [
      {
        label: 'Crop 4:5',
        say: 'A portrait frame that keeps the white wall for the words.',
        code: `await photo.addTool({ toolId: 'crop-image', values: { aspect: '4:5', area: { x: 0.22, y: 0, width: 0.5605, height: 1 } } });`,
      },
      {
        label: 'Black & white',
        say: 'Calm black and white, like the work on the walls.',
        code: `await photo.addTool({ toolId: 'black-and-white', values: { look: 'bw' } });`,
      },
      {
        label: 'Whiter wall',
        say: 'A little more contrast, so the wall stays white.',
        code: `await photo.addTool({ toolId: 'adjust-colors', values: { contrast: 14, whites: 12 } });`,
      },
      {
        label: 'Title: Opening Night',
        say: 'The name of the night, on the wall.',
        code: `
  const title = await photo.addLayer({ toolId: 'layer:text', values: { text: 'Opening\\nNight', font: 'g:Playfair Display', weight: 700, color: '#141414', align: 'left', lineHeight: 0.95, position: 'free', placement: { x: 0.07, y: 0.035, width: 0.42, height: 0.15, rotation: 0 } }, layerId: null });
  return { title: title.stepId, invite: title.layerId };`,
      },
      {
        label: 'Thursday 13 Nov · 6–9 PM',
        say: 'When, under the name.',
        code: `
  const when = await photo.addLayer({ toolId: 'layer:text', values: { text: 'THURSDAY 13 NOV · 6–9 PM', font: 'g:Montserrat', weight: 700, letterSpacing: 14, color: '#141414', align: 'left', position: 'free', placement: { x: 0.07, y: 0.2, width: 0.42, height: 0.022, rotation: 0 } }, layerId: memo.invite });
  return { when: when.stepId };`,
      },
      {
        label: 'Check: all readable',
        say: 'Checked it: every word is inside and dark enough on the wall.',
        code: `return (await photo.check({})).findings;`,
      },
      {
        label: 'Warm accent',
        say: 'One warm accent between them, the only color on it, and the date down a touch.',
        code: `
  await photo.addLayer({ toolId: 'layer:shape', values: { shape: 'rect', fill: '#d9480f', placement: { x: 0.07, y: 0.198, width: 0.07, height: 0.006, rotation: 0 } }, layerId: memo.invite });
  await photo.setValues({ stepId: memo.when, values: { placement: { x: 0.07, y: 0.215, width: 0.42, height: 0.022, rotation: 0 } } });`,
      },
    ],
  },
  {
    id: 'warm-profile',
    name: 'Warm profile',
    made: 'hand',
    photo: { unsplash: 'liy0P6AmGPM', width: 1200, by: 'Ben Tofan' },
    photoName: 'profile.jpg',
    moments: [
      {
        label: 'Crop 1:1',
        code: `await photo.addTool({ toolId: 'crop-image', values: { aspect: '1:1', area: { x: 0, y: 0.14, width: 1, height: 0.6667 } } });`,
      },
      {
        label: 'Adjust Light & Color',
        code: `await photo.addTool({ toolId: 'adjust-colors', values: { exposure: 8, shadows: 22, saturation: 14, temperature: 22 } });`,
      },
      {
        label: 'Add Vignette',
        code: `await photo.addTool({ toolId: 'add-vignette', values: { amount: 25, softness: 80 } });`,
      },
    ],
  },
];
